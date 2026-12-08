//! The container and dispatcher control page: state, the four actions
//! (disabled when not valid) and plain instructions for missing setup. What is
//! shown comes from the core's `ControlView`.

use factory_control_core::{Button as Action, ControlView};
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::Disableable;
use gpui_kit::*;

use crate::theme::{self, Mode};
use crate::widgets::panel;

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
        .child(div().text_xl().child("Container and dispatcher"));
    let view =
        match data {
            Data::Loading => return page.child("Checking..."),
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
    page.child(div().child(format!("Container: {}", view.container)))
        .child(div().child(format!("Dispatcher: {}", view.dispatcher)))
        .children(view.instruction.clone().map(|i| div().child(i)))
        .child(
            div()
                .flex()
                .gap_2()
                .child(button(Action::Start, actions.start, cx))
                .child(button(Action::Stop, actions.stop, cx))
                .child(button(Action::Pause, actions.pause, cx))
                .child(button(Action::Resume, actions.resume, cx)),
        )
        .children(notice.map(|n| div().child(n.to_string())))
        .child(
            Button::new("control-refresh")
                .ghost()
                .label("Check again")
                .on_click(cx.listener(move |this, _, _, cx| (actions.refresh)(this, cx))),
        )
}
