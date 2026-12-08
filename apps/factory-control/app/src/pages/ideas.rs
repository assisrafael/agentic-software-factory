//! The Ideas page: ideas grouped by status on the left, the selected idea on
//! the right. Read only: nothing here writes an idea.

use super::detail::{blocks, Follow};
use factory_control_core::markdown;
use factory_control_core::{discuss_disabled_reason, group_ideas, Idea, Link};
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::Disableable;
use gpui_kit::*;

/// Shown when the folder has no idea.
pub const EMPTY_TEXT: &str = "No ideas yet. To add one, create a file named like \
I00001-my-idea.md in the ideas folder of the factory folder (or ask in the Chat page); \
it shows up here as soon as it is saved.";

pub fn render<V: 'static>(
    ideas: &[Idea],
    selected: &Option<String>,
    cx: &mut Context<V>,
    select: fn(&mut V, String, &mut Context<V>),
    open_project: Follow<V>,
    connected: bool,
    message: Option<&str>,
    discuss: fn(&mut V, Idea, &mut Context<V>),
) -> Div {
    let page = div()
        .flex_1()
        .min_w_0()
        .p_6()
        .flex()
        .flex_col()
        .gap_4()
        .child(div().text_xl().child("Ideas"));
    if ideas.is_empty() {
        return page.child(div().child(EMPTY_TEXT));
    }
    let mut list = div().flex().flex_col().gap_1().w(px(260.));
    for group in group_ideas(ideas) {
        if group.ideas.is_empty() {
            continue;
        }
        list = list.child(div().mt_2().font_weight(FontWeight::BOLD).child(format!(
            "{} ({})",
            group.status.as_str(),
            group.ideas.len()
        )));
        for idea in group.ideas {
            let id = idea.id.clone();
            let active = selected.as_deref() == Some(idea.id.as_str());
            let b = Button::new(SharedString::from(format!("idea-{}", idea.id)))
                .label(format!("{} {}", idea.id, idea.title))
                .w_full()
                .justify_start()
                .on_click(cx.listener(move |this, _, _, cx| select(this, id.clone(), cx)));
            list = list.child(if active { b.primary() } else { b.ghost() });
        }
    }
    let list = div()
        .id("ideas-list")
        .overflow_y_scroll()
        .min_h_0()
        .child(list);
    let detail = match selected
        .as_deref()
        .and_then(|id| ideas.iter().find(|i| i.id == id))
    {
        Some(idea) => idea_detail(idea, cx, open_project, connected, message, discuss),
        None => div().child("Select an idea to read it."),
    };
    page.child(
        div().flex_1().min_h_0().flex().gap_6().child(list).child(
            div()
                .id("idea-detail")
                .flex_1()
                .min_w_0()
                .overflow_y_scroll()
                .child(detail),
        ),
    )
}

fn idea_detail<V: 'static>(
    idea: &Idea,
    cx: &mut Context<V>,
    open_project: Follow<V>,
    connected: bool,
    message: Option<&str>,
    discuss: fn(&mut V, Idea, &mut Context<V>),
) -> Div {
    let mut col = div()
        .flex()
        .flex_col()
        .gap_3()
        .child(div().text_xl().child(idea.title.clone()))
        .child(div().child(format!("{} - {}", idea.id, idea.status.as_str())));
    let reason = discuss_disabled_reason(connected);
    let target = idea.clone();
    let mut button = Button::new("idea-discuss")
        .primary()
        .label("Discuss")
        .on_click(cx.listener(move |this, _, _, cx| discuss(this, target.clone(), cx)));
    if reason.is_some() {
        button = button.disabled(true);
    }
    let mut row = div().flex().items_center().gap_3().child(button);
    if let Some(r) = reason {
        row = row.child(div().child(r));
    } else if let Some(m) = message {
        row = row.child(div().child(m.to_string()));
    }
    col = col.child(row);
    if !idea.promoted_to.is_empty() {
        let mut row = div().flex().flex_wrap().gap_2().child("Promoted to:");
        for project in &idea.promoted_to {
            let link = Link::Project(project.clone());
            row = row.child(
                Button::new(SharedString::from(format!("idea-project-{project}")))
                    .ghost()
                    .label(project.clone())
                    .on_click(
                        cx.listener(move |this, _, _, cx| open_project(this, link.clone(), cx)),
                    ),
            );
        }
        col = col.child(row);
    }
    let mut ids = 0usize;
    for section in &idea.sections {
        let parsed = markdown::parse(&section.text);
        col = col
            .child(
                div()
                    .text_lg()
                    .font_weight(FontWeight::BOLD)
                    .child(section.heading.clone()),
            )
            .child(blocks(&parsed, &mut ids, cx, open_project));
    }
    col
}
