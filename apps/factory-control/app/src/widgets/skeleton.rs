//! Loading skeleton: a few gray placeholder bars standing for content.
//!
//! Inputs: `mode` and `lines` (number of bars, at least 1). The last bar is
//! shorter. States: none; the page swaps it for the content when loaded.
//! Bar height, gaps and color come from the theme module.
#![allow(dead_code)] // pages start using it in later tasks

use crate::theme::{self, Mode};
use gpui_kit::*;

/// Width of bar `i` of `lines`, as a fraction of the container.
pub fn bar_width(i: usize, lines: usize) -> f32 {
    if lines > 1 && i + 1 == lines {
        0.6
    } else {
        1.0
    }
}

pub fn render(mode: Mode, lines: usize) -> Div {
    let lines = lines.max(1);
    let color = rgb(theme::status_color("", mode));
    let mut col = div().flex().flex_col().gap(px(theme::SPACE_MEDIUM));
    for i in 0..lines {
        col = col.child(
            div()
                .h(px(theme::TEXT_BODY))
                .w(relative(bar_width(i, lines)))
                .bg(color)
                .opacity(0.3),
        );
    }
    col
}

#[cfg(test)]
mod tests {
    use super::bar_width;

    #[test]
    fn last_bar_is_shorter() {
        assert_eq!(bar_width(0, 3), 1.0);
        assert_eq!(bar_width(2, 3), 0.6);
        assert_eq!(bar_width(0, 1), 1.0);
    }
}
