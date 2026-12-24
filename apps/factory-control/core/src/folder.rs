//! Reads a factory folder's task and project files directly and builds the
//! models the app already uses (`ProjectSummary`, `TaskSummary`, `Detail`,
//! `Graph`), so `board`, `deps` and `detail` work on it unchanged.
//!
//! Tolerant by design: unknown frontmatter fields are kept as raw text, a file
//! that cannot be read becomes a "could not read" entry, and no rule is
//! enforced (the engine stays the single place for rules). Files are only read,
//! never run, and nothing is written.

use crate::ideas::{read_ideas, Idea};
use crate::models::{
    Detail, DetailKind, Facts, Graph, GraphEdge, GraphNode, ProjectSummary, Rounds, TaskSummary,
    TimelineEntry,
};
use crate::pairing::parse_iso_ms;
use serde_json::json;
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

/// Status shown for a file that could not be read.
pub const UNREADABLE_STATUS: &str = "unreadable";

/// A file that could not be read or has no frontmatter.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Unreadable {
    pub path: PathBuf,
    pub reason: String,
}

/// A `## Heading` block of a task or project body.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Section {
    pub heading: String,
    pub text: String,
}

/// Everything read from a factory folder.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct FolderData {
    pub projects: Vec<ProjectSummary>,
    pub tasks: Vec<TaskSummary>,
    /// Task and project details by name (a project by its id).
    pub details: BTreeMap<String, Detail>,
    pub graph: Graph,
    /// Sections of each task or project by name.
    pub sections: BTreeMap<String, Vec<Section>>,
    pub unreadable: Vec<Unreadable>,
    /// Ideas of the `ideas/` folder, ordered by id (never written by the app).
    pub ideas: Vec<Idea>,
}

impl FolderData {
    /// The section called `heading` (case-insensitive) of a task or project.
    pub fn section(&self, name: &str, heading: &str) -> Option<&str> {
        self.sections
            .get(name)?
            .iter()
            .find(|s| s.heading.eq_ignore_ascii_case(heading))
            .map(|s| s.text.as_str())
    }
}

/// A parsed markdown file with frontmatter.
pub(crate) struct Doc {
    pub(crate) frontmatter: BTreeMap<String, String>,
    pub(crate) body: String,
}

fn strip_comment(value: &str) -> &str {
    let mut prev_space = false;
    for (i, c) in value.char_indices() {
        if c == '#' && prev_space {
            return value[..i].trim_end();
        }
        prev_space = c.is_whitespace();
    }
    value
}

pub(crate) fn parse_doc(text: &str) -> Result<Doc, String> {
    let text = text.strip_prefix('\u{feff}').unwrap_or(text);
    let mut lines = text.lines();
    if lines.next().map(str::trim) != Some("---") {
        return Err("no frontmatter".into());
    }
    let mut fm: BTreeMap<String, String> = BTreeMap::new();
    let mut last_list: Option<String> = None;
    let mut closed = false;
    let mut consumed = 1;
    for line in lines.by_ref() {
        consumed += 1;
        if line.trim() == "---" {
            closed = true;
            break;
        }
        let t = line.trim_start();
        if let (Some(key), Some(item)) = (&last_list, t.strip_prefix("- ")) {
            let cur = fm.get_mut(key).expect("key exists");
            let item = item.trim().trim_matches(['"', '\'']);
            if cur.is_empty() {
                *cur = format!("[{item}]");
            } else {
                cur.truncate(cur.len() - 1);
                cur.push_str(&format!(", {item}]"));
            }
            continue;
        }
        last_list = None;
        if t.is_empty() || t.starts_with('#') || line.starts_with(char::is_whitespace) {
            continue;
        }
        if let Some((k, v)) = line.split_once(':') {
            let key = k.trim().to_string();
            let value = strip_comment(v.trim()).to_string();
            if value.is_empty() {
                last_list = Some(key.clone());
            }
            fm.insert(key, value);
        }
    }
    if !closed {
        return Err("frontmatter is not closed".into());
    }
    let body: Vec<&str> = text.lines().skip(consumed).collect();
    Ok(Doc {
        frontmatter: fm,
        body: body.join("\n"),
    })
}

/// Splits a body into its `## ` sections (text before the first one is dropped).
pub fn split_sections(body: &str) -> Vec<Section> {
    let mut out: Vec<Section> = Vec::new();
    let mut in_fence = false;
    for line in body.lines() {
        if line.trim_start().starts_with("```") {
            in_fence = !in_fence;
        }
        if !in_fence {
            if let Some(h) = line.strip_prefix("## ") {
                out.push(Section {
                    heading: h.trim().to_string(),
                    text: String::new(),
                });
                continue;
            }
        }
        if let Some(s) = out.last_mut() {
            s.text.push_str(line);
            s.text.push('\n');
        }
    }
    for s in &mut out {
        s.text = s.text.trim().to_string();
    }
    out
}

/// A list value (`[a, b]` or a single word) as items.
pub fn parse_list(value: &str) -> Vec<String> {
    let v = value.trim();
    let v = v
        .strip_prefix('[')
        .and_then(|v| v.strip_suffix(']'))
        .unwrap_or(v);
    v.split(',')
        .map(|s| s.trim().trim_matches(['"', '\'']).to_string())
        .filter(|s| !s.is_empty())
        .collect()
}

fn title_of(body: &str, fallback: &str) -> String {
    body.lines()
        .find_map(|l| l.strip_prefix("# "))
        .map(|t| t.trim().to_string())
        .filter(|t| !t.is_empty())
        .unwrap_or_else(|| fallback.to_string())
}

/// `APP-0051` from `APP-0051-app-logic-...`: the part before the first
/// segment that is not an id part. Empty when the name has no id.
fn task_id(name: &str) -> String {
    let mut parts = name.split('-');
    let (Some(prefix), Some(num)) = (parts.next(), parts.next()) else {
        return String::new();
    };
    let ok = !prefix.is_empty()
        && prefix.chars().all(|c| c.is_ascii_uppercase())
        && !num.is_empty()
        && num.chars().all(|c| c.is_ascii_digit());
    if ok {
        format!("{prefix}-{num}")
    } else {
        String::new()
    }
}

fn mtime_ms(path: &Path) -> i64 {
    fs::metadata(path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn md_files(dir: &Path) -> Vec<PathBuf> {
    let Ok(rd) = fs::read_dir(dir) else {
        return Vec::new();
    };
    let mut v: Vec<PathBuf> = rd
        .filter_map(|e| e.ok())
        .filter(|e| e.file_type().map(|t| t.is_file()).unwrap_or(false))
        .map(|e| e.path())
        .filter(|p| p.extension().and_then(|e| e.to_str()) == Some("md"))
        .collect();
    v.sort();
    v
}

fn read_doc(path: &Path) -> Result<Doc, String> {
    let bytes = fs::read(path).map_err(|e| e.to_string())?;
    let text = String::from_utf8(bytes).map_err(|_| "not valid UTF-8 text".to_string())?;
    parse_doc(&text)
}

/// Timeline entries from the `- YYYY-MM-DD HH:MM text` lines of a Log section.
fn timeline(log: &str) -> Vec<TimelineEntry> {
    log.lines()
        .filter_map(|l| {
            let l = l.trim().strip_prefix("- ")?;
            let (date, rest) = l.split_once(' ')?;
            let (time, text) = rest.split_once(' ').unwrap_or((rest, ""));
            let ms = parse_iso_ms(&format!("{date}T{time}:00Z"))?;
            Some(TimelineEntry {
                at: ms as f64,
                source: "log".into(),
                text: text.trim().to_string(),
            })
        })
        .collect()
}

fn number(fm: &BTreeMap<String, String>, keys: &[&str]) -> Option<f64> {
    keys.iter()
        .find_map(|k| fm.get(*k))
        .and_then(|v| v.trim().trim_start_matches('$').parse::<f64>().ok())
}

/// Facts are shown only when the file carries tokens, cost or a review.
fn facts(fm: &BTreeMap<String, String>, review: &str) -> Option<Facts> {
    let tokens = number(fm, &["tokens"]);
    let cost = number(fm, &["cost", "cost_usd", "usd"]);
    let review_info = (!review.trim().is_empty() || fm.contains_key("review_verdict")).then(|| {
        json!({
            "verdict": fm.get("review_verdict").cloned().unwrap_or_default(),
            "mustFix": review.matches("**must-fix**").count(),
            "nits": review.matches("**nit**").count(),
        })
    });
    if tokens.is_none() && cost.is_none() && review_info.is_none() {
        return None;
    }
    let get = |k: &str| fm.get(k).cloned().unwrap_or_default();
    Some(Facts {
        reason: get("blocked_reason"),
        detail: String::new(),
        rounds: Rounds {
            rework: number(fm, &["rework_rounds"]).unwrap_or(0.0),
            ci: number(fm, &["ci_rounds"]).unwrap_or(0.0),
            conflict: number(fm, &["conflict_rounds"]).unwrap_or(0.0),
        },
        retries: number(fm, &["retries"]).unwrap_or(0.0),
        tokens: tokens.unwrap_or(0.0),
        cost,
        last_run: get("updated"),
        review: review_info,
        audit: None,
        runs: Vec::new(),
    })
}

struct TaskEntry {
    summary: TaskSummary,
    detail: Detail,
    sections: Vec<Section>,
    depends_on: Vec<String>,
}

fn read_task(path: &Path, project: &str) -> Result<TaskEntry, Unreadable> {
    let name = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or_default()
        .to_string();
    let updated = mtime_ms(path);
    let doc = match read_doc(path) {
        Ok(d) => d,
        Err(reason) => {
            let title = format!("could not read: {reason}");
            return Err(Unreadable {
                path: path.to_path_buf(),
                reason: title,
            });
        }
    };
    let title = title_of(&doc.body, &name);
    let sections = split_sections(&doc.body);
    let sec = |h: &str| {
        sections
            .iter()
            .find(|s| s.heading.eq_ignore_ascii_case(h))
            .map(|s| s.text.as_str())
            .unwrap_or("")
    };
    let status = doc.frontmatter.get("status").cloned().unwrap_or_default();
    let depends_on = parse_list(doc.frontmatter.get("depends_on").map_or("", |s| s));
    let human = doc.frontmatter.get("assignee").map(|a| a.trim()) == Some("human");
    let detail = Detail {
        kind: DetailKind::Task,
        name: name.clone(),
        title: title.clone(),
        project: project.to_string(),
        facts: facts(&doc.frontmatter, sec("Review")),
        timeline: timeline(sec("Log")),
        can_done: human.then_some(status.trim() != "done"),
        frontmatter: doc.frontmatter,
        body: doc.body.clone(),
        updated,
        phase: None,
        waits_for: Vec::new(),
        check_failing: None,
        records: Vec::new(),
        actions: Vec::new(),
        project_actions: Vec::new(),
    };
    Ok(TaskEntry {
        summary: TaskSummary {
            name,
            title,
            project: project.to_string(),
            status: status.trim().to_string(),
        },
        detail,
        sections,
        depends_on,
    })
}

fn unreadable_task(path: &Path, project: &str, reason: &str) -> (TaskSummary, Detail) {
    let name = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or_default()
        .to_string();
    let summary = TaskSummary {
        name: name.clone(),
        title: reason.to_string(),
        project: project.to_string(),
        status: UNREADABLE_STATUS.into(),
    };
    let detail = Detail {
        kind: DetailKind::Task,
        name,
        title: reason.to_string(),
        project: project.to_string(),
        frontmatter: BTreeMap::new(),
        body: format!("# {reason}\n"),
        updated: mtime_ms(path),
        can_done: None,
        phase: None,
        waits_for: Vec::new(),
        check_failing: None,
        records: Vec::new(),
        timeline: Vec::new(),
        facts: None,
        actions: Vec::new(),
        project_actions: Vec::new(),
    };
    (summary, detail)
}

/// Reads the factory folder at `root`. Missing folders yield empty data.
pub fn read_folder(root: &Path) -> FolderData {
    let mut data = FolderData::default();
    let mut entries: Vec<(TaskEntry, String)> = Vec::new();
    let mut add_task =
        |data: &mut FolderData, path: &Path, project: &str| match read_task(path, project) {
            Ok(t) => entries.push((t, project.to_string())),
            Err(u) => {
                let (s, d) = unreadable_task(path, project, &u.reason);
                data.details.insert(s.name.clone(), d);
                data.tasks.push(s);
                data.unreadable.push(u);
            }
        };

    let mut project_dirs: Vec<PathBuf> = fs::read_dir(root.join("projects"))
        .map(|rd| {
            rd.filter_map(|e| e.ok())
                .filter(|e| e.file_type().map(|t| t.is_dir()).unwrap_or(false))
                .map(|e| e.path())
                .collect()
        })
        .unwrap_or_default();
    project_dirs.sort();
    for dir in project_dirs {
        let dir_name = dir
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or_default()
            .to_string();
        let pfile = dir.join("project.md");
        let mut id = dir_name.clone();
        if pfile.exists() {
            match read_doc(&pfile) {
                Ok(doc) => {
                    let fm = &doc.frontmatter;
                    id = fm
                        .get("id")
                        .map(|s| s.trim().to_string())
                        .filter(|s| !s.is_empty())
                        .unwrap_or(dir_name.clone());
                    let title = title_of(&doc.body, &dir_name);
                    data.projects.push(ProjectSummary {
                        id: id.clone(),
                        name: dir_name.clone(),
                        title: title.clone(),
                        status: fm.get("status").cloned().unwrap_or_default(),
                        priority: fm.get("priority").cloned().unwrap_or_default(),
                    });
                    data.sections.insert(id.clone(), split_sections(&doc.body));
                    data.details.insert(
                        id.clone(),
                        Detail {
                            kind: DetailKind::Project,
                            name: id.clone(),
                            title,
                            project: id.clone(),
                            facts: None,
                            timeline: Vec::new(),
                            can_done: None,
                            frontmatter: doc.frontmatter,
                            body: doc.body,
                            updated: mtime_ms(&pfile),
                            phase: None,
                            waits_for: Vec::new(),
                            check_failing: None,
                            records: Vec::new(),
                            actions: Vec::new(),
                            project_actions: Vec::new(),
                        },
                    );
                }
                Err(reason) => {
                    let title = format!("could not read: {reason}");
                    data.projects.push(ProjectSummary {
                        id: id.clone(),
                        name: dir_name.clone(),
                        title: title.clone(),
                        status: UNREADABLE_STATUS.into(),
                        priority: String::new(),
                    });
                    data.unreadable.push(Unreadable {
                        path: pfile.clone(),
                        reason: title,
                    });
                }
            }
        }
        for f in md_files(&dir.join("tasks")) {
            add_task(&mut data, &f, &id);
        }
    }
    for f in md_files(&root.join("tasks")) {
        add_task(&mut data, &f, "");
    }

    // Resolve depends_on by task name or id; both directions come from the edges.
    let names: Vec<String> = entries
        .iter()
        .map(|(e, _)| e.summary.name.clone())
        .collect();
    let resolve = |r: &str| -> Option<String> {
        let r = r.trim();
        names
            .iter()
            .find(|n| n.as_str() == r)
            .or_else(|| names.iter().find(|n| !r.is_empty() && task_id(n) == r))
            .cloned()
    };
    for p in &data.projects {
        data.graph.nodes.push(GraphNode {
            id: format!("project:{}", p.id),
            kind: "project".into(),
            label: p.title.clone(),
        });
    }
    let status_of: BTreeMap<String, String> = entries
        .iter()
        .map(|(e, _)| (e.summary.name.clone(), e.summary.status.clone()))
        .collect();
    for (e, _) in &mut entries {
        data.graph.nodes.push(GraphNode {
            id: format!("task:{}", e.summary.name),
            kind: "task".into(),
            label: e.summary.title.clone(),
        });
        for dep in &e.depends_on {
            let target = resolve(dep);
            if let Some(t) = &target {
                if status_of.get(t).map(|s| s.as_str()) != Some("done") {
                    e.detail.waits_for.push(t.clone());
                }
            } else {
                e.detail.waits_for.push(dep.clone());
            }
            data.graph.edges.push(GraphEdge {
                from: format!("task:{}", e.summary.name),
                to: format!("task:{}", target.as_deref().unwrap_or(dep)),
                kind: "depends_on".into(),
                dangling: target.is_none(),
                computed: false,
            });
        }
    }
    for (e, _) in entries {
        data.sections.insert(e.summary.name.clone(), e.sections);
        data.details.insert(e.summary.name.clone(), e.detail);
        data.tasks.push(e.summary);
    }
    data.tasks.sort_by(|a, b| a.name.cmp(&b.name));
    let (ideas, bad) = read_ideas(root);
    data.ideas = ideas;
    data.unreadable.extend(bad);
    data
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::board::{group, Filter, Order};
    use crate::deps::dependencies;
    use crate::detail::DetailView;

    fn write(root: &Path, rel: &str, text: &str) {
        let p = root.join(rel);
        fs::create_dir_all(p.parent().unwrap()).unwrap();
        fs::write(p, text).unwrap();
    }

    fn fixture(tag: &str) -> PathBuf {
        let root = std::env::temp_dir().join(format!("fc-folder-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        write(
            &root,
            "projects/demo-app/project.md",
            "---\nid: APP\nstatus: active\npriority: high\nrepos: [a, b]\n---\n\n# Demo app\n\n## Goal\nBuild it.\n",
        );
        write(
            &root,
            "projects/demo-app/tasks/APP-0001-first.md",
            "---\nstatus: done\nrepo: r   # trailing comment\ndepends_on: []\npr: https://example.com/pull/1\ntokens: 1200\ncost: 1.5\nfuture_field: some raw text\n---\n\n# First task\n\n## Goal\nDo one.\n\n## Log\n\n- 2026-12-07 22:22 dispatcher started builder\n\n## Review\n\n- **must-fix** a\n- **nit** b\n**Verdict: approved**\n",
        );
        write(
            &root,
            "projects/demo-app/tasks/APP-0002-second.md",
            "---\nstatus: todo\ndepends_on:\n  - APP-0001\n  - GHOST-9\nassignee: human\n---\n\n# Second task\n\n## Goal\nDo two.\n\n## Details\nd\n\n## Acceptance criteria\nc\n",
        );
        write(
            &root,
            "projects/demo-app/tasks/APP-0003-broken.md",
            "no frontmatter here\n",
        );
        write(
            &root,
            "tasks/T00001-adhoc.md",
            "---\nstatus: doing\ndepends_on: [APP-0002-second]\n---\n\n# Ad hoc\n\n## Goal\ng\n",
        );
        write(&root, "projects/demo-app/tasks/notes.txt", "ignored");
        root
    }

    #[test]
    fn reads_projects_and_tasks() {
        let root = fixture("read");
        let d = read_folder(&root);
        assert_eq!(d.projects.len(), 1);
        let p = &d.projects[0];
        assert_eq!((p.id.as_str(), p.name.as_str()), ("APP", "demo-app"));
        assert_eq!(
            (p.title.as_str(), p.priority.as_str()),
            ("Demo app", "high")
        );
        let names: Vec<&str> = d.tasks.iter().map(|t| t.name.as_str()).collect();
        assert_eq!(
            names,
            [
                "APP-0001-first",
                "APP-0002-second",
                "APP-0003-broken",
                "T00001-adhoc"
            ]
        );
        let adhoc = d.tasks.iter().find(|t| t.name == "T00001-adhoc").unwrap();
        assert_eq!(adhoc.project, "");
        assert_eq!(adhoc.title, "Ad hoc");
        let first = &d.details["APP-0001-first"];
        assert_eq!(first.frontmatter["repo"], "r");
        assert_eq!(first.frontmatter["future_field"], "some raw text");
        assert_eq!(first.timeline.len(), 1);
        assert_eq!(first.timeline[0].text, "dispatcher started builder");
        let f = first.facts.as_ref().unwrap();
        assert_eq!((f.tokens, f.cost), (1200.0, Some(1.5)));
        assert_eq!(d.section("APP-0001-first", "goal"), Some("Do one."));
        assert_eq!(d.section("APP-0002-second", "Details"), Some("d"));
    }

    #[test]
    fn facts_are_empty_when_not_in_the_file() {
        let d = read_folder(&fixture("facts"));
        assert!(d.details["APP-0002-second"].facts.is_none());
    }

    #[test]
    fn malformed_file_becomes_could_not_read_entry() {
        let d = read_folder(&fixture("bad"));
        assert_eq!(d.unreadable.len(), 1);
        let t = d
            .tasks
            .iter()
            .find(|t| t.name == "APP-0003-broken")
            .unwrap();
        assert_eq!(t.status, UNREADABLE_STATUS);
        assert!(t.title.starts_with("could not read"));
        assert!(d.details.contains_key("APP-0003-broken"));
    }

    #[test]
    fn depends_on_resolves_by_id_and_name_both_directions() {
        let d = read_folder(&fixture("deps"));
        let two = dependencies("APP-0002-second", &d.tasks, &d.graph);
        let up: Vec<(&str, bool)> = two
            .depends_on
            .iter()
            .map(|l| (l.name.as_str(), l.missing))
            .collect();
        assert_eq!(up, [("APP-0001-first", false), ("GHOST-9", true)]);
        let down: Vec<&str> = two.dependents.iter().map(|l| l.name.as_str()).collect();
        assert_eq!(down, ["T00001-adhoc"]);
        let one = dependencies("APP-0001-first", &d.tasks, &d.graph);
        assert_eq!(one.dependents[0].name, "APP-0002-second");
        assert_eq!(d.details["APP-0002-second"].waits_for, ["GHOST-9"]);
    }

    #[test]
    fn human_task_can_be_done() {
        let d = read_folder(&fixture("human"));
        assert_eq!(d.details["APP-0002-second"].can_done, Some(true));
        assert_eq!(d.details["APP-0001-first"].can_done, None);
    }

    #[test]
    fn feeds_board_and_detail_unchanged() {
        let d = read_folder(&fixture("feed"));
        let cols = group(&d.tasks, &Filter::default(), Order::Name);
        assert!(cols
            .iter()
            .any(|c| c.tasks.iter().any(|t| t.name == "T00001-adhoc")));
        let view = DetailView::build(&d.details["APP-0002-second"], &d.tasks, &d.graph);
        assert_eq!(view.title, "Second task");
        assert_eq!(view.depends_on.len(), 2);
        let project = DetailView::build(&d.details["APP"], &d.tasks, &d.graph);
        assert!(project.is_project);
        assert_eq!(project.tasks.len(), 3);
    }

    #[test]
    fn missing_folder_is_empty() {
        let d = read_folder(Path::new("/nonexistent/fc-folder"));
        assert!(d.tasks.is_empty() && d.projects.is_empty());
    }

    #[test]
    fn non_utf8_file_is_unreadable() {
        let root = fixture("utf");
        fs::write(root.join("tasks/T00002-bin.md"), [0xff, 0xfe, 0x00]).unwrap();
        let d = read_folder(&root);
        assert_eq!(d.unreadable.len(), 2);
    }
}
