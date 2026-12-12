//! Logic of the add-task form, the task actions and the confirmation
//! dialog. No UI code, so it is tested here.

use crate::models::{NewProject, NewTask, ProjectAction, TaskAction};

/// The fields of the add-task form, as typed.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct TaskForm {
    pub title: String,
    /// Project id; empty for an ad hoc task.
    pub project: String,
    pub goal: String,
    pub details: String,
    pub acceptance: String,
}

fn opt(s: &str) -> Option<String> {
    let s = s.trim();
    (!s.is_empty()).then(|| s.to_string())
}

impl TaskForm {
    /// Checks the form and builds the request. The engine still has the last
    /// word: its refusal is shown as it comes.
    pub fn build(&self) -> Result<NewTask, String> {
        let title = self.title.trim();
        if title.is_empty() {
            return Err("Give the task a title.".to_string());
        }
        if title.contains('\n') {
            return Err("The title must be one line.".to_string());
        }
        Ok(NewTask {
            title: title.to_string(),
            goal: opt(&self.goal),
            details: opt(&self.details),
            acceptance: opt(&self.acceptance),
            project: opt(&self.project),
            ..NewTask::default()
        })
    }
}

/// Which actions a task page offers for a task in `status`. The engine
/// refuses an action that is not valid; this only hides the obvious ones.
pub fn actions_for(status: &str) -> Vec<TaskAction> {
    match status.trim() {
        "blocked" => vec![TaskAction::Retry, TaskAction::Cancel, TaskAction::Done],
        "todo" | "doing" | "review" => vec![TaskAction::Cancel, TaskAction::Done],
        _ => Vec::new(),
    }
}

/// Why `action` cannot be taken on a task in `status`; `None` when it can.
pub fn task_action_block(status: &str, action: TaskAction) -> Option<String> {
    if actions_for(status).contains(&action) {
        return None;
    }
    let status = status.trim();
    Some(format!(
        "Not available: the task is {}.",
        if status.is_empty() {
            "in an unknown state"
        } else {
            status
        }
    ))
}

pub fn action_label(action: TaskAction) -> &'static str {
    match action {
        TaskAction::Retry => "Retry",
        TaskAction::Cancel => "Cancel task",
        TaskAction::Done => "Mark done",
    }
}

/// What the confirmation dialog shows.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Confirmation {
    pub title: String,
    /// Names the task and says what will happen.
    pub message: String,
    pub confirm_label: String,
    /// True when the action cannot be taken back.
    pub destructive: bool,
}

/// The confirmation for `action` on the task `name`.
pub fn confirm_task_action(action: TaskAction, name: &str) -> Confirmation {
    let (title, what, destructive) = match action {
        TaskAction::Retry => (
            "Retry task",
            format!("Task {name} goes back to todo and a builder starts it again."),
            false,
        ),
        TaskAction::Cancel => (
            "Cancel task",
            format!("Task {name} is cancelled and will not run. This cannot be undone."),
            true,
        ),
        TaskAction::Done => (
            "Mark task done",
            format!("Task {name} is closed as done without further work."),
            true,
        ),
    };
    Confirmation {
        title: title.to_string(),
        message: what,
        confirm_label: action_label(action).to_string(),
        destructive,
    }
}

/// What a pending confirmation will do once accepted.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PendingAction {
    Task(TaskAction),
    Project(ProjectAction),
}

/// The state of an open confirmation: dismissing it changes nothing.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Pending {
    pub confirmation: Confirmation,
    pub action: PendingAction,
    /// The task name or the project id.
    pub target: String,
}

impl Pending {
    pub fn task_action(action: TaskAction, name: &str) -> Self {
        Self {
            confirmation: confirm_task_action(action, name),
            action: PendingAction::Task(action),
            target: name.to_string(),
        }
    }

    pub fn project_action(action: ProjectAction, id: &str) -> Self {
        Self {
            confirmation: confirm_project_action(action, id),
            action: PendingAction::Project(action),
            target: id.to_string(),
        }
    }
}

/// The fields of the new-project form, as typed.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct ProjectForm {
    pub name: String,
    pub id: String,
    pub priority: String,
    pub goal: String,
}

impl ProjectForm {
    /// Checks the form and builds the request. The engine still has the last
    /// word: its refusal is shown as it comes.
    pub fn build(&self) -> Result<NewProject, String> {
        let name = self.name.trim();
        if name.is_empty() {
            return Err("Give the project a name.".to_string());
        }
        if name.contains('\n') {
            return Err("The name must be one line.".to_string());
        }
        let id = self.id.trim();
        if id.is_empty() {
            return Err("Give the project an ID.".to_string());
        }
        if id.chars().any(char::is_whitespace) {
            return Err("The ID cannot contain spaces.".to_string());
        }
        Ok(NewProject {
            name: name.to_string(),
            id: id.to_string(),
            priority: opt(&self.priority),
            goal: opt(&self.goal),
        })
    }
}

/// Which actions a project page offers for a project in `status`. The engine
/// refuses an action that is not valid; this only hides the obvious ones.
pub fn project_actions_for(status: &str) -> Vec<ProjectAction> {
    match status.trim() {
        "draft" => vec![ProjectAction::Approve, ProjectAction::Cancel],
        "planning" => vec![ProjectAction::Cancel],
        "active" => vec![
            ProjectAction::Pause,
            ProjectAction::Done,
            ProjectAction::Cancel,
        ],
        "paused" => vec![
            ProjectAction::Resume,
            ProjectAction::Done,
            ProjectAction::Cancel,
        ],
        _ => Vec::new(),
    }
}

pub fn project_action_label(action: ProjectAction) -> &'static str {
    match action {
        ProjectAction::Approve => "Approve",
        ProjectAction::Pause => "Pause",
        ProjectAction::Resume => "Resume",
        ProjectAction::Cancel => "Cancel project",
        ProjectAction::Done => "Mark done",
    }
}

/// The confirmation for `action` on the project `id`. Cancel and done are
/// destructive; the others are asked too, so one dialog serves all actions.
pub fn confirm_project_action(action: ProjectAction, id: &str) -> Confirmation {
    let (title, what, destructive) = match action {
        ProjectAction::Approve => (
            "Approve project",
            format!("Project {id} is approved and the planner starts writing its tasks."),
            false,
        ),
        ProjectAction::Pause => (
            "Pause project",
            format!("Project {id} is paused: no new work starts until it is resumed."),
            false,
        ),
        ProjectAction::Resume => (
            "Resume project",
            format!("Project {id} is resumed and its tasks start again."),
            false,
        ),
        ProjectAction::Cancel => (
            "Cancel project",
            format!("Project {id} is cancelled and will not run. This cannot be undone."),
            true,
        ),
        ProjectAction::Done => (
            "Mark project done",
            format!("Project {id} is closed as done. This cannot be undone."),
            true,
        ),
    };
    Confirmation {
        title: title.to_string(),
        message: what,
        confirm_label: project_action_label(action).to_string(),
        destructive,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn task_actions_say_why_they_are_blocked() {
        assert_eq!(task_action_block("todo", TaskAction::Cancel), None);
        assert!(task_action_block("done", TaskAction::Cancel)
            .unwrap()
            .contains("done"));
        assert!(task_action_block("done", TaskAction::Done).is_some());
    }

    #[test]
    fn empty_title_is_refused() {
        let f = TaskForm {
            title: "  ".into(),
            ..Default::default()
        };
        assert!(f.build().is_err());
    }

    #[test]
    fn multi_line_title_is_refused() {
        let f = TaskForm {
            title: "a\nb".into(),
            ..Default::default()
        };
        assert!(f.build().is_err());
    }

    #[test]
    fn valid_form_builds_a_request_with_only_filled_fields() {
        let f = TaskForm {
            title: " Add thing ".into(),
            project: "APP".into(),
            goal: "why".into(),
            details: " ".into(),
            acceptance: String::new(),
        };
        let t = f.build().unwrap();
        assert_eq!(t.title, "Add thing");
        assert_eq!(t.project.as_deref(), Some("APP"));
        assert_eq!(t.goal.as_deref(), Some("why"));
        assert_eq!(t.details, None);
        assert_eq!(t.acceptance, None);
    }

    #[test]
    fn actions_follow_the_status() {
        assert!(actions_for("blocked").contains(&TaskAction::Retry));
        assert!(!actions_for("todo").contains(&TaskAction::Retry));
        assert!(actions_for("done").is_empty());
        assert!(actions_for("cancelled").is_empty());
    }

    #[test]
    fn confirmation_names_the_task_and_what_happens() {
        let c = confirm_task_action(TaskAction::Cancel, "APP-1-x");
        assert!(c.message.contains("APP-1-x"));
        assert!(c.message.contains("cancelled"));
        assert!(c.destructive);
        assert!(!confirm_task_action(TaskAction::Retry, "t").destructive);
    }

    #[test]
    fn project_form_needs_name_and_id() {
        let f = ProjectForm::default();
        assert!(f.build().is_err());
        let f = ProjectForm {
            name: "Thing".into(),
            ..Default::default()
        };
        assert!(f.build().is_err());
        let f = ProjectForm {
            name: "Thing".into(),
            id: "a b".into(),
            ..Default::default()
        };
        assert!(f.build().is_err());
    }

    #[test]
    fn project_form_builds_with_optional_fields() {
        let f = ProjectForm {
            name: " Thing ".into(),
            id: "THG".into(),
            priority: " ".into(),
            goal: "why".into(),
        };
        let p = f.build().unwrap();
        assert_eq!(p.name, "Thing");
        assert_eq!(p.id, "THG");
        assert_eq!(p.priority, None);
        assert_eq!(p.goal.as_deref(), Some("why"));
    }

    #[test]
    fn project_actions_follow_the_status() {
        assert!(project_actions_for("draft").contains(&ProjectAction::Approve));
        assert!(!project_actions_for("active").contains(&ProjectAction::Approve));
        assert!(project_actions_for("paused").contains(&ProjectAction::Resume));
        assert!(project_actions_for("done").is_empty());
        assert!(project_actions_for("cancelled").is_empty());
    }

    #[test]
    fn cancel_and_done_of_a_project_are_destructive() {
        assert!(confirm_project_action(ProjectAction::Cancel, "P").destructive);
        assert!(confirm_project_action(ProjectAction::Done, "P").destructive);
        assert!(!confirm_project_action(ProjectAction::Approve, "P").destructive);
        assert!(confirm_project_action(ProjectAction::Cancel, "P-1")
            .message
            .contains("P-1"));
    }
}
