//! The dashboard page: counts, running agents, attention, held pull requests,
//! spend and the weekly trend. All numbers come from `DashboardView`.

use factory_control_core::{money, DashboardView, Link};
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::*;

/// What the page has to show.
pub enum Data {
    Loading,
    Failed(String),
    Ready(DashboardView),
}

fn section(title: &str) -> Div {
    div()
        .flex()
        .flex_col()
        .gap_1()
        .child(div().text_lg().child(title.to_string()))
}

fn empty_line(text: &str) -> Div {
    div().child(text.to_string())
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
        Data::Loading => return page.child(div().child("Loading...")),
        Data::Failed(e) => return page.child(div().child(format!("Could not load: {e}"))),
        Data::Ready(v) => v,
    };
    if view.empty {
        return page.child(div().child("The factory is empty: no projects or tasks yet."));
    }
    let counts = view
        .counts
        .iter()
        .map(|c| format!("{}: {}", c.status, c.count))
        .collect::<Vec<_>>()
        .join("   ");
    let mut running = section("Running agents");
    if view.running.is_empty() {
        running = running.child(empty_line("No agent is running."));
    }
    for (i, r) in view.running.iter().enumerate() {
        running = running.child(link_row(
            format!("run-{i}"),
            format!("{} ({}) {}", r.task, r.project, r.stage),
            Some(r.link.clone()),
            cx,
            open,
        ));
    }
    let mut attention = section("Needs attention");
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
    let mut held = section("Held pull requests");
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
    let mut spend =
        section("Spend").child(div().child(format!("Total {}", money(view.spend_total))));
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
    let mut weekly = section("Weekly trend");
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
    page.child(div().child(format!("Dispatcher {}", view.dispatcher)))
        .child(section("Tasks by status").child(div().child(counts)))
        .child(running)
        .child(attention)
        .child(held)
        .child(spend)
        .child(weekly)
}
