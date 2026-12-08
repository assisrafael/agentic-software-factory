//! The dependency graph page: tasks as boxes coloured by status, dependency
//! arrows, pan and zoom buttons, a project focus, and a cycle warning. Where
//! things sit comes from the core's `GraphView`; this file only draws it.

use crate::theme::{self, Mode};
use crate::widgets::{empty, skeleton};
use factory_control_core::{GraphView, Link, Viewport};
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::*;

/// What the page has to show.
pub enum Data {
    Loading,
    /// The projects to focus on and the drawing for the current focus.
    Ready {
        projects: Vec<String>,
        view: Box<GraphView>,
    },
}

/// The size the drawing area is assumed to have when zooming around its centre.
const CENTER: (f64, f64) = (400.0, 250.0);

#[allow(clippy::too_many_arguments)]
pub fn render<V: 'static>(
    mode: Mode,
    data: &Data,
    focus: &Option<String>,
    viewport: Viewport,
    cx: &mut Context<V>,
    open: fn(&mut V, Link, &mut Context<V>),
    set_focus: fn(&mut V, Option<String>, &mut Context<V>),
    change_view: fn(&mut V, fn(&mut Viewport), &mut Context<V>),
) -> Div {
    let page = div()
        .flex_1()
        .p_6()
        .flex()
        .flex_col()
        .gap_4()
        .child(div().text_xl().child("Graph"));
    let (projects, view) = match data {
        Data::Loading => {
            return page.child(
                div()
                    .flex()
                    .flex_col()
                    .gap(px(theme::SPACE_LARGE))
                    .child(skeleton::render(mode, 1))
                    .child(skeleton::render(mode, 4))
                    .child(skeleton::render(mode, 4)),
            )
        }
        Data::Ready { projects, view } => (projects, view),
    };

    let mut choices: Vec<(String, Option<String>)> = vec![("All projects".into(), None)];
    for p in projects {
        choices.push((p.clone(), Some(p.clone())));
    }
    choices.push(("Ad hoc".into(), Some(String::new())));
    let focus_row = choices.into_iter().enumerate().map(|(i, (label, value))| {
        let button = Button::new(SharedString::from(format!("graph-focus-{i}"))).label(label);
        let button = if *focus == value {
            button.primary()
        } else {
            button.ghost()
        };
        button.on_click(cx.listener(move |this, _, _, cx| set_focus(this, value.clone(), cx)))
    });

    let control = |id: &'static str, label: &'static str, f: fn(&mut Viewport)| {
        Button::new(id)
            .label(label)
            .on_click(cx.listener(move |this, _, _, cx| change_view(this, f, cx)))
    };
    let controls = div()
        .flex()
        .gap_1()
        .child(control("graph-zoom-in", "Zoom in", |v| {
            v.zoom_in(CENTER.0, CENTER.1)
        }))
        .child(control("graph-zoom-out", "Zoom out", |v| {
            v.zoom_out(CENTER.0, CENTER.1)
        }))
        .child(control("graph-left", "Left", |v| v.pan_step(1.0, 0.0)))
        .child(control("graph-right", "Right", |v| v.pan_step(-1.0, 0.0)))
        .child(control("graph-up", "Up", |v| v.pan_step(0.0, 1.0)))
        .child(control("graph-down", "Down", |v| v.pan_step(0.0, -1.0)))
        .child(control("graph-reset", "Reset", |v| {
            *v = Viewport::default()
        }))
        .child(div().child(format!("{:.0}%", viewport.zoom * 100.0)));

    let mut page = page
        .child(div().flex().flex_wrap().gap_1().children(focus_row))
        .child(controls);
    if !view.cycle.is_empty() {
        page = page.child(div().child(format!(
            "Warning: dependency cycle among {}. Arrows between these tasks are not drawn.",
            view.cycle.join(", ")
        )));
    }
    if view.dangling > 0 {
        page = page.child(div().child(format!(
            "{} dependency(ies) name a task that does not exist and are not drawn.",
            view.dangling
        )));
    }
    if view.nodes.is_empty() {
        return page
            .child(legend(mode))
            .child(empty::render(
                mode,
                "◇",
                "No tasks to draw",
                "Tasks and their dependencies appear here.",
            ));
    }

    // Each arrow takes the color of the task it starts from (the dependency).
    let edge_colors: Vec<u32> = view
        .edges
        .iter()
        .map(|e| {
            let status = view
                .nodes
                .iter()
                .find(|n| n.name == e.from)
                .map_or("", |n| n.status.as_str());
            theme::status_color(status, mode)
        })
        .collect();
    // Arrows: one stroked polyline plus an arrow head per edge, painted under the boxes.
    let routes: Vec<(u32, Vec<(f32, f32)>)> = view
        .edges
        .iter()
        .zip(edge_colors)
        .map(|(e, color)| {
            let pts = e
                .points
                .iter()
                .map(|&(x, y)| {
                    let (sx, sy) = viewport.to_screen(x, y);
                    (sx as f32, sy as f32)
                })
                .collect();
            (color, pts)
        })
        .collect();
    let arrows = canvas(
        |_, _, _| {},
        move |bounds, _, window, _| {
            let at = |(x, y): (f32, f32)| point(bounds.origin.x + px(x), bounds.origin.y + px(y));
            for (color, pts) in &routes {
                if pts.len() < 2 {
                    continue;
                }
                let mut b = PathBuilder::stroke(px(1.5));
                b.move_to(at(pts[0]));
                for &p in &pts[1..] {
                    b.line_to(at(p));
                }
                // Head at the last point, pointing along the last segment.
                let (x2, y2) = pts[pts.len() - 1];
                let (x1, y1) = pts[pts.len() - 2];
                let (dx, dy) = (x2 - x1, y2 - y1);
                let len = (dx * dx + dy * dy).sqrt().max(0.001);
                let (ux, uy) = (dx / len, dy / len);
                let size = 8.0;
                for side in [1.0f32, -1.0] {
                    let hx = x2 - ux * size + side * -uy * size * 0.5;
                    let hy = y2 - uy * size + side * ux * size * 0.5;
                    b.move_to(at((x2, y2)));
                    b.line_to(at((hx, hy)));
                }
                if let Ok(path) = b.build() {
                    window.paint_path(path, rgb(*color));
                }
            }
        },
    )
    .size_full();

    let nodes = view.nodes.iter().map(|n| {
        let (x, y) = viewport.to_screen(n.x, n.y);
        let link = n.link.clone();
        div()
            .id(SharedString::from(format!("graph-node-{}", n.name)))
            .absolute()
            .left(px(x as f32))
            .top(px(y as f32))
            .w(px((n.width * viewport.zoom) as f32))
            .h(px((n.height * viewport.zoom) as f32))
            .overflow_hidden()
            .rounded_md()
            .bg(rgb(theme::status_color(&n.status, mode)))
            .text_color(rgb(node_text(mode)))
            .text_xs()
            .px_1()
            .cursor_pointer()
            .child(n.name.clone())
            .child(n.status.clone())
            .on_click(cx.listener(move |this, _, _, cx| open(this, link.clone(), cx)))
    });

    page.child(legend(mode)).child(
        div()
            .flex_1()
            .relative()
            .overflow_hidden()
            .child(arrows)
            .children(nodes),
    )
}

/// Text color on a node fill: statuses are dark in light mode and light in dark mode.
fn node_text(mode: Mode) -> u32 {
    match mode {
        Mode::Light => 0xffffff,
        Mode::Dark => 0x101418,
    }
}

/// The six statuses and the human marker, each with its color.
fn legend_entries(mode: Mode) -> Vec<(&'static str, u32)> {
    let mut v: Vec<_> = ["todo", "doing", "review", "blocked", "done", "cancelled"]
        .into_iter()
        .map(|s| (s, theme::status_color(s, mode)))
        .collect();
    v.push(("human", theme::human_marker_color(mode)));
    v
}

fn legend(mode: Mode) -> Div {
    let items = legend_entries(mode).into_iter().map(|(label, color)| {
        div()
            .flex()
            .items_center()
            .gap(px(theme::SPACE_SMALL))
            .child(div().w(px(12.0)).h(px(12.0)).rounded_sm().bg(rgb(color)))
            .child(div().text_size(px(theme::TEXT_SMALL)).child(label))
    });
    div()
        .id("graph-legend")
        .flex()
        .flex_wrap()
        .gap(px(theme::SPACE_LARGE))
        .children(items)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn legend_lists_six_statuses_and_human_matching_theme() {
        for mode in [Mode::Light, Mode::Dark] {
            let e = legend_entries(mode);
            assert_eq!(e.len(), 7);
            assert_eq!(e[1], ("doing", theme::status_color("doing", mode)));
            assert_eq!(e[6], ("human", theme::human_marker_color(mode)));
        }
    }
}
