mod keychain;
mod pages;

use factory_control_core::{
    load_settings, save_settings, test_connection, BoardData, Client, ConnectionSettings,
    ConnectionState, DashboardView, Form, Link, Page, SecretStore, StreamMessage,
};
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::input::{Input, InputState};
use gpui_kit::component::Root;
use gpui_kit::*;
use std::path::PathBuf;
use std::rc::Rc;
use std::time::Duration;

/// Where host and port are remembered (the token is not in this file).
fn settings_file() -> PathBuf {
    let base = std::env::var_os("XDG_CONFIG_HOME")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".config")))
        .unwrap_or_else(std::env::temp_dir);
    base.join("factory-control").join("connection.json")
}

enum Screen {
    Connect,
    Main,
}

struct AppShell {
    screen: Screen,
    page: Page,
    state: ConnectionState,
    settings: Option<ConnectionSettings>,
    secrets: Rc<keychain::Keychain>,
    host: Entity<InputState>,
    port: Entity<InputState>,
    token: Entity<InputState>,
    message: Option<String>,
    busy: bool,
    dashboard: pages::dashboard::Data,
    board: pages::board::Data,
    board_project: Option<String>,
    board_text: Entity<InputState>,
    /// The task or project the person opened from a list.
    selected: Option<Link>,
}

impl AppShell {
    fn new(window: &mut Window, cx: &mut Context<Self>) -> Self {
        let secrets = Rc::new(keychain::Keychain::new());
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
        Self {
            screen: Screen::Connect,
            page: Page::default(),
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
            selected: None,
        }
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
                        this.settings = Some(settings);
                        this.state = ConnectionState::Connected;
                        this.screen = Screen::Main;
                        this.watch(cx);
                        this.follow_changes(cx);
                    }
                    Err(e) => this.message = Some(e.to_string()),
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    /// Checks the server every few seconds so a lost connection shows.
    fn watch(&mut self, cx: &mut Context<Self>) {
        let Some(settings) = self.settings.clone() else {
            return;
        };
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
                    if !matches!(this.screen, Screen::Main) {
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

    fn refresh_dashboard(&mut self, cx: &mut Context<Self>) {
        let Some(settings) = self.settings.clone() else {
            return;
        };
        let task = cx.background_executor().spawn(async move {
            let client = Client::new(settings);
            let dashboard = client.dashboard()?;
            let tasks = client.tasks().map(|t| t.tasks);
            Ok::<_, factory_control_core::ClientError>((dashboard, tasks))
        });
        cx.spawn(async move |this, cx| {
            let result = task.await;
            this.update(cx, |this, cx| {
                match result {
                    Ok((d, tasks)) => {
                        this.board = match tasks {
                            Ok(tasks) => pages::board::Data::Ready(BoardData {
                                tasks,
                                dashboard: d.clone(),
                            }),
                            Err(e) => pages::board::Data::Failed(e.to_string()),
                        };
                        this.dashboard =
                            pages::dashboard::Data::Ready(DashboardView::from_dashboard(&d));
                    }
                    Err(e) => {
                        this.board = pages::board::Data::Failed(e.to_string());
                        this.dashboard = pages::dashboard::Data::Failed(e.to_string());
                    }
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    /// Reads the server's change events and refetches the dashboard when the
    /// stream (re)connects or reports a change.
    fn follow_changes(&mut self, cx: &mut Context<Self>) {
        let Some(settings) = self.settings.clone() else {
            return;
        };
        self.dashboard = pages::dashboard::Data::Loading;
        let reader = Client::new(settings).follow_events();
        cx.spawn(async move |this, cx| loop {
            cx.background_executor()
                .timer(Duration::from_millis(500))
                .await;
            let mut refresh = false;
            while let Some(msg) = reader.try_recv() {
                match msg {
                    StreamMessage::Connected => refresh = true,
                    StreamMessage::Change(e) => refresh |= e.kind == "dashboard",
                    _ => {}
                }
            }
            let alive = this
                .update(cx, |this, cx| {
                    if !matches!(this.screen, Screen::Main) {
                        return false;
                    }
                    if refresh {
                        this.refresh_dashboard(cx);
                    }
                    true
                })
                .unwrap_or(false);
            if !alive || reader.is_finished() {
                break;
            }
        })
        .detach();
    }

    fn open_link(&mut self, link: Link, cx: &mut Context<Self>) {
        self.selected = Some(link);
        self.page = Page::Detail;
        cx.notify();
    }

    fn render_page(&mut self, cx: &mut Context<Self>) -> AnyElement {
        match self.page {
            Page::Dashboard => {
                pages::dashboard::render(&self.dashboard, cx, Self::open_link).into_any_element()
            }
            Page::Board => {
                let text = self.board_text.read(cx).value().to_string();
                pages::board::render(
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
            Page::Detail if self.selected.is_some() => {
                let what = match self.selected.as_ref().unwrap() {
                    Link::Task(n) => format!("Task {n}"),
                    Link::Project(p) => format!("Project {p}"),
                };
                div().flex_1().p_6().child(what).into_any_element()
            }
            page => pages::placeholder(page).into_any_element(),
        }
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
                    .children(self.message.clone().map(|m| div().child(m))),
            )
    }

    fn render_main(&mut self, cx: &mut Context<Self>) -> Div {
        let items = Page::ALL.iter().map(|&page| {
            let button = Button::new(page.title())
                .label(page.title())
                .on_click(cx.listener(move |this, _, _, cx| {
                    this.page = page;
                    cx.notify();
                }));
            if page == self.page {
                button.primary()
            } else {
                button.ghost()
            }
        });
        let status = div().child(self.state.label());
        div()
            .size_full()
            .flex()
            .child(
                div()
                    .w(px(180.))
                    .p_2()
                    .flex()
                    .flex_col()
                    .gap_1()
                    .children(items)
                    .child(status),
            )
            .child(self.render_page(cx))
    }
}

impl Render for AppShell {
    fn render(&mut self, _: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        match self.screen {
            Screen::Connect => self.render_connect(cx),
            Screen::Main => self.render_main(cx),
        }
    }
}

fn main() {
    gpui_kit::application().run(|cx| {
        gpui_kit::init(cx);
        let options = WindowOptions {
            titlebar: Some(TitlebarOptions {
                title: Some(factory_control_core::app_title("").into()),
                ..Default::default()
            }),
            ..Default::default()
        };
        gpui_kit::open_window(options, cx, |window, cx| {
            let view = cx.new(|cx| AppShell::new(window, cx));
            cx.new(|cx| Root::new(view, window, cx))
        })
        .expect("failed to open the window");
    });
}
