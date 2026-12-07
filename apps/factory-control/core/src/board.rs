//! Kanban grouping: columns by status in a fixed order, filters by project
//! and text, and ordering inside a column. Pure functions over `TaskSummary`.

use crate::models::TaskSummary;

/// Statuses in the order the board shows its columns. A task with any other
/// status goes to a trailing `other` column so it is never dropped.
pub const COLUMN_ORDER: [&str; 6] = ["todo", "doing", "review", "blocked", "done", "cancelled"];

/// Name of the trailing column for statuses not in `COLUMN_ORDER`.
pub const OTHER_COLUMN: &str = "other";

/// How tasks are ordered inside a column.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Order {
    /// By task name (the ids are numbered, so this is creation order).
    #[default]
    Name,
    /// By project id, then by task name; ad hoc tasks (no project) last.
    Project,
    /// By title, ignoring case, then by name.
    Title,
}

/// Which tasks the board shows.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Filter {
    /// Only tasks of this project id; `None` = all. `Some("")` = ad hoc tasks only.
    pub project: Option<String>,
    /// Case-insensitive text that must appear in the name or title; blank = all.
    pub text: String,
}

impl Filter {
    pub fn matches(&self, task: &TaskSummary) -> bool {
        if let Some(project) = &self.project {
            if task.project != *project {
                return false;
            }
        }
        let needle = self.text.trim().to_lowercase();
        needle.is_empty()
            || task.name.to_lowercase().contains(&needle)
            || task.title.to_lowercase().contains(&needle)
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct Column {
    pub status: String,
    pub tasks: Vec<TaskSummary>,
}

/// Groups the matching tasks into columns. Every known status gets a column,
/// empty or not; the `other` column appears only when needed.
pub fn group(tasks: &[TaskSummary], filter: &Filter, order: Order) -> Vec<Column> {
    let mut columns: Vec<Column> = COLUMN_ORDER
        .iter()
        .map(|s| Column {
            status: (*s).to_string(),
            tasks: Vec::new(),
        })
        .collect();
    let mut other = Column {
        status: OTHER_COLUMN.to_string(),
        tasks: Vec::new(),
    };
    for task in tasks.iter().filter(|t| filter.matches(t)) {
        match columns.iter_mut().find(|c| c.status == task.status) {
            Some(c) => c.tasks.push(task.clone()),
            None => other.tasks.push(task.clone()),
        }
    }
    if !other.tasks.is_empty() {
        columns.push(other);
    }
    for c in &mut columns {
        sort_tasks(&mut c.tasks, order);
    }
    columns
}

/// Orders tasks in place.
pub fn sort_tasks(tasks: &mut [TaskSummary], order: Order) {
    match order {
        Order::Name => tasks.sort_by(|a, b| a.name.cmp(&b.name)),
        Order::Project => tasks.sort_by(|a, b| {
            (a.project.is_empty(), &a.project, &a.name).cmp(&(
                b.project.is_empty(),
                &b.project,
                &b.name,
            ))
        }),
        Order::Title => tasks.sort_by(|a, b| {
            (a.title.to_lowercase(), &a.name).cmp(&(b.title.to_lowercase(), &b.name))
        }),
    }
}

/// Distinct project ids present in the tasks, sorted, without the empty one.
pub fn projects_of(tasks: &[TaskSummary]) -> Vec<String> {
    let mut ids: Vec<String> = tasks
        .iter()
        .filter(|t| !t.project.is_empty())
        .map(|t| t.project.clone())
        .collect();
    ids.sort();
    ids.dedup();
    ids
}

#[cfg(test)]
mod tests {
    use super::*;

    fn t(name: &str, title: &str, project: &str, status: &str) -> TaskSummary {
        TaskSummary {
            name: name.into(),
            title: title.into(),
            project: project.into(),
            status: status.into(),
        }
    }

    fn sample() -> Vec<TaskSummary> {
        vec![
            t("B-0002", "Beta page", "B", "doing"),
            t("A-0003", "alpha api", "A", "todo"),
            t("A-0001", "Alpha Login", "A", "todo"),
            t("adhoc-1", "Fix typo", "", "done"),
            t("A-0002", "Zeta", "A", "weird"),
        ]
    }

    fn names(c: &Column) -> Vec<&str> {
        c.tasks.iter().map(|t| t.name.as_str()).collect()
    }

    #[test]
    fn columns_come_in_fixed_order_even_when_empty() {
        let cols = group(&[], &Filter::default(), Order::Name);
        let statuses: Vec<_> = cols.iter().map(|c| c.status.as_str()).collect();
        assert_eq!(statuses, COLUMN_ORDER);
        assert!(cols.iter().all(|c| c.tasks.is_empty()));
    }

    #[test]
    fn groups_by_status_and_keeps_unknown_in_other() {
        let cols = group(&sample(), &Filter::default(), Order::Name);
        assert_eq!(names(&cols[0]), ["A-0001", "A-0003"]);
        assert_eq!(names(&cols[1]), ["B-0002"]);
        assert_eq!(names(&cols[4]), ["adhoc-1"]);
        assert_eq!(cols.last().unwrap().status, OTHER_COLUMN);
        assert_eq!(names(cols.last().unwrap()), ["A-0002"]);
        assert_eq!(cols.iter().map(|c| c.tasks.len()).sum::<usize>(), 5);
    }

    #[test]
    fn filters_by_project_including_ad_hoc() {
        let f = Filter {
            project: Some("A".into()),
            text: String::new(),
        };
        let cols = group(&sample(), &f, Order::Name);
        assert_eq!(cols.iter().map(|c| c.tasks.len()).sum::<usize>(), 3);
        let f = Filter {
            project: Some(String::new()),
            text: String::new(),
        };
        let cols = group(&sample(), &f, Order::Name);
        assert_eq!(names(&cols[4]), ["adhoc-1"]);
        assert_eq!(cols.iter().map(|c| c.tasks.len()).sum::<usize>(), 1);
    }

    #[test]
    fn filters_by_text_in_name_or_title_ignoring_case() {
        let f = Filter {
            project: None,
            text: "  ALPHA ".into(),
        };
        let cols = group(&sample(), &f, Order::Name);
        assert_eq!(names(&cols[0]), ["A-0001", "A-0003"]);
        let f = Filter {
            project: None,
            text: "b-0002".into(),
        };
        assert_eq!(names(&group(&sample(), &f, Order::Name)[1]), ["B-0002"]);
    }

    #[test]
    fn project_and_text_filters_combine() {
        let f = Filter {
            project: Some("B".into()),
            text: "alpha".into(),
        };
        let cols = group(&sample(), &f, Order::Name);
        assert!(cols.iter().all(|c| c.tasks.is_empty()));
    }

    #[test]
    fn orders_by_name_project_or_title() {
        let tasks = vec![
            t("A-0002", "b", "A", "todo"),
            t("adhoc", "c", "", "todo"),
            t("B-0001", "A", "B", "todo"),
            t("A-0001", "d", "A", "todo"),
        ];
        let f = Filter::default();
        assert_eq!(
            names(&group(&tasks, &f, Order::Name)[0]),
            ["A-0001", "A-0002", "B-0001", "adhoc"]
        );
        assert_eq!(
            names(&group(&tasks, &f, Order::Project)[0]),
            ["A-0001", "A-0002", "B-0001", "adhoc"]
        );
        assert_eq!(
            names(&group(&tasks, &f, Order::Title)[0]),
            ["B-0001", "A-0002", "adhoc", "A-0001"]
        );
    }

    #[test]
    fn project_order_puts_ad_hoc_last() {
        let tasks = vec![t("0-adhoc", "x", "", "todo"), t("Z-1", "y", "Z", "todo")];
        assert_eq!(
            names(&group(&tasks, &Filter::default(), Order::Project)[0]),
            ["Z-1", "0-adhoc"]
        );
    }

    #[test]
    fn lists_distinct_projects() {
        assert_eq!(projects_of(&sample()), ["A", "B"]);
    }
}
