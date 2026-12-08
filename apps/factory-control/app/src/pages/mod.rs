//! Pages of the app. Pages without their own module are placeholders.

pub mod board;
pub mod dashboard;
pub mod detail;
pub mod graph;
pub mod log;

use factory_control_core::Page;
use gpui_kit::*;

/// An empty page: its title and a line saying it is not built yet.
pub fn placeholder(page: Page) -> impl IntoElement {
    div()
        .flex_1()
        .p_6()
        .flex()
        .flex_col()
        .gap_2()
        .child(div().text_xl().child(page.title()))
        .child(div().child("Nothing here yet."))
}
