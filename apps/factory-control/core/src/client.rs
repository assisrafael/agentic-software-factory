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

    /// Exchanges the one-time code of a pairing file for a token. The route
    /// needs no token; every refusal is `Unauthorized`.
    pub fn pair(&self, code: &str) -> Result<String, ClientError> {
        #[derive(serde::Deserialize)]
        struct Paired {
            token: String,
        }
        let body = serde_json::json!({ "code": code }).to_string();
        let paired: Paired = self.post("/v1/pair", Some(body))?;
        Ok(paired.token)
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

    /// Adds a task. A refusal of the engine is `ClientError::Refused`.
    pub fn add_task(&self, task: &NewTask) -> Result<TaskAdded, ClientError> {
        self.post("/v1/tasks", Some(to_json(task)?))
    }

    /// Sets `priority` or `merge` on a task or project.
    pub fn set_field(
        &self,
        target: FieldTarget,
        name: &str,
        field: &str,
        value: &str,
    ) -> Result<WriteDone, ClientError> {
        let kind = match target {
            FieldTarget::Task => "task",
            FieldTarget::Project => "project",
        };
        let body = serde_json::json!({"kind": kind, "name": name, "field": field, "value": value});
        self.post("/v1/set-field", Some(body.to_string()))
    }

    /// Drafts a project.
    pub fn draft_project(&self, project: &NewProject) -> Result<ProjectDrafted, ClientError> {
        self.post("/v1/projects", Some(to_json(project)?))
    }

    pub fn project_action(
        &self,
        id: &str,
        action: ProjectAction,
    ) -> Result<WriteDone, ClientError> {
        self.post(
            &format!("/v1/projects/{}/{}", encode_segment(id), action.as_str()),
            None,
        )
    }

    pub fn task_action(&self, name: &str, action: TaskAction) -> Result<WriteDone, ClientError> {
        self.post(
            &format!("/v1/tasks/{}/{}", encode_segment(name), action.as_str()),
            None,
        )
    }

    /// Whether the dispatcher runs and is paused.
    pub fn dispatcher(&self) -> Result<DispatcherState, ClientError> {
        self.get("/v1/dispatcher")
    }

    pub fn pause_dispatcher(&self) -> Result<DispatcherDone, ClientError> {
        self.post("/v1/dispatcher/pause", None)
    }

    pub fn resume_dispatcher(&self) -> Result<DispatcherDone, ClientError> {
        self.post("/v1/dispatcher/resume", None)
    }

    pub(crate) fn get<T: DeserializeOwned>(&self, path: &str) -> Result<T, ClientError> {
        self.send("GET", path, None)
    }

    pub(crate) fn post<T: DeserializeOwned>(
        &self,
        path: &str,
        body: Option<String>,
    ) -> Result<T, ClientError> {
        self.send("POST", path, Some(body.unwrap_or_default()))
    }

    fn send<T: DeserializeOwned>(
        &self,
        method: &str,
        path: &str,
        body: Option<String>,
    ) -> Result<T, ClientError> {
        let url = format!("http://{}{}", self.settings.address(), path);
        let auth = format!("Bearer {}", self.settings.token);
        let result = match (method, body) {
            ("POST", body) => {
                let req = self
                    .agent
                    .post(&url)
                    .header("Authorization", &auth)
                    .header("Accept", "application/json");
                match body.filter(|b| !b.is_empty()) {
                    Some(b) => req.header("Content-Type", "application/json").send(b),
                    None => req.send_empty(),
                }
            }
            _ => self
                .agent
                .get(&url)
                .header("Authorization", &auth)
                .header("Accept", "application/json")
                .call(),
        };
        let mut response = result.map_err(|e| self.unreachable(&e))?;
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
            409 => ClientError::Refused(if message.is_empty() {
                "the engine refused the request".to_string()
            } else {
                message
            }),
            400 | 413 => ClientError::Invalid(message),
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

fn to_json<T: serde::Serialize>(value: &T) -> Result<String, ClientError> {
    serde_json::to_string(value).map_err(|e| ClientError::BadData(e.to_string()))
}

/// Percent-encodes everything but unreserved characters, so a name never
/// changes the shape of the path.
pub(crate) fn encode_segment(s: &str) -> String {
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
