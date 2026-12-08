//! The dashboard page: counts, running agents, attention, held pull requests,
//! spend and the weekly trend. All numbers come from `DashboardView`.

use crate::theme::{self, Mode};
use crate::widgets::{empty, panel, skeleton, tag::status_tag};
use factory_control_core::{money, DashboardView, Link};
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::*;

/// What the page has to show.
pub enum Data {
    Loading,
    Ready(DashboardView),
}

/// A column of rows for the body of a panel.
fn rows() -> Div {
    div().flex().flex_col().gap_1()
}

fn empty_line(text: &str) -> Div {
    div().child(text.to_string())
}

/// One stat tile: a big number in the status color over a label.
fn tile(label: &str, value: String, color: u32) -> Div {
    div()
        .flex()
        .flex_col()
        .gap(px(theme::SPACE_SMALL))
        .p(px(theme::SPACE_LARGE))
        .min_w(px(110.0))
        .border_1()
        .border_color(rgb(color))
        .child(
            div()
                .text_size(px(theme::TEXT_PAGE_TITLE))
                .font_weight(FontWeight::BOLD)
                .text_color(rgb(color))
                .child(value),
        )
        .child(
            div()
                .text_size(px(theme::TEXT_SMALL))
                .child(label.to_string()),
        )
}

fn tile_row() -> Div {
    div()
        .flex()
        .flex_row()
        .flex_wrap()
        .gap(px(theme::SPACE_MEDIUM))
}

/// A row that opens its task or project when clicked.
fn link_row<V: 'static>(
    id: String,
    label: String,
    link: Option<Link>,
    cx: &mut Context<V>,
    open: fn(&mut V, Link, &mut Context<V>),
) -> AnyElement {
    match link {
        Some(link) => Button::new(SharedString::from(id))
            .ghost()
            .label(label)
            .on_click(cx.listener(move |this, _, _, cx| open(this, link.clone(), cx)))
            .into_any_element(),
        None => div().child(label).into_any_element(),
    }
}

pub fn render<V: 'static>(
    mode: Mode,
    data: &Data,
    cx: &mut Context<V>,
    open: fn(&mut V, Link, &mut Context<V>),
) -> Div {
    let page = div()
        .flex_1()
        .p_6()
        .flex()
        .flex_col()
        .gap_4()
        .child(div().text_xl().child("Dashboard"));
    let view = match data {
        Data::Loading => {
            let mut tiles = tile_row();
            for _ in 0..7 {
                tiles = tiles.child(
                    div()
                        .p(px(theme::SPACE_LARGE))
                        .w(px(110.0))
                        .child(skeleton::render(mode, 2)),
                );
            }
            return page.child(tiles).child(panel::render(
                mode,
                "Workers",
                None,
                skeleton::render(mode, 3),
            ));
        }
        Data::Ready(v) => v,
    };
    if view.empty {
        return page.child(div().child("The factory is empty: no projects or tasks yet."));
    }
    let mut tiles = tile_row().child(tile(
        "dispatcher",
        view.dispatcher.clone(),
        theme::status_color("", mode),
    ));
    for c in &view.counts {
        tiles = tiles.child(tile(
            c.status,
            c.count.to_string(),
            theme::status_color(c.status, mode),
        ));
    }
    let mut running = rows();
    if view.running.is_empty() {
        running = running.child(empty::render(mode, "▭", "No workers running", ""));
    }
    for (i, r) in view.running.iter().enumerate() {
        running = running.child(
            div()
                .flex()
                .flex_row()
                .items_center()
                .gap(px(theme::SPACE_MEDIUM))
                .child(link_row(
                    format!("run-{i}"),
                    format!("{} ({})", r.task, r.project),
                    Some(r.link.clone()),
                    cx,
                    open,
                ))
                .child(div().child(r.stage.clone()))
                .child(status_tag("doing", false, mode)),
        );
    }
    let mut attention = rows();
    if view.attention.is_empty() {
        attention = attention.child(empty_line("Nothing needs attention."));
    }
    for (i, a) in view.attention.iter().enumerate() {
        let label = if a.action.is_empty() {
            a.text.clone()
        } else {
            format!("{} [{}]", a.text, a.action)
        };
        attention = attention.child(link_row(
            format!("att-{i}"),
            label,
            a.link.clone(),
            cx,
            open,
        ));
    }
    let mut held = rows();
    if view.held_prs.is_empty() {
        held = held.child(empty_line("No pull request is held."));
    }
    for (i, h) in view.held_prs.iter().enumerate() {
        held = held.child(link_row(
            format!("held-{i}"),
            format!("{} {} ci: {} - {}", h.task, h.pr, h.ci, h.why),
            Some(h.link.clone()),
            cx,
            open,
        ));
    }
    let mut spend = rows().child(div().child(format!("Total {}", money(view.spend_total))));
    for (i, s) in view.spend.iter().enumerate() {
        let limit = s
            .max_usd
            .map(|m| format!(" of {}", money(m)))
            .unwrap_or_default();
        spend = spend.child(link_row(
            format!("spend-{i}"),
            format!("{}: {}{}", s.project, money(s.usd), limit),
            Some(s.link.clone()),
            cx,
            open,
        ));
    }
    let mut weekly = rows();
    if view.weekly.is_empty() {
        weekly = weekly.child(empty_line("No weekly data yet."));
    }
    for w in &view.weekly {
        weekly = weekly.child(div().child(format!(
            "{}: done {}, merged {}, {}, first pass {:.0}%",
            w.week,
            w.done,
            w.merged,
            money(w.usd),
            w.first_pass_rate * 100.0
        )));
    }
    page.child(tiles)
        .child(panel::render(mode, "Workers", None, running))
        .child(panel::render(mode, "Needs attention", None, attention))
        .child(panel::render(mode, "Held pull requests", None, held))
        .child(panel::render(mode, "Spend", None, spend))
        .child(panel::render(mode, "Weekly trend", None, weekly))
}
