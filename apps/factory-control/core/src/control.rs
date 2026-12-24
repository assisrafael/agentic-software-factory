//! Logic of the container and dispatcher control page: what the page shows
//! for each state, which buttons are enabled, the instruction for each missing
//! setup, and the settings used to start the box and connect to its server.

use crate::client::ConnectionSettings;
use crate::container::{BoxConfig, BoxState, Setup};
use crate::forms::Confirmation;
use crate::models::DispatcherState;
use std::path::{Path, PathBuf};
use std::time::Duration;

/// The buttons of the page.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Button {
    Start,
    Stop,
    Pause,
    Resume,
}

impl Button {
    pub const ALL: [Button; 4] = [Button::Start, Button::Stop, Button::Pause, Button::Resume];

    pub fn label(self) -> &'static str {
        match self {
            Self::Start => "Start container",
            Self::Stop => "Stop container",
            Self::Pause => "Pause dispatcher",
            Self::Resume => "Resume dispatcher",
        }
    }
}

/// What the page shows. Built from the container's state and, when the
/// server answers, the dispatcher's.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ControlView {
    pub container: String,
    pub dispatcher: String,
    /// Plain instructions when setup is missing; empty otherwise.
    pub instruction: Option<String>,
    pub start: bool,
    pub stop: bool,
    pub pause: bool,
    pub resume: bool,
}

impl ControlView {
    pub fn build(
        container: &Result<BoxState, Setup>,
        dispatcher: Option<&DispatcherState>,
    ) -> Self {
        let mut v = ControlView {
            container: String::new(),
            dispatcher: "unknown".into(),
            instruction: None,
            start: false,
            stop: false,
            pause: false,
            resume: false,
        };
        match container {
            Err(setup) => {
                v.container = "not ready".into();
                v.instruction = Some(setup_instruction(setup));
                // Starting is how the daemon-stopped case is fixed; failed commands may be retried.
                v.start = matches!(setup, Setup::DaemonStopped | Setup::Failed(_));
                return v;
            }
            Ok(BoxState::Stopped) => {
                v.container = "stopped".into();
                v.dispatcher = "stopped".into();
                v.start = true;
                return v;
            }
            Ok(BoxState::Running) => {
                v.container = "running".into();
                v.stop = true;
            }
        }
        match dispatcher {
            None => v.dispatcher = "unknown (the server does not answer)".into(),
            Some(d) if !d.running => v.dispatcher = "stopped".into(),
            Some(d) if d.paused => {
                v.dispatcher = "paused".into();
                v.resume = true;
            }
            Some(_) => {
                v.dispatcher = "running".into();
                v.pause = true;
            }
        }
        v
    }

    pub fn enabled(&self, b: Button) -> bool {
        match b {
            Button::Start => self.start,
            Button::Stop => self.stop,
            Button::Pause => self.pause,
            Button::Resume => self.resume,
        }
    }
}

/// The instruction for a missing setup, in plain words.
pub fn setup_instruction(setup: &Setup) -> String {
    match setup {
        Setup::ContainerToolMissing => {
            "Install Apple's container tool (https://github.com/apple/container), then check again."
                .into()
        }
        Setup::ClaudeBoxMissing => {
            "Install claude-box and make sure it is on the path, then check again.".into()
        }
        Setup::NoProfile => "Create the claude-box profile: open a terminal, run `claude-box init` for the factory folder and answer its questions (the first-run interview), then check again.".into(),
        Setup::DaemonStopped => {
            "The container daemon is not running. Press Start container, or run `container system start` in a terminal.".into()
        }
        Setup::Failed(m) => format!("A command failed: {m}"),
    }
}

/// Asked before stopping: the running agents end.
pub fn confirm_stop() -> Confirmation {
    Confirmation {
        title: "Stop the container".into(),
        message: "Every running agent ends, and the dispatcher and the server stop. Tasks in progress go back to waiting.".into(),
        confirm_label: "Stop container".into(),
        destructive: true,
    }
}

/// Port the server is published on.
pub const DEFAULT_PORT: u16 = 8787;

/// Splits a command line on spaces (no shell, no quoting).
fn words(text: &str) -> Vec<String> {
    text.split_whitespace().map(str::to_string).collect()
}

/// The box settings. `env` reads an environment variable (a closure so tests
/// need no process state). Overridable: FACTORY_CONTROL_CLAUDE_BOX,
/// FACTORY_CONTROL_BOX_CONFIG, FACTORY_CONTROL_DISPATCHER_CMD,
/// FACTORY_CONTROL_SERVER_CMD, FACTORY_CONTROL_PORT.
pub fn box_config(folder: &Path, home: &Path, env: impl Fn(&str) -> Option<String>) -> BoxConfig {
    let plugin = "/root/.claude/plugins/cache/software-factory/sf/0.1.0/dist";
    let config_dir = env("FACTORY_CONTROL_BOX_CONFIG")
        .map(PathBuf::from)
        .unwrap_or_else(|| home.join(".config").join("claude-box"));
    BoxConfig {
        claude_box: env("FACTORY_CONTROL_CLAUDE_BOX").unwrap_or_else(|| "claude-box".into()),
        folder: folder.to_path_buf(),
        config_dir,
        home: home.to_path_buf(),
        dispatcher_cmd: env("FACTORY_CONTROL_DISPATCHER_CMD")
            .map(|t| words(&t))
            .filter(|w| !w.is_empty())
            .unwrap_or_else(|| {
                vec![
                    "node".into(),
                    format!("{plugin}/dispatch.mjs"),
                    "run".into(),
                ]
            }),
        server_cmd: env("FACTORY_CONTROL_SERVER_CMD")
            .map(|t| words(&t))
            .filter(|w| !w.is_empty())
            .unwrap_or_else(|| vec!["node".into(), format!("{plugin}/server.mjs")]),
        port: env("FACTORY_CONTROL_PORT")
            .and_then(|p| p.parse().ok())
            .unwrap_or(DEFAULT_PORT),
    }
}

/// Waits until the server answers with `settings`, trying `attempts` times
/// with `pause` between them. Returns the last error when it never does.
pub fn wait_for_server(
    settings: &ConnectionSettings,
    attempts: u32,
    pause: Duration,
) -> Result<(), String> {
    let mut last = String::from("the server did not start");
    for i in 0..attempts {
        match crate::connection::test_connection(settings) {
            Ok(_) => return Ok(()),
            Err(e) => last = e.to_string(),
        }
        if i + 1 < attempts {
            std::thread::sleep(pause);
        }
    }
    Err(last)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn d(running: bool, paused: bool) -> DispatcherState {
        DispatcherState {
            running,
            paused,
            heartbeat_age: Some(1.0),
        }
    }

    fn flags(v: &ControlView) -> [bool; 4] {
        [v.start, v.stop, v.pause, v.resume]
    }

    #[test]
    fn each_missing_setup_has_its_own_instruction() {
        let all = [
            Setup::ContainerToolMissing,
            Setup::ClaudeBoxMissing,
            Setup::NoProfile,
            Setup::DaemonStopped,
        ];
        let texts: Vec<_> = all.iter().map(setup_instruction).collect();
        for (i, a) in texts.iter().enumerate() {
            for b in &texts[i + 1..] {
                assert_ne!(a, b);
            }
        }
        assert!(texts[0].contains("container tool"));
        assert!(texts[1].contains("claude-box"));
        assert!(texts[2].contains("claude-box init"));
        assert!(texts[3].contains("container system start"));
    }

    #[test]
    fn buttons_follow_state() {
        let v = ControlView::build(&Err(Setup::ContainerToolMissing), None);
        assert_eq!(flags(&v), [false; 4]);
        assert!(v.instruction.is_some());
        let v = ControlView::build(&Err(Setup::DaemonStopped), None);
        assert_eq!(flags(&v), [true, false, false, false]);
        let v = ControlView::build(&Ok(BoxState::Stopped), None);
        assert_eq!(flags(&v), [true, false, false, false]);
        assert!(v.instruction.is_none());
        let v = ControlView::build(&Ok(BoxState::Running), Some(&d(true, false)));
        assert_eq!(flags(&v), [false, true, true, false]);
        assert_eq!(v.dispatcher, "running");
        let v = ControlView::build(&Ok(BoxState::Running), Some(&d(true, true)));
        assert_eq!(flags(&v), [false, true, false, true]);
        assert_eq!(v.dispatcher, "paused");
        let v = ControlView::build(&Ok(BoxState::Running), Some(&d(false, false)));
        assert_eq!(flags(&v), [false, true, false, false]);
        let v = ControlView::build(&Ok(BoxState::Running), None);
        assert_eq!(flags(&v), [false, true, false, false]);
        assert!(v.enabled(Button::Stop) && !v.enabled(Button::Start));
    }

    #[test]
    fn stop_is_confirmed_and_names_agents() {
        let c = confirm_stop();
        assert!(c.destructive);
        assert!(c.message.contains("agent"));
    }

    #[test]
    fn config_defaults_and_overrides() {
        let none = |_: &str| None;
        let c = box_config(Path::new("/f"), Path::new("/h"), none);
        assert_eq!(c.claude_box, "claude-box");
        assert_eq!(c.port, 8787);
        assert_eq!(c.config_dir, PathBuf::from("/h/.config/claude-box"));
        assert_eq!(c.dispatcher_cmd.last().unwrap(), "run");
        let env = |k: &str| match k {
            "FACTORY_CONTROL_PORT" => Some("9000".to_string()),
            "FACTORY_CONTROL_SERVER_CMD" => Some("node /x/server.mjs".to_string()),
            _ => None,
        };
        let c = box_config(Path::new("/f"), Path::new("/h"), env);
        assert_eq!(c.port, 9000);
        assert_eq!(c.server_cmd, vec!["node", "/x/server.mjs"]);
    }

    #[test]
    fn waiting_gives_up_when_nothing_listens() {
        let s = ConnectionSettings::new("127.0.0.1", 1, "t");
        assert!(wait_for_server(&s, 2, Duration::from_millis(1)).is_err());
    }
}
