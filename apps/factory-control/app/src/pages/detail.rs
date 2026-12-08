//! The task and project page: facts, the formatted content, and dependency
//! links. Everything shown comes from the core's `DetailView`.

use factory_control_core::markdown::{Block, LinkTarget, Span};
use factory_control_core::{
    action_label, actions_for, project_action_label, project_actions_for, DepLine, DetailView,
    Link, PendingAction,
};
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::Disableable;
use gpui_kit::*;

/// What the page has to show.
pub enum Data {
    Loading,
    Failed(String),
    Ready(Box<DetailView>),
}

pub type Follow<V> = fn(&mut V, Link, &mut Context<V>);

fn spans<V: 'static>(
    list: &[Span],
    ids: &mut usize,
    cx: &mut Context<V>,
    follow: Follow<V>,
) -> Div {
    let mut row = div().flex().flex_wrap();
    for s in list {
        *ids += 1;
        let id = SharedString::from(format!("md-{ids}"));
        let element = match &s.link {
            Some(LinkTarget::Task(name)) => {
                let link = Link::Task(name.clone());
                Button::new(id)
                    .ghost()
                    .label(s.text.clone())
                    .on_click(cx.listener(move |this, _, _, cx| follow(this, link.clone(), cx)))
                    .into_any_element()
            }
            Some(LinkTarget::External(url)) => {
                let url = url.clone();
                Button::new(id)
                    .ghost()
                    .label(s.text.clone())
                    .on_click(cx.listener(move |_, _, _, cx| cx.open_url(&url)))
                    .into_any_element()
            }
            None => {
                let mut d = div().child(s.text.clone());
                if s.bold {
                    d = d.font_weight(FontWeight::BOLD);
                }
                if s.italic {
                    d = d.italic();
                }
                if s.code {
                    d = d.font_family("monospace");
                }
                d.into_any_element()
            }
        };
        row = row.child(element);
    }
    row
}

pub fn blocks<V: 'static>(
    list: &[Block],
    ids: &mut usize,
    cx: &mut Context<V>,
    follow: Follow<V>,
) -> Div {
    let mut col = div().flex().flex_col().gap_2();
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
                let mut l = div().flex().flex_col().gap_1().pl_4();
                for (i, item) in items.iter().enumerate() {
                    let marker = match (item.checked, ordered) {
                        (Some(true), _) => "[x]".to_string(),
                        (Some(false), _) => "[ ]".to_string(),
                        (None, true) => format!("{}.", start + i as u64),
                        (None, false) => "-".to_string(),
                    };
                    l = l.child(div().flex().gap_2().child(marker).child(blocks(
                        &item.blocks,
                        ids,
                        cx,
                        follow,
                    )));
                }
                l.into_any_element()
            }
            Block::CodeBlock { text, .. } => div()
                .font_family("monospace")
                .p_2()
                .child(text.clone())
                .into_any_element(),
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

fn dep_section<V: 'static>(
    title: &str,
    prefix: &str,
    lines: &[DepLine],
    cx: &mut Context<V>,
    follow: Follow<V>,
) -> Div {
    let section = div()
        .flex()
        .flex_col()
        .gap_1()
        .child(div().text_lg().child(title.to_string()));
    if lines.is_empty() {
        return section.child(div().child("None."));
    }
    let rows = lines.iter().enumerate().map(|(i, line)| match &line.link {
        Some(link) => {
            let link = link.clone();
            Button::new(SharedString::from(format!("{prefix}-{i}")))
                .ghost()
                .label(line.label.clone())
                .on_click(cx.listener(move |this, _, _, cx| follow(this, link.clone(), cx)))
                .into_any_element()
        }
        None => div().child(line.label.clone()).into_any_element(),
    });
    section.children(rows)
}

pub fn render<V: 'static>(
    data: &Data,
    cx: &mut Context<V>,
    back: fn(&mut V, &mut Context<V>),
    follow: Follow<V>,
    notice: &Option<String>,
    enabled: bool,
    ask: fn(&mut V, PendingAction, &mut Context<V>),
) -> Div {
    let back_button = Button::new("detail-back")
        .label("Back")
        .on_click(cx.listener(move |this, _, _, cx| back(this, cx)));
    let page = div()
        .flex_1()
        .p_6()
        .flex()
        .flex_col()
        .gap_4()
        .child(div().child(back_button));
    let view = match data {
        Data::Loading => return page.child(div().child("Loading...")),
        Data::Failed(e) => return page.child(div().child(format!("Could not load: {e}"))),
        Data::Ready(v) => v,
    };
    let kind = if view.is_project { "Project" } else { "Task" };
    let mut facts = div().flex().flex_col().gap_1();
    facts = facts.child(div().child(format!("{kind} {}", view.name)));
    if !view.status.is_empty() {
        facts = facts.child(div().child(format!("Status: {}", view.status)));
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
                .ghost()
                .label(format!("Pull request: {pr}"))
                .on_click(cx.listener(move |_, _, _, cx| cx.open_url(&url))),
        );
    }
    let mut buttons = div().flex().gap_2();
    if view.is_project {
        for action in project_actions_for(&view.status) {
            buttons = buttons.child(
                Button::new(SharedString::from(format!("pact-{}", action.as_str())))
                    .label(project_action_label(action))
                    .disabled(!enabled)
                    .on_click(cx.listener(move |this, _, _, cx| {
                        ask(this, PendingAction::Project(action), cx)
                    })),
            );
        }
    } else {
        for action in actions_for(&view.status) {
            buttons = buttons.child(
                Button::new(SharedString::from(format!("act-{}", action.as_str())))
                    .label(action_label(action))
                    .disabled(!enabled)
                    .on_click(cx.listener(move |this, _, _, cx| {
                        ask(this, PendingAction::Task(action), cx)
                    })),
            );
        }
    }
    facts = facts.child(buttons);
    if let Some(n) = notice {
        facts = facts.child(div().child(n.clone()));
    }
    let mut ids = 0usize;
    let content = blocks(&view.blocks, &mut ids, cx, follow);
    let mut page = page
        .child(div().text_xl().child(view.title.clone()))
        .child(facts);
    if view.is_project {
        page = page.child(dep_section("Tasks", "task", &view.tasks, cx, follow));
    } else {
        page = page
            .child(dep_section(
                "Depends on",
                "dep",
                &view.depends_on,
                cx,
                follow,
            ))
            .child(dep_section(
                "Depended on by",
                "rdep",
                &view.dependents,
                cx,
                follow,
            ));
    }
    page.child(content)
}
