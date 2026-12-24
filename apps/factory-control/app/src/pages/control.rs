//! The container and dispatcher control page: state, the four actions
//! (disabled when not valid) and plain instructions for missing setup. What is
//! shown comes from the core's `ControlView`.

use factory_control_core::{Button as Action, ControlView};
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::Disableable;
use gpui_kit::*;

use crate::theme::{self, Mode};
use crate::widgets::{panel, skeleton};
use gpui_kit::component::tag::Tag;

pub enum Data {
    Loading,
    /// Connected by hand: the app does not know which folder the box works in.
    NoFolder,
    Ready(ControlView),
}

pub struct Actions<V> {
    pub refresh: fn(&mut V, &mut Context<V>),
    pub start: fn(&mut V, &mut Context<V>),
    pub stop: fn(&mut V, &mut Context<V>),
    pub pause: fn(&mut V, &mut Context<V>),
    pub resume: fn(&mut V, &mut Context<V>),
    pub toggle_alert: fn(&mut V, &mut Context<V>),
}

/// The "Control is not connected" alert: the title always shows, the
/// explanation only while open.
fn alert<V: 'static>(
    mode: Mode,
    text: &str,
    open: bool,
    cx: &mut Context<V>,
    toggle: fn(&mut V, &mut Context<V>),
) -> Div {
    let button = Button::new("control-alert-toggle")
        .ghost()
        .label(if open { "Hide" } else { "Show" })
        .on_click(cx.listener(move |this, _, _, cx| toggle(this, cx)));
    let body = div()
        .flex()
        .flex_col()
        .gap(px(theme::SPACE_MEDIUM))
        .children(open.then(|| div().child(text.to_string())));
    panel::render(
        mode,
        "Control is not connected",
        Some(button.into_any_element()),
        body,
    )
}

/// Theme status key a state word is drawn in. Unknown words are neutral grey.
pub fn state_key(state: &str) -> &'static str {
    match state.split_whitespace().next().unwrap_or("") {
        "running" => "done",
        "paused" => "review",
        "stopped" => "cancelled",
        "not" => "blocked",
        _ => "",
    }
}

/// The short state word shown in a tag ("unknown (the server ...)" is "unknown").
pub fn state_word(state: &str) -> &str {
    state
        .split_whitespace()
        .next()
        .filter(|w| *w != "not")
        .unwrap_or(if state.starts_with("not") {
            "not ready"
        } else {
            "unknown"
        })
}

fn state_tag(state: &str, mode: Mode) -> Tag {
    let fg: Hsla = rgb(theme::status_color(state_key(state), mode)).into();
    Tag::custom(fg.opacity(0.14), fg, fg.opacity(0.5)).child(state_word(state).to_string())
}

/// An error alert shown inside a panel.
fn inline_alert(mode: Mode, text: String) -> Div {
    let c = rgb(theme::status_color("blocked", mode));
    div()
        .p(px(theme::SPACE_MEDIUM))
        .border_1()
        .border_color(c)
        .text_color(c)
        .child(text)
}

fn fact(text: String) -> Div {
    div().text_size(px(theme::TEXT_BODY)).child(text)
}

pub fn render<V: 'static>(
    mode: Mode,
    data: &Data,
    busy: bool,
    connected: bool,
    alert_text: Option<&str>,
    alert_open: bool,
    notice: Option<&str>,
    cx: &mut Context<V>,
    actions: Actions<V>,
) -> Div {
    let page = div()
        .flex_1()
        .p_6()
        .flex()
        .flex_col()
        .gap_3()
        .children(match (connected, alert_text) {
            (false, Some(t)) => Some(alert(mode, t, alert_open, cx, actions.toggle_alert)),
            _ => None,
        })
        .child(
            div()
                .text_size(px(theme::TEXT_PAGE_TITLE))
                .child("Container and dispatcher"),
        );
    let view =
        match data {
            Data::Loading => {
                return page
                    .child(panel::render(
                        mode,
                        "Container",
                        None,
                        skeleton::render(mode, 3),
                    ))
                    .child(panel::render(
                        mode,
                        "Dispatcher",
                        None,
                        skeleton::render(mode, 3),
                    ));
            }
            Data::NoFolder => return page.child(
                "Choose a factory folder on the first screen to control its container from here.",
            ),
            Data::Ready(v) => v,
        };
    let button = |a: Action, run: fn(&mut V, &mut Context<V>), cx: &mut Context<V>| {
        let b = Button::new(a.label())
            .label(a.label())
            .disabled(
                busy || !view.enabled(a)
                    || (!connected && matches!(a, Action::Pause | Action::Resume)),
            )
            .on_click(cx.listener(move |this, _, _, cx| run(this, cx)));
        match a {
            Action::Stop => b.danger(),
            Action::Start => b.primary(),
            _ => b,
        }
    };
    let row = |buttons: Vec<Button>| {
        div()
            .flex()
            .flex_row()
            .gap(px(theme::SPACE_MEDIUM))
            .children(buttons)
    };
    let container_body = div()
        .flex()
        .flex_col()
        .gap(px(theme::SPACE_MEDIUM))
        .child(state_tag(&view.container, mode))
        .child(fact(format!("Container: {}", view.container)))
        .children(view.instruction.clone().map(|i| inline_alert(mode, i)));
    let container_action = row(vec![
        button(Action::Start, actions.start, cx),
        button(Action::Stop, actions.stop, cx),
    ]);
    let dispatcher_body = div()
        .flex()
        .flex_col()
        .gap(px(theme::SPACE_MEDIUM))
        .child(state_tag(&view.dispatcher, mode))
        .child(fact(format!("Dispatcher: {}", view.dispatcher)));
    let dispatcher_action = row(vec![
        button(Action::Pause, actions.pause, cx),
        button(Action::Resume, actions.resume, cx),
    ]);
    page.child(panel::render(
        mode,
        "Container",
        Some(container_action.into_any_element()),
        container_body,
    ))
    .child(panel::render(
        mode,
        "Dispatcher",
        Some(dispatcher_action.into_any_element()),
        dispatcher_body,
    ))
    .children(notice.map(|n| div().child(n.to_string())))
    .child(
        Button::new("control-refresh")
            .ghost()
            .label("Check again")
            .on_click(cx.listener(move |this, _, _, cx| (actions.refresh)(this, cx))),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn state_words_and_colors() {
        assert_eq!(state_word("running"), "running");
        assert_eq!(state_word("paused"), "paused");
        assert_eq!(state_word("stopped"), "stopped");
        assert_eq!(state_word("not ready"), "not ready");
        assert_eq!(
            state_word("unknown (the server does not answer)"),
            "unknown"
        );
        assert_eq!(state_key("running"), "done");
        assert_eq!(state_key("unknown (x)"), "");
        assert_eq!(state_key("not ready"), "blocked");
    }
}
