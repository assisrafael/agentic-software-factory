mod keychain;
mod pages;

use factory_control_core::{
    load_settings, save_settings, test_connection, ConnectionSettings, ConnectionState, Form, Page,
    SecretStore,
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
            .child(pages::placeholder(self.page))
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
