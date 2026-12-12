//! Layered left-to-right layout of the dependency graph.
//!
//! A pure function: nodes and edges in, positions and routed edge points out.
//! An edge `(from, to)` means `to` depends on `from`, so it always points
//! forward (to a layer further right). Layers come from longest-path
//! layering; the order inside a layer from barycenter sweeps. Edges that span
//! several layers are routed through one waypoint per layer they cross.

use std::collections::HashMap;
use std::fmt;

/// Sizes and gaps, in the unit of the drawing surface.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct LayoutConfig {
    pub node_width: f64,
    pub node_height: f64,
    /// Horizontal gap between two layers.
    pub layer_gap: f64,
    /// Vertical gap between two nodes of one layer.
    pub node_gap: f64,
}

impl Default for LayoutConfig {
    fn default() -> Self {
        LayoutConfig {
            node_width: 160.0,
            node_height: 48.0,
            layer_gap: 64.0,
            node_gap: 24.0,
        }
    }
}

/// Where one node sits (top-left corner and size).
#[derive(Debug, Clone, PartialEq)]
pub struct NodePlacement {
    pub id: String,
    pub layer: usize,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

/// A routed edge: points from the right side of `from` to the left side of `to`.
#[derive(Debug, Clone, PartialEq)]
pub struct EdgeRoute {
    pub from: String,
    pub to: String,
    pub points: Vec<(f64, f64)>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Layout {
    pub nodes: Vec<NodePlacement>,
    pub edges: Vec<EdgeRoute>,
    pub width: f64,
    pub height: f64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum LayoutError {
    /// The ids of the nodes that sit on or behind a cycle.
    Cycle(Vec<String>),
    /// An edge names a node that is not in the node list.
    UnknownNode(String),
}

impl fmt::Display for LayoutError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            LayoutError::Cycle(ids) => write!(f, "dependency cycle among: {}", ids.join(", ")),
            LayoutError::UnknownNode(id) => write!(f, "edge names unknown node: {id}"),
        }
    }
}

impl std::error::Error for LayoutError {}

const SWEEPS: usize = 8;

/// Lays out `nodes` (unique ids; repeats are ignored) and `edges`
/// (`(dependency, dependent)` pairs; repeats are ignored).
pub fn layout(
    nodes: &[String],
    edges: &[(String, String)],
    config: &LayoutConfig,
) -> Result<Layout, LayoutError> {
    // Real nodes get indices 0..n in first-seen order.
    let mut index: HashMap<&str, usize> = HashMap::new();
    let mut ids: Vec<&str> = Vec::new();
    for id in nodes {
        if !index.contains_key(id.as_str()) {
            index.insert(id.as_str(), ids.len());
            ids.push(id.as_str());
        }
    }
    let n = ids.len();

    let mut edge_list: Vec<(usize, usize)> = Vec::new();
    let mut seen = std::collections::HashSet::new();
    for (a, b) in edges {
        let fa = *index
            .get(a.as_str())
            .ok_or_else(|| LayoutError::UnknownNode(a.clone()))?;
        let fb = *index
            .get(b.as_str())
            .ok_or_else(|| LayoutError::UnknownNode(b.clone()))?;
        if seen.insert((fa, fb)) {
            edge_list.push((fa, fb));
        }
    }

    // Longest-path layering over a topological order (Kahn); leftovers are a cycle.
    let mut indeg = vec![0usize; n];
    let mut succ: Vec<Vec<usize>> = vec![Vec::new(); n];
    for &(a, b) in &edge_list {
        indeg[b] += 1;
        succ[a].push(b);
    }
    let mut layer = vec![0usize; n];
    let mut queue: Vec<usize> = (0..n).filter(|&i| indeg[i] == 0).collect();
    let mut head = 0;
    while head < queue.len() {
        let u = queue[head];
        head += 1;
        for &v in &succ[u] {
            layer[v] = layer[v].max(layer[u] + 1);
            indeg[v] -= 1;
            if indeg[v] == 0 {
                queue.push(v);
            }
        }
    }
    if queue.len() < n {
        let cycle = (0..n)
            .filter(|&i| indeg[i] > 0)
            .map(|i| ids[i].to_string())
            .collect();
        return Err(LayoutError::Cycle(cycle));
    }

    // Build the layered graph with one dummy node per crossed layer.
    // Slots 0..n are real nodes; dummies are appended.
    let mut slot_layer = layer.clone();
    let mut preds: Vec<Vec<usize>> = vec![Vec::new(); n];
    let mut succs: Vec<Vec<usize>> = vec![Vec::new(); n];
    let mut chains: Vec<Vec<usize>> = Vec::with_capacity(edge_list.len()); // slots a..b
    for &(a, b) in &edge_list {
        let mut chain = vec![a];
        for l in layer[a] + 1..layer[b] {
            slot_layer.push(l);
            preds.push(Vec::new());
            succs.push(Vec::new());
            chain.push(slot_layer.len() - 1);
        }
        chain.push(b);
        for w in chain.windows(2) {
            succs[w[0]].push(w[1]);
            preds[w[1]].push(w[0]);
        }
        chains.push(chain);
    }

    let layer_count = slot_layer.iter().max().map_or(0, |m| m + 1);
    let mut layers: Vec<Vec<usize>> = vec![Vec::new(); layer_count];
    for (s, &l) in slot_layer.iter().enumerate() {
        layers[l].push(s);
    }
    let mut pos = vec![0f64; slot_layer.len()];
    for members in &layers {
        for (i, &s) in members.iter().enumerate() {
            pos[s] = i as f64;
        }
    }

    // Barycenter sweeps, alternating direction; stable sort keeps ties in place.
    for sweep in 0..SWEEPS {
        let down = sweep % 2 == 0;
        let order: Vec<usize> = if down {
            (1..layer_count).collect()
        } else {
            (0..layer_count.saturating_sub(1)).rev().collect()
        };
        for l in order {
            let neighbours = if down { &preds } else { &succs };
            let mut keyed: Vec<(f64, usize)> = layers[l]
                .iter()
                .map(|&s| {
                    let ns = &neighbours[s];
                    let key = if ns.is_empty() {
                        pos[s]
                    } else {
                        ns.iter().map(|&p| pos[p]).sum::<f64>() / ns.len() as f64
                    };
                    (key, s)
                })
                .collect();
            keyed.sort_by(|a, b| a.0.total_cmp(&b.0));
            for (i, &(_, s)) in keyed.iter().enumerate() {
                pos[s] = i as f64;
                layers[l][i] = s;
            }
        }
    }

    // Coordinates.
    let col = config.node_width + config.layer_gap;
    let row = config.node_height + config.node_gap;
    let x_of = |l: usize| l as f64 * col;
    let y_of = |s: usize| pos[s] * row;

    let mut placements: Vec<NodePlacement> = (0..n)
        .map(|i| NodePlacement {
            id: ids[i].to_string(),
            layer: layer[i],
            x: x_of(layer[i]),
            y: y_of(i),
            width: config.node_width,
            height: config.node_height,
        })
        .collect();
    placements.sort_by(|a, b| a.layer.cmp(&b.layer).then(a.y.total_cmp(&b.y)));

    let routes = edge_list
        .iter()
        .zip(&chains)
        .map(|(&(a, b), chain)| {
            let mut points = Vec::with_capacity(chain.len() + 1);
            points.push((
                x_of(layer[a]) + config.node_width,
                y_of(a) + config.node_height / 2.0,
            ));
            for &s in &chain[1..chain.len() - 1] {
                let cy = y_of(s) + config.node_height / 2.0;
                let l = slot_layer[s];
                points.push((x_of(l), cy));
                points.push((x_of(l) + config.node_width, cy));
            }
            points.push((x_of(layer[b]), y_of(b) + config.node_height / 2.0));
            EdgeRoute {
                from: ids[a].to_string(),
                to: ids[b].to_string(),
                points,
            }
        })
        .collect();

    let max_rows = layers.iter().map(Vec::len).max().unwrap_or(0);
    let width = if n == 0 {
        0.0
    } else {
        layer_count as f64 * col - config.layer_gap
    };
    let height = if n == 0 {
        0.0
    } else {
        max_rows as f64 * row - config.node_gap
    };
    Ok(Layout {
        nodes: placements,
        edges: routes,
        width,
        height,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ids(v: &[&str]) -> Vec<String> {
        v.iter().map(|s| s.to_string()).collect()
    }
    fn es(v: &[(&str, &str)]) -> Vec<(String, String)> {
        v.iter()
            .map(|(a, b)| (a.to_string(), b.to_string()))
            .collect()
    }
    fn get<'a>(l: &'a Layout, id: &str) -> &'a NodePlacement {
        l.nodes.iter().find(|n| n.id == id).unwrap()
    }

    fn assert_no_overlap(l: &Layout) {
        for (i, a) in l.nodes.iter().enumerate() {
            for b in &l.nodes[i + 1..] {
                let apart = a.x + a.width <= b.x
                    || b.x + b.width <= a.x
                    || a.y + a.height <= b.y
                    || b.y + b.height <= a.y;
                assert!(apart, "{} overlaps {}", a.id, b.id);
            }
        }
    }

    #[test]
    fn empty_graph() {
        let l = layout(&[], &[], &LayoutConfig::default()).unwrap();
        assert!(l.nodes.is_empty() && l.edges.is_empty());
    }

    #[test]
    fn chain_points_forward() {
        let l = layout(
            &ids(&["a", "b", "c"]),
            &es(&[("a", "b"), ("b", "c")]),
            &LayoutConfig::default(),
        )
        .unwrap();
        assert!(get(&l, "a").x < get(&l, "b").x && get(&l, "b").x < get(&l, "c").x);
        assert_eq!(get(&l, "c").layer, 2);
    }

    #[test]
    fn longest_path_layering_and_long_edge_routing() {
        // a -> b -> c and a -> c: c sits in layer 2, the a->c edge crosses layer 1.
        let l = layout(
            &ids(&["a", "b", "c"]),
            &es(&[("a", "b"), ("b", "c"), ("a", "c")]),
            &LayoutConfig::default(),
        )
        .unwrap();
        assert_eq!(get(&l, "c").layer, 2);
        let long = l
            .edges
            .iter()
            .find(|e| e.from == "a" && e.to == "c")
            .unwrap();
        assert_eq!(long.points.len(), 4);
        assert!(long.points.windows(2).all(|w| w[0].0 <= w[1].0));
        // the waypoint in layer 1 does not run through node b
        let b = get(&l, "b");
        let (wx, wy) = long.points[1];
        assert_eq!(wx, b.x);
        assert!(wy < b.y || wy > b.y + b.height);
        assert_no_overlap(&l);
    }

    #[test]
    fn several_roots_and_isolated_nodes() {
        let l = layout(
            &ids(&["r1", "r2", "x", "iso1", "iso2"]),
            &es(&[("r1", "x"), ("r2", "x")]),
            &LayoutConfig::default(),
        )
        .unwrap();
        assert_eq!(l.nodes.len(), 5);
        assert_eq!(get(&l, "iso1").layer, 0);
        assert_no_overlap(&l);
    }

    #[test]
    fn cycle_is_reported() {
        let err = layout(
            &ids(&["a", "b", "c"]),
            &es(&[("a", "b"), ("b", "a"), ("b", "c")]),
            &LayoutConfig::default(),
        )
        .unwrap_err();
        match err {
            LayoutError::Cycle(ids) => {
                assert!(ids.contains(&"a".to_string()) && ids.contains(&"b".to_string()))
            }
            e => panic!("{e}"),
        }
        assert!(matches!(
            layout(&ids(&["a"]), &es(&[("a", "a")]), &LayoutConfig::default()),
            Err(LayoutError::Cycle(_))
        ));
    }

    #[test]
    fn unknown_node_is_reported() {
        let err = layout(&ids(&["a"]), &es(&[("a", "z")]), &LayoutConfig::default()).unwrap_err();
        assert_eq!(err, LayoutError::UnknownNode("z".into()));
    }

    #[test]
    fn duplicates_are_ignored() {
        let l = layout(
            &ids(&["a", "b", "a"]),
            &es(&[("a", "b"), ("a", "b")]),
            &LayoutConfig::default(),
        )
        .unwrap();
        assert_eq!(l.nodes.len(), 2);
        assert_eq!(l.edges.len(), 1);
    }

    #[test]
    fn barycenter_untangles_a_crossing() {
        // a1->b1, a2->b2 given in crossing input order must not cross.
        let l = layout(
            &ids(&["a1", "a2", "b2", "b1"]),
            &es(&[("a1", "b1"), ("a2", "b2")]),
            &LayoutConfig::default(),
        )
        .unwrap();
        assert_eq!(
            get(&l, "a1").y < get(&l, "a2").y,
            get(&l, "b1").y < get(&l, "b2").y
        );
    }

    #[test]
    fn large_graph_is_fast_and_valid() {
        let n = 400;
        let nodes: Vec<String> = (0..n).map(|i| format!("n{i}")).collect();
        let mut edges = Vec::new();
        for i in 1..n {
            edges.push((format!("n{}", i / 2), format!("n{i}")));
            if i > 7 {
                edges.push((format!("n{}", i - 7), format!("n{i}")));
            }
        }
        let start = std::time::Instant::now();
        let l = layout(&nodes, &edges, &LayoutConfig::default()).unwrap();
        assert!(
            start.elapsed().as_millis() < 1000,
            "took {:?}",
            start.elapsed()
        );
        assert_no_overlap(&l);
        for (a, b) in &edges {
            assert!(get(&l, a).x < get(&l, b).x);
        }
        for e in &l.edges {
            assert!(e.points.windows(2).all(|w| w[0].0 <= w[1].0));
        }
    }
}
