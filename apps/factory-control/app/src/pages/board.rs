//! The kanban board page: one column per status, one card per task. Read-only.
//! Grouping, filters and card facts come from the core's `cards`.

use factory_control_core::{cards, BoardData, Filter, Link, Order};
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::input::{Input, InputState};
use crate::theme::{self, Mode};
use crate::widgets::{empty, skeleton, tag::status_tag, task_card};
use gpui_kit::*;

/// What the page has to show.
pub enum Data {
    Loading,
    Ready(Box<BoardData>),
}

/// Width of one column, in pixels.
const COLUMN_WIDTH: f32 = 280.0;

/// How many skeleton columns show while loading.
const SKELETON_COLUMNS: usize = 4;

/// One column: header (status tag and count), then its cards or an empty state.
/// The card list scrolls on its own when the column is taller than the window.
fn column(header: Div, id: String, body: Vec<AnyElement>) -> Div {
    div()
        .w(px(COLUMN_WIDTH))
        .flex_none()
        .min_h_0()
        .flex()
        .flex_col()
        .gap(px(theme::SPACE_MEDIUM))
        .child(header)
        .child(
            div()
                .id(SharedString::from(id))
                .flex_1()
                .min_h_0()
                .overflow_y_scroll()
                .flex()
                .flex_col()
                .gap(px(theme::SPACE_MEDIUM))
                .children(body),
        )
}

/// The row of columns; it scrolls sideways when they do not fit the window.
fn board_row(columns: Vec<Div>) -> Stateful<Div> {
    div()
        .id("board-columns")
        .flex_1()
        .min_h_0()
        .overflow_x_scroll()
        .flex()
        .flex_row()
        .gap(px(theme::SPACE_LARGE))
        .children(columns)
}

/// Renders the board. `project` and `text` are the current filters; the
/// project buttons call `set_project`, the text box is read by the caller.
#[allow(clippy::too_many_arguments)]
pub fn render<V: 'static>(
    mode: Mode,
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
        .min_h_0()
        .p(px(theme::PAGE_PADDING))
        .flex()
        .flex_col()
        .gap(px(theme::SPACE_LARGE))
        .child(
            div()
                .text_size(px(theme::TEXT_PAGE_TITLE))
                .child("Board"),
        );
    let board = match data {
        Data::Loading => {
            let columns = (0..SKELETON_COLUMNS)
                .map(|i| {
                    column(
                        div().child(skeleton::render(mode, 1)),
                        format!("board-skeleton-{i}"),
                        vec![
                            skeleton::render(mode, 3).into_any_element(),
                            skeleton::render(mode, 3).into_any_element(),
                        ],
                    )
                })
                .collect();
            return page.child(board_row(columns));
        }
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
    let card_columns = cards(board, &filter, Order::Name);
    let page = page
        .child(Input::new(text))
        .child(div().flex().gap_1().children(filters));
    if card_columns.iter().all(|c| c.cards.is_empty()) {
        return page.child(empty::render(
            mode,
            "▭",
            "No tasks match",
            "Change the project or the search text to see more.",
        ));
    }
    let columns = card_columns
        .into_iter()
        .map(|col| {
            let header = div()
                .flex()
                .flex_row()
                .items_center()
                .gap(px(theme::SPACE_MEDIUM))
                .child(status_tag(&col.status, false, mode))
                .child(
                    div()
                        .text_size(px(theme::TEXT_SMALL))
                        .child(col.cards.len().to_string()),
                );
            let body: Vec<AnyElement> = if col.cards.is_empty() {
                vec![empty::render(mode, "▭", "No tasks", "").into_any_element()]
            } else {
                col.cards
                    .iter()
                    .map(|card| {
                        let entity = cx.entity();
                        task_card::render(mode, card, &col.status, move |link, _, cx| {
                            entity.update(cx, |this, cx| open(this, link, cx));
                        })
                        .into_any_element()
                    })
                    .collect()
            };
            column(header, format!("board-column-{}", col.status), body)
        })
        .collect();
    page.child(board_row(columns))
}
