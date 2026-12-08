//! The live dispatcher log page: a scrolling list that follows new lines,
//! a pause toggle, text search and the reconnect notice. What is shown and
//! when to follow comes from the core's `LogView`.

use factory_control_core::LogView;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::input::{Input, InputState};
use gpui_kit::*;

/// Most lines drawn at once, so a long log stays responsive.
const DRAWN_LINES: usize = 1000;

pub fn render<V: 'static>(
    view: &LogView,
    search: &Entity<InputState>,
    search_value: &str,
    scroll: &ScrollHandle,
    cx: &mut Context<V>,
    toggle_pause: fn(&mut V, &mut Context<V>),
) -> Div {
    let matching = view.visible(search_value);
    let skipped = matching.len().saturating_sub(DRAWN_LINES);
    let rows = matching
        .into_iter()
        .skip(skipped)
        .map(|l| div().child(l.to_string()))
        .collect::<Vec<_>>();
    let pause = Button::new("log-pause")
        .label(if view.is_paused() {
            format!("Resume ({} new)", view.held())
        } else {
            "Pause".to_string()
        })
        .on_click(cx.listener(move |this, _, _, cx| toggle_pause(this, cx)));
    let pause = if view.is_paused() {
        pause.primary()
    } else {
        pause.ghost()
    };
    div()
        .flex_1()
        .p_6()
        .flex()
        .flex_col()
        .gap_2()
        .child(div().text_xl().child("Log"))
        .child(
            div()
                .flex()
                .gap_2()
                .child(div().flex_1().child(Input::new(search)))
                .child(pause),
        )
        .children(view.notice().map(|n| div().child(n.to_string())))
        .child(
            div()
                .id("log-lines")
                .flex_1()
                .min_h_0()
                .overflow_y_scroll()
                .track_scroll(scroll)
                .flex()
                .flex_col()
                .children(rows),
        )
}
