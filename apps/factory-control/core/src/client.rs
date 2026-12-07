//! Blocking HTTP client for the factory control server. It only does network
//! calls: it never reads or writes files.

use crate::error::ClientError;
use crate::models::*;
use serde::de::DeserializeOwned;
use std::fmt;
use std::time::Duration;

/// The API version this client speaks.
pub const SUPPORTED_API_VERSION: &str = "v1";

#[derive(Clone, PartialEq, Eq)]
pub struct ConnectionSettings {
    pub host: String,
    pub port: u16,
    pub token: String,
}

impl ConnectionSettings {
    pub fn new(host: impl Into<String>, port: u16, token: impl Into<String>) -> Self {
        Self {
            host: host.into(),
            port,
            token: token.into(),
        }
    }

    pub fn address(&self) -> String {
        if self.host.contains(':') && !self.host.starts_with('[') {
            format!("[{}]:{}", self.host, self.port)
        } else {
            format!("{}:{}", self.host, self.port)
        }
    }
}

// Written by hand so the token never shows in debug output.
impl fmt::Debug for ConnectionSettings {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("ConnectionSettings")
            .field("host", &self.host)
            .field("port", &self.port)
            .field("token", &"<hidden>")
            .finish()
    }
}

#[derive(Clone)]
pub struct Client {
    settings: ConnectionSettings,
    agent: ureq::Agent,
}

impl fmt::Debug for Client {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("Client")
            .field("settings", &self.settings)
            .finish()
    }
}

impl Client {
    pub fn new(settings: ConnectionSettings) -> Self {
        let agent: ureq::Agent = ureq::Agent::config_builder()
            .timeout_global(Some(Duration::from_secs(10)))
            .http_status_as_error(false)
            .build()
            .into();
        Self { settings, agent }
    }

    pub fn settings(&self) -> &ConnectionSettings {
        &self.settings
    }

    /// Health of the server, without checking its version.
    pub fn health(&self) -> Result<Health, ClientError> {
        self.get("/v1/health")
    }

    /// Fails with `UnsupportedVersion` unless the server speaks v1.
    pub fn check_version(&self) -> Result<Health, ClientError> {
        let health = self.health()?;
        if health.api_version != SUPPORTED_API_VERSION {
            return Err(ClientError::UnsupportedVersion {
                found: health.api_version,
                supported: SUPPORTED_API_VERSION.to_string(),
            });
        }
        Ok(health)
    }

    pub fn dashboard(&self) -> Result<Dashboard, ClientError> {
        self.get("/v1/dashboard")
    }

    pub fn graph(&self) -> Result<Graph, ClientError> {
        self.get("/v1/graph")
    }

    pub fn projects(&self) -> Result<ProjectList, ClientError> {
        self.get("/v1/projects")
    }

    pub fn tasks(&self) -> Result<TaskList, ClientError> {
        self.get("/v1/tasks")
    }

    pub fn project(&self, id: &str) -> Result<Detail, ClientError> {
        self.get(&format!("/v1/projects/{}", encode_segment(id)))
    }

    pub fn task(&self, name: &str) -> Result<Detail, ClientError> {
        self.get(&format!("/v1/tasks/{}", encode_segment(name)))
    }

    fn get<T: DeserializeOwned>(&self, path: &str) -> Result<T, ClientError> {
        let url = format!("http://{}{}", self.settings.address(), path);
        let mut response = self
            .agent
            .get(&url)
            .header("Authorization", &format!("Bearer {}", self.settings.token))
            .header("Accept", "application/json")
            .call()
            .map_err(|e| self.unreachable(&e))?;
        let status = response.status().as_u16();
        let body = response
            .body_mut()
            .read_to_string()
            .map_err(|e| self.unreachable(&e))?;
        if status == 200 {
            return serde_json::from_str(&body)
                .map_err(|e| ClientError::BadData(self.scrub(&e.to_string())));
        }
        let message = serde_json::from_str::<ErrorBody>(&body)
            .map(|b| b.message)
            .unwrap_or_default();
        let message = self.scrub(&message);
        Err(match status {
            401 => ClientError::Unauthorized,
            404 => ClientError::NotFound(if message.is_empty() {
                path.to_string()
            } else {
                message
            }),
            _ => ClientError::Server { status, message },
        })
    }

    fn unreachable(&self, e: &ureq::Error) -> ClientError {
        ClientError::Unreachable {
            address: self.settings.address(),
            reason: self.scrub(&e.to_string()),
        }
    }

    /// Removes the token from text that may come from outside.
    fn scrub(&self, text: &str) -> String {
        if self.settings.token.is_empty() {
            text.to_string()
        } else {
            text.replace(&self.settings.token, "<hidden>")
        }
    }
}

/// Percent-encodes everything but unreserved characters, so a name never
/// changes the shape of the path.
fn encode_segment(s: &str) -> String {
    let mut out = String::new();
    for b in s.bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') {
            out.push(b as char);
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    out
}
