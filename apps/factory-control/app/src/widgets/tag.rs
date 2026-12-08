//! Status tag and project tag: small colored labels that look the same on every page.
//!
//! Both take plain values (strings and a light/dark mode) and are built on the
//! library's `Tag`. Colors come from `theme.rs`; nothing here picks its own.
//!
//! States (the spec):
//! - status tag: `todo`, `doing`, `review`, `blocked`, `done`, `cancelled`, each in
//!   its status color; an unknown status shows its own text in neutral grey;
//!   the human variant shows `human` in the human marker color.
//! - project tag: a project id in the neutral tag style; no project shows
//!   `ad hoc` in a muted (outline) style.
#![allow(dead_code)] // the pages start using these in later tasks

use crate::theme::{self, Mode};
use gpui_kit::component::tag::Tag;
use gpui_kit::{rgb, Hsla, IntoElement, ParentElement};

/// Label shown for a task that belongs to no project.
pub const AD_HOC_LABEL: &str = "ad hoc";
/// Label of the human marker variant.
pub const HUMAN_LABEL: &str = "human";

/// Text of a status tag.
pub fn status_label(status: &str, human: bool) -> String {
    if human {
        HUMAN_LABEL.to_string()
    } else {
        status.to_string()
    }
}

/// Text of a project tag; an empty or missing id is an ad hoc task.
pub fn project_label(project: Option<&str>) -> String {
    match project.map(str::trim) {
        Some(p) if !p.is_empty() => p.to_string(),
        _ => AD_HOC_LABEL.to_string(),
    }
}

fn tinted(color: u32) -> Tag {
    let fg: Hsla = rgb(color).into();
    Tag::custom(fg.opacity(0.14), fg, fg.opacity(0.5))
}

/// A tag with the status name in that status's color. `human` shows the human marker instead.
pub fn status_tag(status: &str, human: bool, mode: Mode) -> Tag {
    let color = if human {
        theme::human_marker_color(mode)
    } else {
        theme::status_color(status, mode)
    };
    tinted(color).child(status_label(status, human))
}

/// A tag with the project id in a neutral style, or `ad hoc` muted when there is none.
pub fn project_tag(project: Option<&str>, mode: Mode) -> Tag {
    let label = project_label(project);
    match project.map(str::trim) {
        Some(p) if !p.is_empty() => Tag::secondary().child(label),
        _ => tinted(theme::status_color("", mode)).outline().child(label),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn status_label_is_the_status_or_human() {
        for s in [
            "todo",
            "doing",
            "review",
            "blocked",
            "done",
            "cancelled",
            "odd",
        ] {
            assert_eq!(status_label(s, false), s);
            assert_eq!(status_label(s, true), "human");
        }
    }

    #[test]
    fn project_label_is_the_id_or_ad_hoc() {
        assert_eq!(project_label(Some("UIX")), "UIX");
        assert_eq!(project_label(None), "ad hoc");
        assert_eq!(project_label(Some("  ")), "ad hoc");
    }
}
