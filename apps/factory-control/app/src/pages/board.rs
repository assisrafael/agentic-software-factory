//! The kanban board page: one column per status, one card per task. Read-only.
//! Grouping, filters and card facts come from the core's `cards`.

use factory_control_core::{cards, BoardData, Filter, Link, Order};
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::input::{Input, InputState};
use gpui_kit::*;

/// What the page has to show.
pub enum Data {
    Loading,
    Failed(String),
    Ready(BoardData),
}

/// Renders the board. `project` and `text` are the current filters; the
/// project buttons call `set_project`, the text box is read by the caller.
pub fn render<V: 'static>(
    data: &Data,
    project: &Option<String>,
    text: &Entity<InputState>,
    text_value: &str,
    cx: &mut Context<V>,
    open: fn(&mut V, Link, &mut Context<V>),
    set_project: fn(&mut V, Option<String>, &mut Context<V>),
) -> Div {
    let page = div()
        .flex_1()
        .p_6()
        .flex()
        .flex_col()
        .gap_4()
        .child(div().text_xl().child("Board"));
    let board = match data {
        Data::Loading => return page.child(div().child("Loading...")),
        Data::Failed(e) => return page.child(div().child(format!("Could not load: {e}"))),
        Data::Ready(b) => b,
    };
    let mut choices: Vec<(String, Option<String>)> = vec![("All projects".into(), None)];
    for p in factory_control_core::board::projects_of(&board.tasks) {
        choices.push((p.clone(), Some(p)));
    }
    choices.push(("Ad hoc".into(), Some(String::new())));
    let filters = choices.into_iter().enumerate().map(|(i, (label, value))| {
        let button = Button::new(SharedString::from(format!("project-{i}"))).label(label);
        let button = if *project == value {
            button.primary()
        } else {
            button.ghost()
        };
        button.on_click(cx.listener(move |this, _, _, cx| set_project(this, value.clone(), cx)))
    });
    let filter = Filter {
        project: project.clone(),
        text: text_value.to_string(),
    };
    let columns = cards(board, &filter, Order::Name)
        .into_iter()
        .map(|col| {
            let heading = format!("{} ({})", col.status, col.cards.len());
            let items = col.cards.into_iter().map(|card| {
                let project = if card.project.is_empty() {
                    "ad hoc".to_string()
                } else {
                    card.project.clone()
                };
                let mut lines = vec![card.title.clone(), project];
                if !card.phase.is_empty() {
                    lines.push(format!("phase: {}", card.phase));
                }
                if card.needs_person {
                    lines.push("needs a person".to_string());
                }
                let link = Link::Task(card.name.clone());
                Button::new(SharedString::from(format!("card-{}", card.name)))
                    .ghost()
                    .label(lines.join(" | "))
                    .on_click(cx.listener(move |this, _, _, cx| open(this, link.clone(), cx)))
            });
            div()
                .w(px(240.))
                .flex()
                .flex_col()
                .gap_1()
                .child(div().text_lg().child(heading))
                .children(items)
        })
        .collect::<Vec<_>>();
    page.child(Input::new(text))
        .child(div().flex().gap_1().children(filters))
        .child(div().flex().gap_3().children(columns))
}
