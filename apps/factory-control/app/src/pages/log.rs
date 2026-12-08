//! The live dispatcher log page: a scrolling list that follows new lines,
//! a pause toggle, text search. What is shown and
//! when to follow comes from the core's `LogView`.

use crate::theme::{self, Mode};
use crate::widgets::{empty, skeleton};
use factory_control_core::{parse_line, LogLevel, LogView};
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::input::{Input, InputState};
use gpui_kit::*;

/// Most lines drawn at once, so a long log stays responsive.
const DRAWN_LINES: usize = 1000;

fn level_name(level: LogLevel) -> &'static str {
    match level {
        LogLevel::Info => "info",
        LogLevel::Warning => "warning",
        LogLevel::Error => "error",
        LogLevel::Other => "other",
    }
}

/// One line in monospace: time, level and message, the level colored.
fn row(line: &str, mode: Mode) -> Div {
    let p = parse_line(line);
    let name = level_name(p.level);
    div()
        .flex()
        .gap(px(theme::SPACE_MEDIUM))
        .font_family("monospace")
        .text_size(px(theme::TEXT_MONO))
        .child(
            div()
                .flex_none()
                .text_color(rgb(theme::status_color("", mode)))
                .child(p.time.to_string()),
        )
        .child(
            div()
                .flex_none()
                .w(px(64.))
                .text_color(rgb(theme::level_color(name, mode)))
                .child(name.to_uppercase()),
        )
        .child(
            div()
                .flex_1()
                .text_color(rgb(theme::level_color(name, mode)))
                .child(p.message.to_string()),
        )
}

#[allow(clippy::too_many_arguments)]
pub fn render<V: 'static>(
    mode: Mode,
    view: &LogView,
    search: &Entity<InputState>,
    search_value: &str,
    scroll: &ScrollHandle,
    cx: &mut Context<V>,
    toggle_pause: fn(&mut V, &mut Context<V>),
    toggle_follow: fn(&mut V, &mut Context<V>),
) -> Div {
    let matching = view.visible(search_value);
    let skipped = matching.len().saturating_sub(DRAWN_LINES);
    let rows = matching
        .into_iter()
        .skip(skipped)
        .map(|l| row(l, mode))
        .collect::<Vec<_>>();
    let pause = Button::new("log-pause")
        .label(if view.is_paused() {
            format!("Resume ({} new)", view.held())
        } else {
            "Pause".to_string()
        })
        .on_click(cx.listener(move |this, _, _, cx| toggle_pause(this, cx)));
    let follow = Button::new("log-follow")
        .label("Follow")
        .on_click(cx.listener(move |this, _, _, cx| toggle_follow(this, cx)));
    let follow = if view.follow_on() {
        follow.primary()
    } else {
        follow.ghost()
    };
    let body = if !view.is_loaded() {
        skeleton::render(mode, 8).into_any_element()
    } else if rows.is_empty() {
        empty::render(
            mode,
            "≡",
            "No log lines",
            "Lines appear here as the dispatcher writes them.",
        )
        .into_any_element()
    } else {
        div().flex().flex_col().children(rows).into_any_element()
    };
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
                .child(follow)
                .child(pause),
        )
        .child(
            div()
                .id("log-lines")
                .flex_1()
                .min_h_0()
                .overflow_y_scroll()
                .track_scroll(scroll)
                .child(body),
        )
}
