//! The new-task and new-project forms: a centered section panel with labeled
//! fields, a helper line where one helps, an error line under an invalid field,
//! and Submit (primary) with Cancel (secondary) at the bottom. The engine's
//! refusal shows under the form as it comes.

use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::input::{Input, InputState};
use gpui_kit::component::Disableable;
use crate::theme::{self, Mode};
use crate::widgets::panel;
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

/// Error texts of the form checks, by the field they belong to.
const TASK_TITLE_ERRORS: [&str; 2] = ["Give the task a title.", "The title must be one line."];
const PROJECT_NAME_ERRORS: [&str; 2] = ["Give the project a name.", "The name must be one line."];
const PROJECT_ID_ERRORS: [&str; 2] = ["Give the project an ID.", "The ID cannot contain spaces."];

/// One labeled field: label, input, an optional helper line and, when
/// `error` is set, the error line under the input.
fn field(
    mode: Mode,
    label: &'static str,
    helper: Option<&'static str>,
    input: &Entity<InputState>,
    error: Option<&str>,
) -> Div {
    let mut f = div()
        .flex()
        .flex_col()
        .gap(px(theme::SPACE_SMALL))
        .child(
            div()
                .text_size(px(theme::TEXT_BODY))
                .font_weight(FontWeight::MEDIUM)
                .child(label),
        )
        .child(Input::new(input));
    if let Some(h) = helper {
        f = f.child(
            div()
                .text_size(px(theme::TEXT_SMALL))
                .text_color(rgb(theme::status_color("", mode)))
                .child(h),
        );
    }
    if let Some(e) = error {
        f = f.child(
            div()
                .text_size(px(theme::TEXT_SMALL))
                .text_color(rgb(theme::status_color("blocked", mode)))
                .child(e.to_string()),
        );
    }
    f
}

/// The error for the field whose known texts include `message`.
fn error_for<'a>(message: &'a Option<String>, own: &[&str]) -> Option<&'a str> {
    message.as_deref().filter(|m| own.iter().any(|o| o == m))
}

/// The panel around the fields with the buttons at the bottom. A message
/// that belongs to no field (progress, the engine's refusal) shows above the
/// buttons.
fn shell(
    mode: Mode,
    title: &'static str,
    fields: Vec<Div>,
    message: Option<&String>,
    buttons: Div,
) -> Div {
    let mut body = div().flex().flex_col().gap(px(theme::SPACE_LARGE));
    for f in fields {
        body = body.child(f);
    }
    if let Some(m) = message {
        body = body.child(
            div()
                .text_size(px(theme::TEXT_SMALL))
                .child(m.clone()),
        );
    }
    body = body.child(buttons);
    div()
        .flex_1()
        .p(px(theme::PAGE_PADDING))
        .flex()
        .justify_center()
        .child(div().w_full().max_w(px(640.)).child(panel::render(mode, title, None, body)))
}

#[allow(clippy::too_many_arguments)]
fn buttons<V: 'static>(
    ids: [&'static str; 3],
    label: &'static str,
    busy: bool,
    enabled: bool,
    cx: &mut Context<V>,
    submit: fn(&mut V, &mut Context<V>),
    with_claude: fn(&mut V, &mut Context<V>),
    cancel: fn(&mut V, &mut Context<V>),
) -> Div {
    div()
        .flex()
        .gap(px(theme::SPACE_MEDIUM))
        .child(
            Button::new(ids[0])
                .primary()
                .label(label)
                .loading(busy)
                .disabled(!enabled)
                .on_click(cx.listener(move |this, _, _, cx| submit(this, cx))),
        )
        .child(
            Button::new(ids[1])
                .label("Create with Claude")
                .disabled(!enabled)
                .on_click(cx.listener(move |this, _, _, cx| with_claude(this, cx))),
        )
        .child(
            Button::new(ids[2])
                .label("Cancel")
                .on_click(cx.listener(move |this, _, _, cx| cancel(this, cx))),
        )
}

/// Renders the form. `message` is a validation error, the engine's refusal
/// or progress; `submit` reads the inputs, `cancel` closes the form.
#[allow(clippy::too_many_arguments)]
pub fn render<V: 'static>(
    mode: Mode,
    inputs: &Inputs,
    message: &Option<String>,
    busy: bool,
    enabled: bool,
    cx: &mut Context<V>,
    submit: fn(&mut V, &mut Context<V>),
    with_claude: fn(&mut V, &mut Context<V>),
    cancel: fn(&mut V, &mut Context<V>),
) -> Div {
    let title_err = error_for(message, &TASK_TITLE_ERRORS);
    let loose = message.as_ref().filter(|_| title_err.is_none());
    shell(
        mode,
        "New task",
        vec![
            field(mode, "Title", Some("One line."), &inputs.title, title_err),
            field(
                mode,
                "Project",
                Some("Leave empty for an ad hoc task."),
                &inputs.project,
                None,
            ),
            field(mode, "Goal", None, &inputs.goal, None),
            field(mode, "Details", None, &inputs.details, None),
            field(mode, "Acceptance criteria", None, &inputs.acceptance, None),
        ],
        loose,
        buttons(
            ["form-submit", "form-claude", "form-cancel"],
            "Add task", busy, enabled, cx, submit, with_claude, cancel,
        ),
    )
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
#[allow(clippy::too_many_arguments)]
pub fn render_project<V: 'static>(
    mode: Mode,
    inputs: &ProjectInputs,
    message: &Option<String>,
    busy: bool,
    enabled: bool,
    cx: &mut Context<V>,
    submit: fn(&mut V, &mut Context<V>),
    with_claude: fn(&mut V, &mut Context<V>),
    cancel: fn(&mut V, &mut Context<V>),
) -> Div {
    let name_err = error_for(message, &PROJECT_NAME_ERRORS);
    let id_err = error_for(message, &PROJECT_ID_ERRORS);
    let loose = message
        .as_ref()
        .filter(|_| name_err.is_none() && id_err.is_none());
    shell(
        mode,
        "New project",
        vec![
            field(mode, "Name", Some("One line."), &inputs.name, name_err),
            field(
                mode,
                "ID",
                Some("Short, no spaces."),
                &inputs.id,
                id_err,
            ),
            field(mode, "Priority", Some("Optional."), &inputs.priority, None),
            field(mode, "Goal", None, &inputs.goal, None),
        ],
        loose,
        buttons(
            [
                "project-form-submit",
                "project-form-claude",
                "project-form-cancel",
            ],
            "Draft project",
            busy,
            enabled,
            cx,
            submit,
            with_claude,
            cancel,
        ),
    )
}
