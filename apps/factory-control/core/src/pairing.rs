//! Automatic connection to a factory folder: reads `.dispatcher/connection.json`
//! as data (nothing in the folder is run), checks the API version, exchanges the
//! one-time code on `POST /v2/pair` and keeps the token in a secret store (the
//! macOS Keychain in the app) together with host and port. The token is never
//! shown, logged or written to the folder.

use crate::client::{Client, ConnectionSettings, SUPPORTED_API_VERSION};
use crate::connection::test_connection;
use crate::error::ClientError;
use serde::{Deserialize, Serialize};
use std::fmt;
use std::path::{Path, PathBuf};

/// The most recent folders remembered.
pub const MAX_RECENT: usize = 8;

/// The pairing file the server writes in the factory folder.
#[derive(Clone, PartialEq, Eq, Deserialize)]
pub struct PairingFile {
    pub host: String,
    pub port: u16,
    pub api_version: String,
    pub code: String,
    pub expires_at: String,
}

// By hand so the one-time code never shows in debug output.
impl fmt::Debug for PairingFile {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("PairingFile")
            .field("host", &self.host)
            .field("port", &self.port)
            .field("api_version", &self.api_version)
            .field("code", &"<hidden>")
            .field("expires_at", &self.expires_at)
            .finish()
    }
}

/// Where the pairing file of a factory folder lives.
pub fn pairing_path(folder: &Path) -> PathBuf {
    folder.join(".dispatcher").join("connection.json")
}

/// Why a folder could not be connected. Each case has its own message.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PairingProblem {
    /// No pairing file in the folder.
    Missing,
    /// The file exists but is not readable or not a pairing file.
    Unreadable,
    /// The file's time is over.
    Expired,
    /// The server answered but refused the code (already used, or changed).
    CodeRefused,
    /// The server speaks another API version.
    UnsupportedVersion { found: String },
    /// The server could not be reached.
    Unreachable(String),
    /// Any other failure of the server.
    Other(String),
}

impl PairingProblem {
    /// Whether the manual form and the `pair` hint make sense for this case.
    pub fn not_ready(&self) -> bool {
        matches!(
            self,
            Self::Missing | Self::Unreadable | Self::Expired | Self::CodeRefused
        )
    }
}

impl fmt::Display for PairingProblem {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Missing => f.write_str(
                "The factory is not ready to pair: this folder has no pairing file. \
                 Run `pair` for the factory, or use the manual form.",
            ),
            Self::Unreadable => f.write_str(
                "The factory is not ready to pair: the pairing file cannot be read. \
                 Run `pair` again, or use the manual form.",
            ),
            Self::Expired => f.write_str(
                "The factory is not ready to pair: the pairing file has expired. \
                 Run `pair` again, or use the manual form.",
            ),
            Self::CodeRefused => f.write_str(
                "The factory is not ready to pair: the server refused the code in the file \
                 (it may be used already). Run `pair` again, or use the manual form.",
            ),
            Self::UnsupportedVersion { found } => write!(
                f,
                "The server speaks API version {found}, this app supports {SUPPORTED_API_VERSION}. \
                 Update the app or the factory."
            ),
            Self::Unreachable(why) => write!(f, "{why}"),
            Self::Other(why) => write!(f, "{why}"),
        }
    }
}

impl std::error::Error for PairingProblem {}

impl From<ClientError> for PairingProblem {
    fn from(e: ClientError) -> Self {
        match e {
            ClientError::UnsupportedVersion { found, .. } => Self::UnsupportedVersion { found },
            ClientError::Unauthorized => Self::CodeRefused,
            e @ ClientError::Unreachable { .. } => Self::Unreachable(e.to_string()),
            e => Self::Other(e.to_string()),
        }
    }
}

/// Milliseconds since the Unix epoch of an ISO time such as
/// `2026-12-08T06:29:00.000Z` (UTC, `Z` or `+00:00`). `None` for anything else.
pub fn parse_iso_ms(text: &str) -> Option<i64> {
    let t = text.trim();
    let t = t.strip_suffix('Z').or_else(|| t.strip_suffix("+00:00"))?;
    let (date, time) = t.split_once('T')?;
    let mut d = date.split('-');
    let (y, m, day): (i64, i64, i64) = (
        d.next()?.parse().ok()?,
        d.next()?.parse().ok()?,
        d.next()?.parse().ok()?,
    );
    if d.next().is_some() || !(1..=12).contains(&m) || !(1..=31).contains(&day) {
        return None;
    }
    let (hms, frac) = match time.split_once('.') {
        Some((h, f)) => (h, f),
        None => (time, ""),
    };
    let mut p = hms.split(':');
    let (h, mi, s): (i64, i64, i64) = (
        p.next()?.parse().ok()?,
        p.next()?.parse().ok()?,
        p.next()?.parse().ok()?,
    );
    if p.next().is_some() || h > 23 || mi > 59 || s > 60 {
        return None;
    }
    let mut ms = 0i64;
    if !frac.is_empty() {
        if !frac.bytes().all(|b| b.is_ascii_digit()) {
            return None;
        }
        let three: String = format!("{frac:0<3}").chars().take(3).collect();
        ms = three.parse().ok()?;
    }
    // Days from civil (Howard Hinnant's algorithm).
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let mp = (m + 9) % 12;
    let doy = (153 * mp + 2) / 5 + day - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    let days = era * 146_097 + doe - 719_468;
    Some(((days * 24 + h) * 60 + mi) * 60_000 + s * 1000 + ms)
}

/// Reads the pairing file of `folder` as data. `now_ms` is the current time.
pub fn read_pairing(folder: &Path, now_ms: i64) -> Result<PairingFile, PairingProblem> {
    let text = match std::fs::read_to_string(pairing_path(folder)) {
        Ok(t) => t,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Err(PairingProblem::Missing),
        Err(_) => return Err(PairingProblem::Unreadable),
    };
    parse_pairing(&text, now_ms)
}

/// Parses the text of a pairing file and checks its time.
pub fn parse_pairing(text: &str, now_ms: i64) -> Result<PairingFile, PairingProblem> {
    let file: PairingFile = serde_json::from_str(text).map_err(|_| PairingProblem::Unreadable)?;
    if file.host.trim().is_empty() || file.port == 0 || file.code.is_empty() {
        return Err(PairingProblem::Unreadable);
    }
    let expires = parse_iso_ms(&file.expires_at).ok_or(PairingProblem::Unreadable)?;
    if expires <= now_ms {
        return Err(PairingProblem::Expired);
    }
    Ok(file)
}

/// The current time in milliseconds since the Unix epoch.
pub fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

/// What is kept in the secret store for one folder.
#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
struct Stored {
    host: String,
    port: u16,
    token: String,
}

/// A place for one secret per factory folder (the macOS Keychain in the app).
pub trait FolderSecrets {
    fn load(&self, folder: &str) -> Result<Option<String>, String>;
    fn save(&self, folder: &str, secret: &str) -> Result<(), String>;
    fn clear(&self, folder: &str) -> Result<(), String>;
}

fn folder_key(folder: &Path) -> String {
    folder.to_string_lossy().to_string()
}

/// How a connection was made.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Via {
    Keychain,
    PairingFile,
}

/// The result of connecting a folder.
#[derive(Debug, Clone)]
pub struct Connected {
    pub settings: ConnectionSettings,
    pub via: Via,
    /// Set when the connection works but the token could not be saved.
    pub warning: Option<String>,
}

/// Exchanges the code of `file` for a token, after the version check.
pub fn pair(file: &PairingFile) -> Result<ConnectionSettings, PairingProblem> {
    if file.api_version != SUPPORTED_API_VERSION {
        return Err(PairingProblem::UnsupportedVersion {
            found: file.api_version.clone(),
        });
    }
    let client = Client::new(ConnectionSettings::new(&file.host, file.port, ""));
    client.check_version()?;
    let token = client.pair(&file.code)?;
    Ok(ConnectionSettings::new(&file.host, file.port, token))
}

/// Connects a factory folder. A token already kept for the folder is tried
/// first; only when it is refused (or the server cannot be reached with it)
/// the pairing file is read and its code exchanged.
pub fn connect_folder(
    folder: &Path,
    secrets: &dyn FolderSecrets,
    now_ms: i64,
) -> Result<Connected, PairingProblem> {
    let key = folder_key(folder);
    let mut stored_failure = None;
    if let Ok(Some(raw)) = secrets.load(&key) {
        if let Ok(s) = serde_json::from_str::<Stored>(&raw) {
            let settings = ConnectionSettings::new(&s.host, s.port, &s.token);
            match test_connection(&settings) {
                Ok(_) => {
                    return Ok(Connected {
                        settings,
                        via: Via::Keychain,
                        warning: None,
                    })
                }
                Err(ClientError::UnsupportedVersion { found, .. }) => {
                    return Err(PairingProblem::UnsupportedVersion { found })
                }
                Err(e) => stored_failure = Some(PairingProblem::from(e)),
            }
        }
    }
    let file = match read_pairing(folder, now_ms) {
        Ok(f) => f,
        // The stored token failed for a reason that is not about the file: say that.
        Err(PairingProblem::Missing)
            if matches!(stored_failure, Some(PairingProblem::Unreachable(_))) =>
        {
            return Err(stored_failure.unwrap())
        }
        Err(e) => return Err(e),
    };
    let settings = pair(&file)?;
    let stored = Stored {
        host: settings.host.clone(),
        port: settings.port,
        token: settings.token.clone(),
    };
    let warning = serde_json::to_string(&stored)
        .map_err(|e| e.to_string())
        .and_then(|raw| secrets.save(&key, &raw))
        .err()
        .map(|e| format!("connected, but the token was not saved: {e}"));
    Ok(Connected {
        settings,
        via: Via::PairingFile,
        warning,
    })
}

/// Forgets the token kept for a folder.
pub fn forget_folder(folder: &Path, secrets: &dyn FolderSecrets) -> Result<(), String> {
    secrets.clear(&folder_key(folder))
}

/// The recently chosen folders, most recent first.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct RecentFolders {
    pub folders: Vec<String>,
}

impl RecentFolders {
    pub fn load(file: &Path) -> Self {
        std::fs::read_to_string(file)
            .ok()
            .and_then(|t| serde_json::from_str(&t).ok())
            .unwrap_or_default()
    }

    pub fn save(&self, file: &Path) -> Result<(), String> {
        let json = serde_json::to_string_pretty(self).map_err(|e| e.to_string())?;
        if let Some(dir) = file.parent() {
            std::fs::create_dir_all(dir)
                .map_err(|e| format!("cannot create {}: {e}", dir.display()))?;
        }
        std::fs::write(file, json).map_err(|e| format!("cannot write {}: {e}", file.display()))
    }

    /// Puts `folder` first, without repeats, keeping at most `MAX_RECENT`.
    pub fn push(&mut self, folder: &str) {
        self.folders.retain(|f| f != folder);
        self.folders.insert(0, folder.to_string());
        self.folders.truncate(MAX_RECENT);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;
    use std::collections::HashMap;
    use std::io::{Read, Write};
    use std::net::TcpListener;

    #[derive(Default)]
    struct Memory(RefCell<HashMap<String, String>>);
    impl FolderSecrets for Memory {
        fn load(&self, f: &str) -> Result<Option<String>, String> {
            Ok(self.0.borrow().get(f).cloned())
        }
        fn save(&self, f: &str, s: &str) -> Result<(), String> {
            self.0.borrow_mut().insert(f.into(), s.into());
            Ok(())
        }
        fn clear(&self, f: &str) -> Result<(), String> {
            self.0.borrow_mut().remove(f);
            Ok(())
        }
    }

    /// A tiny server: answers each request by `route(request text) -> (status, body)`.
    fn serve(route: fn(&str) -> (u16, String)) -> u16 {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = l.local_addr().unwrap().port();
        std::thread::spawn(move || {
            for s in l.incoming() {
                let Ok(mut s) = s else { break };
                // Read until the headers and the whole body have arrived.
                let mut data: Vec<u8> = Vec::new();
                let mut buf = [0u8; 4096];
                loop {
                    let n = s.read(&mut buf).unwrap_or(0);
                    if n == 0 {
                        break;
                    }
                    data.extend_from_slice(&buf[..n]);
                    let text = String::from_utf8_lossy(&data).to_string();
                    if let Some(end) = text.find("\r\n\r\n") {
                        let len = text[..end]
                            .lines()
                            .find_map(|l| {
                                let l = l.to_ascii_lowercase();
                                l.strip_prefix("content-length:")
                                    .and_then(|v| v.trim().parse::<usize>().ok())
                            })
                            .unwrap_or(0);
                        if data.len() >= end + 4 + len {
                            break;
                        }
                    }
                }
                let req = String::from_utf8_lossy(&data).to_string();
                let (status, body) = route(&req);
                let _ = write!(
                    s,
                    "HTTP/1.1 {status} X\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                    body.len()
                );
            }
        });
        port
    }

    fn health(version: &str) -> String {
        format!(r#"{{"status":"ok","server":"sf","api_version":"{version}"}}"#)
    }

    fn good_server(req: &str) -> (u16, String) {
        if req.starts_with("GET /v2/health") {
            (200, health("v2"))
        } else if req.starts_with("POST /v2/pair") {
            if req.contains("goodcode") {
                (200, r#"{"token":"tok123"}"#.into())
            } else {
                (
                    401,
                    r#"{"error":"unauthorized","message":"pairing refused"}"#.into(),
                )
            }
        } else if req.contains("Bearer tok123") {
            (200, r#"{"running":true,"paused":false}"#.into())
        } else {
            (401, r#"{"error":"unauthorized","message":"no"}"#.into())
        }
    }

    fn folder_with(tag: &str, text: Option<&str>) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("fc-pair-{tag}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join(".dispatcher")).unwrap();
        if let Some(t) = text {
            std::fs::write(pairing_path(&dir), t).unwrap();
        }
        dir
    }

    fn file_text(port: u16, version: &str, code: &str, expires: &str) -> String {
        format!(
            r#"{{"host":"127.0.0.1","port":{port},"api_version":"{version}","code":"{code}","expires_at":"{expires}"}}"#
        )
    }

    const NOW: i64 = 1_796_700_000_000; // 2026-12-08 ish

    #[test]
    fn iso_times_parse() {
        assert_eq!(parse_iso_ms("1970-01-01T00:00:00Z"), Some(0));
        assert_eq!(parse_iso_ms("1970-01-01T00:00:01.500Z"), Some(1500));
        assert_eq!(
            parse_iso_ms("2000-03-01T00:00:00.000Z"),
            Some(951_868_800_000)
        );
        assert_eq!(parse_iso_ms("not a time"), None);
        assert_eq!(parse_iso_ms("2026-13-01T00:00:00Z"), None);
        assert_eq!(parse_iso_ms("2026-12-08T10:00:00+02:00"), None);
    }

    #[test]
    fn file_checks() {
        let ok = file_text(1, "v2", "c", "2999-01-01T00:00:00.000Z");
        assert!(parse_pairing(&ok, NOW).is_ok());
        let old = file_text(1, "v2", "c", "2001-01-01T00:00:00.000Z");
        assert_eq!(parse_pairing(&old, NOW), Err(PairingProblem::Expired));
        assert_eq!(parse_pairing("{", NOW), Err(PairingProblem::Unreadable));
        assert_eq!(parse_pairing("{}", NOW), Err(PairingProblem::Unreadable));
        let bad = file_text(1, "v2", "c", "soon");
        assert_eq!(parse_pairing(&bad, NOW), Err(PairingProblem::Unreadable));
        let nocode = file_text(1, "v2", "", "2999-01-01T00:00:00.000Z");
        assert_eq!(parse_pairing(&nocode, NOW), Err(PairingProblem::Unreadable));
    }

    #[test]
    fn debug_hides_the_code() {
        let f = parse_pairing(
            &file_text(1, "v2", "topsecret", "2999-01-01T00:00:00Z"),
            NOW,
        )
        .unwrap();
        assert!(!format!("{f:?}").contains("topsecret"));
    }

    #[test]
    fn messages_are_distinct_and_plain() {
        let all = [
            PairingProblem::Missing,
            PairingProblem::Unreadable,
            PairingProblem::Expired,
            PairingProblem::CodeRefused,
            PairingProblem::UnsupportedVersion { found: "v9".into() },
        ];
        let texts: Vec<String> = all.iter().map(|p| p.to_string()).collect();
        for (i, a) in texts.iter().enumerate() {
            for b in &texts[i + 1..] {
                assert_ne!(a, b);
            }
        }
        assert!(PairingProblem::Missing.not_ready());
        assert!(!all[4].not_ready());
        assert!(texts[4].contains("v9") && texts[4].contains("v2"));
    }

    #[test]
    fn missing_file_is_missing() {
        let dir = folder_with("missing", None);
        let err = connect_folder(&dir, &Memory::default(), NOW).unwrap_err();
        assert_eq!(err, PairingProblem::Missing);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn valid_file_pairs_and_stores_the_token() {
        let port = serve(good_server);
        let dir = folder_with(
            "valid",
            Some(&file_text(port, "v2", "goodcode", "2999-01-01T00:00:00Z")),
        );
        let secrets = Memory::default();
        let c = connect_folder(&dir, &secrets, NOW).unwrap();
        assert_eq!(c.via, Via::PairingFile);
        assert_eq!(
            c.settings,
            ConnectionSettings::new("127.0.0.1", port, "tok123")
        );
        assert!(c.warning.is_none());
        let raw = secrets.load(&folder_key(&dir)).unwrap().unwrap();
        assert!(raw.contains("tok123") && raw.contains(&port.to_string()));
        // The token is not written to the folder.
        let on_disk = std::fs::read_to_string(pairing_path(&dir)).unwrap();
        assert!(!on_disk.contains("tok123"));
        // Reopening: the token in the store is used first, even with no file.
        std::fs::remove_file(pairing_path(&dir)).unwrap();
        let again = connect_folder(&dir, &secrets, NOW).unwrap();
        assert_eq!(again.via, Via::Keychain);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn refused_code_is_its_own_message() {
        let port = serve(good_server);
        let dir = folder_with(
            "refused",
            Some(&file_text(port, "v2", "usedcode", "2999-01-01T00:00:00Z")),
        );
        let err = connect_folder(&dir, &Memory::default(), NOW).unwrap_err();
        assert_eq!(err, PairingProblem::CodeRefused);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn expired_file_is_not_sent() {
        let dir = folder_with(
            "expired",
            Some(&file_text(1, "v2", "goodcode", "2001-01-01T00:00:00Z")),
        );
        let err = connect_folder(&dir, &Memory::default(), NOW).unwrap_err();
        assert_eq!(err, PairingProblem::Expired);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn unsupported_version_in_the_file_is_refused() {
        let dir = folder_with(
            "ver-file",
            Some(&file_text(1, "v9", "goodcode", "2999-01-01T00:00:00Z")),
        );
        let err = connect_folder(&dir, &Memory::default(), NOW).unwrap_err();
        assert_eq!(
            err,
            PairingProblem::UnsupportedVersion { found: "v9".into() }
        );
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn unsupported_version_on_the_server_is_refused() {
        let port = serve(|req| {
            if req.starts_with("GET /v2/health") {
                (200, health("v9"))
            } else {
                (500, "{}".into())
            }
        });
        let dir = folder_with(
            "ver-server",
            Some(&file_text(port, "v9", "goodcode", "2999-01-01T00:00:00Z")),
        );
        let err = connect_folder(&dir, &Memory::default(), NOW).unwrap_err();
        assert_eq!(
            err,
            PairingProblem::UnsupportedVersion { found: "v9".into() }
        );
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn refused_stored_token_falls_back_to_the_file() {
        let port = serve(good_server);
        let dir = folder_with(
            "fallback",
            Some(&file_text(port, "v2", "goodcode", "2999-01-01T00:00:00Z")),
        );
        let secrets = Memory::default();
        let stale = Stored {
            host: "127.0.0.1".into(),
            port,
            token: "old".into(),
        };
        secrets
            .save(&folder_key(&dir), &serde_json::to_string(&stale).unwrap())
            .unwrap();
        let c = connect_folder(&dir, &secrets, NOW).unwrap();
        assert_eq!(c.via, Via::PairingFile);
        assert_eq!(c.settings.token, "tok123");
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn refused_stored_token_without_a_file_asks_to_pair() {
        let port = serve(good_server);
        let dir = folder_with("restart", None);
        let secrets = Memory::default();
        let stale = Stored {
            host: "127.0.0.1".into(),
            port,
            token: "old".into(),
        };
        secrets
            .save(&folder_key(&dir), &serde_json::to_string(&stale).unwrap())
            .unwrap();
        let err = connect_folder(&dir, &secrets, NOW).unwrap_err();
        assert_eq!(err, PairingProblem::Missing);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn recent_folders_dedupe_cap_and_persist() {
        let mut r = RecentFolders::default();
        for i in 0..12 {
            r.push(&format!("/f{i}"));
        }
        r.push("/f5");
        assert_eq!(r.folders.len(), MAX_RECENT);
        assert_eq!(r.folders[0], "/f5");
        assert_eq!(r.folders.iter().filter(|f| *f == "/f5").count(), 1);
        let file = std::env::temp_dir().join(format!("fc-recent-{}/r.json", std::process::id()));
        r.save(&file).unwrap();
        assert_eq!(RecentFolders::load(&file), r);
        std::fs::remove_dir_all(file.parent().unwrap()).unwrap();
        assert_eq!(RecentFolders::load(&file), RecentFolders::default());
    }
}
