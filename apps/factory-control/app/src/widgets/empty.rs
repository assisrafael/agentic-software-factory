//! Empty state: an icon, a short title and a hint line, centered.
//!
//! Inputs: `mode`, `icon` (a short glyph text), `title`, `hint`.
//! One state only; use it for "no tasks", "no log lines" and the like.
//! Sizes and gaps come from the theme module; the icon and hint use the
//! neutral theme grey.
#![allow(dead_code)] // pages start using it in later tasks

use crate::theme::{self, Mode};
use gpui_kit::*;

pub fn render(
    mode: Mode,
    icon: impl Into<SharedString>,
    title: impl Into<SharedString>,
    hint: impl Into<SharedString>,
) -> Div {
    let grey = rgb(theme::status_color("", mode));
    div()
        .flex()
        .flex_col()
        .items_center()
        .justify_center()
        .gap(px(theme::SPACE_MEDIUM))
        .p(px(theme::PAGE_PADDING))
        .child(
            div()
                .text_size(px(theme::TEXT_PAGE_TITLE))
                .text_color(grey)
                .child(icon.into()),
        )
        .child(
            div()
                .text_size(px(theme::TEXT_SECTION_TITLE))
                .font_weight(FontWeight::BOLD)
                .child(title.into()),
        )
        .child(
            div()
                .text_size(px(theme::TEXT_SMALL))
                .text_color(grey)
                .child(hint.into()),
        )
}
