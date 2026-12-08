//! The container and dispatcher control page: state, the four actions
//! (disabled when not valid) and plain instructions for missing setup. What is
//! shown comes from the core's `ControlView`.

use factory_control_core::{Button as Action, ControlView};
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::Disableable;
use gpui_kit::*;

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
}

pub fn render<V: 'static>(
    data: &Data,
    busy: bool,
    connected: bool,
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
