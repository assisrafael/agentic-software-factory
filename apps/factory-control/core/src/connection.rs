//! Logic of the connection screen and the app shell: form checks, the
//! connection test, what is remembered between runs (never the token in a
//! plain file) and the pages the sidebar switches between.

use crate::client::{Client, ConnectionSettings};
use crate::error::ClientError;
use crate::models::Health;
use serde::{Deserialize, Serialize};
use std::fmt;
use std::path::Path;

/// The text fields of the connection screen, as typed.
#[derive(Clone, Default, PartialEq, Eq)]
pub struct Form {
    pub host: String,
    pub port: String,
    pub token: String,
}

// By hand so the token never shows in debug output.
impl fmt::Debug for Form {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("Form")
            .field("host", &self.host)
            .field("port", &self.port)
            .field("token", &"<hidden>")
            .finish()
    }
}

/// A field the person must fix before a connection is tried.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum FormError {
    EmptyHost,
    BadPort,
    EmptyToken,
}

impl fmt::Display for FormError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Self::EmptyHost => "enter the host of the server",
            Self::BadPort => "the port must be a number from 1 to 65535",
            Self::EmptyToken => "enter the token of the server",
        })
    }
}

impl std::error::Error for FormError {}

impl Form {
    pub fn from_settings(settings: &ConnectionSettings) -> Self {
        Self {
            host: settings.host.clone(),
            port: settings.port.to_string(),
            token: settings.token.clone(),
        }
    }

    pub fn validate(&self) -> Result<ConnectionSettings, FormError> {
        let host = self.host.trim();
        if host.is_empty() {
            return Err(FormError::EmptyHost);
        }
        let port = match self.port.trim().parse::<u16>() {
            Ok(p) if p > 0 => p,
            _ => return Err(FormError::BadPort),
        };
        let token = self.token.trim();
        if token.is_empty() {
            return Err(FormError::EmptyToken);
        }
        Ok(ConnectionSettings::new(host, port, token))
    }
}

/// Tests the settings: the server answers, speaks a supported version and
/// accepts the token. Each failure is its own `ClientError`.
pub fn test_connection(settings: &ConnectionSettings) -> Result<Health, ClientError> {
    let client = Client::new(settings.clone());
    let health = client.check_version()?;
    // The health route needs no token, so a protected route proves the token.
    client.dispatcher()?;
    Ok(health)
}

/// The parts of the settings that may live in a plain file.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Remembered {
    pub host: String,
    pub port: u16,
}

impl Remembered {
    pub fn of(settings: &ConnectionSettings) -> Self {
        Self {
            host: settings.host.clone(),
            port: settings.port,
        }
    }
}

/// A place for the one secret (the macOS Keychain in the app).
pub trait SecretStore {
    fn load(&self) -> Result<Option<String>, String>;
    fn save(&self, secret: &str) -> Result<(), String>;
    fn clear(&self) -> Result<(), String>;
}

/// Saves host and port to `file` and the token to `secrets`. The token is
/// never written to `file`.
pub fn save_settings(
    file: &Path,
    secrets: &dyn SecretStore,
    settings: &ConnectionSettings,
) -> Result<(), String> {
    let json =
        serde_json::to_string_pretty(&Remembered::of(settings)).map_err(|e| e.to_string())?;
    if let Some(dir) = file.parent() {
        std::fs::create_dir_all(dir)
            .map_err(|e| format!("cannot create {}: {e}", dir.display()))?;
    }
    std::fs::write(file, json).map_err(|e| format!("cannot write {}: {e}", file.display()))?;
    secrets.save(&settings.token)
}

/// Reads what was remembered. `None` when nothing (or something unreadable)
/// was saved, or when the token is missing: the connection screen then opens.
pub fn load_settings(file: &Path, secrets: &dyn SecretStore) -> Option<ConnectionSettings> {
    let text = std::fs::read_to_string(file).ok()?;
    let r: Remembered = serde_json::from_str(&text).ok()?;
    let token = secrets.load().ok()??;
    Some(ConnectionSettings::new(r.host, r.port, token))
}

/// The pages of the main window, in sidebar order.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Page {
    #[default]
    Dashboard,
    Board,
    Graph,
    Ideas,
    Log,
    Control,
    Chat,
    NewTask,
    NewProject,
    Detail,
}

impl Page {
    pub const ALL: [Page; 10] = [
        Page::Dashboard,
        Page::Board,
        Page::Graph,
        Page::Ideas,
        Page::Log,
        Page::Control,
        Page::Chat,
        Page::NewTask,
        Page::NewProject,
        Page::Detail,
    ];

    pub fn title(self) -> &'static str {
        match self {
            Self::Dashboard => "Dashboard",
            Self::Board => "Board",
            Self::Graph => "Graph",
            Self::Ideas => "Ideas",
            Self::Log => "Log",
            Self::Control => "Control",
            Self::Chat => "Chat",
            Self::NewTask => "New task",
            Self::NewProject => "New project",
            Self::Detail => "Detail",
        }
    }
}

/// Whether the server is currently reachable, shown in the main window.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ConnectionState {
    Connected,
    Lost(String),
}

impl ConnectionState {
    pub fn from_check(result: &Result<Health, ClientError>) -> Self {
        match result {
            Ok(_) => Self::Connected,
            Err(e) => Self::Lost(e.to_string()),
        }
    }

    pub fn label(&self) -> String {
        match self {
            Self::Connected => "Connected".to_string(),
            Self::Lost(why) => format!("Connection lost: {why}"),
        }
    }
}

/// What the status bar's connection tag shows.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ConnectionTag {
    Connected,
    Connecting,
    NotConnected,
}

impl ConnectionTag {
    /// `connected`: control answers; `pairing`: a pairing attempt is running.
    pub fn from_flags(connected: bool, pairing: bool) -> Self {
        if connected {
            Self::Connected
        } else if pairing {
            Self::Connecting
        } else {
            Self::NotConnected
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::Connected => "Connected",
            Self::Connecting => "Connecting",
            Self::NotConnected => "Not connected",
        }
    }

    /// What the state means; when not connected, how to fix it.
    pub fn tooltip(self) -> &'static str {
        match self {
            Self::Connected => "Control is connected: you can change tasks and start Claude sessions.",
            Self::Connecting => "Pairing with the control server for this folder...",
            Self::NotConnected => {
                "Control is not connected, so the pages are read-only. Run `pair` for the folder, then the app connects by itself."
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;

    #[derive(Default)]
    struct Memory(RefCell<Option<String>>);
    impl SecretStore for Memory {
        fn load(&self) -> Result<Option<String>, String> {
            Ok(self.0.borrow().clone())
        }
        fn save(&self, s: &str) -> Result<(), String> {
            *self.0.borrow_mut() = Some(s.to_string());
            Ok(())
        }
        fn clear(&self) -> Result<(), String> {
            *self.0.borrow_mut() = None;
            Ok(())
        }
    }

    fn form(host: &str, port: &str, token: &str) -> Form {
        Form {
            host: host.into(),
            port: port.into(),
            token: token.into(),
        }
    }

    #[test]
    fn valid_form_gives_trimmed_settings() {
        let s = form(" localhost ", " 8080 ", " tok ").validate().unwrap();
        assert_eq!(s, ConnectionSettings::new("localhost", 8080, "tok"));
    }

    #[test]
    fn invalid_forms_name_the_field() {
        assert_eq!(form(" ", "1", "t").validate(), Err(FormError::EmptyHost));
        for p in ["", "0", "70000", "abc", "-1"] {
            assert_eq!(form("h", p, "t").validate(), Err(FormError::BadPort), "{p}");
        }
        assert_eq!(form("h", "1", " ").validate(), Err(FormError::EmptyToken));
    }

    #[test]
    fn form_debug_hides_the_token() {
        assert!(!format!("{:?}", form("h", "1", "secret")).contains("secret"));
    }

    #[test]
    fn token_goes_to_the_secret_store_not_the_file() {
        let dir = std::env::temp_dir().join(format!("fc-conn-{}", std::process::id()));
        let file = dir.join("sub").join("connection.json");
        let secrets = Memory::default();
        let settings = ConnectionSettings::new("h", 9, "supersecret");
        save_settings(&file, &secrets, &settings).unwrap();
        let text = std::fs::read_to_string(&file).unwrap();
        assert!(!text.contains("supersecret"));
        assert_eq!(load_settings(&file, &secrets), Some(settings));
        secrets.clear().unwrap();
        assert_eq!(load_settings(&file, &secrets), None);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn load_without_a_file_is_none() {
        let file = std::env::temp_dir().join("fc-conn-missing/none.json");
        assert_eq!(load_settings(&file, &Memory::default()), None);
    }

    #[test]
    fn closed_port_is_unreachable() {
        let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = l.local_addr().unwrap().port();
        drop(l);
        let err = test_connection(&ConnectionSettings::new("127.0.0.1", port, "t")).unwrap_err();
        assert!(matches!(err, ClientError::Unreachable { .. }));
        let state = ConnectionState::from_check(&Err(err));
        assert!(state.label().starts_with("Connection lost"));
    }

    #[test]
    fn pages_in_order_start_at_dashboard() {
        assert_eq!(Page::default(), Page::Dashboard);
        let titles: Vec<_> = Page::ALL.iter().map(|p| p.title()).collect();
        assert_eq!(
            titles,
            [
                "Dashboard",
                "Board",
                "Graph",
                "Ideas",
                "Log",
                "Control",
                "Chat",
                "New task",
                "New project",
                "Detail"
            ]
        );
    }

    #[test]
    fn connection_tag_states() {
        assert_eq!(
            ConnectionTag::from_flags(true, true),
            ConnectionTag::Connected
        );
        assert_eq!(
            ConnectionTag::from_flags(false, true),
            ConnectionTag::Connecting
        );
        assert_eq!(
            ConnectionTag::from_flags(false, false),
            ConnectionTag::NotConnected
        );
        assert_eq!(ConnectionTag::NotConnected.label(), "Not connected");
        assert!(ConnectionTag::NotConnected.tooltip().contains("`pair`"));
        assert!(!ConnectionTag::Connected.tooltip().contains("pair"));
    }
}
