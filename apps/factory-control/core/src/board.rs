//! Kanban grouping: columns by status in a fixed order, filters by project
//! and text, and ordering inside a column. Pure functions over `TaskSummary`.

use crate::models::{Dashboard, TaskSummary};
use std::collections::HashMap;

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

/// How many project chips the board filter shows before the rest go into More.
pub const CHIP_LIMIT: usize = 6;

/// Splits the projects into the chips shown and those held by the More menu.
/// Projects are ranked by task count (most first, then by id); the empty id
/// stands for ad hoc tasks. The first `limit` are shown, and the selected
/// project is always shown, even when it ranks lower (it takes the end of
/// the shown list and leaves the menu).
pub fn split_chips(
    tasks: &[TaskSummary],
    selected: Option<&str>,
    limit: usize,
) -> (Vec<String>, Vec<String>) {
    let mut counts: HashMap<&str, usize> = HashMap::new();
    for t in tasks {
        *counts.entry(t.project.as_str()).or_insert(0) += 1;
    }
    let mut ranked: Vec<(&str, usize)> = counts.into_iter().collect();
    ranked.sort_by(|a, b| b.1.cmp(&a.1).then(a.0.cmp(b.0)));
    let mut shown: Vec<String> = Vec::new();
    let mut more: Vec<String> = Vec::new();
    for (i, (id, _)) in ranked.iter().enumerate() {
        if i < limit {
            shown.push((*id).to_string());
        } else {
            more.push((*id).to_string());
        }
    }
    if let Some(sel) = selected {
        if !shown.iter().any(|s| s == sel) {
            more.retain(|m| m != sel);
            shown.push(sel.to_string());
        }
    }
    (shown, more)
}

/// Statuses whose column is long and shows only its latest cards at first.
pub const LIMITED_STATUSES: [&str; 2] = ["done", "cancelled"];

/// How many cards a limited column shows until it is expanded.
pub const COLUMN_LIMIT: usize = 20;

/// True when the column of `status` is limited.
pub fn is_limited(status: &str) -> bool {
    LIMITED_STATUSES.contains(&status)
}

/// The cards a column shows. Unless `show_all`, only the `limit` latest ones
/// (highest task numbers, by name) are kept, newest first. The second value
/// tells whether a Show all / Show fewer control is needed (more than `limit`).
pub fn limit_cards<T: Clone>(
    cards: &[T],
    name_of: impl Fn(&T) -> &str,
    limit: usize,
    show_all: bool,
) -> (Vec<T>, bool) {
    let needs_control = cards.len() > limit;
    if show_all || !needs_control {
        return (cards.to_vec(), needs_control);
    }
    let mut sorted: Vec<&T> = cards.iter().collect();
    sorted.sort_by(|a, b| name_of(b).cmp(name_of(a)));
    (sorted.into_iter().take(limit).cloned().collect(), true)
}

/// Longest title, in characters, a card shows before it is cut.
pub const CARD_TITLE_MAX: usize = 48;

/// Shortens `title` to at most `max` characters; a longer one is cut and ends
/// with an ellipsis. Counts characters, never cuts inside one.
pub fn short_title(title: &str, max: usize) -> String {
    let title = title.trim();
    if title.chars().count() <= max {
        return title.to_string();
    }
    if max == 0 {
        return String::new();
    }
    let mut out: String = title.chars().take(max - 1).collect();
    out.push('\u{2026}');
    out
}

/// The short ID of a task name: the part before the slug. `APP-0028-fix-x`
/// gives `APP-0028`; an ad hoc `T00015-fix-x` gives `T00015`; a name with no
/// slug is returned whole.
pub fn short_id(name: &str) -> String {
    let mut parts = name.split('-');
    let first = parts.next().unwrap_or("");
    match parts.next() {
        Some(n) if !n.is_empty() && n.chars().all(|c| c.is_ascii_digit()) => {
            format!("{first}-{n}")
        }
        _ => first.to_string(),
    }
}

/// How many tasks a dashboard row still waits on: its `unmet` field lists the
/// dependencies that are not done, separated by commas.
pub fn waiting_on(unmet: &str) -> usize {
    unmet.split(',').filter(|d| !d.trim().is_empty()).count()
}

/// A card on the board: a task plus what the dashboard knows about it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Card {
    pub name: String,
    pub title: String,
    /// Project id; empty for an ad hoc task.
    pub project: String,
    /// Phase of the work (for example `building`); empty when unknown.
    pub phase: String,
    /// A person has to act: a human task, a merge only a person can do, or
    /// an item on the attention list.
    pub needs_person: bool,
    /// The title cut to `CARD_TITLE_MAX` characters.
    pub short_title: String,
    /// Number of dependencies not done yet.
    pub waiting_on: usize,
    /// The task is assigned to a human.
    pub for_human: bool,
}

/// A column of cards.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CardColumn {
    pub status: String,
    pub cards: Vec<Card>,
}

/// Everything the board page shows: the tasks and the dashboard facts.
#[derive(Debug, Clone, PartialEq)]
pub struct BoardData {
    pub tasks: Vec<TaskSummary>,
    pub dashboard: Dashboard,
}

/// Builds the columns of cards for the filter and order. A task the dashboard
/// does not list has an empty phase and does not need a person.
pub fn cards(data: &BoardData, filter: &Filter, order: Order) -> Vec<CardColumn> {
    let rows: HashMap<&str, _> = data
        .dashboard
        .rows
        .iter()
        .map(|r| (r.name.as_str(), r))
        .collect();
    let attention: Vec<&str> = data
        .dashboard
        .attention_items
        .iter()
        .filter(|a| a.kind == "task")
        .map(|a| a.target.as_str())
        .collect();
    group(&data.tasks, filter, order)
        .into_iter()
        .map(|c| CardColumn {
            status: c.status,
            cards: c
                .tasks
                .into_iter()
                .map(|t| {
                    let row = rows.get(t.name.as_str());
                    let open = !matches!(t.status.as_str(), "done" | "cancelled");
                    let needs_person = attention.contains(&t.name.as_str())
                        || row.is_some_and(|r| {
                            open && (r.assignee == "human" || !r.human_merge.is_empty())
                        });
                    Card {
                        short_title: short_title(&t.title, CARD_TITLE_MAX),
                        waiting_on: row.map_or(0, |r| waiting_on(&r.unmet)),
                        for_human: row.is_some_and(|r| r.assignee == "human"),
                        phase: row.map(|r| r.phase.clone()).unwrap_or_default(),
                        needs_person,
                        name: t.name,
                        title: t.title,
                        project: t.project,
                    }
                })
                .collect(),
        })
        .collect()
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

    fn board_data() -> BoardData {
        let row = |name: &str, phase: &str, assignee: &str, merge: &str| {
            serde_json::json!({"name": name, "project": "A", "status": "todo", "phase": phase,
                "stage": "", "assignee": assignee, "rank": 0, "conflict": "", "humanMerge": merge,
                "verdict": "", "merge": "", "overlap": "", "unmet": "", "last": "",
                "blockedReason": "", "info": "", "stats": "", "workSeconds": 0,
                "review": {"mustFix": 0, "nits": 0, "rounds": []}, "records": []})
        };
        let dash = serde_json::json!({
            "at": 0, "usageLimits": [], "usageHold": "", "box": null, "running": true,
            "paused": false, "heartbeatAge": 0, "maxAgents": "1", "builders": 0, "reviewers": 0,
            "agents": {"builders": 0, "reviewers": 0, "scouts": 0, "resolvers": 0, "total": 0},
            "counts": {"total": 0, "todo": 0, "doing": 0, "review": 0, "blocked": 0, "done": 0, "cancelled": 0},
            "projects": [], "rows": [row("A-0001", "building", "agent", ""),
                row("A-0003", "waiting", "human", ""), row("adhoc-1", "merged", "human", "")],
            "heldPrs": [], "attention": [],
            "attentionItems": [{"text": "x", "action": "", "kind": "task", "target": "B-0002", "pr": ""}],
            "notes": [], "logTail": [], "totals": ""
        });
        BoardData {
            tasks: sample(),
            dashboard: serde_json::from_value(dash).expect("dashboard"),
        }
    }

    #[test]
    fn cards_carry_phase_and_whether_a_person_must_act() {
        let cols = cards(&board_data(), &Filter::default(), Order::Name);
        let todo = &cols[0].cards;
        assert_eq!(todo[0].name, "A-0001");
        assert_eq!(todo[0].phase, "building");
        assert!(!todo[0].needs_person);
        assert!(todo[1].needs_person); // human task
        assert!(cols[1].cards[0].needs_person); // on the attention list
        assert_eq!(cols[1].cards[0].phase, "");
        assert!(!cols[4].cards[0].needs_person); // done: nothing left to do
        assert_eq!(cols.iter().map(|c| c.cards.len()).sum::<usize>(), 5);
    }

    #[test]
    fn short_id_is_the_part_before_the_slug() {
        assert_eq!(short_id("APP-0028-fix-the-thing"), "APP-0028");
        assert_eq!(short_id("UIX-0023"), "UIX-0023");
        assert_eq!(short_id("T00015-ad-hoc-thing"), "T00015");
        assert_eq!(short_id("T00015"), "T00015");
        assert_eq!(short_id(""), "");
    }

    #[test]
    fn short_title_keeps_a_short_title() {
        assert_eq!(short_title("Fix typo", 10), "Fix typo");
        assert_eq!(short_title("exactly10!", 10), "exactly10!");
    }

    #[test]
    fn short_title_cuts_a_long_title_with_an_ellipsis() {
        assert_eq!(
            short_title("A very long title indeed", 10),
            "A very lo\u{2026}"
        );
        assert_eq!(short_title("abc", 0), "");
    }

    #[test]
    fn short_title_never_cuts_inside_a_character() {
        let cut = short_title(
            "r\u{e9}sum\u{e9} \u{65e5}\u{672c}\u{8a9e} \u{1f600}\u{1f600}\u{1f600}",
            6,
        );
        assert_eq!(cut, "r\u{e9}sum\u{2026}");
        assert_eq!(cut.chars().count(), 6);
    }

    #[test]
    fn counts_unfinished_dependencies() {
        assert_eq!(waiting_on(""), 0);
        assert_eq!(waiting_on("A-0001"), 1);
        assert_eq!(waiting_on("A-0001,A-0002, B-0003"), 3);
    }

    #[test]
    fn cards_show_short_title_waiting_count_and_human_flag() {
        let mut data = board_data();
        data.dashboard.rows[0].unmet = "A-0009,A-0010".into();
        data.tasks[2].title = "x".repeat(60);
        let cols = cards(&data, &Filter::default(), Order::Name);
        let todo = &cols[0].cards;
        assert_eq!(todo[0].waiting_on, 2);
        assert!(!todo[0].for_human);
        assert_eq!(todo[0].short_title.chars().count(), CARD_TITLE_MAX);
        assert!(todo[0].short_title.ends_with('\u{2026}'));
        assert_eq!(todo[1].waiting_on, 0); // all its dependencies are done
        assert!(todo[1].for_human);
        assert_eq!(cols[1].cards[0].waiting_on, 0); // not on the dashboard
    }

    #[test]
    fn cards_follow_the_filter() {
        let f = Filter {
            project: Some("A".into()),
            text: "login".into(),
        };
        let cols = cards(&board_data(), &f, Order::Name);
        assert_eq!(cols.iter().map(|c| c.cards.len()).sum::<usize>(), 1);
        assert_eq!(cols[0].cards[0].name, "A-0001");
    }

    #[test]
    fn limit_keeps_the_20_latest_of_45_and_show_all_returns_45() {
        let cards: Vec<String> = (1..=45).map(|i| format!("X-{i:04}")).collect();
        let (shown, control) = limit_cards(&cards, |c| c.as_str(), COLUMN_LIMIT, false);
        assert!(control);
        assert_eq!(shown.len(), 20);
        assert_eq!(shown[0], "X-0045");
        assert_eq!(shown[19], "X-0026");
        let (all, control) = limit_cards(&cards, |c| c.as_str(), COLUMN_LIMIT, true);
        assert!(control);
        assert_eq!(all.len(), 45);
    }

    #[test]
    fn twenty_or_fewer_has_no_control() {
        let cards: Vec<String> = (1..=20).map(|i| format!("X-{i:04}")).collect();
        let (shown, control) = limit_cards(&cards, |c| c.as_str(), COLUMN_LIMIT, false);
        assert!(!control);
        assert_eq!(shown.len(), 20);
    }

    fn chip_tasks() -> Vec<TaskSummary> {
        let mut v = Vec::new();
        for (p, n) in [
            ("P1", 5),
            ("P2", 4),
            ("P3", 3),
            ("P4", 2),
            ("P5", 1),
            ("", 2),
        ] {
            for i in 0..n {
                v.push(t(&format!("{p}-{i}"), "x", p, "todo"));
            }
        }
        v
    }

    #[test]
    fn chips_are_ranked_by_task_count_and_split_at_the_limit() {
        let (shown, more) = split_chips(&chip_tasks(), None, 3);
        assert_eq!(shown, ["P1", "P2", "P3"]);
        assert_eq!(more, ["", "P4", "P5"]);
        let (shown, more) = split_chips(&chip_tasks(), None, 10);
        assert_eq!(shown.len(), 6);
        assert!(more.is_empty());
    }

    #[test]
    fn the_selected_project_is_always_shown() {
        let (shown, more) = split_chips(&chip_tasks(), Some("P5"), 3);
        assert_eq!(shown, ["P1", "P2", "P3", "P5"]);
        assert_eq!(more, ["", "P4"]);
        let (shown, _) = split_chips(&chip_tasks(), Some("P2"), 3);
        assert_eq!(shown, ["P1", "P2", "P3"]);
        let (shown, more) = split_chips(&chip_tasks(), Some("GONE"), 3);
        assert_eq!(shown.last().unwrap(), "GONE");
        assert_eq!(more.len(), 3);
    }

    #[test]
    fn only_done_and_cancelled_are_limited() {
        assert!(is_limited("done") && is_limited("cancelled"));
        assert!(!is_limited("todo") && !is_limited("blocked"));
    }
}
