//! The thin bar at the bottom of the main window: the connection tag on the left.
//!
//! The tag shows Connected, Connecting or Not connected in the matching status
//! color; hovering it explains the state (and, when not connected, to run `pair`).

use crate::theme::{self, Mode};
use factory_control_core::ConnectionTag;
use gpui_kit::component::tag::Tag;
use gpui_kit::component::tooltip::Tooltip;
use gpui_kit::prelude::*;
use gpui_kit::*;

/// The status color the tag borrows for each connection state.
pub fn tag_status(tag: ConnectionTag) -> &'static str {
    match tag {
        ConnectionTag::Connected => "done",
        ConnectionTag::Connecting => "doing",
        ConnectionTag::NotConnected => "blocked",
    }
}

pub fn render(tag: ConnectionTag, mode: Mode) -> Div {
    let fg: Hsla = rgb(theme::status_color(tag_status(tag), mode)).into();
    let text = tag.tooltip();
    let widget = Tag::custom(fg.opacity(0.14), fg, fg.opacity(0.5)).child(tag.label());
    div()
        .flex_none()
        .h(px(24.0))
        .px(px(theme::SPACE_MEDIUM))
        .flex()
        .items_center()
        .child(
            div()
                .id("connection-tag")
                .tooltip(move |window, cx| Tooltip::new(text).build(window, cx))
                .child(widget),
        )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_state_has_its_own_status_color() {
        assert_eq!(tag_status(ConnectionTag::Connected), "done");
        assert_eq!(tag_status(ConnectionTag::Connecting), "doing");
        assert_eq!(tag_status(ConnectionTag::NotConnected), "blocked");
    }
}
