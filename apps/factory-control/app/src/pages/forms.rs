//! The add-task form. Fields are single-line inputs; the engine's refusal is
//! shown under the form as it comes.

use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::input::{Input, InputState};
use gpui_kit::component::Disableable;
use gpui_kit::*;

/// The inputs of one open form (made new each time the form opens, so it
/// starts empty).
pub struct Inputs {
    pub title: Entity<InputState>,
    pub project: Entity<InputState>,
    pub goal: Entity<InputState>,
    pub details: Entity<InputState>,
    pub acceptance: Entity<InputState>,
}

impl Inputs {
    pub fn new(window: &mut Window, cx: &mut App) -> Self {
        let make = |placeholder: &'static str, window: &mut Window, cx: &mut App| {
            cx.new(|cx| InputState::new(window, cx).placeholder(placeholder))
        };
        Self {
            title: make("title", window, cx),
            project: make("project id (empty for an ad hoc task)", window, cx),
            goal: make("goal", window, cx),
            details: make("details", window, cx),
            acceptance: make("acceptance criteria", window, cx),
        }
    }
}

/// Renders the form. `message` is a validation error, the engine's refusal
/// or progress; `submit` reads the inputs.
pub fn render<V: 'static>(
    inputs: &Inputs,
    message: &Option<String>,
    busy: bool,
    enabled: bool,
    cx: &mut Context<V>,
    submit: fn(&mut V, &mut Context<V>),
    with_claude: fn(&mut V, &mut Context<V>),
) -> Div {
    div()
        .flex_1()
        .p_6()
        .flex()
        .flex_col()
        .gap_3()
        .child(div().text_xl().child("New task"))
        .child(Input::new(&inputs.title))
        .child(Input::new(&inputs.project))
        .child(Input::new(&inputs.goal))
        .child(Input::new(&inputs.details))
        .child(Input::new(&inputs.acceptance))
        .child(
            div()
                .flex()
                .gap_2()
                .child(
                    Button::new("form-submit")
                        .primary()
                        .label("Add task")
                        .loading(busy)
                        .disabled(!enabled)
                        .on_click(cx.listener(move |this, _, _, cx| submit(this, cx))),
                )
                .child(
                    Button::new("form-claude")
                        .label("Create with Claude")
                        .disabled(!enabled)
                        .on_click(cx.listener(move |this, _, _, cx| with_claude(this, cx))),
                ),
        )
        .children(message.clone().map(|m| div().child(m)))
}

/// The inputs of the new-project form.
pub struct ProjectInputs {
    pub name: Entity<InputState>,
    pub id: Entity<InputState>,
    pub priority: Entity<InputState>,
    pub goal: Entity<InputState>,
}

impl ProjectInputs {
    pub fn new(window: &mut Window, cx: &mut App) -> Self {
        let make = |placeholder: &'static str, window: &mut Window, cx: &mut App| {
            cx.new(|cx| InputState::new(window, cx).placeholder(placeholder))
        };
        Self {
            name: make("name", window, cx),
            id: make("project id (short, no spaces)", window, cx),
            priority: make("priority (optional)", window, cx),
            goal: make("goal", window, cx),
        }
    }
}

/// Renders the new-project form; the engine's refusal shows under it.
pub fn render_project<V: 'static>(
    inputs: &ProjectInputs,
    message: &Option<String>,
    busy: bool,
    enabled: bool,
    cx: &mut Context<V>,
    submit: fn(&mut V, &mut Context<V>),
    with_claude: fn(&mut V, &mut Context<V>),
) -> Div {
    div()
        .flex_1()
        .p_6()
        .flex()
        .flex_col()
        .gap_3()
        .child(div().text_xl().child("New project"))
        .child(Input::new(&inputs.name))
        .child(Input::new(&inputs.id))
        .child(Input::new(&inputs.priority))
        .child(Input::new(&inputs.goal))
        .child(
            div()
                .flex()
                .gap_2()
                .child(
                    Button::new("project-form-submit")
                        .primary()
                        .label("Draft project")
                        .loading(busy)
                        .disabled(!enabled)
                        .on_click(cx.listener(move |this, _, _, cx| submit(this, cx))),
                )
                .child(
                    Button::new("project-form-claude")
                        .label("Create with Claude")
                        .disabled(!enabled)
                        .on_click(cx.listener(move |this, _, _, cx| with_claude(this, cx))),
                ),
        )
        .children(message.clone().map(|m| div().child(m)))
}
