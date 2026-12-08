//! The confirmation dialog. It names what will happen and offers to go ahead
//! or dismiss; dismissing changes nothing. Task and project actions share it.

use crate::theme::{self, Mode};
use factory_control_core::Confirmation;
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::*;

/// Renders the dialog as an overlay over the whole window. `confirm` runs the
/// action, `dismiss` closes the dialog and does nothing else.
pub fn render<V: 'static>(
    mode: Mode,
    c: &Confirmation,
    cx: &mut Context<V>,
    confirm: fn(&mut V, &mut Context<V>),
    dismiss: fn(&mut V, &mut Context<V>),
) -> Div {
    let dark = mode == Mode::Dark;
    let ok = Button::new("confirm-ok")
        .label(c.confirm_label.clone())
        .on_click(cx.listener(move |this, _, _, cx| confirm(this, cx)));
    let ok = if c.destructive {
        ok.danger()
    } else {
        ok.primary()
    };
    let cancel = Button::new("confirm-dismiss")
        .label("Cancel")
        .on_click(cx.listener(move |this, _, _, cx| dismiss(this, cx)));
    div()
        .absolute()
        .top_0()
        .left_0()
        .size_full()
        .bg(hsla(0., 0., 0., 0.45))
        .occlude()
        .flex()
        .items_center()
        .justify_center()
        .child(
            div()
                .w(px(420.))
                .p_6()
                .flex()
                .flex_col()
                .gap_3()
                .border_1()
                .rounded_lg()
                .bg(rgb(if dark { 0x1e1e1e } else { 0xffffff }))
                .child(
                    div()
                        .text_size(px(theme::TEXT_SECTION_TITLE))
                        .font_weight(FontWeight::BOLD)
                        .child(c.title.clone()),
                )
                .child(
                    div()
                        .text_size(px(theme::TEXT_BODY))
                        .child(c.message.clone()),
                )
                .child(
                    div()
                        .flex()
                        .justify_end()
                        .gap(px(theme::SPACE_MEDIUM))
                        .child(cancel)
                        .child(ok),
                ),
        )
}
