//! The dependency graph page's view model: which tasks are drawn, where, in
//! which colour, and how the view is panned and zoomed. No UI types.

use crate::layout::{layout, LayoutConfig, LayoutError};
use crate::models::{Graph, TaskSummary};
use crate::Link;
use std::collections::HashSet;

/// One drawn task.
#[derive(Debug, Clone, PartialEq)]
pub struct GraphNodeView {
    pub name: String,
    pub title: String,
    pub status: String,
    /// Fill colour as 0xRRGGBB.
    pub color: u32,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    /// Where a click leads.
    pub link: Link,
}

/// One dependency arrow: points from the dependency to the dependent.
#[derive(Debug, Clone, PartialEq)]
pub struct GraphEdgeView {
    pub from: String,
    pub to: String,
    pub points: Vec<(f64, f64)>,
}

#[derive(Debug, Clone, PartialEq, Default)]
pub struct GraphView {
    pub nodes: Vec<GraphNodeView>,
    pub edges: Vec<GraphEdgeView>,
    pub width: f64,
    pub height: f64,
    /// Tasks on or behind a dependency cycle; empty when there is none.
    pub cycle: Vec<String>,
    /// Dependencies that name a task which does not exist (not drawn).
    pub dangling: usize,
}

/// Node colour by status (0xRRGGBB).
pub fn status_color(status: &str) -> u32 {
    match status {
        "todo" => 0x9aa0a6,
        "doing" => 0x1a73e8,
        "review" => 0x9334e6,
        "done" => 0x1e8e3e,
        "blocked" => 0xd93025,
        "cancelled" => 0x5f6368,
        _ => 0xb0b0b0,
    }
}

fn task_name(id: &str) -> Option<&str> {
    id.strip_prefix("task:")
}

/// Builds the view. `focus` limits it to one project: `Some(id)` for a
/// project, `Some("")` for ad hoc tasks, `None` for every task. Only
/// `depends_on` edges between two drawn tasks are drawn.
pub fn build(graph: &Graph, tasks: &[TaskSummary], focus: Option<&str>) -> GraphView {
    let mut shown: Vec<&TaskSummary> = tasks
        .iter()
        .filter(|t| focus.is_none_or(|f| t.project == f))
        .collect();
    shown.sort_by(|a, b| a.name.cmp(&b.name));
    shown.dedup_by(|a, b| a.name == b.name);
    let names: HashSet<&str> = shown.iter().map(|t| t.name.as_str()).collect();

    let mut dangling = 0;
    let mut edges: Vec<(String, String)> = Vec::new();
    for e in graph.edges.iter().filter(|e| e.kind == "depends_on") {
        if e.dangling {
            if task_name(&e.from).is_some_and(|n| names.contains(n)) {
                dangling += 1;
            }
            continue;
        }
        // `from` depends on `to`; the layout wants (dependency, dependent).
        if let (Some(dependent), Some(dependency)) = (task_name(&e.from), task_name(&e.to)) {
            if names.contains(dependent) && names.contains(dependency) {
                edges.push((dependency.to_string(), dependent.to_string()));
            }
        }
    }

    let ids: Vec<String> = shown.iter().map(|t| t.name.clone()).collect();
    let config = LayoutConfig::default();
    let mut cycle = Vec::new();
    let placed = match layout(&ids, &edges, &config) {
        Ok(l) => l,
        Err(LayoutError::Cycle(members)) => {
            // Draw the rest: drop the arrows among the cyclic tasks only.
            let bad: HashSet<&str> = members.iter().map(String::as_str).collect();
            edges.retain(|(a, b)| !(bad.contains(a.as_str()) && bad.contains(b.as_str())));
            cycle = members.clone();
            match layout(&ids, &edges, &config) {
                Ok(l) => l,
                Err(_) => {
                    return GraphView {
                        cycle,
                        dangling,
                        ..Default::default()
                    }
                }
            }
        }
        Err(LayoutError::UnknownNode(_)) => {
            return GraphView {
                dangling,
                ..Default::default()
            }
        }
    };

    let nodes = placed
        .nodes
        .iter()
        .filter_map(|p| {
            let t = shown.iter().find(|t| t.name == p.id)?;
            Some(GraphNodeView {
                name: t.name.clone(),
                title: t.title.clone(),
                status: t.status.clone(),
                color: status_color(&t.status),
                x: p.x,
                y: p.y,
                width: p.width,
                height: p.height,
                link: Link::Task(t.name.clone()),
            })
        })
        .collect();
    let edges = placed
        .edges
        .into_iter()
        .map(|r| GraphEdgeView {
            from: r.from,
            to: r.to,
            points: r.points,
        })
        .collect();
    GraphView {
        nodes,
        edges,
        width: placed.width,
        height: placed.height,
        cycle,
        dangling,
    }
}

/// The projects a person can focus on.
pub fn focus_choices(tasks: &[TaskSummary]) -> Vec<String> {
    crate::board::projects_of(tasks)
}

pub const MIN_ZOOM: f64 = 0.25;
pub const MAX_ZOOM: f64 = 3.0;
const ZOOM_STEP: f64 = 1.25;
const PAN_STEP: f64 = 80.0;

/// Pan and zoom of the drawing: screen = content * zoom + pan.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Viewport {
    pub zoom: f64,
    pub pan_x: f64,
    pub pan_y: f64,
}

impl Default for Viewport {
    fn default() -> Self {
        Viewport {
            zoom: 1.0,
            pan_x: 0.0,
            pan_y: 0.0,
        }
    }
}

impl Viewport {
    pub fn to_screen(&self, x: f64, y: f64) -> (f64, f64) {
        (x * self.zoom + self.pan_x, y * self.zoom + self.pan_y)
    }

    /// Zooms by `factor` keeping the screen point `(cx, cy)` fixed.
    pub fn zoom_at(&mut self, factor: f64, cx: f64, cy: f64) {
        let zoom = (self.zoom * factor).clamp(MIN_ZOOM, MAX_ZOOM);
        let k = zoom / self.zoom;
        self.pan_x = cx - (cx - self.pan_x) * k;
        self.pan_y = cy - (cy - self.pan_y) * k;
        self.zoom = zoom;
    }

    pub fn zoom_in(&mut self, cx: f64, cy: f64) {
        self.zoom_at(ZOOM_STEP, cx, cy);
    }

    pub fn zoom_out(&mut self, cx: f64, cy: f64) {
        self.zoom_at(1.0 / ZOOM_STEP, cx, cy);
    }

    /// Moves the drawing by `(dx, dy)` screen units.
    pub fn pan(&mut self, dx: f64, dy: f64) {
        self.pan_x += dx;
        self.pan_y += dy;
    }

    /// Pans one step in a direction (-1, 0 or 1 per axis); the drawing follows it.
    pub fn pan_step(&mut self, dx: f64, dy: f64) {
        self.pan(dx * PAN_STEP, dy * PAN_STEP);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{GraphEdge, GraphNode};

    fn task(name: &str, project: &str, status: &str) -> TaskSummary {
        TaskSummary {
            name: name.into(),
            title: format!("Title {name}"),
            project: project.into(),
            status: status.into(),
        }
    }

    fn dep(from: &str, to: &str) -> GraphEdge {
        GraphEdge {
            from: format!("task:{from}"),
            to: format!("task:{to}"),
            kind: "depends_on".into(),
            dangling: false,
            computed: false,
        }
    }

    fn graph(edges: Vec<GraphEdge>) -> Graph {
        Graph {
            nodes: vec![GraphNode {
                id: "project:P".into(),
                kind: "project".into(),
                label: "P".into(),
            }],
            edges,
            computed_at: String::new(),
        }
    }

    fn tasks() -> Vec<TaskSummary> {
        vec![
            task("A-1", "A", "done"),
            task("A-2", "A", "doing"),
            task("B-1", "B", "todo"),
        ]
    }

    #[test]
    fn dependency_sits_left_of_dependent() {
        let v = build(&graph(vec![dep("A-2", "A-1")]), &tasks(), None);
        let x = |n: &str| v.nodes.iter().find(|p| p.name == n).unwrap().x;
        assert!(x("A-1") < x("A-2"));
        assert_eq!(v.edges.len(), 1);
        assert_eq!(
            (v.edges[0].from.as_str(), v.edges[0].to.as_str()),
            ("A-1", "A-2")
        );
        assert!(v.cycle.is_empty());
    }

    #[test]
    fn nodes_do_not_overlap() {
        let g = graph(vec![dep("A-2", "A-1"), dep("B-1", "A-1")]);
        let v = build(&g, &tasks(), None);
        for (i, a) in v.nodes.iter().enumerate() {
            for b in &v.nodes[i + 1..] {
                let apart = a.x + a.width <= b.x
                    || b.x + b.width <= a.x
                    || a.y + a.height <= b.y
                    || b.y + b.height <= a.y;
                assert!(apart, "{} overlaps {}", a.name, b.name);
            }
        }
    }

    #[test]
    fn colour_follows_status_and_click_opens_the_task() {
        let v = build(&graph(vec![]), &tasks(), None);
        let n = v.nodes.iter().find(|n| n.name == "A-2").unwrap();
        assert_eq!(n.color, status_color("doing"));
        assert_ne!(status_color("done"), status_color("blocked"));
        assert_eq!(n.link, Link::Task("A-2".into()));
    }

    #[test]
    fn focus_keeps_one_project_and_ad_hoc_is_empty_id() {
        let mut t = tasks();
        t.push(task("adhoc", "", "todo"));
        let g = graph(vec![dep("A-2", "A-1"), dep("B-1", "A-1")]);
        let v = build(&g, &t, Some("A"));
        assert_eq!(v.nodes.len(), 2);
        assert_eq!(v.edges.len(), 1);
        let v = build(&g, &t, Some(""));
        assert_eq!(v.nodes.len(), 1);
        assert_eq!(v.nodes[0].name, "adhoc");
    }

    #[test]
    fn cycle_is_reported_and_the_rest_still_drawn() {
        let g = graph(vec![dep("A-1", "A-2"), dep("A-2", "A-1")]);
        let v = build(&g, &tasks(), None);
        assert_eq!(v.cycle, vec!["A-1".to_string(), "A-2".to_string()]);
        assert_eq!(v.nodes.len(), 3);
        assert!(v.edges.is_empty());
    }

    #[test]
    fn dangling_dependency_is_counted_not_drawn() {
        let mut e = dep("A-2", "A-9");
        e.dangling = true;
        let v = build(&graph(vec![e]), &tasks(), None);
        assert_eq!(v.dangling, 1);
        assert!(v.edges.is_empty());
    }

    #[test]
    fn zoom_is_clamped_and_keeps_the_anchor() {
        let mut vp = Viewport::default();
        vp.zoom_in(100.0, 50.0);
        let (sx, sy) = vp.to_screen(100.0 / 1.0, 50.0);
        // The content point that was under the anchor stays there.
        let (ax, ay) = (100.0, 50.0);
        let content = ((ax - vp.pan_x) / vp.zoom, (ay - vp.pan_y) / vp.zoom);
        assert!((content.0 - 100.0).abs() < 1e-9 && (content.1 - 50.0).abs() < 1e-9);
        let _ = (sx, sy);
        for _ in 0..50 {
            vp.zoom_in(0.0, 0.0);
        }
        assert_eq!(vp.zoom, MAX_ZOOM);
        for _ in 0..100 {
            vp.zoom_out(0.0, 0.0);
        }
        assert_eq!(vp.zoom, MIN_ZOOM);
    }

    #[test]
    fn pan_moves_the_drawing() {
        let mut vp = Viewport::default();
        vp.pan_step(1.0, 0.0);
        assert_eq!(vp.to_screen(0.0, 0.0), (80.0, 0.0));
    }
}
