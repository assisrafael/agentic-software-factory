//! The controls of one pending question from a session: radio-style
//! buttons for a single choice, check-style buttons for several, a text
//! field for a free answer and a submit button.

use factory_control_core::{QuestionForm, QuestionItem};
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::input::{Input, InputState};
use gpui_kit::*;

/// What the page keeps for a pending question while it is on screen.
pub struct QuestionState {
    pub form: QuestionForm,
    /// One field per question; used by the free-text ones.
    pub inputs: Vec<Entity<InputState>>,
    pub error: Option<String>,
    pub busy: bool,
}

impl QuestionState {
    pub fn new(questions: &[QuestionItem], window: &mut Window, cx: &mut App) -> Self {
        Self {
            form: QuestionForm::new(questions),
            inputs: questions
                .iter()
                .map(|_| cx.new(|cx| InputState::new(window, cx).placeholder("your answer")))
                .collect(),
            error: None,
            busy: false,
        }
    }
}

/// Renders the questions with their controls. `toggle` gets the question
/// and option index; `submit` runs when the person presses Submit.
pub fn render<V: 'static>(
    id: &str,
    questions: &[QuestionItem],
    state: &QuestionState,
    cx: &mut Context<V>,
    toggle: fn(&mut V, String, usize, usize, &mut Context<V>),
    submit: fn(&mut V, String, &mut Context<V>),
) -> Div {
    let mut col = div().p_2().flex().flex_col().gap_2().border_1();
    for (qi, q) in questions.iter().enumerate() {
        col = col.child(
            div()
                .font_weight(FontWeight::BOLD)
                .child(q.question.clone()),
        );
        if state.form.is_free_text(qi) {
            if let Some(input) = state.inputs.get(qi) {
                col = col.child(Input::new(input));
            }
            continue;
        }
        let mut options = div().flex().flex_col().gap_1();
        for (oi, opt) in q.options.iter().enumerate() {
            let chosen = state.form.is_chosen(qi, oi);
            let mark = match (q.multiple, chosen) {
                (true, true) => "[x]",
                (true, false) => "[ ]",
                (false, true) => "(o)",
                (false, false) => "( )",
            };
            let text = match &opt.description {
                Some(d) => format!("{mark} {} - {d}", opt.label),
                None => format!("{mark} {}", opt.label),
            };
            let qid = id.to_string();
            let button = Button::new(SharedString::from(format!("q-{id}-{qi}-{oi}")))
                .label(text)
                .on_click(cx.listener(move |this, _, _, cx| toggle(this, qid.clone(), qi, oi, cx)));
            options = options.child(if chosen {
                button.primary()
            } else {
                button.ghost()
            });
        }
        col = col.child(options);
    }
    if let Some(e) = &state.error {
        col = col.child(div().child(e.clone()));
    }
    let qid = id.to_string();
    col.child(
        Button::new(SharedString::from(format!("q-{id}-submit")))
            .primary()
            .label(if state.busy { "Sending..." } else { "Submit" })
            .on_click(cx.listener(move |this, _, _, cx| submit(this, qid.clone(), cx))),
    )
}
