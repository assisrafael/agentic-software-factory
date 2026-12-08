//! The chat page: the conversation with a Claude Code session, with the
//! assistant's text formatted, tool activity on one line each, a message
//! box, a stop button and the session state. What is shown comes from the
//! core's `Session` and `Conversation`.

use super::detail::{blocks, Follow};
use crate::widgets::question::{self, QuestionState};
use factory_control_core::markdown;
use factory_control_core::{file_link, Item, Session, SessionInfo, SessionState, ToolStatus};
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::input::{Input, InputState};
use gpui_kit::component::Disableable;
use gpui_kit::*;
use std::collections::HashMap;

/// Most entries drawn at once, so a long transcript stays responsive.
const DRAWN_ITEMS: usize = 500;

pub struct Actions<V> {
    pub send: fn(&mut V, &mut Window, &mut Context<V>),
    pub stop: fn(&mut V, &mut Context<V>),
    pub new_chat: fn(&mut V, &mut Context<V>),
    pub open: fn(&mut V, String, &mut Context<V>),
    /// Chooses or unchooses an option: question id, question, option.
    pub toggle: fn(&mut V, String, usize, usize, &mut Context<V>),
    pub submit: fn(&mut V, String, &mut Context<V>),
    /// Chooses a file in the files panel.
    pub pick_file: fn(&mut V, String, &mut Context<V>),
}

/// The file chosen in the panel and what was read of it.
#[derive(Debug, Clone, Default)]
pub struct Chosen {
    pub path: Option<String>,
    pub text: Option<Result<String, String>>,
}

fn files_panel<V: 'static>(
    session: &Option<Session>,
    chosen: &Chosen,
    cx: &mut Context<V>,
    follow: Follow<V>,
    pick: fn(&mut V, String, &mut Context<V>),
) -> Stateful<Div> {
    let files: Vec<String> = session
        .as_ref()
        .map(|s| {
            s.conversation()
                .files()
                .iter()
                .map(|f| f.to_string())
                .collect()
        })
        .unwrap_or_default();
    let mut list = div().flex().flex_col().gap_1();
    if files.is_empty() {
        list = list.child("No files yet");
    }
    for (i, f) in files.iter().enumerate() {
        let path = f.clone();
        let mark = if chosen.path.as_deref() == Some(f.as_str()) {
            "> "
        } else {
            ""
        };
        let mut row = div().flex().gap_1().child(
            Button::new(SharedString::from(format!("chat-file-{i}")))
                .ghost()
                .label(format!("{mark}{f}"))
                .on_click(cx.listener(move |this, _, _, cx| pick(this, path.clone(), cx))),
        );
        if let Some(link) = file_link(f) {
            row = row.child(
                Button::new(SharedString::from(format!("chat-file-open-{i}")))
                    .ghost()
                    .label("Open page")
                    .on_click(cx.listener(move |this, _, _, cx| follow(this, link.clone(), cx))),
            );
        }
        list = list.child(row);
    }
    let body: AnyElement = match (&chosen.path, &chosen.text) {
        (None, _) => div().child("Choose a file to read it").into_any_element(),
        (Some(_), None) => div().child("Loading...").into_any_element(),
        (Some(_), Some(Err(e))) => div().child(e.clone()).into_any_element(),
        (Some(_), Some(Ok(text))) => {
            let mut ids = 9_000_000;
            blocks(&markdown::parse_document(text), &mut ids, cx, follow).into_any_element()
        }
    };
    div()
        .id("chat-files")
        .w(px(360.))
        .flex_none()
        .min_h_0()
        .overflow_y_scroll()
        .flex()
        .flex_col()
        .gap_2()
        .child(div().text_xl().child("Files"))
        .child(list)
        .child(body)
}

/// The state of a session in words.
pub fn state_label(info: &SessionInfo, working: bool) -> String {
    match info.state {
        SessionState::Running if working => "Working...".into(),
        SessionState::Running => "Waiting for you".into(),
        SessionState::Exited => "Finished".into(),
        SessionState::Stopped => "Stopped".into(),
        SessionState::Timeout => "Timed out".into(),
        SessionState::Failed => "Failed".into(),
    }
}

fn item<V: 'static>(
    index: usize,
    it: &Item,
    forms: &HashMap<String, QuestionState>,
    cx: &mut Context<V>,
    follow: Follow<V>,
    actions: (
        fn(&mut V, String, usize, usize, &mut Context<V>),
        fn(&mut V, String, &mut Context<V>),
    ),
) -> AnyElement {
    match it {
        Item::User { text } => div()
            .p_2()
            .flex()
            .gap_2()
            .child(div().font_weight(FontWeight::BOLD).child("You"))
            .child(div().flex_1().child(text.clone()))
            .into_any_element(),
        Item::Assistant { text } => {
            let mut ids = index * 10_000;
            div()
                .p_2()
                .child(blocks(&markdown::parse(text), &mut ids, cx, follow))
                .into_any_element()
        }
        Item::Tool {
            name,
            summary,
            status,
            ..
        } => {
            let mark = match status {
                ToolStatus::Running => "...",
                ToolStatus::Done => "done",
                ToolStatus::Failed => "failed",
            };
            div()
                .px_2()
                .flex()
                .gap_2()
                .child(format!("> {name}"))
                .child(div().flex_1().child(summary.clone()))
                .child(mark)
                .into_any_element()
        }
        Item::Question {
            id,
            questions,
            answers: None,
        } if forms.contains_key(id) => {
            question::render(id, questions, &forms[id], cx, actions.0, actions.1).into_any_element()
        }
        Item::Question {
            questions, answers, ..
        } => {
            let mut col = div().p_2().flex().flex_col().gap_1();
            for (i, q) in questions.iter().enumerate() {
                col = col.child(
                    div()
                        .font_weight(FontWeight::BOLD)
                        .child(q.question.clone()),
                );
                col = col.child(div().child(match answers.as_ref().and_then(|a| a.get(i)) {
                    Some(a) => format!("Answer: {a}"),
                    None => "Waiting for an answer".to_string(),
                }));
            }
            col.into_any_element()
        }
        Item::File { path } => div()
            .px_2()
            .child(format!("File written: {path}"))
            .into_any_element(),
        Item::Notice { text } => div().px_2().italic().child(text.clone()).into_any_element(),
    }
}

#[allow(clippy::too_many_arguments)]
pub fn render<V: 'static>(
    session: &Option<Session>,
    chosen: &Chosen,
    forms: &HashMap<String, QuestionState>,
    past: &[SessionInfo],
    notice: &Option<String>,
    input: &Entity<InputState>,
    scroll: &ScrollHandle,
    enabled: bool,
    cx: &mut Context<V>,
    follow: Follow<V>,
    actions: Actions<V>,
) -> Div {
    let Actions {
        send,
        stop,
        new_chat,
        open,
        toggle,
        submit,
        pick_file,
    } = actions;
    let running = session.as_ref().is_some_and(|s| s.is_running());
    let header = match session {
        Some(s) => format!(
            "Chat - {}",
            state_label(s.info(), s.conversation().is_working())
        ),
        None => "Chat - new conversation".to_string(),
    };
    let mut bar = div()
        .flex()
        .gap_2()
        .child(div().flex_1().text_xl().child(header))
        .child(
            Button::new("chat-new")
                .ghost()
                .label("New chat")
                .disabled(!enabled)
                .on_click(cx.listener(move |this, _, _, cx| new_chat(this, cx))),
        );
    if running {
        bar = bar.child(
            Button::new("chat-stop")
                .label("Stop")
                .disabled(!enabled)
                .on_click(cx.listener(move |this, _, _, cx| stop(this, cx))),
        );
    }
    let mut past_row = div().flex().flex_wrap().gap_1();
    for (i, info) in past.iter().enumerate() {
        let id = info.id.clone();
        past_row = past_row.child(
            Button::new(SharedString::from(format!("chat-past-{i}")))
                .ghost()
                .label(format!("{} ({})", info.id, state_label(info, false)))
                .on_click(cx.listener(move |this, _, _, cx| open(this, id.clone(), cx))),
        );
    }
    let rows: Vec<AnyElement> = match session {
        Some(s) => {
            let items = s.conversation().items();
            let skip = items.len().saturating_sub(DRAWN_ITEMS);
            items
                .iter()
                .enumerate()
                .skip(skip)
                .map(|(i, it)| item(i, it, forms, cx, follow, (toggle, submit)))
                .collect()
        }
        None => vec![div()
            .child("Write a message to start a Claude Code session.")
            .into_any_element()],
    };
    let problem = session
        .as_ref()
        .and_then(|s| s.connection_problem())
        .map(|e| format!("Connection lost, reconnecting: {e}"));
    let send_button = Button::new("chat-send")
        .primary()
        .label("Send")
        .disabled(!enabled)
        .on_click(cx.listener(move |this, _, window, cx| send(this, window, cx)));
    let panel = files_panel(session, chosen, cx, follow, pick_file);
    let chat = div()
        .flex_1()
        .min_w_0()
        .flex()
        .flex_col()
        .gap_2()
        .child(bar)
        .child(past_row)
        .children(problem.map(|p| div().child(p)))
        .children(notice.clone().map(|n| div().child(n)))
        .child(
            div()
                .id("chat-items")
                .flex_1()
                .min_h_0()
                .overflow_y_scroll()
                .track_scroll(scroll)
                .flex()
                .flex_col()
                .gap_1()
                .children(rows),
        )
        .child(
            div()
                .flex()
                .gap_2()
                .child(div().flex_1().child(Input::new(input)))
                .child(send_button),
        );
    div().flex_1().p_6().flex().gap_4().child(chat).child(panel)
}
