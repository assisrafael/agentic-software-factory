//! Control of the claude-box container that runs the dispatcher and the
//! server. It runs claude-box's own commands (`bg`, `stop`) and Apple's
//! `container` tool for state, through a [`CommandRunner`] that tests replace.
//! It never runs anything from the factory folder and does not reimplement
//! claude-box. The server token is generated here, handed to the start command
//! and never shown in logs or debug output.

use std::fmt;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::Command;

/// What a finished command returned.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Output {
    pub success: bool,
    pub stdout: String,
    pub stderr: String,
}

/// Why a command could not run at all.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum RunError {
    /// The program is not installed (not on the path).
    NotFound,
    Other(String),
}

/// Runs one program with arguments. The only way this module touches the system.
pub trait CommandRunner {
    fn run(&self, program: &str, args: &[String]) -> Result<Output, RunError>;
}

/// The real runner: a child process, no shell.
pub struct SystemRunner;

impl CommandRunner for SystemRunner {
    fn run(&self, program: &str, args: &[String]) -> Result<Output, RunError> {
        match Command::new(program).args(args).output() {
            Ok(o) => Ok(Output {
                success: o.status.success(),
                stdout: String::from_utf8_lossy(&o.stdout).into_owned(),
                stderr: String::from_utf8_lossy(&o.stderr).into_owned(),
            }),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Err(RunError::NotFound),
            Err(e) => Err(RunError::Other(e.to_string())),
        }
    }
}

/// A server token. Debug and Display hide it; only `expose` returns it.
#[derive(Clone, PartialEq, Eq)]
pub struct Token(String);

impl Token {
    /// 32 random bytes from the operating system, as 64 hex characters.
    pub fn generate() -> Result<Token, String> {
        let mut bytes = [0u8; 32];
        std::fs::File::open("/dev/urandom")
            .and_then(|mut f| f.read_exact(&mut bytes))
            .map_err(|e| format!("could not read random bytes: {e}"))?;
        Ok(Token(bytes.iter().map(|b| format!("{b:02x}")).collect()))
    }

    pub fn from_string(s: String) -> Token {
        Token(s)
    }

    pub fn expose(&self) -> &str {
        &self.0
    }
}

impl fmt::Debug for Token {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("Token(<hidden>)")
    }
}

impl fmt::Display for Token {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("<hidden>")
    }
}

/// Why the box cannot be used yet. Each case has its own message.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Setup {
    ContainerToolMissing,
    ClaudeBoxMissing,
    /// No claude-box profile covers the factory folder: run `claude-box init`.
    NoProfile,
    /// The container daemon is not running.
    DaemonStopped,
    Failed(String),
}

impl fmt::Display for Setup {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::ContainerToolMissing => f.write_str(
                "Apple's container tool is not installed. Install it, then try again.",
            ),
            Self::ClaudeBoxMissing => f.write_str(
                "claude-box is not installed or not on the path. Install it (its `install` command links it), then try again.",
            ),
            Self::NoProfile => f.write_str(
                "claude-box has no profile for this folder yet. Run `claude-box init <folder>` in a terminal and answer its questions (the app does not run the interview), then try again.",
            ),
            Self::DaemonStopped => f.write_str(
                "The container daemon is stopped. Start the box from here, or run `container system start`.",
            ),
            Self::Failed(m) => write!(f, "The command failed: {m}"),
        }
    }
}

/// Whether the dispatcher's container is up.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum BoxState {
    Running,
    Stopped,
}

/// Where things are. `dispatcher_cmd` and `server_cmd` run inside the box.
#[derive(Debug, Clone)]
pub struct BoxConfig {
    /// The claude-box executable (a name on the path or a full path).
    pub claude_box: String,
    /// The factory folder the box works in.
    pub folder: PathBuf,
    /// claude-box's config dir (holds `folders/<name>.json`).
    pub config_dir: PathBuf,
    /// The user's home, for `~` in profile paths.
    pub home: PathBuf,
    /// Dispatcher command inside the box, e.g. `node .../dispatch.mjs run`.
    pub dispatcher_cmd: Vec<String>,
    /// Server command inside the box, e.g. `node .../server.mjs`.
    pub server_cmd: Vec<String>,
    /// The one port published on 127.0.0.1.
    pub port: u16,
}

pub struct BoxControl<R: CommandRunner> {
    runner: R,
    config: BoxConfig,
}

const CONTAINER: &str = "container";

impl<R: CommandRunner> BoxControl<R> {
    pub fn new(runner: R, config: BoxConfig) -> Self {
        Self { runner, config }
    }

    fn folder_arg(&self) -> String {
        self.config.folder.to_string_lossy().into_owned()
    }

    /// `claude-box bg <folder> <dispatcher command>`
    pub fn dispatcher_args(&self) -> Vec<String> {
        let mut a = vec!["bg".to_string(), self.folder_arg()];
        a.extend(self.config.dispatcher_cmd.iter().cloned());
        a
    }

    /// `claude-box bg --publish <port> <folder> env FACTORY_SERVER_TOKEN=… FACTORY_SERVER_PORT=… <server command>`.
    /// claude-box passes no host environment into the box, so the token and
    /// port go in front of the command as `env` assignments.
    pub fn server_args(&self, token: &Token) -> Vec<String> {
        let mut a = vec![
            "bg".to_string(),
            "--publish".to_string(),
            self.config.port.to_string(),
            self.folder_arg(),
            "env".to_string(),
            format!("FACTORY_SERVER_TOKEN={}", token.expose()),
            format!("FACTORY_SERVER_PORT={}", self.config.port),
        ];
        a.extend(self.config.server_cmd.iter().cloned());
        a
    }

    fn run(&self, program: &str, args: &[String]) -> Result<Output, RunError> {
        self.runner.run(program, args)
    }

    fn tool(&self, args: &[&str]) -> Result<Output, Setup> {
        let args: Vec<String> = args.iter().map(|s| s.to_string()).collect();
        self.run(CONTAINER, &args).map_err(|e| match e {
            RunError::NotFound => Setup::ContainerToolMissing,
            RunError::Other(m) => Setup::Failed(m),
        })
    }

    /// The container tool, claude-box and the profile, checked in that order.
    pub fn check_setup(&self) -> Result<(), Setup> {
        self.tool(&["--version"])?;
        match self.run(&self.config.claude_box, &["--help".to_string()]) {
            Err(RunError::NotFound) => return Err(Setup::ClaudeBoxMissing),
            Err(RunError::Other(m)) => return Err(Setup::Failed(m)),
            Ok(_) => {}
        }
        if !self.has_profile() {
            return Err(Setup::NoProfile);
        }
        Ok(())
    }

    /// Whether a profile under `folders/` covers the folder (longest path prefix).
    fn has_profile(&self) -> bool {
        let dir = self.config.config_dir.join("folders");
        let Ok(entries) = std::fs::read_dir(dir) else {
            return false;
        };
        entries.flatten().any(|e| {
            let p = e.path();
            if p.extension().and_then(|x| x.to_str()) != Some("json") {
                return false;
            }
            let Ok(text) = std::fs::read_to_string(&p) else {
                return false;
            };
            let Ok(v) = serde_json::from_str::<serde_json::Value>(&text) else {
                return false;
            };
            match v.get("path").and_then(|x| x.as_str()) {
                Some(path) => self
                    .config
                    .folder
                    .starts_with(expand(path, &self.config.home)),
                None => false,
            }
        })
    }

    /// Running or stopped. The daemon being down is its own error.
    pub fn state(&self) -> Result<BoxState, Setup> {
        self.check_setup()?;
        let out = self.tool(&["ls"])?;
        if !out.success {
            return Err(Setup::DaemonStopped);
        }
        let running = out
            .stdout
            .lines()
            .skip(1)
            .any(|l| l.split_whitespace().any(|w| w == "running"));
        Ok(if running {
            BoxState::Running
        } else {
            BoxState::Stopped
        })
    }

    /// Starts the dispatcher, then the server, with a fresh token returned to
    /// the caller (to keep in the secret store). Nothing is logged.
    pub fn start(&self) -> Result<Token, Setup> {
        let token = Token::generate().map_err(Setup::Failed)?;
        self.start_with(&token)?;
        Ok(token)
    }

    pub fn start_with(&self, token: &Token) -> Result<(), Setup> {
        self.check_setup()?;
        for args in [self.dispatcher_args(), self.server_args(token)] {
            self.claude_box(&args)?;
        }
        Ok(())
    }

    /// `claude-box stop` (stops the container daemon).
    pub fn stop(&self) -> Result<(), Setup> {
        self.check_setup()?;
        self.claude_box(&["stop".to_string()])
    }

    fn claude_box(&self, args: &[String]) -> Result<(), Setup> {
        match self.run(&self.config.claude_box, args) {
            Ok(o) if o.success => Ok(()),
            Ok(o) => Err(Setup::Failed(scrub(o.stderr.trim(), args))),
            Err(RunError::NotFound) => Err(Setup::ClaudeBoxMissing),
            Err(RunError::Other(m)) => Err(Setup::Failed(scrub(&m, args))),
        }
    }
}

/// Removes any token found in the arguments from a message.
fn scrub(text: &str, args: &[String]) -> String {
    let mut out = text.to_string();
    for a in args {
        if let Some(t) = a.strip_prefix("FACTORY_SERVER_TOKEN=") {
            if !t.is_empty() {
                out = out.replace(t, "<hidden>");
            }
        }
    }
    out
}

fn expand(path: &str, home: &Path) -> PathBuf {
    match path.strip_prefix("~/") {
        Some(rest) => home.join(rest),
        None if path == "~" => home.to_path_buf(),
        None => PathBuf::from(path),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;

    struct Fake {
        calls: RefCell<Vec<(String, Vec<String>)>>,
        missing: Vec<&'static str>,
        ls: Output,
        box_ok: bool,
    }

    impl Fake {
        fn new() -> Self {
            Fake {
                calls: RefCell::new(vec![]),
                missing: vec![],
                ls: Output {
                    success: true,
                    stdout: "ID IMAGE STATE\nbox claude-box running\n".into(),
                    stderr: String::new(),
                },
                box_ok: true,
            }
        }
    }

    impl CommandRunner for &Fake {
        fn run(&self, program: &str, args: &[String]) -> Result<Output, RunError> {
            self.calls
                .borrow_mut()
                .push((program.to_string(), args.to_vec()));
            if self.missing.contains(&program) {
                return Err(RunError::NotFound);
            }
            let ok = Output {
                success: true,
                stdout: String::new(),
                stderr: String::new(),
            };
            if program == "container" && args.first().map(|s| s.as_str()) == Some("ls") {
                return Ok(self.ls.clone());
            }
            if program == "claude-box" && !self.box_ok {
                return Ok(Output {
                    success: false,
                    stdout: String::new(),
                    stderr: "boom".into(),
                });
            }
            Ok(ok)
        }
    }

    fn setup(with_profile: bool) -> (BoxConfig, PathBuf) {
        static N: std::sync::atomic::AtomicUsize = std::sync::atomic::AtomicUsize::new(0);
        let n = N.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
        let dir = std::env::temp_dir().join(format!("fc-container-{}-{}", std::process::id(), n));
        let _ = std::fs::remove_dir_all(&dir);
        let folders = dir.join("config/folders");
        std::fs::create_dir_all(&folders).unwrap();
        if with_profile {
            std::fs::write(folders.join("ws.json"), r#"{"path":"~/ai-workspace"}"#).unwrap();
        }
        let cfg = BoxConfig {
            claude_box: "claude-box".into(),
            folder: dir.join("home/ai-workspace/factory"),
            config_dir: dir.join("config"),
            home: dir.join("home"),
            dispatcher_cmd: vec!["node".into(), "dispatch.mjs".into(), "run".into()],
            server_cmd: vec!["node".into(), "server.mjs".into()],
            port: 8787,
        };
        (cfg, dir)
    }

    #[test]
    fn start_builds_documented_commands() {
        let (cfg, dir) = setup(true);
        let fake = Fake::new();
        let c = BoxControl::new(&fake, cfg.clone());
        let token = c.start().unwrap();
        let calls = fake.calls.borrow();
        let boxcalls: Vec<_> = calls.iter().filter(|(p, _)| p == "claude-box").collect();
        let folder = cfg.folder.to_string_lossy().to_string();
        assert_eq!(
            boxcalls[1].1,
            vec!["bg", &folder, "node", "dispatch.mjs", "run"]
        );
        let server = &boxcalls[2].1;
        assert_eq!(
            &server[..4],
            &["bg".to_string(), "--publish".into(), "8787".into(), folder]
        );
        assert_eq!(server[4], "env");
        assert_eq!(
            server[5],
            format!("FACTORY_SERVER_TOKEN={}", token.expose())
        );
        assert_eq!(&server[7..], &["node".to_string(), "server.mjs".into()]);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn stop_runs_claude_box_stop() {
        let (cfg, dir) = setup(true);
        let fake = Fake::new();
        BoxControl::new(&fake, cfg).stop().unwrap();
        assert!(fake
            .calls
            .borrow()
            .iter()
            .any(|(p, a)| p == "claude-box" && a == &["stop"]));
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn state_running_and_stopped() {
        let (cfg, dir) = setup(true);
        let mut fake = Fake::new();
        assert_eq!(
            BoxControl::new(&fake, cfg.clone()).state(),
            Ok(BoxState::Running)
        );
        fake.ls.stdout = "ID IMAGE STATE\nbox claude-box stopped\n".into();
        assert_eq!(
            BoxControl::new(&fake, cfg.clone()).state(),
            Ok(BoxState::Stopped)
        );
        fake.ls.stdout = "ID IMAGE STATE\n".into();
        assert_eq!(BoxControl::new(&fake, cfg).state(), Ok(BoxState::Stopped));
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn four_setup_cases_have_own_messages() {
        let (cfg, dir) = setup(true);
        let mut fake = Fake::new();
        fake.missing = vec!["container"];
        assert_eq!(
            BoxControl::new(&fake, cfg.clone()).state(),
            Err(Setup::ContainerToolMissing)
        );
        fake.missing = vec!["claude-box"];
        assert_eq!(
            BoxControl::new(&fake, cfg.clone()).start().unwrap_err(),
            Setup::ClaudeBoxMissing
        );
        let mut fake = Fake::new();
        fake.ls.success = false;
        assert_eq!(
            BoxControl::new(&fake, cfg).state(),
            Err(Setup::DaemonStopped)
        );
        let (cfg2, dir2) = setup(false);
        let fake = Fake::new();
        assert_eq!(BoxControl::new(&fake, cfg2).state(), Err(Setup::NoProfile));
        let msgs = [
            Setup::ContainerToolMissing.to_string(),
            Setup::ClaudeBoxMissing.to_string(),
            Setup::NoProfile.to_string(),
            Setup::DaemonStopped.to_string(),
        ];
        for (i, a) in msgs.iter().enumerate() {
            for b in &msgs[i + 1..] {
                assert_ne!(a, b);
            }
        }
        assert!(msgs[2].contains("claude-box init"));
        let _ = std::fs::remove_dir_all(dir);
        let _ = std::fs::remove_dir_all(dir2);
    }

    #[test]
    fn token_is_random_and_hidden() {
        let a = Token::generate().unwrap();
        let b = Token::generate().unwrap();
        assert_eq!(a.expose().len(), 64);
        assert!(a.expose().chars().all(|c| c.is_ascii_hexdigit()));
        assert_ne!(a, b);
        assert!(!format!("{a:?} {a}").contains(a.expose()));
    }

    #[test]
    fn failure_message_does_not_leak_token() {
        let (cfg, dir) = setup(true);
        let mut fake = Fake::new();
        fake.box_ok = false;
        let t = Token::from_string("secret123".into());
        let err = BoxControl::new(&fake, cfg).start_with(&t).unwrap_err();
        assert!(!err.to_string().contains("secret123"));
        let _ = std::fs::remove_dir_all(dir);
    }
}
