//! The one definition of status colors, the type scale and the spacing scale.
//!
//! Pages call this module and never pick their own colors, sizes or gaps.
//! Colors are plain `0xRRGGBB` values so the mapping is testable without a window.
//! Later tasks cite the names below.
//!
//! Type scale (pixels): `TEXT_PAGE_TITLE`, `TEXT_SECTION_TITLE`, `TEXT_BODY`,
//! `TEXT_SMALL`, `TEXT_MONO`.
//! Spacing scale (pixels): `SPACE_SMALL`, `SPACE_MEDIUM`, `SPACE_LARGE`, `PAGE_PADDING`.
#![allow(dead_code)] // the pages start using these in later tasks

/// Light or dark appearance.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Mode {
    Light,
    Dark,
}

pub const TEXT_PAGE_TITLE: f32 = 24.0;
pub const TEXT_SECTION_TITLE: f32 = 16.0;
pub const TEXT_BODY: f32 = 14.0;
pub const TEXT_SMALL: f32 = 12.0;
pub const TEXT_MONO: f32 = 13.0;

pub const SPACE_SMALL: f32 = 4.0;
pub const SPACE_MEDIUM: f32 = 8.0;
pub const SPACE_LARGE: f32 = 16.0;
pub const PAGE_PADDING: f32 = 24.0;

/// Color of a task status in the given mode; an unknown status is neutral grey.
pub fn status_color(status: &str, mode: Mode) -> u32 {
    let (light, dark) = match status {
        "todo" => (0x5f6b7a, 0x9aa5b4),
        "doing" => (0x1a62d6, 0x5b9cff),
        "review" => (0x7c3aed, 0xb18cff),
        "blocked" => (0xc62828, 0xff6b6b),
        "done" => (0x1b7a3a, 0x4cc272),
        "cancelled" => (0x6b6b6b, 0x8a8a8a),
        _ => (0x707070, 0x909090),
    };
    pick(light, dark, mode)
}

/// Color of a log line's level (`info`, `warning`, `error`; anything else is neutral grey).
pub fn level_color(level: &str, mode: Mode) -> u32 {
    let (light, dark) = match level {
        "info" => (0x1a62d6, 0x5b9cff),
        "warning" => (0xb45309, 0xf5a524),
        "error" => (0xc62828, 0xff6b6b),
        _ => (0x707070, 0x909090),
    };
    pick(light, dark, mode)
}

/// Marker color for tasks that are for a human.
pub fn human_marker_color(mode: Mode) -> u32 {
    pick(0xb45309, 0xf5a524, mode)
}

/// Sidebar surface: a little different from the page in both modes.
pub fn sidebar_surface(mode: Mode) -> u32 {
    pick(0xf3f4f7, 0x1b1e24, mode)
}

/// Sidebar right-edge border.
pub fn sidebar_border(mode: Mode) -> u32 {
    pick(0xd9dce2, 0x2e323a, mode)
}

/// Accent of the open page (bar and icon).
pub fn sidebar_accent(mode: Mode) -> u32 {
    pick(0x1a62d6, 0x5b9cff, mode)
}

/// Soft accent background of the open page (RGBA, low alpha).
pub fn sidebar_active_bg(mode: Mode) -> u32 {
    pick(0x1a62d61f, 0x5b9cff2e, mode)
}

/// Rounded hover background of a sidebar row (RGBA, low alpha).
pub fn sidebar_hover_bg(mode: Mode) -> u32 {
    pick(0x0000000f, 0xffffff12, mode)
}

/// Sidebar label colour of a row that is not open.
pub fn sidebar_text(mode: Mode) -> u32 {
    pick(0x2b2f36, 0xd5d9e0, mode)
}

/// Sidebar row height and radius in pixels.
pub const SIDEBAR_ROW_HEIGHT: f32 = 32.0;
pub const SIDEBAR_ROW_RADIUS: f32 = 6.0;

fn pick(light: u32, dark: u32, mode: Mode) -> u32 {
    match mode {
        Mode::Light => light,
        Mode::Dark => dark,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const STATUSES: [&str; 6] = ["todo", "doing", "review", "blocked", "done", "cancelled"];

    #[test]
    fn every_status_has_a_color_in_both_modes() {
        for s in STATUSES {
            let (l, d) = (status_color(s, Mode::Light), status_color(s, Mode::Dark));
            assert!(l <= 0xffffff && d <= 0xffffff);
            assert_ne!(l, d, "{s} should differ between modes");
            assert_ne!(l, status_color("nope", Mode::Light), "{s}");
            assert_ne!(d, status_color("nope", Mode::Dark), "{s}");
        }
    }

    #[test]
    fn statuses_are_distinct_within_a_mode() {
        for mode in [Mode::Light, Mode::Dark] {
            let mut seen: Vec<u32> = STATUSES.iter().map(|s| status_color(s, mode)).collect();
            seen.push(human_marker_color(mode));
            let n = seen.len();
            seen.sort();
            seen.dedup();
            assert_eq!(seen.len(), n);
        }
    }

    #[test]
    fn unknown_status_is_neutral() {
        for mode in [Mode::Light, Mode::Dark] {
            let c = status_color("whatever", mode);
            let (r, g, b) = ((c >> 16) & 255, (c >> 8) & 255, c & 255);
            assert!(r == g && g == b);
        }
    }

    #[test]
    fn levels_differ_in_both_modes() {
        for mode in [Mode::Light, Mode::Dark] {
            let c: Vec<u32> = ["info", "warning", "error", "other"]
                .iter()
                .map(|l| level_color(l, mode))
                .collect();
            for i in 0..c.len() {
                for j in i + 1..c.len() {
                    assert_ne!(c[i], c[j]);
                }
            }
        }
        assert_ne!(
            level_color("error", Mode::Light),
            level_color("error", Mode::Dark)
        );
    }

    #[test]
    fn human_marker_has_both_modes() {
        assert_ne!(
            human_marker_color(Mode::Light),
            human_marker_color(Mode::Dark)
        );
    }

    #[test]
    fn scales_grow() {
        assert!(TEXT_PAGE_TITLE > TEXT_SECTION_TITLE && TEXT_SECTION_TITLE > TEXT_BODY);
        assert!(TEXT_BODY > TEXT_SMALL);
        assert!(SPACE_SMALL < SPACE_MEDIUM && SPACE_MEDIUM < SPACE_LARGE);
    }
}
