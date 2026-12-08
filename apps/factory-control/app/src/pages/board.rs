//! The kanban board page: one column per status, one card per task. Read-only.
//! Grouping, filters and card facts come from the core's `cards`.

use crate::theme::{self, Mode};
use crate::widgets::{empty, skeleton, tag::status_tag, task_card};
use factory_control_core::{
    cards, is_limited, limit_cards, split_chips, BoardData, Filter, Link, Order, CHIP_LIMIT,
    COLUMN_LIMIT,
};
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::input::{Input, InputState};
use gpui_kit::component::menu::{DropdownMenu, PopupMenuItem};
use gpui_kit::*;
use std::sync::atomic::{AtomicBool, Ordering};

/// What the page has to show.
pub enum Data {
    Loading,
    Ready(Box<BoardData>),
}

/// Width of one column, in pixels.
const COLUMN_WIDTH: f32 = 280.0;

/// Width of a column with no cards.
const EMPTY_COLUMN_WIDTH: f32 = 96.0;

/// Whether the done and cancelled columns are expanded. Kept for as long as
/// the app runs, so the choice survives leaving and returning to the board.
static SHOW_ALL_DONE: AtomicBool = AtomicBool::new(false);
static SHOW_ALL_CANCELLED: AtomicBool = AtomicBool::new(false);

fn expanded(status: &str) -> &'static AtomicBool {
    if status == "done" {
        &SHOW_ALL_DONE
    } else {
        &SHOW_ALL_CANCELLED
    }
}

/// How many skeleton columns show while loading.
const SKELETON_COLUMNS: usize = 4;

/// One column: header (status tag and count), then its cards or an empty state.
/// The card list scrolls on its own when the column is taller than the window.
fn column(header: Div, id: String, body: Vec<AnyElement>, empty: bool) -> Div {
    div()
        .w(px(if empty {
            EMPTY_COLUMN_WIDTH
        } else {
            COLUMN_WIDTH
        }))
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
        .size_full()
        .min_h_0()
        .overflow_hidden()
        .p(px(theme::PAGE_PADDING))
        .flex()
        .flex_col()
        .gap(px(theme::SPACE_LARGE))
        .child(div().text_size(px(theme::TEXT_PAGE_TITLE)).child("Board"));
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
                        false,
                    )
                })
                .collect();
            return page.child(board_row(columns));
        }
        Data::Ready(b) => b,
    };
    let label_of = |id: &str| {
        if id.is_empty() {
            "Ad hoc".to_string()
        } else {
            id.to_string()
        }
    };
    let (shown, more) = split_chips(&board.tasks, project.as_deref(), CHIP_LIMIT);
    let mut choices: Vec<(String, Option<String>)> = vec![("All projects".into(), None)];
    for id in shown {
        choices.push((label_of(&id), Some(id)));
    }
    let filters = choices.into_iter().enumerate().map(|(i, (label, value))| {
        let button = Button::new(SharedString::from(format!("project-{i}"))).label(label);
        let button = if *project == value {
            button.primary()
        } else {
            button.ghost()
        };
        button.on_click(cx.listener(move |this, _, _, cx| set_project(this, value.clone(), cx)))
    });
    let more_button = if more.is_empty() {
        None
    } else {
        let view = cx.entity();
        Some(
            Button::new("project-more")
                .label("More")
                .ghost()
                .dropdown_menu(move |mut menu, _, _| {
                    for id in &more {
                        let view = view.clone();
                        let value = id.clone();
                        menu = menu.item(PopupMenuItem::new(label_of(id)).on_click(
                            move |_, _, cx| {
                                view.update(cx, |this, cx| {
                                    set_project(this, Some(value.clone()), cx)
                                });
                            },
                        ));
                    }
                    menu
                }),
        )
    };
    let filter = Filter {
        project: project.clone(),
        text: text_value.to_string(),
    };
    let card_columns = cards(board, &filter, Order::Name);
    // The chips stay on one line: at most six, plus All projects and More.
    let page = page.child(
        div()
            .flex()
            .flex_row()
            .items_center()
            .gap(px(theme::SPACE_MEDIUM))
            .child(div().min_w(px(180.0)).flex_1().child(Input::new(text)))
            .child(
                div()
                    .flex()
                    .flex_row()
                    .flex_none()
                    .gap_1()
                    .children(filters)
                    .children(more_button),
            ),
    );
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
            let limited = is_limited(&col.status);
            let show_all = limited && expanded(&col.status).load(Ordering::Relaxed);
            let total = col.cards.len();
            let (shown, control) = if limited {
                limit_cards(&col.cards, |c| c.name.as_str(), COLUMN_LIMIT, show_all)
            } else {
                (col.cards.clone(), false)
            };
            let header = div()
                .flex()
                .flex_row()
                .items_center()
                .gap(px(theme::SPACE_MEDIUM))
                .child(status_tag(&col.status, false, mode))
                .child(
                    div()
                        .text_size(px(theme::TEXT_SMALL))
                        .child(total.to_string()),
                );
            let is_empty = total == 0;
            let mut body: Vec<AnyElement> = if shown.is_empty() {
                vec![div()
                    .text_size(px(theme::TEXT_SMALL))
                    .opacity(0.6)
                    .child("none")
                    .into_any_element()]
            } else {
                shown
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
            if control {
                let status = col.status.clone();
                let label = if show_all { "Show fewer" } else { "Show all" };
                body.push(
                    Button::new(SharedString::from(format!("board-more-{status}")))
                        .label(label)
                        .ghost()
                        .on_click(cx.listener(move |_, _, _, cx| {
                            let flag = expanded(&status);
                            flag.store(!flag.load(Ordering::Relaxed), Ordering::Relaxed);
                            cx.notify();
                        }))
                        .into_any_element(),
                );
            }
            column(
                header,
                format!("board-column-{}", col.status),
                body,
                is_empty,
            )
        })
        .collect();
    page.child(board_row(columns))
}
