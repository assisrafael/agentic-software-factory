//! The task and project page: a header (back, title, id and tags), a facts
//! panel, one panel per section of the text, and dependency links.
//! Everything shown comes from the core's `DetailView`.
//!
//! States: loading (skeleton), not found or failed (empty state), ready.

use crate::theme::{self, Mode};
use crate::widgets::{empty, panel, skeleton, tag};
use factory_control_core::markdown::{line_count, Block, LinkTarget, Span};
use factory_control_core::{
    action_label, actions_for, project_action_label, project_actions_for, task_action_block,
    DepLine, DetailView, Link, PendingAction, TaskAction,
};
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::tooltip::Tooltip;
use gpui_kit::component::Disableable;
use gpui_kit::*;

/// Widest a line of text gets inside its panel.
const TEXT_MAX_WIDTH: f32 = 800.0;

/// What the page has to show.
pub enum Data {
    Loading,
    Failed(String),
    Ready(Box<DetailView>),
}

pub type Follow<V> = fn(&mut V, Link, &mut Context<V>);

/// A run of spans that wraps at the width of its container. Plain text is
/// laid out word by word, so a code span (kept in one piece) never forces a
/// break of its own.
fn spans<V: 'static>(
    list: &[Span],
    ids: &mut usize,
    cx: &mut Context<V>,
    follow: Follow<V>,
) -> Div {
    let mut row = div().flex().flex_row().flex_wrap().items_baseline().min_w_0();
    for s in list {
        *ids += 1;
        let id = SharedString::from(format!("md-{ids}"));
        match &s.link {
            Some(LinkTarget::Task(name)) => {
                let link = Link::Task(name.clone());
                row = row.child(
                    Button::new(id)
                        .ghost()
                        .label(s.text.clone())
                        .on_click(
                            cx.listener(move |this, _, _, cx| follow(this, link.clone(), cx)),
                        ),
                );
            }
            Some(LinkTarget::External(url)) => {
                let url = url.clone();
                row = row.child(
                    Button::new(id)
                        .ghost()
                        .label(s.text.clone())
                        .on_click(cx.listener(move |_, _, _, cx| cx.open_url(&url))),
                );
            }
            None if s.code => {
                row = row.child(
                    div()
                        .flex_none()
                        .whitespace_nowrap()
                        .px(px(theme::SPACE_SMALL))
                        .rounded(px(3.))
                        .bg(rgba(0x80808030))
                        .font_family("monospace")
                        .text_size(px(theme::TEXT_BODY))
                        .child(s.text.clone()),
                );
            }
            None => {
                for word in s.text.split_inclusive(' ') {
                    let mut d = div().flex_none().child(word.to_string());
                    if s.bold {
                        d = d.font_weight(FontWeight::BOLD);
                    }
                    if s.italic {
                        d = d.italic();
                    }
                    row = row.child(d);
                }
            }
        }
    }
    row
}

pub fn blocks<V: 'static>(
    list: &[Block],
    ids: &mut usize,
    cx: &mut Context<V>,
    follow: Follow<V>,
) -> Div {
    let mut col = div().flex().flex_col().gap_2().w_full().min_w_0();
    for block in list {
        let element: AnyElement = match block {
            Block::Heading { level, spans: s } => {
                let d = spans(s, ids, cx, follow).font_weight(FontWeight::BOLD);
                let d = match level {
                    1 => d.text_xl(),
                    2 => d.text_lg(),
                    _ => d,
                };
                d.into_any_element()
            }
            Block::Paragraph(s) => spans(s, ids, cx, follow).into_any_element(),
            Block::List {
                ordered,
                start,
                items,
            } => {
                let mut l = div().flex().flex_col().gap_1().pl_4().min_w_0();
                for (i, item) in items.iter().enumerate() {
                    let marker = match (item.checked, ordered) {
                        (Some(true), _) => "[x]".to_string(),
                        (Some(false), _) => "[ ]".to_string(),
                        (None, true) => format!("{}.", start + i as u64),
                        (None, false) => "-".to_string(),
                    };
                    l = l.child(
                        div()
                            .flex()
                            .gap_2()
                            .min_w_0()
                            .child(div().flex_none().child(marker))
                            .child(blocks(&item.blocks, ids, cx, follow)),
                    );
                }
                l.into_any_element()
            }
            Block::CodeBlock { text, .. } => {
                *ids += 1;
                div()
                    .id(SharedString::from(format!("code-{ids}")))
                    .w_full()
                    .min_w_0()
                    .overflow_x_scroll()
                    .p_2()
                    .bg(rgba(0x80808030))
                    .font_family("monospace")
                    .text_size(px(theme::TEXT_MONO))
                    .whitespace_nowrap()
                    .child(text.clone())
                    .into_any_element()
            }
            Block::Quote(inner) => div()
                .pl_4()
                .italic()
                .child(blocks(inner, ids, cx, follow))
                .into_any_element(),
            Block::Table { header, rows } => {
                let mut t = div().flex().flex_col().gap_1();
                let mut line = |cells: &Vec<Vec<Span>>, bold: bool| {
                    let mut r = div().flex().gap_4();
                    for cell in cells {
                        let mut c = div().w(px(160.)).child(spans(cell, ids, cx, follow));
                        if bold {
                            c = c.font_weight(FontWeight::BOLD);
                        }
                        r = r.child(c);
                    }
                    r
                };
                t = t.child(line(header, true));
                for row in rows {
                    t = t.child(line(row, false));
                }
                t.into_any_element()
            }
            Block::Rule => div().h(px(1.)).w_full().into_any_element(),
        };
        col = col.child(element);
    }
    col
}


fn tag_row(view: &DetailView, mode: Mode) -> Div {
    let mut row = div()
        .flex()
        .flex_row()
        .flex_wrap()
        .items_center()
        .gap(px(theme::SPACE_MEDIUM));
    row = row.child(
        div()
            .text_size(px(theme::TEXT_SMALL))
            .child(view.name.clone()),
    );
    if !view.status.is_empty() {
        row = row.child(tag::status_tag(&view.status, false, mode));
    }
    if !view.is_project {
        row = row.child(tag::project_tag(Some(view.project.as_str()), mode));
        if view.human {
            row = row.child(tag::status_tag("", true, mode));
        }
    }
    row
}

fn dep_section<V: 'static>(
    mode: Mode,
    title: &str,
    prefix: &str,
    lines: &[DepLine],
    cx: &mut Context<V>,
    follow: Follow<V>,
) -> Div {
    let body = if lines.is_empty() {
        div().child("None.")
    } else {
        let mut col = div().flex().flex_col().items_start().gap_1();
        for (i, line) in lines.iter().enumerate() {
            let mut row = div()
                .flex()
                .flex_row()
                .items_center()
                .gap(px(theme::SPACE_MEDIUM));
            row = match &line.link {
                Some(link) => {
                    let link = link.clone();
                    row.child(
                        Button::new(SharedString::from(format!("{prefix}-{i}")))
                            .ghost()
                            .label(line.label.clone())
                            .on_click(
                                cx.listener(move |this, _, _, cx| follow(this, link.clone(), cx)),
                            ),
                    )
                }
                None => row.child(div().child(line.label.clone())),
            };
            if !line.status.is_empty() {
                row = row.child(tag::status_tag(&line.status, false, mode));
            }
            col = col.child(row);
        }
        col
    };
    panel::render(mode, title.to_string(), None, body)
        .w_full()
        .min_w_0()
}

/// A button that is disabled with `reason` as its tooltip when it cannot be used.
fn action_button(
    id: SharedString,
    label: &'static str,
    primary: bool,
    reason: Option<String>,
    on_click: impl Fn(&ClickEvent, &mut Window, &mut App) + 'static,
) -> Div {
    let mut b = Button::new(id.clone()).label(label);
    b = if primary { b.primary() } else { b.outline() };
    let b = b.disabled(reason.is_some()).on_click(on_click);
    let wrap = div().id(SharedString::from(format!("{id}-wrap"))).child(b);
    match reason {
        Some(text) => div().child(wrap.tooltip(move |window, cx| {
            Tooltip::new(SharedString::from(text.clone())).build(window, cx)
        })),
        None => div().child(wrap),
    }
}

#[allow(clippy::too_many_arguments)]
pub fn render<V: 'static>(
    data: &Data,
    cx: &mut Context<V>,
    back: fn(&mut V, &mut Context<V>),
    follow: Follow<V>,
    notice: &Option<String>,
    enabled: bool,
    ask: fn(&mut V, PendingAction, &mut Context<V>),
    mode: Mode,
    log_open: bool,
    toggle_log: fn(&mut V, &mut Context<V>),
) -> Div {
    let back_button = Button::new("detail-back")
        .label("\u{2190} Back")
        .on_click(cx.listener(move |this, _, _, cx| back(this, cx)));
    let page = div()
        .flex_1()
        .min_w_0()
        .p_6()
        .flex()
        .flex_col()
        .items_start()
        .gap_4()
        .child(div().flex_none().child(back_button));
    let view = match data {
        Data::Loading => return page.child(skeleton::render(mode, 5).w_full()),
        Data::Failed(_) => {
            return page.child(empty::render(
                mode,
                "?",
                "Not found",
                "This task or project could not be opened. It may have been removed.",
            ))
        }
        Data::Ready(v) => v,
    };
    let offline = "Connect to the server first.";
    let mut buttons = div().flex().flex_row().gap_2();
    if view.is_project {
        let mut first = true;
        for action in project_actions_for(&view.status) {
            let cancel = matches!(action, factory_control_core::ProjectAction::Cancel);
            let reason = (!enabled).then(|| offline.to_string());
            buttons = buttons.child(action_button(
                SharedString::from(format!("pact-{}", action.as_str())),
                project_action_label(action),
                !cancel && std::mem::take(&mut first),
                reason,
                cx.listener(move |this, _, _, cx| ask(this, PendingAction::Project(action), cx)),
            ));
        }
    } else {
        let actions = [TaskAction::Retry, TaskAction::Cancel, TaskAction::Done];
        for action in actions {
            let allowed = actions_for(&view.status).contains(&action);
            if action == TaskAction::Retry && !allowed {
                continue;
            }
            let reason = if !enabled {
                Some(offline.to_string())
            } else {
                task_action_block(&view.status, action)
            };
            buttons = buttons.child(action_button(
                SharedString::from(format!("act-{}", action.as_str())),
                action_label(action),
                action == TaskAction::Done,
                reason,
                cx.listener(move |this, _, _, cx| ask(this, PendingAction::Task(action), cx)),
            ));
        }
    }
    let header = div()
        .flex()
        .flex_col()
        .items_start()
        .gap(px(theme::SPACE_MEDIUM))
        .child(
            div()
                .text_size(px(theme::TEXT_PAGE_TITLE))
                .font_weight(FontWeight::BOLD)
                .child(view.title.clone()),
        )
        .child(tag_row(view, mode))
        .child(buttons);

    let mut facts = div().flex().flex_col().items_start().gap_1();
    if let Some(repo) = &view.repo {
        facts = facts.child(div().child(format!("Repo: {repo}")));
    }
    if let Some(cost) = &view.cost {
        facts = facts.child(div().child(format!("Cost: {cost}")));
    }
    if let Some(review) = &view.review {
        facts = facts.child(div().child(format!("Review: {review}")));
    }
    if let Some(pr) = &view.pr {
        let url = pr.clone();
        facts = facts.child(
            Button::new("detail-pr")
                .link()
                .label(format!("Pull request: {pr}"))
                .on_click(cx.listener(move |_, _, _, cx| cx.open_url(&url))),
        );
    }
    if let Some(n) = notice {
        facts = facts.child(div().child(n.clone()));
    }

    let mut ids = 0usize;
    let text = |list: &[Block], ids: &mut usize, cx: &mut Context<V>| {
        div()
            .w_full()
            .min_w_0()
            .max_w(px(TEXT_MAX_WIDTH))
            .child(blocks(list, ids, cx, follow))
    };
    let mut page = page
        .child(header)
        .child(panel::render(mode, "Facts", None, facts).w_full().min_w_0());
    if view.is_project {
        page = page.child(dep_section(mode, "Tasks", "task", &view.tasks, cx, follow));
    } else {
        page = page
            .child(dep_section(
                mode,
                "Depends on",
                "dep",
                &view.depends_on,
                cx,
                follow,
            ))
            .child(dep_section(
                mode,
                "Depended on by",
                "rdep",
                &view.dependents,
                cx,
                follow,
            ));
    }
    if !view.document.intro.is_empty() {
        let body = text(&view.document.intro, &mut ids, cx);
        page = page.child(
            panel::render(mode, "Overview", None, body)
                .w_full()
                .min_w_0(),
        );
    }
    for section in &view.document.sections {
        let is_log = section.title.eq_ignore_ascii_case("log");
        if is_log {
            let label = if log_open {
                "Collapse".to_string()
            } else {
                format!("Show {} lines", line_count(&section.blocks))
            };
            let toggle = Button::new("detail-log-toggle")
                .ghost()
                .label(label)
                .on_click(cx.listener(move |this, _, _, cx| toggle_log(this, cx)))
                .into_any_element();
            let body = if log_open {
                text(&section.blocks, &mut ids, cx)
            } else {
                div()
            };
            page = page.child(
                panel::render(mode, section.title.clone(), Some(toggle), body)
                    .w_full()
                    .min_w_0(),
            );
        } else {
            let body = text(&section.blocks, &mut ids, cx);
            page = page.child(
                panel::render(mode, section.title.clone(), None, body)
                    .w_full()
                    .min_w_0(),
            );
        }
    }
    page
}
