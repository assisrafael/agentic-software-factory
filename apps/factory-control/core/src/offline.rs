//! Opening a factory folder without the server: the check that a folder
//! looks like a factory, the one snapshot the pages read (task files, state
//! files), and the banner shown while control is not connected.

use crate::dashboard::{DashboardView, Link};
use crate::detail::DetailView;
use crate::folder::{read_folder, FolderData};
use crate::graph_view::{self, GraphView};
use crate::models::{Dashboard, Graph, TaskSummary};
use crate::pairing::PairingProblem;
use crate::state::{read_state_at, DispatcherFiles, DEFAULT_TAIL};
use std::path::Path;

/// Checks that `root` looks like a factory folder: `config.yml` and a
/// `projects/` or `tasks/` folder. The error is meant for the person.
pub fn validate_folder(root: &Path) -> Result<(), String> {
    if !root.is_dir() {
        return Err(format!("{} is not a folder.", root.display()));
    }
    let has_config = root.join("config.yml").is_file();
    let has_work = root.join("projects").is_dir() || root.join("tasks").is_dir();
    match (has_config, has_work) {
        (true, true) => Ok(()),
        (false, true) => Err(format!(
            "{} is not a factory folder: config.yml is missing.",
            root.display()
        )),
        (true, false) => Err(format!(
            "{} is not a factory folder: it has no projects/ or tasks/ folder.",
            root.display()
        )),
        (false, false) => Err(format!(
            "{} is not a factory folder: it has neither config.yml nor a projects/ or tasks/ folder.",
            root.display()
        )),
    }
}

/// The text of the banner shown while control is not connected. It always
/// carries the `pair` hint.
pub fn control_banner(problem: &PairingProblem) -> String {
    let text = problem.to_string();
    if problem.not_ready() || matches!(problem, PairingProblem::UnsupportedVersion { .. }) {
        format!("Control is not connected: {text}")
    } else {
        format!(
            "Control is not connected: {text} Start the container on the Control page, or run `pair` for the factory."
        )
    }
}

/// Everything the pages show, read from the folder's files.
#[derive(Debug, Clone)]
pub struct Snapshot {
    pub folder: FolderData,
    pub state: DispatcherFiles,
}

impl Snapshot {
    /// Reads the folder and its dispatcher state files as of `now_ms`.
    pub fn read_at(root: &Path, now_ms: i64) -> Self {
        let folder = read_folder(root);
        let state = read_state_at(root, &folder, now_ms, DEFAULT_TAIL);
        Snapshot { folder, state }
    }

    pub fn read(root: &Path) -> Self {
        Self::read_at(root, crate::pairing::now_ms())
    }

    pub fn dashboard(&self) -> &Dashboard {
        &self.state.dashboard
    }

    pub fn dashboard_view(&self) -> DashboardView {
        DashboardView::from_dashboard(&self.state.dashboard)
    }

    pub fn tasks(&self) -> &[TaskSummary] {
        &self.folder.tasks
    }

    pub fn graph(&self) -> &Graph {
        &self.state.graph
    }

    pub fn graph_view(&self, focus: Option<&str>) -> GraphView {
        graph_view::build(&self.state.graph, &self.folder.tasks, focus)
    }

    /// The page of a task or project; an error text when it is not in the folder.
    pub fn detail(&self, link: &Link) -> Result<DetailView, String> {
        let (key, what) = match link {
            Link::Task(n) => (n, "task"),
            Link::Project(p) => (p, "project"),
        };
        let detail = self
            .folder
            .details
            .get(key)
            .ok_or_else(|| format!("The {what} {key} is not in this folder."))?;
        Ok(DetailView::build(
            detail,
            &self.folder.tasks,
            &self.state.graph,
        ))
    }

    /// The dispatcher log lines read from the file, oldest first.
    pub fn log_lines(&self) -> &[String] {
        &self.state.log_lines
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn tmp(tag: &str) -> std::path::PathBuf {
        let d = std::env::temp_dir().join(format!("fc-offline-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn folder_needs_config_and_work_folder() {
        let d = tmp("validate");
        assert!(validate_folder(&d).unwrap_err().contains("neither"));
        fs::write(d.join("config.yml"), "").unwrap();
        assert!(validate_folder(&d).unwrap_err().contains("no projects/"));
        fs::create_dir(d.join("tasks")).unwrap();
        assert_eq!(validate_folder(&d), Ok(()));
        fs::remove_file(d.join("config.yml")).unwrap();
        assert!(validate_folder(&d).unwrap_err().contains("config.yml"));
        assert!(validate_folder(&d.join("nope")).is_err());
        fs::remove_dir_all(d).unwrap();
    }

    #[test]
    fn banner_always_has_the_pair_hint() {
        for p in [
            PairingProblem::Missing,
            PairingProblem::Expired,
            PairingProblem::Unreachable("connection refused".into()),
            PairingProblem::Other("boom".into()),
        ] {
            let b = control_banner(&p);
            assert!(b.starts_with("Control is not connected: "), "{b}");
            assert!(b.contains("`pair`"), "{b}");
        }
    }

    #[test]
    fn tasks_and_detail_open_without_pairing_file_or_server() {
        let d = tmp("snapshot");
        fs::write(d.join("config.yml"), "").unwrap();
        let tasks = d.join("projects").join("demo").join("tasks");
        fs::create_dir_all(&tasks).unwrap();
        fs::write(
            tasks.join("DEMO-1-first.md"),
            "---\nstatus: todo\ndepends_on: []\n---\n\n# First\n\n## Goal\nDo it.\n",
        )
        .unwrap();
        let snap = Snapshot::read_at(&d, 1_000);
        assert_eq!(snap.tasks().len(), 1);
        let name = snap.tasks()[0].name.clone();
        let view = snap.detail(&Link::Task(name)).unwrap();
        assert_eq!(view.title, "First");
        assert!(snap.detail(&Link::Task("missing".into())).is_err());
        let _ = snap.dashboard_view();
        let _ = snap.graph_view(None);
        fs::remove_dir_all(d).unwrap();
    }
}
