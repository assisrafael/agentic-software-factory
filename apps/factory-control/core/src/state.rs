//! Reads the dispatcher's state files in `.dispatcher/` without a server and
//! maps them to the dashboard, graph and log models the app already uses.
//!
//! Tolerant by design: a missing or unparseable file is an empty value, a
//! half-written last line of a log is dropped, and fields that only the engine
//! knows are left empty (the page says "not available offline"). Files are only
//! read, nothing is written.

use crate::folder::{read_folder, FolderData};
use crate::models::{
    Agents, AttentionItem, Counts, Dashboard, DashboardProject, DayCost, Graph, HeldPr,
    ProjectCost, ReviewSummary, TaskRow,
};
use crate::pairing::{now_ms, parse_iso_ms};
use serde_json::Value;
use std::collections::BTreeMap;
use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom};
use std::path::Path;

/// The heartbeat is fresh for this long (the engine's `HEARTBEAT_FRESH_S`).
pub const HEARTBEAT_FRESH_S: f64 = 90.0;

/// Lines of `dispatcher.log` and `events.jsonl` read by default.
pub const DEFAULT_TAIL: usize = 200;

/// Shown where a value exists only in the engine.
pub const NOT_AVAILABLE_OFFLINE: &str = "not available offline";

/// Most bytes read from the end of a log file.
const TAIL_BYTES: u64 = 512 * 1024;

/// What the dispatcher state files say, mapped to the app's models.
#[derive(Debug, Clone, PartialEq)]
pub struct DispatcherFiles {
    pub dashboard: Dashboard,
    pub graph: Graph,
    /// True when the graph was built from the task files because
    /// `graph.json` was missing, unreadable or older than the task files.
    pub graph_rebuilt: bool,
    /// Last lines of `dispatcher.log`, oldest first.
    pub log_lines: Vec<String>,
    /// Last complete records of `events.jsonl`, oldest first.
    pub events: Vec<Value>,
    /// Names of the dashboard parts that are empty because only the engine has them.
    pub unavailable: Vec<&'static str>,
}

/// Age in seconds of the heartbeat file, or `None` when missing or unreadable.
pub fn heartbeat_age(dir: &Path, now_ms: i64) -> Option<f64> {
    let text = fs::read_to_string(dir.join("heartbeat")).ok()?;
    let secs: f64 = text.trim().parse().ok()?;
    Some((now_ms as f64 / 1000.0 - secs).max(0.0))
}

/// True when the age is known and within `HEARTBEAT_FRESH_S`.
pub fn is_running(age: Option<f64>) -> bool {
    age.is_some_and(|a| a <= HEARTBEAT_FRESH_S)
}

fn read_json(path: &Path) -> Option<Value> {
    serde_json::from_slice(&fs::read(path).ok()?).ok()
}

/// The last `n` complete lines of a text file, oldest first. Reads only the
/// end of a large file. A last line without a newline is still being written
/// and is dropped; so is a first line cut by the read window.
pub fn tail_lines(path: &Path, n: usize) -> Vec<String> {
    let Ok(mut f) = File::open(path) else {
        return Vec::new();
    };
    let len = f.metadata().map(|m| m.len()).unwrap_or(0);
    let start = len.saturating_sub(TAIL_BYTES);
    if f.seek(SeekFrom::Start(start)).is_err() {
        return Vec::new();
    }
    let mut buf = Vec::new();
    if f.read_to_end(&mut buf).is_err() {
        return Vec::new();
    }
    let text = String::from_utf8_lossy(&buf);
    let mut text: &str = &text;
    if start > 0 {
        match text.find('\n') {
            Some(i) => text = &text[i + 1..],
            None => return Vec::new(),
        }
    }
    let complete = match text.rfind('\n') {
        Some(i) => &text[..i],
        None => return Vec::new(),
    };
    let lines: Vec<&str> = complete.lines().collect();
    let from = lines.len().saturating_sub(n);
    lines[from..].iter().map(|l| l.to_string()).collect()
}

/// The last `n` records of a JSON-lines file; lines that do not parse (a half
/// written last line, a damaged one) are skipped.
pub fn tail_events(path: &Path, n: usize) -> Vec<Value> {
    // A half-written last line may still parse by chance, so read it as
    // a line only when the file ends with a newline (tail_lines does that).
    let lines = tail_lines(path, usize::MAX);
    let mut out: Vec<Value> = lines
        .iter()
        .filter_map(|l| serde_json::from_str::<Value>(l).ok())
        .collect();
    let from = out.len().saturating_sub(n);
    out.drain(..from);
    out
}

fn paused_in_config(root: &Path) -> bool {
    let Ok(text) = fs::read_to_string(root.join("config.yml")) else {
        return false;
    };
    let mut in_dispatcher = false;
    for line in text.lines() {
        if !line.starts_with(char::is_whitespace) && !line.trim().is_empty() {
            in_dispatcher = line.trim_end().starts_with("dispatcher:");
            continue;
        }
        if in_dispatcher {
            if let Some(v) = line.trim().strip_prefix("paused:") {
                let v = v.split('#').next().unwrap_or("").trim();
                return v == "true";
            }
        }
    }
    false
}

/// Parses `graph.json`; `None` when it is not a graph.
fn read_graph_file(path: &Path) -> Option<Graph> {
    let v = read_json(path)?;
    let mut g: Graph = serde_json::from_value(v).ok()?;
    // Cheap guard: drop edges that point at nothing the file lists is not
    // needed; the app already treats dangling edges.
    g.nodes.dedup_by(|a, b| a.id == b.id);
    Some(g)
}

/// The file's graph is stale when its time is unknown or older than the newest
/// task or project file, or when a task file has no node in it.
fn graph_is_stale(g: &Graph, data: &FolderData) -> bool {
    let Some(at) = parse_iso_ms(&g.computed_at) else {
        return true;
    };
    let newest = data.details.values().map(|d| d.updated).max().unwrap_or(0);
    if at < newest {
        return true;
    }
    let ids: std::collections::BTreeSet<&str> = g.nodes.iter().map(|n| n.id.as_str()).collect();
    data.tasks
        .iter()
        .any(|t| !ids.contains(format!("task:{}", t.name).as_str()))
}

fn counts_of<'a>(statuses: impl Iterator<Item = &'a str>) -> Counts {
    let mut c = Counts {
        total: 0.0,
        doing: 0.0,
        review: 0.0,
        blocked: 0.0,
        todo: 0.0,
        done: 0.0,
        cancelled: 0.0,
    };
    for s in statuses {
        c.total += 1.0;
        match s {
            "doing" => c.doing += 1.0,
            "review" => c.review += 1.0,
            "blocked" => c.blocked += 1.0,
            "todo" => c.todo += 1.0,
            "done" => c.done += 1.0,
            "cancelled" => c.cancelled += 1.0,
            _ => {}
        }
    }
    c
}

fn empty_cost() -> ProjectCost {
    ProjectCost {
        usd: 0.0,
        max_usd: None,
        tokens: 0.0,
        max_tokens: None,
        remaining: None,
        share: None,
        per_day: Vec::<DayCost>::new(),
    }
}

fn task_row(t: &crate::models::TaskSummary, rank: f64, assignee: &str) -> TaskRow {
    TaskRow {
        name: t.name.clone(),
        project: t.project.clone(),
        status: t.status.clone(),
        phase: String::new(),
        stage: String::new(),
        assignee: assignee.to_string(),
        rank,
        conflict: String::new(),
        human_merge: String::new(),
        verdict: String::new(),
        merge: String::new(),
        overlap: String::new(),
        unmet: String::new(),
        last: String::new(),
        blocked_reason: String::new(),
        info: String::new(),
        stats: String::new(),
        work_seconds: 0.0,
        review: ReviewSummary {
            must_fix: 0.0,
            nits: 0.0,
            rounds: Vec::new(),
        },
        records: Vec::new(),
    }
}

/// Reads the dispatcher state of the factory folder at `root` as of `now_ms`
/// (milliseconds since the epoch). `folder` is what the folder reader found.
pub fn read_state_at(
    root: &Path,
    folder: &FolderData,
    now_ms: i64,
    tail: usize,
) -> DispatcherFiles {
    let dir = root.join(".dispatcher");
    let age = heartbeat_age(&dir, now_ms);
    let running = is_running(age);

    // eligible.json maps a task name to the time it became eligible; the
    // order of those times is the queue order.
    let mut eligible: Vec<(String, f64)> = read_json(&dir.join("eligible.json"))
        .and_then(|v| v.as_object().cloned())
        .map(|o| {
            o.into_iter()
                .map(|(k, v)| (k, v.as_f64().unwrap_or(0.0)))
                .collect()
        })
        .unwrap_or_default();
    eligible.sort_by(|a, b| a.1.total_cmp(&b.1).then_with(|| a.0.cmp(&b.0)));
    let rank_of: BTreeMap<&str, f64> = eligible
        .iter()
        .enumerate()
        .map(|(i, (k, _))| (k.as_str(), (i + 1) as f64))
        .collect();

    let rows: Vec<TaskRow> = folder
        .tasks
        .iter()
        .map(|t| {
            let human = folder
                .details
                .get(&t.name)
                .and_then(|d| d.frontmatter.get("assignee"))
                .is_some_and(|a| a.trim() == "human");
            task_row(
                t,
                rank_of.get(t.name.as_str()).copied().unwrap_or(0.0),
                if human { "human" } else { "agent" },
            )
        })
        .collect();

    // merge-queue.json: approved branches waiting to land, in queue order.
    let queue = read_json(&dir.join("merge-queue.json")).unwrap_or(Value::Null);
    let position = queue.get("position").and_then(Value::as_object);
    let mut held: Vec<HeldPr> = queue
        .get("approvals")
        .and_then(Value::as_object)
        .map(|a| {
            a.keys()
                .map(|task| HeldPr {
                    task: task.clone(),
                    project: folder
                        .tasks
                        .iter()
                        .find(|t| &t.name == task)
                        .map(|t| t.project.clone())
                        .unwrap_or_default(),
                    pr: String::new(),
                    ci: String::new(),
                    verdict: "approved".into(),
                    why: String::new(),
                    paths: String::new(),
                    queued: position.is_some_and(|p| p.contains_key(task)),
                })
                .collect()
        })
        .unwrap_or_default();
    held.sort_by(|a, b| a.task.cmp(&b.task));

    let projects: Vec<DashboardProject> = folder
        .projects
        .iter()
        .map(|p| DashboardProject {
            id: p.id.clone(),
            name: p.name.clone(),
            status: p.status.clone(),
            priority: p.priority.clone(),
            planning: String::new(),
            counts: counts_of(
                folder
                    .tasks
                    .iter()
                    .filter(|t| t.project == p.id)
                    .map(|t| t.status.as_str()),
            ),
            work_seconds: 0.0,
            goal: folder.section(&p.id, "Goal").unwrap_or("").to_string(),
            milestones: String::new(),
            cost: empty_cost(),
        })
        .collect();

    let log_lines = tail_lines(&dir.join("dispatcher.log"), tail);
    let events = tail_events(&dir.join("events.jsonl"), tail);

    let mut notes = Vec::new();
    if age.is_none() {
        notes.push("No dispatcher heartbeat found: the dispatcher is stopped.".to_string());
    } else if !running {
        notes.push("The dispatcher heartbeat is stale: the dispatcher is stopped.".to_string());
    }
    notes.push(format!(
        "Costs, tokens and usage limits: {NOT_AVAILABLE_OFFLINE}."
    ));

    let dashboard = Dashboard {
        at: now_ms as f64,
        usage_limits: Vec::new(),
        usage_hold: String::new(),
        box_info: None,
        running,
        paused: running && paused_in_config(root),
        heartbeat_age: age.unwrap_or(-1.0),
        max_agents: String::new(),
        builders: 0.0,
        reviewers: 0.0,
        agents: Agents { total: 0.0 },
        counts: counts_of(folder.tasks.iter().map(|t| t.status.as_str())),
        projects,
        estimate: None,
        rows,
        held_prs: held,
        weekly: Value::Null,
        attention: Vec::new(),
        attention_items: Vec::<AttentionItem>::new(),
        notes,
        log_tail: log_lines.clone(),
        totals: String::new(),
    };

    let file_graph = read_graph_file(&dir.join("graph.json"));
    let (graph, graph_rebuilt) = match file_graph {
        Some(g) if !graph_is_stale(&g, folder) => (g, false),
        _ => (folder.graph.clone(), true),
    };

    DispatcherFiles {
        dashboard,
        graph,
        graph_rebuilt,
        log_lines,
        events,
        unavailable: vec![
            "costs",
            "tokens",
            "usage limits",
            "running agents' stages",
            "pull request status",
            "attention items",
            "weekly figures",
        ],
    }
}

/// Reads the dispatcher state of the factory folder at `root` now, with the
/// default tail length. Reads the task files too (for the graph fallback).
pub fn read_state(root: &Path) -> DispatcherFiles {
    let folder = read_folder(root);
    read_state_at(root, &folder, now_ms(), DEFAULT_TAIL)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn tmp(tag: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("fc-state-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(d.join(".dispatcher")).unwrap();
        d
    }

    fn task(root: &Path, name: &str, status: &str, deps: &str) {
        let d = root.join("projects/demo/tasks");
        fs::create_dir_all(&d).unwrap();
        fs::write(
            root.join("projects/demo/project.md"),
            "---\nid: DEMO\nstatus: active\npriority: high\n---\n\n# Demo\n\n## Goal\nShip it.\n",
        )
        .unwrap();
        fs::write(
            d.join(format!("{name}.md")),
            format!("---\nstatus: {status}\ndepends_on: [{deps}]\n---\n\n# Task {name}\n"),
        )
        .unwrap();
    }

    const NOW: i64 = 1_800_000_000_000;

    fn beat(root: &Path, secs_ago: i64) {
        fs::write(
            root.join(".dispatcher/heartbeat"),
            format!("{}\n", NOW / 1000 - secs_ago),
        )
        .unwrap();
    }

    #[test]
    fn fresh_heartbeat_means_running_and_stale_means_stopped() {
        let root = tmp("beat");
        let folder = FolderData::default();
        beat(&root, 5);
        let s = read_state_at(&root, &folder, NOW, 10);
        assert!(s.dashboard.running);
        assert_eq!(s.dashboard.heartbeat_age, 5.0);

        beat(&root, 600);
        let s = read_state_at(&root, &folder, NOW, 10);
        assert!(!s.dashboard.running);
        assert!(s.dashboard.notes.iter().any(|n| n.contains("stale")));
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn missing_files_give_an_empty_stopped_state() {
        let root = tmp("missing");
        let s = read_state_at(&root, &FolderData::default(), NOW, 10);
        assert!(!s.dashboard.running);
        assert_eq!(s.dashboard.heartbeat_age, -1.0);
        assert!(s.dashboard.held_prs.is_empty());
        assert!(s.log_lines.is_empty() && s.events.is_empty());
        assert!(s.graph_rebuilt);
        assert!(!s.unavailable.is_empty());
        // No .dispatcher folder at all.
        let s = read_state_at(&root.join("nowhere"), &FolderData::default(), NOW, 10);
        assert!(!s.dashboard.running);
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn a_partial_last_line_is_dropped() {
        let root = tmp("partial");
        let d = root.join(".dispatcher");
        fs::write(d.join("dispatcher.log"), "one\ntwo\nthr").unwrap();
        fs::write(
            d.join("events.jsonl"),
            "{\"a\":1}\nnot json\n{\"a\":2}\n{\"a\":3",
        )
        .unwrap();
        let s = read_state_at(&root, &FolderData::default(), NOW, 10);
        assert_eq!(s.log_lines, vec!["one", "two"]);
        assert_eq!(s.dashboard.log_tail, vec!["one", "two"]);
        assert_eq!(s.events.len(), 2);
        assert_eq!(s.events[1]["a"], 2);
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn a_complete_last_line_with_a_newline_is_kept_and_the_tail_is_bounded() {
        let root = tmp("tail");
        let d = root.join(".dispatcher");
        fs::write(d.join("dispatcher.log"), "a\nb\nc\nd\n").unwrap();
        let s = read_state_at(&root, &FolderData::default(), NOW, 2);
        assert_eq!(s.log_lines, vec!["c", "d"]);
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn a_big_log_is_read_from_its_end() {
        let root = tmp("big");
        let p = root.join(".dispatcher/dispatcher.log");
        let line = "x".repeat(99) + "\n";
        fs::write(&p, line.repeat(20_000)).unwrap(); // ~2 MB
        let lines = tail_lines(&p, 3);
        assert_eq!(lines.len(), 3);
        assert!(lines.iter().all(|l| l.len() == 99));
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn eligible_and_merge_queue_are_mapped() {
        let root = tmp("queue");
        task(&root, "DEMO-0001-a", "todo", "");
        task(&root, "DEMO-0002-b", "review", "");
        let d = root.join(".dispatcher");
        fs::write(
            d.join("eligible.json"),
            r#"{"DEMO-0002-b": 200, "DEMO-0001-a": 100}"#,
        )
        .unwrap();
        fs::write(
            d.join("merge-queue.json"),
            r#"{"approvals":{"DEMO-0002-b":{"sha":"x","at":1}},"position":{"DEMO-0002-b":{"pos":1,"total":1}}}"#,
        )
        .unwrap();
        beat(&root, 1);
        let folder = read_folder(&root);
        let s = read_state_at(&root, &folder, NOW, 10);
        let rank = |n: &str| s.dashboard.rows.iter().find(|r| r.name == n).unwrap().rank;
        assert_eq!(rank("DEMO-0001-a"), 1.0);
        assert_eq!(rank("DEMO-0002-b"), 2.0);
        assert_eq!(s.dashboard.held_prs.len(), 1);
        assert!(s.dashboard.held_prs[0].queued);
        assert_eq!(s.dashboard.held_prs[0].project, "DEMO");
        assert_eq!(s.dashboard.counts.total, 2.0);
        assert_eq!(s.dashboard.projects[0].counts.review, 1.0);
        assert_eq!(s.dashboard.projects[0].goal, "Ship it.");
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn graph_json_is_used_when_fresh_and_rebuilt_when_missing_or_stale() {
        let root = tmp("graph");
        task(&root, "DEMO-0001-a", "todo", "");
        task(&root, "DEMO-0002-b", "todo", "DEMO-0001-a");
        let folder = read_folder(&root);
        let gp = root.join(".dispatcher/graph.json");

        // Missing: rebuilt from the task files, with the dependency edge.
        let s = read_state_at(&root, &folder, NOW, 10);
        assert!(s.graph_rebuilt);
        assert!(s.graph.edges.iter().any(|e| e.kind == "depends_on"));

        // Fresh and complete: used as is.
        let fresh = r#"{"nodes":[{"id":"task:DEMO-0001-a","type":"task","label":"A"},{"id":"task:DEMO-0002-b","type":"task","label":"B"}],"edges":[],"computedAt":"2099-01-01T00:00:00.000Z"}"#;
        fs::write(&gp, fresh).unwrap();
        let s = read_state_at(&root, &folder, NOW, 10);
        assert!(!s.graph_rebuilt);
        assert_eq!(s.graph.nodes.len(), 2);

        // Older than the task files: rebuilt.
        fs::write(&gp, fresh.replace("2099", "2001")).unwrap();
        assert!(read_state_at(&root, &folder, NOW, 10).graph_rebuilt);

        // Missing a task's node: rebuilt.
        let partial = r#"{"nodes":[{"id":"task:DEMO-0001-a","type":"task","label":"A"}],"edges":[],"computedAt":"2099-01-01T00:00:00.000Z"}"#;
        fs::write(&gp, partial).unwrap();
        assert!(read_state_at(&root, &folder, NOW, 10).graph_rebuilt);

        // Not JSON: rebuilt.
        fs::write(&gp, "{\"nodes\": [").unwrap();
        assert!(read_state_at(&root, &folder, NOW, 10).graph_rebuilt);
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn paused_is_read_from_the_config_only_while_running() {
        let root = tmp("paused");
        fs::write(
            root.join("config.yml"),
            "dispatcher:\n  paused: true   # note\nother:\n  paused: false\n",
        )
        .unwrap();
        beat(&root, 1);
        let s = read_state_at(&root, &FolderData::default(), NOW, 10);
        assert!(s.dashboard.paused);
        beat(&root, 999);
        let s = read_state_at(&root, &FolderData::default(), NOW, 10);
        assert!(!s.dashboard.paused);
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn the_dashboard_view_works_on_the_offline_snapshot() {
        let root = tmp("view");
        task(&root, "DEMO-0001-a", "doing", "");
        beat(&root, 1);
        let s = read_state(&root);
        let v = crate::dashboard::DashboardView::from_dashboard(&s.dashboard);
        assert!(!v.empty);
        assert_eq!(v.running.len(), 1);
        fs::remove_dir_all(&root).unwrap();
    }
}
