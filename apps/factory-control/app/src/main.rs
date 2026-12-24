mod keychain;
mod pages;
mod theme;
mod widgets;

use factory_control_core::{
    box_config, confirm_stop, connect_folder, control_banner, load_settings, new_lines, now_ms,
    save_settings, tail_lines, test_connection, validate_folder, wait_for_server, Back, BoardData,
    BoxControl, BoxState, Client, ClientError, ConnectionSettings, ConnectionState, ConnectionTag,
    ControlView, FolderWatcher, Form, GraphView, Link, LogView, Navigator, Page, Pending,
    PendingAction, ProjectForm, RecentFolders, Session, SessionFlow, SessionInfo, Snapshot,
    SystemRunner, TaskForm, Viewport, WatchConfig, WatchEvent,
};
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::input::{Input, InputState};
use gpui_kit::component::menu::{DropdownMenu, PopupMenuItem};
use gpui_kit::component::{Icon, IconName, Root};
use gpui_kit::prelude::FluentBuilder;
use gpui_kit::*;
use std::collections::HashMap;
use std::path::PathBuf;
use std::time::Duration;

/// Width of the sidebar in pixels.
const SIDEBAR_WIDTH: f32 = 180.0;

/// The pages the sidebar lists, in order, each with its icon. New task, New project
/// and Detail are reached from "+ New" or from a card, never from here.
const SIDEBAR_PAGES: [(Page, IconName); 7] = [
    (Page::Dashboard, IconName::LayoutDashboard),
    (Page::Board, IconName::GalleryVerticalEnd),
    (Page::Graph, IconName::Network),
    (Page::Ideas, IconName::BookOpen),
    (Page::Log, IconName::FileText),
    (Page::Control, IconName::Settings2),
    (Page::Chat, IconName::Bot),
];

/// Where host and port are remembered (the token is not in this file).
/// The box settings for a factory folder, from the environment and the home folder.
fn control_config(folder: &std::path::Path) -> factory_control_core::BoxConfig {
    let home = std::env::var_os("HOME")
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir);
    box_config(folder, &home, |k| std::env::var(k).ok())
}

fn settings_file() -> PathBuf {
    let base = std::env::var_os("XDG_CONFIG_HOME")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".config")))
        .unwrap_or_else(std::env::temp_dir);
    base.join("factory-control").join("connection.json")
}

/// Where the recently chosen factory folders are remembered (no secrets).
fn recent_file() -> PathBuf {
    settings_file().with_file_name("recent-folders.json")
}

enum Screen {
    /// First screen: choose a factory folder.
    Folder,
    /// The manual form (host, port, token): the advanced option.
    Connect,
    Main,
}

struct AppShell {
    screen: Screen,
    page: Page,
    /// Bumped on each (re)connection; background loops of an older one stop.
    epoch: u64,
    /// Bumped each time a folder is opened; the file-following loop of an older one stops.
    folder_epoch: u64,
    /// What the pages show, read from the folder's files.
    snapshot: Option<Snapshot>,
    /// The longer pairing explanation, shown in the Control page's alert.
    banner: Option<String>,
    /// Whether that alert is open; it starts open.
    alert_open: bool,
    /// The log lines already shown, to add only the new ones.
    log_seen: Vec<String>,
    pairing: bool,
    folder: Option<PathBuf>,
    control: pages::control::Data,
    control_busy: bool,
    control_notice: Option<String>,
    stop_confirm: Option<factory_control_core::Confirmation>,
    state: ConnectionState,
    settings: Option<ConnectionSettings>,
    secrets: std::sync::Arc<keychain::Keychain>,
    recent: RecentFolders,
    folder_message: Option<String>,
    /// Set when the last folder attempt failed in a way the manual form can help with.
    folder_busy: bool,
    host: Entity<InputState>,
    port: Entity<InputState>,
    token: Entity<InputState>,
    message: Option<String>,
    busy: bool,
    dashboard: pages::dashboard::Data,
    board: pages::board::Data,
    board_project: Option<String>,
    /// The idea open on the Ideas page.
    idea_selected: Option<String>,
    board_text: Entity<InputState>,
    /// The tasks and projects the person opened, for the back action.
    nav: Navigator,
    detail: pages::detail::Data,
    /// Whether the Log panel of the detail page is open (it starts collapsed).
    detail_log_open: bool,
    graph: pages::graph::Data,
    graph_source: Option<(
        factory_control_core::Graph,
        Vec<factory_control_core::TaskSummary>,
    )>,
    graph_focus: Option<String>,
    viewport: Viewport,
    log: LogView,
    log_scroll: ScrollHandle,
    log_text: Entity<InputState>,
    new_task: Option<pages::forms::Inputs>,
    new_task_message: Option<String>,
    idea_message: Option<String>,
    new_task_busy: bool,
    new_project: Option<pages::forms::ProjectInputs>,
    new_project_message: Option<String>,
    new_project_busy: bool,
    /// The action waiting for the person's confirmation.
    pending: Option<Pending>,
    action_notice: Option<String>,
    chat: Option<Session>,
    chat_past: Vec<SessionInfo>,
    chat_notice: Option<String>,
    chat_text: Entity<InputState>,
    chat_scroll: ScrollHandle,
    chat_busy: bool,
    chat_chosen: pages::chat::Chosen,
    chat_questions: HashMap<String, widgets::question::QuestionState>,
}

impl AppShell {
    fn new(window: &mut Window, cx: &mut Context<Self>) -> Self {
        let secrets = std::sync::Arc::new(keychain::Keychain::new());
        let saved = load_settings(&settings_file(), secrets.as_ref());
        let form = saved.as_ref().map(Form::from_settings).unwrap_or_default();
        let host = cx.new(|cx| {
            InputState::new(window, cx)
                .placeholder("host")
                .default_value(form.host.clone())
        });
        let port = cx.new(|cx| {
            InputState::new(window, cx)
                .placeholder("port")
                .default_value(form.port.clone())
        });
        let token = cx.new(|cx| {
            InputState::new(window, cx)
                .placeholder("token")
                .masked(true)
                .default_value(form.token.clone())
        });
        let board_text =
            cx.new(|cx| InputState::new(window, cx).placeholder("filter by name or title"));
        cx.observe(&board_text, |_, _, cx| cx.notify()).detach();
        let log_text = cx.new(|cx| InputState::new(window, cx).placeholder("search the log"));
        cx.observe(&log_text, |_, _, cx| cx.notify()).detach();
        let chat_text = cx.new(|cx| InputState::new(window, cx).placeholder("message"));
        Self {
            screen: Screen::Folder,
            recent: RecentFolders::load(&recent_file()),
            folder_message: None,
            folder_busy: false,
            page: Page::default(),
            epoch: 0,
            folder_epoch: 0,
            snapshot: None,
            idea_selected: None,
            banner: None,
            alert_open: true,
            log_seen: Vec::new(),
            pairing: false,
            folder: None,
            control: pages::control::Data::Loading,
            control_busy: false,
            control_notice: None,
            stop_confirm: None,
            state: ConnectionState::Connected,
            settings: None,
            secrets,
            host,
            port,
            token,
            message: None,
            busy: false,
            dashboard: pages::dashboard::Data::Loading,
            board: pages::board::Data::Loading,
            board_project: None,
            board_text,
            nav: Navigator::default(),
            detail: pages::detail::Data::Loading,
            detail_log_open: false,
            graph: pages::graph::Data::Loading,
            graph_source: None,
            graph_focus: None,
            viewport: Viewport::default(),
            log: LogView::default(),
            log_scroll: ScrollHandle::new(),
            log_text,
            new_task: None,
            new_task_message: None,
            idea_message: None,
            new_task_busy: false,
            new_project: None,
            new_project_message: None,
            new_project_busy: false,
            pending: None,
            action_notice: None,
            chat: None,
            chat_past: Vec::new(),
            chat_notice: None,
            chat_text,
            chat_scroll: ScrollHandle::new(),
            chat_busy: false,
            chat_chosen: Default::default(),
            chat_questions: HashMap::new(),
        }
    }

    /// Sends the typed message; the first one starts a session.
    fn chat_send(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let Some(settings) = self.settings.clone() else {
            return;
        };
        let text = self.chat_text.read(cx).value().trim().to_string();
        if text.is_empty() || self.chat_busy {
            return;
        }
        if self.chat.as_ref().is_some_and(|s| !s.is_running()) {
            return;
        }
        self.chat_busy = true;
        self.chat_notice = None;
        self.chat_text
            .update(cx, |i, cx| i.set_value("", window, cx));
        let existing = self.chat.as_ref().map(|s| s.id().to_string());
        let task = cx.background_executor().spawn(async move {
            let client = Client::new(settings);
            match existing {
                Some(id) => client.send_message(&id, &text).map(|_| None),
                None => Session::start(&client, &text, SessionFlow::Free).map(Some),
            }
        });
        cx.spawn(async move |this, cx| {
            let result = task.await;
            this.update(cx, |this, cx| {
                this.chat_busy = false;
                match result {
                    Ok(started) => {
                        if let Some(session) = started {
                            this.chat = Some(session);
                            this.follow_chat(cx);
                        }
                    }
                    Err(e) => this.chat_notice = Some(e.to_string()),
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    /// Keeps one set of controls per pending question of the shown session
    /// (also after reconnecting) and drops those no longer pending.
    fn sync_questions(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        let pending = self
            .chat
            .as_ref()
            .map(|s| s.conversation().pending_questions())
            .unwrap_or_default();
        self.chat_questions
            .retain(|id, _| pending.iter().any(|p| &p.id == id));
        for p in pending {
            if !self.chat_questions.contains_key(&p.id) {
                let state = widgets::question::QuestionState::new(&p.questions, window, cx);
                self.chat_questions.insert(p.id, state);
            }
        }
    }

    fn question_toggle(&mut self, id: String, q: usize, o: usize, cx: &mut Context<Self>) {
        if let Some(s) = self.chat_questions.get_mut(&id) {
            s.form.toggle(q, o);
            s.error = None;
            cx.notify();
        }
    }

    /// Sends the answers of a pending question; with nothing chosen it
    /// shows what is missing instead.
    fn question_submit(&mut self, id: String, cx: &mut Context<Self>) {
        let Some(settings) = self.settings.clone() else {
            return;
        };
        let Some(session_id) = self.chat.as_ref().map(|s| s.id().to_string()) else {
            return;
        };
        let Some(state) = self.chat_questions.get_mut(&id) else {
            return;
        };
        if state.busy {
            return;
        }
        let texts: Vec<String> = state
            .inputs
            .iter()
            .map(|i| i.read(cx).value().to_string())
            .collect();
        let answers = match state.form.answers(&texts) {
            Ok(a) => a,
            Err(e) => {
                state.error = Some(e);
                cx.notify();
                return;
            }
        };
        state.busy = true;
        state.error = None;
        let qid = id.clone();
        let task = cx.background_executor().spawn(async move {
            Client::new(settings).answer_question(&session_id, &qid, &answers)
        });
        cx.spawn(async move |this, cx| {
            let result = task.await;
            this.update(cx, |this, cx| {
                if let Some(s) = this.chat_questions.get_mut(&id) {
                    s.busy = false;
                    if let Err(e) = result {
                        s.error = Some(e.to_string());
                    }
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    /// Ends the running session.
    fn chat_stop(&mut self, cx: &mut Context<Self>) {
        let (Some(settings), Some(id)) = (
            self.settings.clone(),
            self.chat.as_ref().map(|s| s.id().to_string()),
        ) else {
            return;
        };
        let task = cx
            .background_executor()
            .spawn(async move { Client::new(settings).stop_session(&id) });
        cx.spawn(async move |this, cx| {
            let result = task.await;
            this.update(cx, |this, cx| {
                if let Err(e) = result {
                    this.chat_notice = Some(e.to_string());
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    fn chat_new(&mut self, cx: &mut Context<Self>) {
        self.chat = None;
        self.chat_chosen = Default::default();
        self.chat_notice = None;
        self.refresh_chats(cx);
        cx.notify();
    }

    /// Opens an earlier session; its events are replayed from the start.
    fn chat_open(&mut self, id: String, cx: &mut Context<Self>) {
        let Some(settings) = self.settings.clone() else {
            return;
        };
        let task = cx
            .background_executor()
            .spawn(async move { Session::attach(&Client::new(settings), &id) });
        cx.spawn(async move |this, cx| {
            let result = task.await;
            this.update(cx, |this, cx| {
                match result {
                    Ok(s) => {
                        this.chat = Some(s);
                        this.chat_notice = None;
                        this.chat_chosen = Default::default();
                        this.follow_chat(cx);
                    }
                    Err(e) => this.chat_notice = Some(e.to_string()),
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    /// The sessions the server knows, for the list on the chat page.
    fn refresh_chats(&mut self, cx: &mut Context<Self>) {
        let Some(settings) = self.settings.clone() else {
            return;
        };
        let task = cx
            .background_executor()
            .spawn(async move { Client::new(settings).sessions() });
        cx.spawn(async move |this, cx| {
            let result = task.await;
            this.update(cx, |this, cx| {
                if let Ok(list) = result {
                    this.chat_past = list;
                    cx.notify();
                }
            })
            .ok();
        })
        .detach();
    }

    /// Chooses a file in the files panel and reads it.
    fn chat_pick_file(&mut self, path: String, cx: &mut Context<Self>) {
        self.chat_chosen = pages::chat::Chosen {
            path: Some(path.clone()),
            text: None,
        };
        self.load_chat_file(path, cx);
        cx.notify();
    }

    /// Reads a file of the shown session in the background.
    fn load_chat_file(&mut self, path: String, cx: &mut Context<Self>) {
        let (Some(settings), Some(id)) = (
            self.settings.clone(),
            self.chat.as_ref().map(|s| s.id().to_string()),
        ) else {
            return;
        };
        let wanted = path.clone();
        let task = cx.background_executor().spawn(async move {
            Client::new(settings)
                .session_file(&id, &path)
                .map_err(|e| e.to_string())
        });
        cx.spawn(async move |this, cx| {
            let result = task.await;
            this.update(cx, |this, cx| {
                // A later choice wins over a slow answer.
                if this.chat_chosen.path.as_deref() == Some(wanted.as_str()) {
                    this.chat_chosen.text = Some(result);
                    cx.notify();
                }
            })
            .ok();
        })
        .detach();
    }

    /// Adds the files the server lists to the shown session.
    fn refresh_chat_files(&mut self, cx: &mut Context<Self>) {
        let (Some(settings), Some(id)) = (
            self.settings.clone(),
            self.chat.as_ref().map(|s| s.id().to_string()),
        ) else {
            return;
        };
        let wanted = id.clone();
        let task = cx
            .background_executor()
            .spawn(async move { Client::new(settings).session_files(&id) });
        cx.spawn(async move |this, cx| {
            let result = task.await;
            this.update(cx, |this, cx| {
                if let (Ok(files), Some(s)) = (result, this.chat.as_mut()) {
                    if s.id() == wanted {
                        s.conversation_mut().add_files(&files);
                        cx.notify();
                    }
                }
            })
            .ok();
        })
        .detach();
    }

    /// Applies what the session's stream delivered, twice a second, and keeps
    /// the list at the newest entry. Stops when another session is shown.
    fn follow_chat(&mut self, cx: &mut Context<Self>) {
        let Some(id) = self.chat.as_ref().map(|s| s.id().to_string()) else {
            return;
        };
        cx.spawn(async move |this, cx| loop {
            cx.background_executor()
                .timer(Duration::from_millis(300))
                .await;
            let alive = this
                .update(cx, |this, cx| {
                    let Some(s) = this.chat.as_mut().filter(|s| s.id() == id) else {
                        return false;
                    };
                    let before = s.conversation().files().len();
                    let was_working = s.conversation().is_working();
                    if s.poll() {
                        let max = this.chat_scroll.max_offset();
                        this.chat_scroll.set_offset(point(px(0.), -max.y));
                        let files = s.conversation().files().len();
                        let finished = was_working && !s.conversation().is_working();
                        if files != before || finished {
                            // New files appear while the session runs; the
                            // server also lists ones no tool call showed.
                            this.refresh_chat_files(cx);
                            if let Some(path) = this.chat_chosen.path.clone() {
                                this.load_chat_file(path, cx);
                            }
                        }
                        cx.notify();
                    }
                    true
                })
                .unwrap_or(false);
            if !alive {
                break;
            }
        })
        .detach();
    }

    /// Starts a planning (project) or add-task session from the text typed
    /// in the open form and shows the chat. A server that cannot be reached
    /// (container stopped) is explained under the form.
    fn start_with_claude(&mut self, flow: SessionFlow, cx: &mut Context<Self>) {
        let Some(settings) = self.settings.clone() else {
            return;
        };
        let read = |i: &Entity<InputState>| i.read(cx).value().trim().to_string();
        let prompt = match flow {
            SessionFlow::Project => self
                .new_project
                .as_ref()
                .map(|i| [read(&i.name), read(&i.id), read(&i.goal)])
                .map(|v| {
                    v.into_iter()
                        .filter(|s| !s.is_empty())
                        .collect::<Vec<_>>()
                        .join(": ")
                }),
            _ => self
                .new_task
                .as_ref()
                .map(|i| [read(&i.title), read(&i.goal)])
                .map(|v| {
                    v.into_iter()
                        .filter(|s| !s.is_empty())
                        .collect::<Vec<_>>()
                        .join(": ")
                }),
        }
        .unwrap_or_default();
        let prompt = if prompt.is_empty() {
            "Help me create it.".to_string()
        } else {
            prompt
        };
        let (busy, message) = match flow {
            SessionFlow::Project => (&mut self.new_project_busy, &mut self.new_project_message),
            _ => (&mut self.new_task_busy, &mut self.new_task_message),
        };
        if *busy {
            return;
        }
        *busy = true;
        *message = Some("Starting Claude...".into());
        cx.notify();
        let task = cx
            .background_executor()
            .spawn(async move { Session::start(&Client::new(settings), &prompt, flow) });
        cx.spawn(async move |this, cx| {
            let result = task.await;
            this.update(cx, |this, cx| {
                let (busy, message) = match flow {
                    SessionFlow::Project => {
                        (&mut this.new_project_busy, &mut this.new_project_message)
                    }
                    _ => (&mut this.new_task_busy, &mut this.new_task_message),
                };
                *busy = false;
                match result {
                    Ok(session) => {
                        *message = None;
                        this.chat = Some(session);
                        this.chat_notice = None;
                        this.chat_chosen = Default::default();
                        this.follow_chat(cx);
                        this.refresh_chats(cx);
                        this.page = Page::Chat;
                    }
                    Err(e) => {
                        *message = Some(match e {
                            ClientError::Unreachable { .. } => format!(
                                "Claude cannot start: the container or server is not running. {e}"
                            ),
                            e => format!("Claude cannot start: {e}"),
                        })
                    }
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    /// Starts a chat about an idea; the session keeps the notes current with
    /// the idea skills, the app writes nothing.
    fn discuss_idea(&mut self, idea: factory_control_core::Idea, cx: &mut Context<Self>) {
        let Some(settings) = self.settings.clone() else {
            return;
        };
        if self.idea_message.as_deref() == Some("Starting Claude...") {
            return;
        }
        self.idea_message = Some("Starting Claude...".into());
        cx.notify();
        let prompt = factory_control_core::idea_discussion_prompt(&idea.id, &idea.title);
        let task = cx.background_executor().spawn(async move {
            Session::start(&Client::new(settings), &prompt, SessionFlow::Free)
        });
        cx.spawn(async move |this, cx| {
            let result = task.await;
            this.update(cx, |this, cx| {
                match result {
                    Ok(session) => {
                        this.idea_message = None;
                        this.chat = Some(session);
                        this.chat_notice = None;
                        this.chat_chosen = Default::default();
                        this.follow_chat(cx);
                        this.refresh_chats(cx);
                        this.page = Page::Chat;
                    }
                    Err(e) => this.idea_message = Some(format!("Claude cannot start: {e}")),
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    /// Cancel on a form: drops the typed values and goes back to the dashboard.
    fn close_forms(&mut self, cx: &mut Context<Self>) {
        self.new_task = None;
        self.new_task_message = None;
        self.new_project = None;
        self.new_project_message = None;
        self.page = Page::Dashboard;
        cx.notify();
    }

    /// Opens an empty add-task form.
    fn open_new_task(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.new_task = Some(pages::forms::Inputs::new(window, cx));
        self.new_task_message = None;
        self.page = Page::NewTask;
        cx.notify();
    }

    /// Opens an empty new-project form.
    fn open_new_project(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        self.new_project = Some(pages::forms::ProjectInputs::new(window, cx));
        self.new_project_message = None;
        self.page = Page::NewProject;
        cx.notify();
    }

    fn submit_new_project(&mut self, cx: &mut Context<Self>) {
        let (Some(inputs), Some(settings)) = (&self.new_project, self.settings.clone()) else {
            return;
        };
        if self.new_project_busy {
            return;
        }
        let read = |i: &Entity<InputState>| i.read(cx).value().to_string();
        let form = ProjectForm {
            name: read(&inputs.name),
            id: read(&inputs.id),
            priority: read(&inputs.priority),
            goal: read(&inputs.goal),
        };
        let request = match form.build() {
            Ok(r) => r,
            Err(e) => {
                self.new_project_message = Some(e);
                cx.notify();
                return;
            }
        };
        self.new_project_busy = true;
        self.new_project_message = Some("Drafting...".into());
        cx.notify();
        let task = cx
            .background_executor()
            .spawn(async move { Client::new(settings).draft_project(&request) });
        cx.spawn(async move |this, cx| {
            let result = task.await;
            this.update(cx, |this, cx| {
                this.new_project_busy = false;
                match result {
                    Ok(_) => {
                        this.new_project = None;
                        this.new_project_message = None;
                        this.page = Page::Dashboard;
                        this.refresh_dashboard(cx);
                    }
                    // The engine's reason is shown as it is; the form stays.
                    Err(e) => this.new_project_message = Some(e.to_string()),
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    fn submit_new_task(&mut self, cx: &mut Context<Self>) {
        let (Some(inputs), Some(settings)) = (&self.new_task, self.settings.clone()) else {
            return;
        };
        if self.new_task_busy {
            return;
        }
        let read = |i: &Entity<InputState>| i.read(cx).value().to_string();
        let form = TaskForm {
            title: read(&inputs.title),
            project: read(&inputs.project),
            goal: read(&inputs.goal),
            details: read(&inputs.details),
            acceptance: read(&inputs.acceptance),
        };
        let request = match form.build() {
            Ok(r) => r,
            Err(e) => {
                self.new_task_message = Some(e);
                cx.notify();
                return;
            }
        };
        self.new_task_busy = true;
        self.new_task_message = Some("Adding...".into());
        cx.notify();
        let task = cx
            .background_executor()
            .spawn(async move { Client::new(settings).add_task(&request) });
        cx.spawn(async move |this, cx| {
            let result = task.await;
            this.update(cx, |this, cx| {
                this.new_task_busy = false;
                match result {
                    Ok(_) => {
                        this.new_task = None;
                        this.new_task_message = None;
                        this.board_project = None;
                        this.page = Page::Board;
                        this.refresh_dashboard(cx);
                    }
                    // The engine's reason is shown as it is; the form stays.
                    Err(e) => this.new_task_message = Some(e.to_string()),
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    /// Asks the person to confirm an action on the open task or project.
    fn ask_action(&mut self, action: PendingAction, cx: &mut Context<Self>) {
        if !self.connected() {
            return;
        }
        self.pending = match (action, self.nav.current().cloned()) {
            (PendingAction::Task(a), Some(Link::Task(name))) => {
                Some(Pending::task_action(a, &name))
            }
            (PendingAction::Project(a), Some(Link::Project(id))) => {
                Some(Pending::project_action(a, &id))
            }
            _ => return,
        };
        cx.notify();
    }

    fn dismiss_pending(&mut self, cx: &mut Context<Self>) {
        self.pending = None;
        cx.notify();
    }

    fn run_pending(&mut self, cx: &mut Context<Self>) {
        let (Some(p), Some(settings)) = (self.pending.take(), self.settings.clone()) else {
            return;
        };
        self.action_notice = Some("Working...".into());
        cx.notify();
        let (target, action) = (p.target.clone(), p.action);
        let task = cx.background_executor().spawn(async move {
            let client = Client::new(settings);
            match action {
                PendingAction::Task(a) => client.task_action(&target, a),
                PendingAction::Project(a) => client.project_action(&target, a),
            }
        });
        cx.spawn(async move |this, cx| {
            let result = task.await;
            this.update(cx, |this, cx| {
                this.action_notice = Some(match result {
                    Ok(done) => done.message,
                    Err(e) => e.to_string(),
                });
                if let Some(link) = this.nav.current().cloned() {
                    this.load_detail(link, cx);
                }
                this.refresh_dashboard(cx);
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    fn form(&self, cx: &App) -> Form {
        Form {
            host: self.host.read(cx).value().to_string(),
            port: self.port.read(cx).value().to_string(),
            token: self.token.read(cx).value().to_string(),
        }
    }

    fn connect(&mut self, cx: &mut Context<Self>) {
        if self.busy {
            return;
        }
        let settings = match self.form(cx).validate() {
            Ok(s) => s,
            Err(e) => {
                self.message = Some(e.to_string());
                cx.notify();
                return;
            }
        };
        self.busy = true;
        self.message = Some("Connecting...".into());
        cx.notify();
        let tested = settings.clone();
        let task = cx
            .background_executor()
            .spawn(async move { test_connection(&tested) });
        cx.spawn(async move |this, cx| {
            let result = task.await;
            this.update(cx, |this, cx| {
                this.busy = false;
                match result {
                    Ok(_) => {
                        this.message =
                            save_settings(&settings_file(), this.secrets.as_ref(), &settings)
                                .err()
                                .map(|e| {
                                    format!("connected, but the settings were not saved: {e}")
                                });
                        this.folder = None;
                        this.enter_main(settings, cx);
                    }
                    Err(e) => this.message = Some(e.to_string()),
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    /// True when the server is paired and answers: writes and Claude sessions need it.
    fn connected(&self) -> bool {
        self.settings.is_some() && self.state == ConnectionState::Connected
    }

    fn enter_main(&mut self, settings: ConnectionSettings, cx: &mut Context<Self>) {
        self.settings = Some(settings);
        self.epoch += 1;
        self.state = ConnectionState::Connected;
        self.banner = None;
        self.screen = Screen::Main;
        self.watch(cx);
    }

    /// Opens the native folder picker, then connects to the chosen folder.
    fn choose_folder(&mut self, cx: &mut Context<Self>) {
        if self.folder_busy {
            return;
        }
        let picked = cx.prompt_for_paths(PathPromptOptions {
            files: false,
            directories: true,
            multiple: false,
            prompt: Some("Choose the factory folder".into()),
        });
        cx.spawn(async move |this, cx| {
            if let Ok(Ok(Some(paths))) = picked.await {
                if let Some(path) = paths.into_iter().next() {
                    this.update(cx, |this, cx| this.connect_to_folder(path, cx))
                        .ok();
                }
            }
        })
        .detach();
    }

    /// Opens a factory folder: the pages read its files at once and keep
    /// reading them as they change; pairing runs in the background and only
    /// decides whether control is available.
    fn connect_to_folder(&mut self, folder: PathBuf, cx: &mut Context<Self>) {
        if let Err(m) = validate_folder(&folder) {
            self.folder_message = Some(m);
            cx.notify();
            return;
        }
        self.folder_message = None;
        self.recent.push(&folder.to_string_lossy());
        // The recent list is a convenience: a failed save is not worth a message.
        let _ = self.recent.save(&recent_file());
        self.folder = Some(folder);
        self.settings = None;
        self.state = ConnectionState::Lost("not paired".into());
        self.banner = Some("Control is not connected: pairing...".into());
        self.epoch += 1;
        self.folder_epoch += 1;
        self.snapshot = None;
        self.dashboard = pages::dashboard::Data::Loading;
        self.board = pages::board::Data::Loading;
        self.graph = pages::graph::Data::Loading;
        self.log = LogView::default();
        self.log_seen.clear();
        self.screen = Screen::Main;
        self.reload_snapshot(cx);
        self.reload_log(cx);
        self.follow_folder(cx);
        self.pair_folder(cx);
        self.keep_paired(cx);
        cx.notify();
    }

    /// Pairs the open folder in the background. A failure becomes the banner.
    fn pair_folder(&mut self, cx: &mut Context<Self>) {
        let (Some(folder), false) = (self.folder.clone(), self.pairing) else {
            return;
        };
        self.pairing = true;
        let epoch = self.folder_epoch;
        let secrets = self.secrets.clone();
        let path = folder.clone();
        let task = cx
            .background_executor()
            .spawn(async move { connect_folder(&path, secrets.as_ref(), now_ms()) });
        cx.spawn(async move |this, cx| {
            let result = task.await;
            this.update(cx, |this, cx| {
                this.pairing = false;
                // Another folder was opened meanwhile: this answer is not for it.
                if this.folder_epoch != epoch {
                    return;
                }
                match result {
                    Ok(c) => {
                        this.enter_main(c.settings, cx);
                        this.banner = c.warning;
                        this.refresh_control(cx);
                    }
                    Err(p) => {
                        if !this.connected() {
                            this.settings = None;
                        }
                        this.banner = Some(control_banner(&p));
                    }
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    /// Tries to pair again every few seconds while control is not connected,
    /// so the buttons enable once the server is up, without restarting the app.
    fn keep_paired(&mut self, cx: &mut Context<Self>) {
        let epoch = self.folder_epoch;
        cx.spawn(async move |this, cx| loop {
            cx.background_executor().timer(Duration::from_secs(5)).await;
            let alive = this
                .update(cx, |this, cx| {
                    if !matches!(this.screen, Screen::Main) || this.folder_epoch != epoch {
                        return false;
                    }
                    if !this.connected() {
                        this.pair_folder(cx);
                    }
                    true
                })
                .unwrap_or(false);
            if !alive {
                break;
            }
        })
        .detach();
    }

    /// Reads the folder's files in the background and shows them.
    fn reload_snapshot(&mut self, cx: &mut Context<Self>) {
        let Some(folder) = self.folder.clone() else {
            return;
        };
        let epoch = self.folder_epoch;
        let task = cx
            .background_executor()
            .spawn(async move { Snapshot::read(&folder) });
        cx.spawn(async move |this, cx| {
            let snapshot = task.await;
            this.update(cx, |this, cx| {
                if this.folder_epoch != epoch {
                    return;
                }
                this.graph_source = Some((snapshot.graph().clone(), snapshot.tasks().to_vec()));
                this.rebuild_graph();
                this.board = pages::board::Data::Ready(Box::new(BoardData {
                    tasks: snapshot.tasks().to_vec(),
                    dashboard: snapshot.dashboard().clone(),
                }));
                this.dashboard = pages::dashboard::Data::Ready(snapshot.dashboard_view());
                this.snapshot = Some(snapshot);
                if this.page == Page::Detail {
                    if let Some(link) = this.nav.current().cloned() {
                        this.load_detail(link, cx);
                    }
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    /// Reads the end of the dispatcher log file and adds the lines not shown yet.
    fn reload_log(&mut self, cx: &mut Context<Self>) {
        let Some(folder) = self.folder.clone() else {
            return;
        };
        let epoch = self.folder_epoch;
        let task = cx.background_executor().spawn(async move {
            tail_lines(&folder.join(".dispatcher").join("dispatcher.log"), 200)
        });
        cx.spawn(async move |this, cx| {
            let now = task.await;
            this.update(cx, |this, cx| {
                if this.folder_epoch != epoch {
                    return;
                }
                let fresh = new_lines(&this.log_seen, &now).to_vec();
                this.log_seen = now;
                let first = !this.log.is_loaded();
                this.log.mark_loaded();
                if fresh.is_empty() {
                    if first {
                        cx.notify();
                    }
                    return;
                }
                for line in fresh {
                    this.log.push(line);
                }
                if this.log.follows() {
                    let max = this.log_scroll.max_offset();
                    this.log_scroll.set_offset(point(px(0.), -max.y));
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    /// Follows the folder's files: reloads what the watcher reports, and the
    /// whole snapshot now and then because a stopped dispatcher writes nothing.
    fn follow_folder(&mut self, cx: &mut Context<Self>) {
        let Some(folder) = self.folder.clone() else {
            return;
        };
        let epoch = self.folder_epoch;
        let (watcher, events) = FolderWatcher::start(&folder, WatchConfig::default());
        cx.spawn(async move |this, cx| {
            // Held here: dropping the watcher stops its thread when the loop ends.
            let _watcher = watcher;
            let mut ticks = 0u32;
            loop {
                cx.background_executor()
                    .timer(Duration::from_millis(300))
                    .await;
                ticks += 1;
                let (mut snapshot, mut log) = (ticks.is_multiple_of(100), false);
                while let Ok(e) = events.try_recv() {
                    match e {
                        WatchEvent::TasksChanged | WatchEvent::StateChanged => snapshot = true,
                        WatchEvent::LogAppended => log = true,
                    }
                }
                let alive = this
                    .update(cx, |this, cx| {
                        if !matches!(this.screen, Screen::Main) || this.folder_epoch != epoch {
                            return false;
                        }
                        if snapshot {
                            this.reload_snapshot(cx);
                        }
                        if log {
                            this.reload_log(cx);
                        }
                        true
                    })
                    .unwrap_or(false);
                if !alive {
                    break;
                }
            }
        })
        .detach();
    }

    /// Checks the server every few seconds so a lost connection shows.
    fn watch(&mut self, cx: &mut Context<Self>) {
        let Some(settings) = self.settings.clone() else {
            return;
        };
        let epoch = self.epoch;
        cx.spawn(async move |this, cx| loop {
            cx.background_executor().timer(Duration::from_secs(5)).await;
            let s = settings.clone();
            let result = cx
                .background_executor()
                .spawn(async move { test_connection(&s) })
                .await;
            let state = ConnectionState::from_check(&result);
            let alive = this
                .update(cx, |this, cx| {
                    if !matches!(this.screen, Screen::Main) || this.epoch != epoch {
                        return false;
                    }
                    if this.state != state {
                        this.state = state;
                        cx.notify();
                    }
                    true
                })
                .unwrap_or(false);
            if !alive {
                break;
            }
        })
        .detach();
    }

    /// Reads the folder's files again. The pages never ask the server.
    fn refresh_dashboard(&mut self, cx: &mut Context<Self>) {
        if self.folder.is_some() {
            self.reload_snapshot(cx);
        }
    }

    /// Lays the graph out again for the current project focus.
    fn rebuild_graph(&mut self) {
        let Some((graph, tasks)) = &self.graph_source else {
            return;
        };
        let view: GraphView =
            factory_control_core::graph_view::build(graph, tasks, self.graph_focus.as_deref());
        self.graph = pages::graph::Data::Ready {
            projects: factory_control_core::focus_choices(tasks),
            view: Box::new(view),
        };
    }

    /// Opens a task or project from a list page.
    fn open_link(&mut self, link: Link, cx: &mut Context<Self>) {
        self.action_notice = None;
        self.detail_log_open = false;
        self.nav.open_from(self.page, link.clone());
        self.page = Page::Detail;
        self.load_detail(link, cx);
    }

    /// Follows a dependency link on the detail page.
    fn follow_link(&mut self, link: Link, cx: &mut Context<Self>) {
        self.detail_log_open = false;
        self.nav.follow(link.clone());
        self.load_detail(link, cx);
    }

    /// Goes back to the previous task or project, or to the page before.
    fn go_back(&mut self, cx: &mut Context<Self>) {
        self.detail_log_open = false;
        match self.nav.back() {
            Back::Link(link) => self.load_detail(link, cx),
            Back::Page(page) => {
                self.page = page;
                cx.notify();
            }
        }
    }

    fn toggle_detail_log(&mut self, cx: &mut Context<Self>) {
        self.detail_log_open = !self.detail_log_open;
        cx.notify();
    }

    fn load_detail(&mut self, link: Link, cx: &mut Context<Self>) {
        if self.folder.is_some() {
            self.detail = match &self.snapshot {
                // The snapshot arrives soon; it shows the page then.
                None => pages::detail::Data::Loading,
                Some(snap) => match snap.detail(&link) {
                    Ok(v) => pages::detail::Data::Ready(Box::new(v)),
                    Err(e) => pages::detail::Data::Failed(e),
                },
            };
            cx.notify();
            return;
        }
        self.detail = pages::detail::Data::Loading;
        cx.notify();
    }

    /// Reads the container's state and, when it runs, the dispatcher's.
    fn refresh_control(&mut self, cx: &mut Context<Self>) {
        let Some(folder) = self.folder.clone() else {
            self.control = pages::control::Data::NoFolder;
            cx.notify();
            return;
        };
        if !self.connected() {
            // Control needs the server: connect now instead of waiting for the timer.
            self.pair_folder(cx);
        }
        let settings = self.settings.clone();
        let task = cx.background_executor().spawn(async move {
            let container = BoxControl::new(SystemRunner, control_config(&folder)).state();
            let dispatcher = match (&container, settings) {
                (Ok(BoxState::Running), Some(s)) => Client::new(s).dispatcher().ok(),
                _ => None,
            };
            (container, dispatcher)
        });
        cx.spawn(async move |this, cx| {
            let (container, dispatcher) = task.await;
            this.update(cx, |this, cx| {
                this.control = pages::control::Data::Ready(ControlView::build(
                    &container,
                    dispatcher.as_ref(),
                ));
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    /// Starts the box with a new token, waits for the server, then connects to it.
    fn control_start(&mut self, cx: &mut Context<Self>) {
        let (Some(folder), false) = (self.folder.clone(), self.control_busy) else {
            return;
        };
        self.control_busy = true;
        self.control_notice = Some("Starting the container...".into());
        cx.notify();
        let config = control_config(&folder);
        let port = config.port;
        let task = cx.background_executor().spawn(async move {
            let token = BoxControl::new(SystemRunner, config)
                .start()
                .map_err(|e| e.to_string())?;
            let settings = ConnectionSettings::new("127.0.0.1", port, token.expose());
            wait_for_server(&settings, 30, Duration::from_secs(1))?;
            Ok::<_, String>(settings)
        });
        cx.spawn(async move |this, cx| {
            let result = task.await;
            this.update(cx, |this, cx| {
                this.control_busy = false;
                match result {
                    Ok(settings) => {
                        this.control_notice =
                            save_settings(&settings_file(), this.secrets.as_ref(), &settings)
                                .err()
                                .map(|e| format!("connected, but the settings were not saved: {e}"))
                                .or(Some(
                                    "The container is running and the app is connected.".into(),
                                ));
                        this.enter_main(settings, cx);
                    }
                    Err(e) => this.control_notice = Some(e),
                }
                this.refresh_control(cx);
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    fn control_ask_stop(&mut self, cx: &mut Context<Self>) {
        self.stop_confirm = Some(confirm_stop());
        cx.notify();
    }

    fn control_dismiss_stop(&mut self, cx: &mut Context<Self>) {
        self.stop_confirm = None;
        cx.notify();
    }

    fn control_stop(&mut self, cx: &mut Context<Self>) {
        self.stop_confirm = None;
        let (Some(folder), false) = (self.folder.clone(), self.control_busy) else {
            return;
        };
        self.control_busy = true;
        self.control_notice = Some("Stopping the container...".into());
        cx.notify();
        let task = cx.background_executor().spawn(async move {
            BoxControl::new(SystemRunner, control_config(&folder))
                .stop()
                .map_err(|e| e.to_string())
        });
        cx.spawn(async move |this, cx| {
            let result = task.await;
            this.update(cx, |this, cx| {
                this.control_busy = false;
                match result {
                    Ok(()) => {
                        this.state = ConnectionState::Lost("the container was stopped".into());
                        this.control_notice = Some("The container is stopped.".into());
                    }
                    Err(e) => this.control_notice = Some(e),
                }
                this.refresh_control(cx);
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    /// Pauses or resumes the dispatcher through the server.
    fn control_pause(&mut self, pause: bool, cx: &mut Context<Self>) {
        let (Some(settings), false) = (self.settings.clone(), self.control_busy) else {
            self.pair_folder(cx);
            self.control_notice = Some("Connecting to the server, try again in a moment.".into());
            cx.notify();
            return;
        };
        self.control_busy = true;
        cx.notify();
        let task = cx.background_executor().spawn(async move {
            let client = Client::new(settings);
            if pause {
                client.pause_dispatcher()
            } else {
                client.resume_dispatcher()
            }
        });
        cx.spawn(async move |this, cx| {
            let result = task.await;
            this.update(cx, |this, cx| {
                this.control_busy = false;
                this.control_notice = Some(match result {
                    Ok(d) => d.message,
                    Err(e) => e.to_string(),
                });
                this.refresh_control(cx);
                this.refresh_dashboard(cx);
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    fn render_page(&mut self, mode: theme::Mode, cx: &mut Context<Self>) -> AnyElement {
        let connected = self.connected();
        match self.page {
            Page::Dashboard => {
                pages::dashboard::render(mode, &self.dashboard, cx, Self::open_link).into_any_element()
            }
            Page::Board => {
                let text = self.board_text.read(cx).value().to_string();
                pages::board::render(
                    mode,
                    &self.board,
                    &self.board_project,
                    &self.board_text,
                    &text,
                    cx,
                    Self::open_link,
                    |this, project, cx| {
                        this.board_project = project;
                        cx.notify();
                    },
                )
                .into_any_element()
            }
            Page::Detail => pages::detail::render(
                &self.detail,
                cx,
                Self::go_back,
                Self::follow_link,
                &self.action_notice,
                connected,
                Self::ask_action,
                mode,
                self.detail_log_open,
                Self::toggle_detail_log,
            )
            .into_any_element(),
            Page::Graph => pages::graph::render(
                mode,
                &self.graph,
                &self.graph_focus,
                self.viewport,
                cx,
                Self::open_link,
                |this, focus, cx| {
                    this.graph_focus = focus;
                    this.viewport = Viewport::default();
                    this.rebuild_graph();
                    cx.notify();
                },
                |this, change, cx| {
                    change(&mut this.viewport);
                    cx.notify();
                },
            )
            .into_any_element(),
            Page::NewTask => match &self.new_task {
                Some(inputs) => pages::forms::render(
                    mode,
                    inputs,
                    &self.new_task_message,
                    self.new_task_busy,
                    connected,
                    cx,
                    Self::submit_new_task,
                    |this, cx| this.start_with_claude(SessionFlow::Task, cx),
                    |this, cx| this.close_forms(cx),
                )
                .into_any_element(),
                None => div().into_any_element(),
            },
            Page::NewProject => match &self.new_project {
                Some(inputs) => pages::forms::render_project(
                    mode,
                    inputs,
                    &self.new_project_message,
                    self.new_project_busy,
                    connected,
                    cx,
                    Self::submit_new_project,
                    |this, cx| this.start_with_claude(SessionFlow::Project, cx),
                    |this, cx| this.close_forms(cx),
                )
                .into_any_element(),
                None => div().into_any_element(),
            },
            Page::Chat => pages::chat::render(
                mode,
                self.chat_busy,
                &self.chat,
                &self.chat_chosen,
                &self.chat_questions,
                &self.chat_past,
                &self.chat_notice,
                &self.chat_text,
                &self.chat_scroll,
                connected,
                cx,
                Self::open_link,
                pages::chat::Actions {
                    send: Self::chat_send,
                    stop: Self::chat_stop,
                    new_chat: Self::chat_new,
                    open: Self::chat_open,
                    toggle: Self::question_toggle,
                    submit: Self::question_submit,
                    pick_file: Self::chat_pick_file,
                },
            )
            .into_any_element(),
            Page::Control => pages::control::render(
                mode,
                &self.control,
                self.control_busy,
                connected,
                Some(self.banner.as_deref().unwrap_or(
                    "Control is not connected. Start the container on the Control page, or run `pair` for the factory.",
                )),
                self.alert_open,
                self.control_notice.as_deref(),
                cx,
                pages::control::Actions {
                    refresh: Self::refresh_control,
                    start: Self::control_start,
                    stop: Self::control_ask_stop,
                    pause: |this, cx| this.control_pause(true, cx),
                    resume: |this, cx| this.control_pause(false, cx),
                    toggle_alert: |this, cx| {
                        this.alert_open = !this.alert_open;
                        cx.notify();
                    },
                },
            )
            .into_any_element(),
            Page::Ideas => {
                let ideas = self
                    .snapshot
                    .as_ref()
                    .map(|s| s.folder.ideas.as_slice())
                    .unwrap_or_default();
                pages::ideas::render(
                    ideas,
                    &self.idea_selected,
                    cx,
                    |this, id, cx| {
                        this.idea_selected = Some(id);
                        cx.notify();
                    },
                    Self::open_link,
                    connected,
                    self.idea_message.as_deref(),
                    Self::discuss_idea,
                )
                .into_any_element()
            }
            Page::Log => {
                let text = self.log_text.read(cx).value().to_string();
                pages::log::render(
                    mode,
                    &self.log,
                    &self.log_text,
                    &text,
                    &self.log_scroll,
                    cx,
                    |this, cx| {
                        this.log.toggle_pause();
                        cx.notify();
                    },
                    |this, cx| {
                        this.log.toggle_follow();
                        if this.log.follows() {
                            let max = this.log_scroll.max_offset();
                            this.log_scroll.set_offset(point(px(0.), -max.y));
                        }
                        cx.notify();
                    },
                )
                .into_any_element()
            }
        }
    }

    fn render_folder(&mut self, cx: &mut Context<Self>) -> Div {
        let recent: Vec<String> = self.recent.folders.clone();
        div()
            .size_full()
            .flex()
            .items_center()
            .justify_center()
            .child(
                div()
                    .w(px(460.))
                    .flex()
                    .flex_col()
                    .gap_3()
                    .child(div().text_xl().child("Choose the factory folder"))
                    .child(
                        Button::new("choose-folder")
                            .primary()
                            .label("Choose folder...")
                            .loading(self.folder_busy)
                            .on_click(cx.listener(|this, _, _, cx| this.choose_folder(cx))),
                    )
                    .children((!recent.is_empty()).then(|| div().child("Recent folders")))
                    .children(recent.into_iter().enumerate().map(|(i, folder)| {
                        let path = PathBuf::from(&folder);
                        Button::new(("recent-folder", i))
                            .label(folder)
                            .on_click(cx.listener(move |this, _, _, cx| {
                                this.connect_to_folder(path.clone(), cx)
                            }))
                    }))
                    .children(self.folder_message.clone().map(|m| div().child(m)))
                    .child(
                        Button::new("manual")
                            .label("Connect manually (host, port, token)")
                            .on_click(cx.listener(|this, _, _, cx| {
                                this.screen = Screen::Connect;
                                cx.notify();
                            })),
                    ),
            )
    }

    fn render_connect(&mut self, cx: &mut Context<Self>) -> Div {
        div()
            .size_full()
            .flex()
            .items_center()
            .justify_center()
            .child(
                div()
                    .w(px(360.))
                    .flex()
                    .flex_col()
                    .gap_3()
                    .child(div().text_xl().child("Connect to a factory"))
                    .child(Input::new(&self.host))
                    .child(Input::new(&self.port))
                    .child(Input::new(&self.token))
                    .child(
                        Button::new("connect")
                            .primary()
                            .label("Connect")
                            .loading(self.busy)
                            .on_click(cx.listener(|this, _, _, cx| this.connect(cx))),
                    )
                    .child(
                        Button::new("back-to-folder")
                            .label("Choose a factory folder instead")
                            .on_click(cx.listener(|this, _, _, cx| {
                                this.screen = Screen::Folder;
                                cx.notify();
                            })),
                    )
                    .children(self.message.clone().map(|m| div().child(m))),
            )
    }

    fn render_main(&mut self, mode: theme::Mode, cx: &mut Context<Self>) -> Div {
        let items = SIDEBAR_PAGES.into_iter().map(|(page, icon)| {
            let active = page == self.page;
            let accent = rgba(theme::sidebar_accent(mode));
            sidebar_row(icon, page.title(), mode, active)
                .id(page.title())
                .cursor_pointer()
                .when(!active, |d| {
                    d.hover(|h| h.bg(rgba(theme::sidebar_hover_bg(mode))))
                })
                .border_l_2()
                .border_color(if active { accent } else { rgba(0x00000000) })
                .on_click(cx.listener(move |this, _, _, cx| {
                    if page == Page::Chat {
                        this.refresh_chats(cx);
                    }
                    if page == Page::Control {
                        this.refresh_control(cx);
                    }
                    this.page = page;
                    cx.notify();
                }))
        });
        let view = cx.entity();
        // The button's own icon and label are centred inside it, so the row is passed as
        // custom content: a full-width left-aligned row.
        let new_button = Button::new("sidebar-new")
            .outline()
            .w_full()
            .h(px(theme::SIDEBAR_ROW_HEIGHT))
            .px_2()
            .child(sidebar_row(IconName::Plus, "New", mode, false).w_full())
            .dropdown_menu(move |menu, _, _| {
                let task_view = view.clone();
                let project_view = view.clone();
                menu.item(
                    PopupMenuItem::new("New task").on_click(move |_, window, cx| {
                        task_view.update(cx, |this, cx| {
                            if this.new_task.is_none() {
                                this.open_new_task(window, cx);
                            } else {
                                this.page = Page::NewTask;
                                cx.notify();
                            }
                        });
                    }),
                )
                .item(
                    PopupMenuItem::new("New project").on_click(move |_, window, cx| {
                        project_view.update(cx, |this, cx| {
                            if this.new_project.is_none() {
                                this.open_new_project(window, cx);
                            } else {
                                this.page = Page::NewProject;
                                cx.notify();
                            }
                        });
                    }),
                )
            });
        let tag = ConnectionTag::from_flags(self.connected(), self.pairing);
        let mode = if gpui_kit::component::Theme::global(cx).mode.is_dark() {
            theme::Mode::Dark
        } else {
            theme::Mode::Light
        };
        let status_bar = widgets::status_bar::render(tag, mode);
        let body = div()
            .flex_1()
            .min_h_0()
            .flex()
            .child(
                div()
                    .w(px(SIDEBAR_WIDTH))
                    .flex_none()
                    .bg(rgb(theme::sidebar_surface(mode)))
                    .border_r_1()
                    .border_color(rgb(theme::sidebar_border(mode)))
                    .shadow_sm()
                    .p_2()
                    .flex()
                    .flex_col()
                    .gap_1()
                    .child(new_button)
                    .children(items),
            )
            .child(
                div()
                    .flex_1()
                    .min_w_0()
                    .min_h_0()
                    .flex()
                    .flex_col()
                    .child(self.render_page(mode, cx)),
            );
        div()
            .size_full()
            .flex()
            .flex_col()
            .child(body)
            .child(status_bar)
            .children(match &self.pending {
                Some(p) => Some(widgets::confirm::render(
                    mode,
                    &p.confirmation,
                    cx,
                    Self::run_pending,
                    Self::dismiss_pending,
                )),
                None => None,
            })
            .children(self.stop_confirm.as_ref().map(|c| {
                widgets::confirm::render(
                    mode,
                    c,
                    cx,
                    Self::control_stop,
                    Self::control_dismiss_stop,
                )
            }))
    }
}

/// One left-aligned sidebar row: icon, then label, fixed height and padding.
fn sidebar_row(icon: IconName, label: &str, mode: theme::Mode, active: bool) -> Div {
    let color = if active {
        theme::sidebar_accent(mode)
    } else {
        theme::sidebar_text(mode)
    };
    div()
        .w_full()
        .h(px(theme::SIDEBAR_ROW_HEIGHT))
        .px_2()
        .flex()
        .flex_row()
        .items_center()
        .justify_start()
        .gap_2()
        .rounded(px(theme::SIDEBAR_ROW_RADIUS))
        .text_color(rgb(color))
        .when(active, |d| d.bg(rgba(theme::sidebar_active_bg(mode))))
        .child(Icon::new(icon).size_4())
        .child(div().child(label.to_string()))
}

impl Render for AppShell {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        self.sync_questions(window, cx);
        match self.screen {
            Screen::Folder => self.render_folder(cx),
            Screen::Connect => self.render_connect(cx),
            Screen::Main => self.render_main(window_mode(window), cx),
        }
    }
}

/// The look before the system appearance is known: dark.
/// The window's light or dark look, for the shared widgets' status colors.
fn window_mode(window: &Window) -> theme::Mode {
    match window.appearance() {
        WindowAppearance::Light | WindowAppearance::VibrantLight => theme::Mode::Light,
        _ => theme::Mode::Dark,
    }
}

fn default_theme_mode() -> gpui_kit::component::ThemeMode {
    gpui_kit::component::ThemeMode::Dark
}

fn main() {
    gpui_kit::application().run(|cx| {
        gpui_kit::init(cx);
        // The shared theme starts dark; the window then follows the system.
        gpui_kit::component::Theme::change(default_theme_mode(), None, cx);
        let options = WindowOptions {
            titlebar: Some(TitlebarOptions {
                title: Some(factory_control_core::app_title("").into()),
                ..Default::default()
            }),
            ..Default::default()
        };
        gpui_kit::open_window(options, cx, |window, cx| {
            gpui_kit::component::Theme::sync_system_appearance(Some(&mut *window), cx);
            // Keep following the Mac's light or dark setting while running.
            window
                .observe_window_appearance(|window, cx| {
                    gpui_kit::component::Theme::sync_system_appearance(Some(window), cx);
                })
                .detach();
            let view = cx.new(|cx| AppShell::new(window, cx));
            cx.new(|cx| Root::new(view, window, cx))
        })
        .expect("failed to open the window");
    });
}

#[cfg(test)]
mod theme_tests {
    use super::default_theme_mode;

    #[test]
    fn theme_starts_dark() {
        assert!(default_theme_mode().is_dark());
    }
}

#[cfg(test)]
mod sidebar_tests {
    use super::SIDEBAR_PAGES;
    use factory_control_core::Page;

    #[test]
    fn sidebar_lists_only_the_seven_pages() {
        let pages: Vec<Page> = SIDEBAR_PAGES.iter().map(|p| p.0).collect();
        assert_eq!(
            pages,
            [
                Page::Dashboard,
                Page::Board,
                Page::Graph,
                Page::Ideas,
                Page::Log,
                Page::Control,
                Page::Chat
            ]
        );
    }
}
