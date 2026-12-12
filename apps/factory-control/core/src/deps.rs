//! Dependency navigation: what a task depends on and what depends on it, from
//! the dependency graph. A dependency that matches no task is reported as
//! missing, never dropped. Pure functions over the models.

use crate::models::{Graph, TaskSummary};

const TASK_PREFIX: &str = "task:";

/// One end of a dependency link.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DepLink {
    /// The task name (or the unresolved reference when `missing`).
    pub name: String,
    /// Title and status are known only for a task in the list.
    pub title: Option<String>,
    pub status: Option<String>,
    /// Project id of the linked task; `None` when it is missing.
    pub project: Option<String>,
    /// The dependency names no known task.
    pub missing: bool,
    /// The linked task belongs to a different project than the one asked about
    /// (an ad hoc task counts as a project of its own, the empty one).
    pub cross_project: bool,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Dependencies {
    /// What the task depends on.
    pub depends_on: Vec<DepLink>,
    /// What depends on the task.
    pub dependents: Vec<DepLink>,
}

fn task_name(node_id: &str) -> Option<&str> {
    node_id.strip_prefix(TASK_PREFIX)
}

fn link(name: &str, tasks: &[TaskSummary], own_project: &str, dangling: bool) -> DepLink {
    let found = tasks.iter().find(|t| t.name == name);
    match found {
        Some(t) if !dangling => DepLink {
            name: t.name.clone(),
            title: Some(t.title.clone()),
            status: Some(t.status.clone()),
            project: Some(t.project.clone()),
            missing: false,
            cross_project: t.project != own_project,
        },
        _ => DepLink {
            name: name.to_string(),
            title: None,
            status: None,
            project: None,
            missing: true,
            cross_project: false,
        },
    }
}

/// Lists both directions for `task` (a task name). `tasks` supplies titles,
/// statuses and projects; `graph` supplies the `depends_on` edges. Each list is
/// sorted by name without duplicates. A task absent from `tasks` yields empty
/// lists.
pub fn dependencies(task: &str, tasks: &[TaskSummary], graph: &Graph) -> Dependencies {
    let Some(own) = tasks.iter().find(|t| t.name == task) else {
        return Dependencies::default();
    };
    let mut out = Dependencies::default();
    for e in graph.edges.iter().filter(|e| e.kind == "depends_on") {
        let (Some(from), Some(to)) = (task_name(&e.from), task_name(&e.to)) else {
            continue;
        };
        if from == task {
            out.depends_on
                .push(link(to, tasks, &own.project, e.dangling));
        } else if to == task && !e.dangling {
            out.dependents.push(link(from, tasks, &own.project, false));
        }
    }
    for list in [&mut out.depends_on, &mut out.dependents] {
        list.sort_by(|a, b| a.name.cmp(&b.name));
        list.dedup_by(|a, b| a.name == b.name);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{GraphEdge, GraphNode};

    fn t(name: &str, project: &str, status: &str) -> TaskSummary {
        TaskSummary {
            name: name.into(),
            title: format!("title {name}"),
            project: project.into(),
            status: status.into(),
        }
    }

    fn edge(from: &str, to: &str, dangling: bool) -> GraphEdge {
        GraphEdge {
            from: format!("task:{from}"),
            to: format!("task:{to}"),
            kind: "depends_on".into(),
            dangling,
            computed: false,
        }
    }

    fn graph(edges: Vec<GraphEdge>) -> Graph {
        Graph {
            nodes: vec![GraphNode {
                id: "task:A-1".into(),
                kind: "task".into(),
                label: "A-1".into(),
            }],
            edges,
            computed_at: String::new(),
        }
    }

    fn sample() -> Vec<TaskSummary> {
        vec![
            t("A-1", "A", "done"),
            t("A-2", "A", "todo"),
            t("A-3", "A", "todo"),
            t("B-1", "B", "doing"),
        ]
    }

    #[test]
    fn lists_both_directions() {
        let g = graph(vec![edge("A-2", "A-1", false), edge("A-3", "A-2", false)]);
        let d = dependencies("A-2", &sample(), &g);
        assert_eq!(d.depends_on.len(), 1);
        assert_eq!(d.depends_on[0].name, "A-1");
        assert_eq!(d.depends_on[0].status.as_deref(), Some("done"));
        assert_eq!(d.depends_on[0].title.as_deref(), Some("title A-1"));
        assert_eq!(d.dependents.len(), 1);
        assert_eq!(d.dependents[0].name, "A-3");
        assert!(!d.dependents[0].cross_project);
    }

    #[test]
    fn a_missing_dependency_is_kept_and_marked() {
        let g = graph(vec![edge("A-2", "A-9", true), edge("A-2", "A-1", false)]);
        let d = dependencies("A-2", &sample(), &g);
        let names: Vec<_> = d
            .depends_on
            .iter()
            .map(|l| (l.name.as_str(), l.missing))
            .collect();
        assert_eq!(names, [("A-1", false), ("A-9", true)]);
        let missing = &d.depends_on[1];
        assert!(missing.title.is_none() && missing.project.is_none() && !missing.cross_project);
    }

    #[test]
    fn a_non_dangling_edge_to_an_unlisted_task_is_missing_too() {
        let g = graph(vec![edge("A-2", "Z-1", false)]);
        let d = dependencies("A-2", &sample(), &g);
        assert!(d.depends_on[0].missing);
    }

    #[test]
    fn cross_project_links_are_marked_in_both_directions() {
        let g = graph(vec![edge("A-2", "B-1", false), edge("B-1", "A-3", false)]);
        let d = dependencies("A-2", &sample(), &g);
        assert!(d.depends_on[0].cross_project);
        assert_eq!(d.depends_on[0].project.as_deref(), Some("B"));
        let b = dependencies("B-1", &sample(), &g);
        assert_eq!(b.depends_on[0].name, "A-3");
        assert!(b.depends_on[0].cross_project);
        assert_eq!(b.dependents[0].name, "A-2");
        assert!(b.dependents[0].cross_project);
    }

    #[test]
    fn dangling_edges_do_not_make_dependents_and_other_edges_are_ignored() {
        let mut other = edge("A-3", "A-2", false);
        other.kind = "blocked_by".into();
        let g = graph(vec![edge("A-3", "A-2", true), other]);
        assert!(dependencies("A-2", &sample(), &g).dependents.is_empty());
    }

    #[test]
    fn sorted_without_duplicates_and_unknown_task_is_empty() {
        let g = graph(vec![
            edge("A-3", "A-2", false),
            edge("A-1", "A-2", false),
            edge("A-1", "A-2", false),
        ]);
        let d = dependencies("A-2", &sample(), &g);
        let names: Vec<_> = d.dependents.iter().map(|l| l.name.as_str()).collect();
        assert_eq!(names, ["A-1", "A-3"]);
        assert_eq!(dependencies("nope", &sample(), &g), Dependencies::default());
    }
}
