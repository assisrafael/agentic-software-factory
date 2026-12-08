//! State and view model of the task and project page: the navigation history
//! (open a link, go back) and the facts shown above the formatted content.
//! No UI code, so it is tested here.

use crate::connection::Page;
use crate::dashboard::{money, Link};
use crate::deps::{dependencies, DepLink};
use crate::markdown::{parse_sections, Document};
use crate::models::{Detail, DetailKind, Graph, TaskSummary};

/// Where "back" leads.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Back {
    /// The previously opened task or project.
    Link(Link),
    /// The page the person came from.
    Page(Page),
}

/// The history of opened tasks and projects, and the page they came from.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Navigator {
    origin: Page,
    stack: Vec<Link>,
}

impl Default for Navigator {
    fn default() -> Self {
        Self {
            origin: Page::Dashboard,
            stack: Vec::new(),
        }
    }
}

impl Navigator {
    /// Opens `link` from a list on `from`: the history restarts there.
    pub fn open_from(&mut self, from: Page, link: Link) {
        self.origin = from;
        self.stack = vec![link];
    }

    /// Follows a link on the detail page: it is added to the history.
    pub fn follow(&mut self, link: Link) {
        if self.current() != Some(&link) {
            self.stack.push(link);
        }
    }

    pub fn current(&self) -> Option<&Link> {
        self.stack.last()
    }

    /// What back would open.
    pub fn back_target(&self) -> Back {
        match self.stack.len() {
            0 | 1 => Back::Page(self.origin),
            n => Back::Link(self.stack[n - 2].clone()),
        }
    }

    /// Goes back one step and says where to.
    pub fn back(&mut self) -> Back {
        let target = self.back_target();
        self.stack.pop();
        target
    }
}

/// One dependency line of the page.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DepLine {
    pub label: String,
    /// The task's status, shown as a tag; empty when unknown.
    pub status: String,
    /// `None` when the dependency is missing: shown, not a link.
    pub link: Option<Link>,
}

fn dep_line(d: &DepLink) -> DepLine {
    if d.missing {
        return DepLine {
            label: format!("{} (missing)", d.name),
            status: String::new(),
            link: None,
        };
    }
    let status = d.status.clone().unwrap_or_default();
    let title = d.title.clone().unwrap_or_default();
    let cross = if d.cross_project {
        format!(
            " [{}]",
            d.project
                .as_deref()
                .filter(|p| !p.is_empty())
                .unwrap_or("ad hoc")
        )
    } else {
        String::new()
    };
    DepLine {
        label: format!("{} - {title}{cross}", d.name),
        status,
        link: Some(Link::Task(d.name.clone())),
    }
}

/// Everything the page shows for one task or project.
#[derive(Debug, Clone, PartialEq)]
pub struct DetailView {
    pub title: String,
    pub name: String,
    pub is_project: bool,
    pub status: String,
    pub pr: Option<String>,
    pub cost: Option<String>,
    pub review: Option<String>,
    /// The body, split into the sections the page shows as panels.
    pub document: Document,
    /// The project id of a task; empty for an ad hoc task or a project.
    pub project: String,
    /// True for a task assigned to a person.
    pub human: bool,
    pub repo: Option<String>,
    pub depends_on: Vec<DepLine>,
    pub dependents: Vec<DepLine>,
    /// A project's tasks (empty for a task).
    pub tasks: Vec<DepLine>,
}

fn review_line(detail: &Detail) -> Option<String> {
    let review = detail.facts.as_ref()?.review.as_ref()?;
    let verdict = review.get("verdict").and_then(|v| v.as_str());
    let must_fix = review.get("mustFix").and_then(|v| v.as_f64());
    let nits = review.get("nits").and_then(|v| v.as_f64());
    let mut parts = Vec::new();
    if let Some(v) = verdict.filter(|v| !v.is_empty()) {
        parts.push(v.to_string());
    }
    if let Some(n) = must_fix {
        parts.push(format!("{n} must-fix"));
    }
    if let Some(n) = nits {
        parts.push(format!("{n} nits"));
    }
    (!parts.is_empty()).then(|| parts.join(", "))
}

impl DetailView {
    /// Builds the view from the fetched detail, the task list and the graph.
    pub fn build(detail: &Detail, tasks: &[TaskSummary], graph: &Graph) -> Self {
        let is_project = detail.kind == DetailKind::Project;
        let fm = |k: &str| {
            detail
                .frontmatter
                .get(k)
                .map(|v| v.trim().to_string())
                .filter(|v| !v.is_empty())
        };
        let (depends_on, dependents, project_tasks) = if is_project {
            let mut own: Vec<&TaskSummary> =
                tasks.iter().filter(|t| t.project == detail.name).collect();
            own.sort_by(|a, b| a.name.cmp(&b.name));
            let lines = own
                .into_iter()
                .map(|t| DepLine {
                    label: format!("{} - {}", t.name, t.title),
                    status: t.status.clone(),
                    link: Some(Link::Task(t.name.clone())),
                })
                .collect();
            (Vec::new(), Vec::new(), lines)
        } else {
            let d = dependencies(&detail.name, tasks, graph);
            (
                d.depends_on.iter().map(dep_line).collect(),
                d.dependents.iter().map(dep_line).collect(),
                Vec::new(),
            )
        };
        Self {
            title: detail.title.clone(),
            name: detail.name.clone(),
            is_project,
            status: fm("status").unwrap_or_default(),
            pr: fm("pr"),
            cost: detail.facts.as_ref().and_then(|f| f.cost).map(money),
            review: review_line(detail),
            document: parse_sections(&detail.body, &detail.title),
            project: if is_project {
                String::new()
            } else {
                detail.project.clone()
            },
            human: fm("assignee").as_deref() == Some("human"),
            repo: fm("repo"),
            depends_on,
            dependents,
            tasks: project_tasks,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::markdown::Block;
    use crate::models::{GraphEdge, GraphNode};
    use serde_json::json;

    fn task(name: &str, project: &str) -> TaskSummary {
        TaskSummary {
            name: name.into(),
            title: format!("title {name}"),
            project: project.into(),
            status: "todo".into(),
        }
    }

    fn detail(kind: &str, name: &str, body: &str) -> Detail {
        serde_json::from_value(json!({
            "kind": kind, "name": name, "title": "T", "project": "A",
            "frontmatter": {"status": "doing", "pr": "https://x/pull/1"},
            "body": body, "updated": 0,
            "facts": {"reason": "", "detail": "", "rounds": {"rework": 0, "ci": 0, "conflict": 0},
                "retries": 0, "tokens": 0, "cost": 1.5, "lastRun": "", "runs": [],
                "review": {"verdict": "approved", "mustFix": 0, "nits": 2}}
        }))
        .unwrap()
    }

    fn graph(edges: &[(&str, &str, bool)]) -> Graph {
        Graph {
            nodes: vec![GraphNode {
                id: "task:A-1".into(),
                kind: "task".into(),
                label: "A-1".into(),
            }],
            edges: edges
                .iter()
                .map(|(f, t, d)| GraphEdge {
                    from: format!("task:{f}"),
                    to: format!("task:{t}"),
                    kind: "depends_on".into(),
                    dangling: *d,
                    computed: false,
                })
                .collect(),
            computed_at: String::new(),
        }
    }

    #[test]
    fn following_links_and_going_back_walks_the_history_then_the_page() {
        let mut n = Navigator::default();
        n.open_from(Page::Board, Link::Task("A-1".into()));
        n.follow(Link::Task("A-2".into()));
        n.follow(Link::Task("A-3".into()));
        assert_eq!(n.back(), Back::Link(Link::Task("A-2".into())));
        assert_eq!(n.current(), Some(&Link::Task("A-2".into())));
        assert_eq!(n.back(), Back::Link(Link::Task("A-1".into())));
        assert_eq!(n.back(), Back::Page(Page::Board));
    }

    #[test]
    fn following_the_current_link_again_adds_nothing() {
        let mut n = Navigator::default();
        n.open_from(Page::Dashboard, Link::Task("A-1".into()));
        n.follow(Link::Task("A-1".into()));
        assert_eq!(n.back_target(), Back::Page(Page::Dashboard));
    }

    #[test]
    fn opening_from_a_list_restarts_the_history() {
        let mut n = Navigator::default();
        n.open_from(Page::Board, Link::Task("A-1".into()));
        n.follow(Link::Task("A-2".into()));
        n.open_from(Page::Dashboard, Link::Project("A".into()));
        assert_eq!(n.back_target(), Back::Page(Page::Dashboard));
    }

    #[test]
    fn task_view_has_facts_blocks_and_dependency_links() {
        let tasks = [task("A-1", "A"), task("A-2", "A"), task("B-1", "B")];
        let g = graph(&[
            ("A-2", "A-1", false),
            ("A-2", "A-9", true),
            ("B-1", "A-2", false),
        ]);
        let body = "# Title\n\n- one\n\n```\ncode\n```\n\n| a | b |\n|---|---|\n| 1 | 2 |\n";
        let v = DetailView::build(&detail("task", "A-2", body), &tasks, &g);
        assert_eq!(v.status, "doing");
        assert_eq!(v.pr.as_deref(), Some("https://x/pull/1"));
        assert_eq!(v.cost.as_deref(), Some(money(1.5).as_str()));
        assert_eq!(v.review.as_deref(), Some("approved, 0 must-fix, 2 nits"));
        let blocks = &v.document.intro;
        assert!(blocks.iter().any(|b| matches!(b, Block::Heading { .. })));
        assert!(blocks.iter().any(|b| matches!(b, Block::List { .. })));
        assert!(v.project == "A" && !v.human);
        assert!(blocks
            .iter()
            .any(|b| matches!(b, Block::CodeBlock { .. })));
        assert!(blocks.iter().any(|b| matches!(b, Block::Table { .. })));
        assert_eq!(v.depends_on.len(), 2);
        assert_eq!(v.depends_on[0].link, Some(Link::Task("A-1".into())));
        assert_eq!(v.depends_on[1].label, "A-9 (missing)");
        assert_eq!(v.depends_on[1].link, None);
        assert_eq!(v.dependents.len(), 1);
        assert!(v.dependents[0].label.ends_with("[B]"));
    }

    #[test]
    fn project_view_lists_its_tasks() {
        let tasks = [task("A-2", "A"), task("A-1", "A"), task("B-1", "B")];
        let v = DetailView::build(&detail("project", "A", "text"), &tasks, &graph(&[]));
        assert!(v.is_project);
        let names: Vec<_> = v.tasks.iter().map(|l| l.link.clone().unwrap()).collect();
        assert_eq!(names, [Link::Task("A-1".into()), Link::Task("A-2".into())]);
        assert!(v.depends_on.is_empty());
    }
}
