//! Task card: one task as a small clickable card, the same on every page.
//!
//! Input: a core `Card` (name, title, project, waiting count, human flag), the
//! task `status` (the card helpers do not carry it), the `mode`, and a click
//! handler that receives the `Link` to open (`Link::Task(name)`, the same open
//! path the board uses).
//!
//! Layout (the spec):
//! - top line: task ID in small muted text on the left; the human marker on the right
//!   when the task is for a human;
//! - the title in body text, at most two lines, cut with an ellipsis;
//! - bottom line: project tag, and on the right "waits on N" only when N > 0.
//!
//! States: normal, hover (raised look and a pointer), waiting (N above zero), human.
//! A status the app does not know renders with the neutral color. Repo, PR, cost
//! and rounds are not on the card.
#![allow(dead_code)] // the pages start using it in later tasks

use crate::theme::{self, Mode};
use crate::widgets::tag::{project_tag, status_tag};
use factory_control_core::{short_id, Card, Link};
use gpui_kit::component::tooltip::Tooltip;
use gpui_kit::*;

/// Text of the "waits on N" label; `None` when the card waits on nothing.
pub fn waits_label(waiting_on: usize) -> Option<String> {
    (waiting_on > 0).then(|| format!("waits on {waiting_on}"))
}

/// The link a click on the card opens.
pub fn open_link(card: &Card) -> Link {
    Link::Task(card.name.clone())
}

/// Builds the card. `on_click` gets the link to open.
pub fn render(
    mode: Mode,
    card: &Card,
    status: &str,
    on_click: impl Fn(Link, &mut Window, &mut App) + 'static,
) -> Stateful<Div> {
    let muted: Hsla = rgb(theme::status_color("", mode)).into();
    let mut top = div()
        .flex()
        .flex_row()
        .items_center()
        .justify_between()
        .child(
            div()
                .min_w_0()
                .overflow_hidden()
                .text_size(px(theme::TEXT_SMALL))
                .text_color(muted)
                .child(short_id(&card.name)),
        );
    if card.for_human {
        top = top.child(status_tag(status, true, mode));
    }
    let mut bottom = div()
        .flex()
        .flex_row()
        .items_center()
        .justify_between()
        .child(
            div()
                .flex()
                .flex_row()
                .gap(px(theme::SPACE_SMALL))
                .min_w_0()
                .overflow_hidden()
                .child(project_tag(Some(card.project.as_str()), mode)),
        );
    if let Some(label) = waits_label(card.waiting_on) {
        bottom = bottom.child(
            div()
                .text_size(px(theme::TEXT_SMALL))
                .text_color(muted)
                .child(label),
        );
    }
    let link = open_link(card);
    let full_name = card.name.clone();
    let accent: Hsla = rgb(theme::status_color(status, mode)).into();
    div()
        .id(SharedString::from(format!("task-card-{}", card.name)))
        .flex()
        .flex_col()
        .relative()
        .gap(px(theme::SPACE_MEDIUM))
        .p(px(theme::SPACE_MEDIUM))
        .w_full()
        .min_w_0()
        .overflow_hidden()
        .rounded_md()
        .border_1()
        .border_color(muted.opacity(0.5))
        .shadow_sm()
        .cursor_pointer()
        .tooltip(move |window, cx| Tooltip::new(full_name.clone()).build(window, cx))
        .hover(|s| s.shadow_md().border_color(muted))
        .on_click(move |_, window, cx| on_click(link.clone(), window, cx))
        .child(
            div()
                .absolute()
                .top_0()
                .bottom_0()
                .left_0()
                .w(px(4.0))
                .bg(accent),
        )
        .child(top)
        .child(
            div()
                .min_w_0()
                .overflow_hidden()
                .text_size(px(theme::TEXT_BODY))
                .line_clamp(2)
                .text_ellipsis()
                .child(card.title.clone()),
        )
        .child(bottom)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn card(waiting_on: usize, for_human: bool) -> Card {
        Card {
            name: "UIX-0007".into(),
            title: "Add the task card widget".into(),
            project: "UIX".into(),
            phase: String::new(),
            needs_person: false,
            short_title: String::new(),
            waiting_on,
            for_human,
        }
    }

    #[test]
    fn waits_label_only_above_zero() {
        assert_eq!(waits_label(0), None);
        assert_eq!(waits_label(3).as_deref(), Some("waits on 3"));
    }

    #[test]
    fn click_opens_the_task_page() {
        assert_eq!(open_link(&card(0, false)), Link::Task("UIX-0007".into()));
    }
}
