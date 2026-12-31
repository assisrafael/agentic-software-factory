//! Section panel: a titled box with an optional right-side action area and a body.
//!
//! Inputs: `mode` (theme appearance), `title`, an optional `action` element
//! shown at the right of the header, and the `body` element.
//! States: with or without an action. Spacing, border and title size come
//! from the theme module; the border is the neutral theme grey.
#![allow(dead_code)] // pages start using it in later tasks

use crate::theme::{self, Mode};
use gpui_kit::*;

pub fn render(
    mode: Mode,
    title: impl Into<SharedString>,
    action: Option<AnyElement>,
    body: impl IntoElement,
) -> Div {
    let mut header = div()
        .flex()
        .flex_row()
        .items_center()
        .justify_between()
        .child(
            div()
                .text_size(px(theme::TEXT_SECTION_TITLE))
                .font_weight(FontWeight::BOLD)
                .child(title.into()),
        );
    if let Some(a) = action {
        header = header.child(
            div()
                .flex()
                .flex_row()
                .gap(px(theme::SPACE_MEDIUM))
                .child(a),
        );
    }
    div()
        .flex()
        .flex_col()
        .gap(px(theme::SPACE_MEDIUM))
        .p(px(theme::SPACE_LARGE))
        .border_1()
        .border_color(rgb(theme::status_color("", mode)))
        .child(header)
        .child(div().child(body))
}
