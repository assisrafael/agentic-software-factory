//! Reads the gardener's folder (`.dispatcher/gardener/` of a factory folder)
//! and builds what the gardener panel shows: idle or running, the days since
//! the last run and the open pull request.
//!
//! Read only: this module has no function that writes, renames or removes a
//! file, and the app has no other way to reach the gardener's files. A missing
//! folder or file is "never ran", a damaged one is skipped.

use crate::folder::parse_doc;
use crate::pairing::parse_iso_ms;
use crate::state::tail_events;
use std::fs;
use std::path::Path;

const DAY_MS: i64 = 86_400_000;

/// Gardener events looked at, counted from the end of `events.jsonl`.
const EVENT_TAIL: usize = 500;

/// Whether a gardener run is in progress.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum GardenerStatus {
    Idle,
    Running,
}

/// One gardener record (a `G00001-...md` file).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GardenerRecord {
    pub name: String,
    pub title: String,
    pub status: String,
    pub category: String,
    /// URL of the pull request, empty when it has none yet.
    pub pr: String,
}

impl GardenerRecord {
    /// A record whose pull request is still waiting (not done, not cancelled).
    pub fn has_open_pr(&self) -> bool {
        !self.pr.is_empty() && !matches!(self.status.as_str(), "done" | "cancelled")
    }
}

/// What the gardener panel shows.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GardenerView {
    pub status: GardenerStatus,
    /// Day of the last run (`YYYY-MM-DD`), `None` when it never ran.
    pub last_run: Option<String>,
    /// Whole days since the last run, `None` when it never ran.
    pub days_since_last_run: Option<i64>,
    /// Directories the gardener has handled so far.
    pub directories_handled: usize,
    /// Records, oldest first.
    pub records: Vec<GardenerRecord>,
}

impl GardenerView {
    /// The record with an open pull request (the newest when there are several).
    pub fn open_pr(&self) -> Option<&GardenerRecord> {
        self.records.iter().rev().find(|r| r.has_open_pr())
    }

    /// The status line: "Idle - last run 3 days ago".
    pub fn headline(&self) -> String {
        let state = match self.status {
            GardenerStatus::Idle => "Idle",
            GardenerStatus::Running => "Running",
        };
        let last = match self.days_since_last_run {
            None => "never ran".to_string(),
            Some(0) => "last run today".to_string(),
            Some(1) => "last run 1 day ago".to_string(),
            Some(n) => format!("last run {n} days ago"),
        };
        format!("{state} - {last}")
    }

    /// The pull request line, or the sentence shown when there is none.
    pub fn pr_line(&self) -> String {
        match self.open_pr() {
            Some(r) => format!("{} - {}", r.title, r.pr),
            None => "No open pull request".to_string(),
        }
    }
}

/// Reads the gardener state of the factory folder `root`. `now_ms` is the
/// current time (milliseconds since the epoch), passed in so tests are exact.
pub fn read_gardener(root: &Path, now_ms: i64) -> GardenerView {
    let dir = root.join(".dispatcher").join("gardener");
    let (last_run, directories_handled) = read_state_file(&dir);
    let days_since_last_run = last_run
        .as_deref()
        .and_then(|d| parse_iso_ms(&format!("{d}T00:00:00Z")))
        .map(|ms| ((now_ms - ms) / DAY_MS).max(0));
    GardenerView {
        status: if is_running(root) {
            GardenerStatus::Running
        } else {
            GardenerStatus::Idle
        },
        last_run: last_run.filter(|_| days_since_last_run.is_some()),
        days_since_last_run,
        directories_handled,
        records: read_records(&dir),
    }
}

fn read_state_file(dir: &Path) -> (Option<String>, usize) {
    let Ok(text) = fs::read_to_string(dir.join("state.json")) else {
        return (None, 0);
    };
    let Ok(v) = serde_json::from_str::<serde_json::Value>(&text) else {
        return (None, 0);
    };
    let last = v["lastRun"].as_str().map(str::to_string);
    let n = v["hashes"].as_object().map_or(0, |m| m.len());
    (last, n)
}

/// Running when the newest gardener event is a start (or a restart after recovery).
fn is_running(root: &Path) -> bool {
    tail_events(&root.join(".dispatcher").join("events.jsonl"), EVENT_TAIL)
        .iter()
        .rev()
        .filter_map(|e| e["type"].as_str())
        .find(|t| t.starts_with("gardener_"))
        .is_some_and(|t| t == "gardener_started" || t == "gardener_recovered")
}

fn read_records(dir: &Path) -> Vec<GardenerRecord> {
    let Ok(entries) = fs::read_dir(dir) else {
        return Vec::new();
    };
    let mut files: Vec<_> = entries
        .filter_map(|e| e.ok())
        .map(|e| e.path())
        .filter(|p| p.extension().is_some_and(|x| x == "md"))
        .collect();
    files.sort();
    files
        .iter()
        .filter_map(|p| {
            let name = p.file_stem()?.to_string_lossy().to_string();
            let doc = parse_doc(&fs::read_to_string(p).ok()?).ok()?;
            let title = doc
                .body
                .lines()
                .find_map(|l| l.strip_prefix("# "))
                .map(|t| t.trim().to_string())
                .filter(|t| !t.is_empty())
                .unwrap_or_else(|| name.clone());
            let get = |k: &str| doc.frontmatter.get(k).cloned().unwrap_or_default();
            Some(GardenerRecord {
                name,
                title,
                status: get("status"),
                category: get("category"),
                pr: get("pr"),
            })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    // 2026-12-11T00:00:00Z
    const NOW: i64 = 1_796_947_200_000;

    fn factory() -> std::path::PathBuf {
        let p = std::env::temp_dir().join(format!(
            "gardener-{}-{:?}",
            std::process::id(),
            std::thread::current().id()
        ));
        let _ = fs::remove_dir_all(&p);
        fs::create_dir_all(p.join(".dispatcher/gardener")).unwrap();
        p
    }

    fn record(root: &Path, name: &str, status: &str, pr: &str) {
        let pr = if pr.is_empty() {
            String::new()
        } else {
            format!("pr: {pr}\n")
        };
        fs::write(
            root.join(format!(".dispatcher/gardener/{name}.md")),
            format!(
                "---\nstatus: {status}\ncategory: spelling\n{pr}---\n\n# Fix typos in {name}\n"
            ),
        )
        .unwrap();
    }

    #[test]
    fn missing_folder_is_idle_and_never_ran() {
        let v = read_gardener(Path::new("/no/such/folder"), NOW);
        assert_eq!(v.status, GardenerStatus::Idle);
        assert_eq!(v.days_since_last_run, None);
        assert_eq!(v.headline(), "Idle - never ran");
        assert_eq!(v.pr_line(), "No open pull request");
    }

    #[test]
    fn days_since_the_last_run() {
        let root = factory();
        let state = |d: &str| {
            fs::write(
                root.join(".dispatcher/gardener/state.json"),
                format!(r#"{{"config":"x","hashes":{{"a":"1","b":"2"}},"position":null,"lastRun":"{d}"}}"#),
            )
            .unwrap();
        };
        state("2026-12-08");
        let v = read_gardener(&root, NOW);
        assert_eq!(v.days_since_last_run, Some(3));
        assert_eq!(v.directories_handled, 2);
        assert_eq!(v.headline(), "Idle - last run 3 days ago");
        state("2026-12-11");
        assert_eq!(
            read_gardener(&root, NOW).headline(),
            "Idle - last run today"
        );
        state("2026-12-10");
        assert_eq!(
            read_gardener(&root, NOW).headline(),
            "Idle - last run 1 day ago"
        );
        state("2027-01-01");
        assert_eq!(read_gardener(&root, NOW).days_since_last_run, Some(0));
        state("garbage");
        assert_eq!(read_gardener(&root, NOW).days_since_last_run, None);
    }

    #[test]
    fn damaged_state_file_is_never_ran() {
        let root = factory();
        fs::write(root.join(".dispatcher/gardener/state.json"), "{nope").unwrap();
        assert_eq!(read_gardener(&root, NOW).last_run, None);
    }

    #[test]
    fn running_follows_the_newest_gardener_event() {
        let root = factory();
        let ev = root.join(".dispatcher/events.jsonl");
        let line = |t: &str| format!("{{\"type\":\"{t}\",\"task\":\"G00001-x\"}}\n");
        fs::write(
            &ev,
            format!("{}{}", line("gardener_started"), line("task_done")),
        )
        .unwrap();
        assert_eq!(read_gardener(&root, NOW).status, GardenerStatus::Running);
        assert!(read_gardener(&root, NOW).headline().starts_with("Running"));
        fs::write(
            &ev,
            format!("{}{}", line("gardener_started"), line("gardener_finished")),
        )
        .unwrap();
        assert_eq!(read_gardener(&root, NOW).status, GardenerStatus::Idle);
        fs::write(
            &ev,
            format!(
                "{}{}",
                line("gardener_finished"),
                line("gardener_recovered")
            ),
        )
        .unwrap();
        assert_eq!(read_gardener(&root, NOW).status, GardenerStatus::Running);
    }

    #[test]
    fn open_pull_request_is_the_newest_unfinished_record_with_a_pr() {
        let root = factory();
        record(&root, "G00001-a", "done", "https://github.com/o/r/pull/1");
        record(&root, "G00002-b", "review", "https://github.com/o/r/pull/2");
        record(&root, "G00003-c", "todo", "");
        let v = read_gardener(&root, NOW);
        assert_eq!(v.records.len(), 3);
        assert_eq!(v.records[0].category, "spelling");
        assert_eq!(v.open_pr().unwrap().name, "G00002-b");
        assert_eq!(
            v.pr_line(),
            "Fix typos in G00002-b - https://github.com/o/r/pull/2"
        );
    }

    #[test]
    fn no_open_pull_request_when_all_are_finished() {
        let root = factory();
        record(&root, "G00001-a", "done", "https://github.com/o/r/pull/1");
        record(
            &root,
            "G00002-b",
            "cancelled",
            "https://github.com/o/r/pull/2",
        );
        assert!(read_gardener(&root, NOW).open_pr().is_none());
    }

    #[test]
    fn reading_changes_nothing_and_the_module_has_no_writes() {
        let root = factory();
        record(&root, "G00001-a", "review", "https://github.com/o/r/pull/1");
        let file = root.join(".dispatcher/gardener/G00001-a.md");
        let before = fs::read(&file).unwrap();
        let _ = read_gardener(&root, NOW);
        assert_eq!(fs::read(&file).unwrap(), before);
        let code = include_str!("gardener.rs")
            .split("#[cfg(test)]")
            .next()
            .unwrap();
        for call in [
            "write",
            "remove_file",
            "remove_dir",
            "rename",
            "copy",
            "create",
            "OpenOptions",
            "set_permissions",
        ] {
            assert!(
                !code.contains(&format!("fs::{call}")) && !code.contains(&format!("File::{call}")),
                "no {call}"
            );
        }
        assert!(!code.contains("OpenOptions"));
    }
}
