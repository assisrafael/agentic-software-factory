//! Logic of the add-task form, the task actions and the confirmation
//! dialog. No UI code, so it is tested here.

use crate::models::{NewTask, TaskAction};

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

/// The state of an open confirmation: dismissing it changes nothing.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Pending {
    pub confirmation: Confirmation,
    pub action: TaskAction,
    pub task: String,
}

impl Pending {
    pub fn task_action(action: TaskAction, name: &str) -> Self {
        Self {
            confirmation: confirm_task_action(action, name),
            action,
            task: name.to_string(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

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
}
