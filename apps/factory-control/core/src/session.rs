//! Claude Code sessions run by the control server: starting one, following
//! its events, and the conversation the chat screen shows.
//!
//! The server records every event of a session with a number (`seq`). The
//! [`Conversation`] applies each event once, so replaying events (after a
//! reconnect, or by loading a finished session again) gives the same
//! conversation as reading them without a break.

use crate::client::{encode_segment, Client};
use crate::error::ClientError;
use crate::stream::{StreamMessage, StreamReader};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::time::Duration;

/// The tool Claude uses to ask the user a question.
const QUESTION_TOOL: &str = "AskUserQuestion";
const WRITE_TOOLS: [&str; 3] = ["Write", "Edit", "MultiEdit"];
const SUMMARY_MAX: usize = 200;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SessionState {
    Running,
    Exited,
    Stopped,
    Timeout,
    Failed,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct QuestionOption {
    pub label: String,
    #[serde(default)]
    pub description: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct QuestionItem {
    pub question: String,
    #[serde(default)]
    pub header: Option<String>,
    #[serde(default)]
    pub options: Vec<QuestionOption>,
    /// More than one option may be chosen.
    #[serde(default)]
    pub multiple: bool,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct PendingQuestion {
    pub id: String,
    pub questions: Vec<QuestionItem>,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct SessionInfo {
    pub id: String,
    pub state: SessionState,
    #[serde(rename = "exitCode", default)]
    pub exit_code: Option<i64>,
    #[serde(default)]
    pub events: u64,
    #[serde(rename = "startedAt", default)]
    pub started_at: Option<f64>,
    #[serde(rename = "pendingQuestions", default)]
    pub pending_questions: Vec<PendingQuestion>,
}

/// One recorded event of a session.
#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct SessionEvent {
    pub seq: u64,
    #[serde(default)]
    pub at: f64,
    /// `in` (sent to the program), `out` or `err`.
    #[serde(default)]
    pub dir: String,
    #[serde(default)]
    pub event: Value,
}

/// What a new session starts with.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SessionFlow {
    /// The text is sent as is.
    Free,
    /// Plans a project from the text.
    Project,
    /// Adds a task from the text.
    Task,
}

/// The first message of a chat about an idea: names the idea, points at its
/// file and tells the session to keep the notes current with the idea skills,
/// so the app itself never writes an idea file.
pub fn idea_discussion_prompt(id: &str, title: &str) -> String {
    format!(
        "Let's discuss idea {id}: {title}. Read its file (ideas/{id}-*.md in the factory folder) first, \
then discuss it with me. As we talk, keep its notes current with the idea skills \
(/sf:idea:note {id}, and /sf:idea:park, /sf:idea:drop or /sf:idea:reopen when its status should change); \
do not edit the file by hand."
    )
}

/// Why the Discuss button is disabled, or `None` when it can be used.
pub fn discuss_disabled_reason(connected: bool) -> Option<&'static str> {
    (!connected).then_some("Needs the server: Control is not connected.")
}

/// The answer to one question: an option label, several labels (only for a
/// question that allows it) or free text.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(untagged)]
pub enum Answer {
    One(String),
    Many(Vec<String>),
}

impl Answer {
    /// The text shown for an answer.
    pub fn display(&self) -> String {
        match self {
            Self::One(s) => s.clone(),
            Self::Many(v) => v.join(", "),
        }
    }
}

#[derive(Deserialize)]
struct Started {
    session: SessionInfo,
}

#[derive(Deserialize)]
struct SessionList {
    sessions: Vec<SessionInfo>,
}

#[derive(Deserialize)]
struct FileList {
    files: Vec<String>,
}

#[derive(Deserialize)]
struct FileContent {
    content: String,
}

impl Client {
    pub fn sessions(&self) -> Result<Vec<SessionInfo>, ClientError> {
        Ok(self.get::<SessionList>("/v2/sessions")?.sessions)
    }

    pub fn session_info(&self, id: &str) -> Result<SessionInfo, ClientError> {
        self.get(&format!("/v2/sessions/{}", encode_segment(id)))
    }

    /// Starts a session. At the limit of sessions: `ClientError::Refused`.
    pub fn start_session(
        &self,
        prompt: &str,
        flow: SessionFlow,
    ) -> Result<SessionInfo, ClientError> {
        let mut body = serde_json::json!({ "prompt": prompt });
        match flow {
            SessionFlow::Free => {}
            SessionFlow::Project => body["flow"] = "project".into(),
            SessionFlow::Task => body["flow"] = "task".into(),
        }
        Ok(self
            .post::<Started>("/v2/sessions", Some(body.to_string()))?
            .session)
    }

    /// Sends a message to a running session.
    pub fn send_message(&self, id: &str, text: &str) -> Result<SessionInfo, ClientError> {
        let body = serde_json::json!({ "text": text });
        Ok(self
            .post::<Started>(
                &format!("/v2/sessions/{}/messages", encode_segment(id)),
                Some(body.to_string()),
            )?
            .session)
    }

    /// Answers a pending question: one answer per question of it.
    pub fn answer_question(
        &self,
        id: &str,
        question_id: &str,
        answers: &[Answer],
    ) -> Result<SessionInfo, ClientError> {
        let body = serde_json::json!({ "answers": answers });
        Ok(self
            .post::<Started>(
                &format!(
                    "/v2/sessions/{}/questions/{}/answer",
                    encode_segment(id),
                    encode_segment(question_id)
                ),
                Some(body.to_string()),
            )?
            .session)
    }

    pub fn stop_session(&self, id: &str) -> Result<SessionInfo, ClientError> {
        Ok(self
            .post::<Started>(&format!("/v2/sessions/{}/stop", encode_segment(id)), None)?
            .session)
    }

    /// Project and task files the session created or changed.
    pub fn session_files(&self, id: &str) -> Result<Vec<String>, ClientError> {
        Ok(self
            .get::<FileList>(&format!("/v2/sessions/{}/files", encode_segment(id)))?
            .files)
    }

    pub fn session_file(&self, id: &str, path: &str) -> Result<String, ClientError> {
        Ok(self
            .get::<FileContent>(&format!(
                "/v2/sessions/{}/files/content?path={}",
                encode_segment(id),
                encode_segment(path)
            ))?
            .content)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ToolStatus {
    Running,
    Done,
    Failed,
}

/// One entry of the conversation, in the order it happened.
#[derive(Debug, Clone, PartialEq)]
pub enum Item {
    User {
        text: String,
    },
    Assistant {
        text: String,
    },
    Tool {
        id: String,
        name: String,
        /// The main input of the call (a path, a command), shortened.
        summary: String,
        status: ToolStatus,
    },
    Question {
        id: String,
        questions: Vec<QuestionItem>,
        /// One text per question; `None` while the question is pending.
        answers: Option<Vec<String>>,
    },
    /// A project or task file the session wrote, relative to the factory
    /// folder (`projects/...` or `tasks/...`).
    File {
        path: String,
    },
    /// Text the program printed outside its event format, or an error line.
    Notice {
        text: String,
    },
}

/// The chat as the app shows it, built from session events.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Conversation {
    items: Vec<Item>,
    last_seq: Option<u64>,
    working: bool,
}

impl Conversation {
    pub fn new() -> Self {
        Self::default()
    }

    /// Builds the conversation of a recorded list of events.
    pub fn from_events<'a>(events: impl IntoIterator<Item = &'a SessionEvent>) -> Self {
        let mut c = Self::new();
        for e in events {
            c.apply(e);
        }
        c
    }

    pub fn items(&self) -> &[Item] {
        &self.items
    }

    pub fn last_seq(&self) -> Option<u64> {
        self.last_seq
    }

    /// True from a message sent to the session until it finishes its turn.
    pub fn is_working(&self) -> bool {
        self.working
    }

    /// Questions not answered yet, oldest first.
    pub fn pending_questions(&self) -> Vec<PendingQuestion> {
        self.items
            .iter()
            .filter_map(|i| match i {
                Item::Question {
                    id,
                    questions,
                    answers: None,
                } => Some(PendingQuestion {
                    id: id.clone(),
                    questions: questions.clone(),
                }),
                _ => None,
            })
            .collect()
    }

    /// Paths of the files created, in the order they appeared.
    pub fn files(&self) -> Vec<&str> {
        self.items
            .iter()
            .filter_map(|i| match i {
                Item::File { path } => Some(path.as_str()),
                _ => None,
            })
            .collect()
    }

    /// Adds files the server lists that no tool call showed (they were found
    /// by comparing folders). Already known paths are skipped.
    pub fn add_files(&mut self, paths: &[String]) {
        for p in paths {
            if allowed_file(p) {
                self.push_file(p.clone());
            }
        }
    }

    /// Applies one event. An event whose number was already applied (or is
    /// older) changes nothing, so a replay is harmless. Returns whether the
    /// conversation changed.
    pub fn apply(&mut self, ev: &SessionEvent) -> bool {
        if self.last_seq.is_some_and(|n| ev.seq <= n) {
            return false;
        }
        self.last_seq = Some(ev.seq);
        let before = (self.items.len(), self.working);
        let changed_inside = self.apply_event(ev);
        changed_inside || before != (self.items.len(), self.working)
    }

    fn apply_event(&mut self, ev: &SessionEvent) -> bool {
        if ev.dir == "err" {
            return self.notice(&ev.event);
        }
        let kind = ev.event.get("type").and_then(Value::as_str);
        match kind {
            None => self.notice(&ev.event),
            Some("user") => self.user(ev),
            Some("assistant") => self.assistant(&ev.event),
            Some("question") => {
                let Ok(q) = serde_json::from_value::<PendingQuestion>(ev.event.clone()) else {
                    return false;
                };
                if self.find_question(&q.id).is_none() {
                    self.items.push(Item::Question {
                        id: q.id,
                        questions: q.questions,
                        answers: None,
                    });
                }
                true
            }
            Some("question_answered") => {
                let id = ev.event.get("id").and_then(Value::as_str).unwrap_or("");
                let text = answers_text(ev.event.get("answers"));
                match self.find_question(id) {
                    Some(Item::Question { answers, .. }) => {
                        *answers = Some(text);
                        true
                    }
                    _ => false,
                }
            }
            Some("result") => {
                self.working = false;
                true
            }
            _ => false,
        }
    }

    fn find_question(&mut self, id: &str) -> Option<&mut Item> {
        self.items
            .iter_mut()
            .find(|i| matches!(i, Item::Question { id: q, .. } if q == id))
    }

    fn notice(&mut self, event: &Value) -> bool {
        let text = match event {
            Value::String(s) => s.trim().to_string(),
            Value::Null => String::new(),
            other => other
                .get("message")
                .and_then(Value::as_str)
                .map(str::to_string)
                .unwrap_or_else(|| other.to_string()),
        };
        if text.is_empty() {
            return false;
        }
        self.items.push(Item::Notice { text });
        true
    }

    /// A user message: what the person wrote (sent to the program), or tool
    /// results coming back from it.
    fn user(&mut self, ev: &SessionEvent) -> bool {
        let content = &ev.event["message"]["content"];
        let mut changed = false;
        match content {
            Value::String(text) if ev.dir == "in" => {
                self.items.push(Item::User { text: text.clone() });
                self.working = true;
                changed = true;
            }
            Value::Array(blocks) => {
                let mut text = String::new();
                for b in blocks {
                    match b.get("type").and_then(Value::as_str) {
                        Some("text") if ev.dir == "in" => {
                            if let Some(t) = b.get("text").and_then(Value::as_str) {
                                text.push_str(t);
                            }
                        }
                        Some("tool_result") => {
                            let id = b.get("tool_use_id").and_then(Value::as_str).unwrap_or("");
                            let failed = b.get("is_error").and_then(Value::as_bool) == Some(true);
                            for item in &mut self.items {
                                if let Item::Tool { id: t, status, .. } = item {
                                    if t == id {
                                        *status = if failed {
                                            ToolStatus::Failed
                                        } else {
                                            ToolStatus::Done
                                        };
                                        changed = true;
                                    }
                                }
                            }
                        }
                        _ => {}
                    }
                }
                if !text.is_empty() {
                    self.items.push(Item::User { text });
                    self.working = true;
                    changed = true;
                }
            }
            _ => {}
        }
        changed
    }

    fn assistant(&mut self, event: &Value) -> bool {
        let Some(blocks) = event["message"]["content"].as_array() else {
            return false;
        };
        let mut changed = false;
        for b in blocks {
            match b.get("type").and_then(Value::as_str) {
                Some("text") => {
                    let text = b.get("text").and_then(Value::as_str).unwrap_or("").trim();
                    if !text.is_empty() {
                        self.items.push(Item::Assistant {
                            text: text.to_string(),
                        });
                        self.working = true;
                        changed = true;
                    }
                }
                // The question shows as its own event right after.
                Some("tool_use")
                    if b.get("name").and_then(Value::as_str) == Some(QUESTION_TOOL) => {}
                Some("tool_use") => {
                    let name = b.get("name").and_then(Value::as_str).unwrap_or("tool");
                    let id = b.get("id").and_then(Value::as_str).unwrap_or("");
                    self.items.push(Item::Tool {
                        id: id.to_string(),
                        name: name.to_string(),
                        summary: summarize(&b["input"]),
                        status: ToolStatus::Running,
                    });
                    self.working = true;
                    changed = true;
                    if WRITE_TOOLS.contains(&name) {
                        if let Some(rel) = b["input"]["file_path"].as_str().and_then(factory_path) {
                            self.push_file(rel);
                        }
                    }
                }
                _ => {}
            }
        }
        changed
    }

    fn push_file(&mut self, path: String) {
        let known = self
            .items
            .iter()
            .any(|i| matches!(i, Item::File { path: p } if *p == path));
        if !known {
            self.items.push(Item::File { path });
        }
    }
}

fn answers_text(v: Option<&Value>) -> Vec<String> {
    v.and_then(Value::as_array)
        .map(|a| {
            a.iter()
                .map(|x| match x {
                    Value::String(s) => s.clone(),
                    Value::Array(l) => l
                        .iter()
                        .filter_map(Value::as_str)
                        .collect::<Vec<_>>()
                        .join(", "),
                    other => other.to_string(),
                })
                .collect()
        })
        .unwrap_or_default()
}

/// The main input of a tool call as one short line.
fn summarize(input: &Value) -> String {
    let pick = [
        "file_path",
        "path",
        "command",
        "pattern",
        "url",
        "description",
    ]
    .iter()
    .find_map(|k| input.get(*k).and_then(Value::as_str))
    .or_else(|| {
        input
            .as_object()
            .and_then(|o| o.values().find_map(Value::as_str))
    })
    .unwrap_or("");
    let line = pick.lines().next().unwrap_or("").trim();
    if line.chars().count() > SUMMARY_MAX {
        let cut: String = line.chars().take(SUMMARY_MAX).collect();
        format!("{cut}…")
    } else {
        line.to_string()
    }
}

/// The part of a written file's path from its `projects/` or `tasks/`
/// folder on, when it is a markdown file there.
fn factory_path(path: &str) -> Option<String> {
    let path = path.replace('\\', "/");
    if !path.ends_with(".md") {
        return None;
    }
    let parts: Vec<&str> = path.split('/').collect();
    let at = parts
        .iter()
        .position(|p| *p == "projects" || *p == "tasks")?;
    (at + 1 < parts.len()).then(|| parts[at..].join("/"))
}

/// Whether a path the server listed is a markdown file inside the project
/// or task folders (relative, no `..`). Anything else is never shown.
pub fn allowed_file(path: &str) -> bool {
    let parts: Vec<&str> = path.split('/').collect();
    path.ends_with(".md")
        && parts.len() >= 2
        && matches!(parts[0], "projects" | "tasks")
        && parts
            .iter()
            .all(|p| !p.is_empty() && *p != "." && *p != "..")
        && !path.contains('\\')
}

/// The task or project page a created file belongs to: `tasks/<name>.md`
/// is a task, `projects/<id>/project.md` a project.
pub fn file_link(path: &str) -> Option<crate::Link> {
    if !allowed_file(path) {
        return None;
    }
    let parts: Vec<&str> = path.split('/').collect();
    match parts.as_slice() {
        ["tasks", name] => Some(crate::Link::Task(name.trim_end_matches(".md").to_string())),
        ["projects", id, "project.md"] => Some(crate::Link::Project(id.to_string())),
        _ => None,
    }
}

/// A running session: the stream of its events, the conversation built from
/// them and the calls that write to it. Dropping it stops following (the
/// session itself keeps running; use [`Session::stop`] to end it).
pub struct Session {
    client: Client,
    id: String,
    reader: StreamReader,
    conversation: Conversation,
    info: SessionInfo,
    /// The last connection problem, until the stream is back.
    connection: Option<ClientError>,
}

impl Session {
    pub fn start(client: &Client, prompt: &str, flow: SessionFlow) -> Result<Self, ClientError> {
        let info = client.start_session(prompt, flow)?;
        Ok(Self::follow(client, info))
    }

    /// Follows an existing session; its events are replayed from the start.
    pub fn attach(client: &Client, id: &str) -> Result<Self, ClientError> {
        let info = client.session_info(id)?;
        Ok(Self::follow(client, info))
    }

    fn follow(client: &Client, info: SessionInfo) -> Self {
        Self {
            client: client.clone(),
            reader: client.follow_session(&info.id),
            id: info.id.clone(),
            conversation: Conversation::new(),
            info,
            connection: None,
        }
    }

    pub fn id(&self) -> &str {
        &self.id
    }

    /// Lets the app add files the server lists.
    pub fn conversation_mut(&mut self) -> &mut Conversation {
        &mut self.conversation
    }

    pub fn conversation(&self) -> &Conversation {
        &self.conversation
    }

    /// The latest known info (it is final once the session ended).
    pub fn info(&self) -> &SessionInfo {
        &self.info
    }

    pub fn is_running(&self) -> bool {
        self.info.state == SessionState::Running
    }

    /// Set while the stream is down; the stream reconnects by itself.
    pub fn connection_problem(&self) -> Option<&ClientError> {
        self.connection.as_ref()
    }

    /// Applies what the stream delivered so far, without waiting. Returns
    /// whether the conversation or the state changed.
    pub fn poll(&mut self) -> bool {
        let mut changed = false;
        while let Some(m) = self.reader.try_recv() {
            changed |= self.handle(m);
        }
        changed
    }

    /// Waits up to `timeout` for the first message, then applies all that
    /// are ready.
    pub fn wait(&mut self, timeout: Duration) -> bool {
        match self.reader.recv_timeout(timeout) {
            Ok(m) => {
                let first = self.handle(m);
                self.poll() | first
            }
            Err(_) => false,
        }
    }

    fn handle(&mut self, m: StreamMessage) -> bool {
        match m {
            StreamMessage::Connected => self.connection.take().is_some(),
            StreamMessage::Disconnected { error, .. } => {
                self.connection = Some(error);
                true
            }
            StreamMessage::Session(ev) => self.conversation.apply(&ev),
            StreamMessage::SessionEnded(info) => {
                self.info = info;
                true
            }
        }
    }

    /// Sends a message. The conversation shows it when the server's event
    /// for it arrives, so it is never shown twice.
    pub fn send(&self, text: &str) -> Result<(), ClientError> {
        self.client.send_message(&self.id, text).map(|_| ())
    }

    pub fn answer(&self, question_id: &str, answers: &[Answer]) -> Result<(), ClientError> {
        self.client
            .answer_question(&self.id, question_id, answers)
            .map(|_| ())
    }

    pub fn stop(&mut self) -> Result<(), ClientError> {
        self.info = self.client.stop_session(&self.id)?;
        Ok(())
    }

    /// Asks the server for the files the session created and adds the ones
    /// the conversation does not know yet.
    pub fn refresh_files(&mut self) -> Result<(), ClientError> {
        let files = self.client.session_files(&self.id)?;
        self.conversation.add_files(&files);
        Ok(())
    }

    /// The content of a file the session created.
    pub fn file_content(&self, path: &str) -> Result<String, ClientError> {
        self.client.session_file(&self.id, path)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::client::ConnectionSettings;
    use serde_json::json;
    use std::io::{BufRead, BufReader, Read, Write};
    use std::net::{TcpListener, TcpStream};
    use std::sync::{Arc, Mutex};
    use std::thread;

    #[test]
    fn idea_prompt_names_the_idea_and_the_skills() {
        let p = idea_discussion_prompt("I00007", "Faster boards");
        assert!(p.contains("I00007: Faster boards"));
        assert!(p.contains("ideas/I00007-*.md"));
        assert!(p.contains("/sf:idea:note I00007"));
        assert!(p.contains("do not edit the file by hand"));
    }

    #[test]
    fn discuss_needs_a_connection() {
        assert!(discuss_disabled_reason(false).is_some());
        assert!(discuss_disabled_reason(true).is_none());
    }

    fn ev(seq: u64, dir: &str, event: Value) -> SessionEvent {
        SessionEvent {
            seq,
            at: 0.0,
            dir: dir.to_string(),
            event,
        }
    }

    /// A planning chat: a user message, text, a tool call and its result, a
    /// question, its answer, a written file and the end of the turn.
    fn recorded() -> Vec<SessionEvent> {
        let q = json!([{
            "question": "Which stack?",
            "options": [{"label": "Rust"}, {"label": "Go", "description": "fast"}],
            "multiple": false
        }]);
        vec![
            ev(
                0,
                "in",
                json!({"type":"user","message":{"role":"user","content":"plan a thing"}}),
            ),
            ev(1, "out", json!({"type":"system","subtype":"init"})),
            ev(
                2,
                "out",
                json!({"type":"assistant","message":{"content":[
                {"type":"text","text":"Let me look."},
                {"type":"tool_use","id":"t1","name":"Read","input":{"file_path":"/f/config.yml"}}]}}),
            ),
            ev(
                3,
                "out",
                json!({"type":"user","message":{"content":[
                {"type":"tool_result","tool_use_id":"t1","content":"ok"}]}}),
            ),
            ev(
                4,
                "out",
                json!({"type":"assistant","message":{"content":[
                {"type":"tool_use","id":"q1","name":"AskUserQuestion","input":{"questions":[]}}]}}),
            ),
            ev(5, "out", json!({"type":"question","id":"q1","questions":q})),
            ev(
                6,
                "in",
                json!({"type":"user","message":{"role":"user","content":[
                {"type":"tool_result","tool_use_id":"q1","content":"answered"}]}}),
            ),
            ev(
                7,
                "out",
                json!({"type":"question_answered","id":"q1","answers":["Rust"]}),
            ),
            ev(
                8,
                "out",
                json!({"type":"assistant","message":{"content":[
                {"type":"tool_use","id":"w1","name":"Write","input":{"file_path":"/f/projects/x/project.md","content":"..."}}]}}),
            ),
            ev(
                9,
                "out",
                json!({"type":"user","message":{"content":[
                {"type":"tool_result","tool_use_id":"w1","content":"nope","is_error":true}]}}),
            ),
            ev(
                10,
                "out",
                json!({"type":"assistant","message":{"content":[{"type":"text","text":"Done."}]}}),
            ),
            ev(11, "out", json!({"type":"result","subtype":"success"})),
        ]
    }

    #[test]
    fn replay_builds_the_conversation() {
        let c = Conversation::from_events(&recorded());
        let items = c.items();
        assert_eq!(items.len(), 7, "{items:#?}");
        assert_eq!(
            items[0],
            Item::User {
                text: "plan a thing".into()
            }
        );
        assert_eq!(
            items[1],
            Item::Assistant {
                text: "Let me look.".into()
            }
        );
        assert_eq!(
            items[2],
            Item::Tool {
                id: "t1".into(),
                name: "Read".into(),
                summary: "/f/config.yml".into(),
                status: ToolStatus::Done
            }
        );
        match &items[3] {
            Item::Question {
                id,
                questions,
                answers,
            } => {
                assert_eq!(id, "q1");
                assert_eq!(questions[0].options[1].description.as_deref(), Some("fast"));
                assert_eq!(answers.as_deref(), Some(&["Rust".to_string()][..]));
            }
            other => panic!("{other:?}"),
        }
        assert!(
            matches!(&items[4], Item::Tool { name, status: ToolStatus::Failed, .. } if name == "Write")
        );
        assert_eq!(
            items[5],
            Item::File {
                path: "projects/x/project.md".into()
            }
        );
        assert_eq!(
            items[6],
            Item::Assistant {
                text: "Done.".into()
            }
        );
        assert_eq!(c.files(), ["projects/x/project.md"]);
        assert!(c.pending_questions().is_empty());
        assert!(!c.is_working());
    }

    #[test]
    fn a_question_is_pending_until_answered() {
        let events = recorded();
        let c = Conversation::from_events(&events[..6]);
        let pending = c.pending_questions();
        assert_eq!(pending.len(), 1);
        assert_eq!(pending[0].id, "q1");
        assert!(c.is_working());
    }

    #[test]
    fn applying_events_twice_changes_nothing() {
        let events = recorded();
        let once = Conversation::from_events(&events);
        let mut twice = once.clone();
        for e in &events {
            assert!(!twice.apply(e));
        }
        assert_eq!(once, twice);
        // Overlapping replay in the middle of a stream.
        let mut c = Conversation::from_events(&events[..8]);
        for e in &events[3..] {
            c.apply(e);
        }
        assert_eq!(c, once);
    }

    #[test]
    fn plain_text_and_errors_become_notices() {
        let mut c = Conversation::new();
        c.apply(&ev(0, "out", json!("not json")));
        c.apply(&ev(1, "err", json!("boom")));
        assert_eq!(
            c.items(),
            [
                Item::Notice {
                    text: "not json".into()
                },
                Item::Notice {
                    text: "boom".into()
                }
            ]
        );
    }

    #[test]
    fn only_allowed_files_are_listed_and_linked() {
        let mut c = Conversation::default();
        c.add_files(&[
            "../x.md".into(),
            "/etc/a.md".into(),
            "src/a.md".into(),
            "tasks/../a.md".into(),
            "tasks/ok.md".into(),
        ]);
        assert_eq!(c.files(), ["tasks/ok.md"]);
        assert_eq!(
            file_link("tasks/ok.md"),
            Some(crate::Link::Task("ok".into()))
        );
        assert_eq!(
            file_link("projects/p/project.md"),
            Some(crate::Link::Project("p".into()))
        );
        assert_eq!(file_link("projects/p/notes.md"), None);
    }

    #[test]
    fn files_from_the_server_are_added_once() {
        let mut c = Conversation::from_events(&recorded());
        c.add_files(&["projects/x/project.md".into(), "tasks/a.md".into()]);
        assert_eq!(c.files(), ["projects/x/project.md", "tasks/a.md"]);
    }

    // ---- fake server

    struct Req {
        method: String,
        path: String,
        last_event_id: Option<String>,
        body: String,
    }

    enum Resp {
        Json(u16, String),
        /// An event stream: the text sent, then the connection closes.
        Sse(String),
    }

    fn serve(handler: impl Fn(Req) -> Resp + Send + Sync + 'static) -> u16 {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let handler = Arc::new(handler);
        thread::spawn(move || {
            for stream in listener.incoming().flatten() {
                let h = handler.clone();
                thread::spawn(move || handle(stream, &*h));
            }
        });
        port
    }

    fn handle(stream: TcpStream, handler: &dyn Fn(Req) -> Resp) {
        let mut reader = BufReader::new(stream.try_clone().unwrap());
        let mut line = String::new();
        reader.read_line(&mut line).unwrap();
        let mut parts = line.split_whitespace();
        let method = parts.next().unwrap_or("").to_string();
        let path = parts.next().unwrap_or("").to_string();
        let (mut len, mut last) = (0usize, None);
        loop {
            let mut h = String::new();
            if reader.read_line(&mut h).unwrap() == 0 || h.trim().is_empty() {
                break;
            }
            let lower = h.to_ascii_lowercase();
            if let Some(v) = lower.strip_prefix("content-length:") {
                len = v.trim().parse().unwrap_or(0);
            }
            if let Some(v) = lower.strip_prefix("last-event-id:") {
                last = Some(v.trim().to_string());
            }
        }
        let mut body = vec![0; len];
        reader.read_exact(&mut body).unwrap();
        let resp = handler(Req {
            method,
            path,
            last_event_id: last,
            body: String::from_utf8_lossy(&body).to_string(),
        });
        let mut w = stream;
        match resp {
            Resp::Json(status, b) => {
                let _ = write!(
                    w,
                    "HTTP/1.1 {status} X\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{b}",
                    b.len()
                );
            }
            Resp::Sse(b) => {
                let _ = write!(
                    w,
                    "HTTP/1.1 200 OK\r\nContent-Type: text/event-stream\r\nConnection: close\r\n\r\n{b}"
                );
            }
        }
        let _ = w.flush();
    }

    fn sse(events: &[SessionEvent]) -> String {
        events
            .iter()
            .map(|e| {
                let data = json!({"seq": e.seq, "at": e.at, "dir": e.dir, "event": e.event});
                format!("event: session\nid: {}\ndata: {data}\n\n", e.seq)
            })
            .collect()
    }

    fn end_event(state: &str) -> String {
        let info = json!({"id":"s1","state":state,"exitCode":0,"events":12,"startedAt":1});
        format!("event: end\ndata: {info}\n\n")
    }

    fn info_json(state: &str) -> String {
        json!({"ok":true,"session":{"id":"s1","state":state,"exitCode":null,"events":0,"startedAt":1}})
            .to_string()
    }

    fn client(port: u16) -> Client {
        Client::new(ConnectionSettings::new("127.0.0.1", port, "tok"))
    }

    fn run_to_end(s: &mut Session) {
        for _ in 0..200 {
            s.wait(Duration::from_millis(50));
            if !s.is_running() {
                return;
            }
        }
        panic!("the session did not end");
    }

    fn fast() -> crate::stream::StreamConfig {
        crate::stream::StreamConfig {
            initial_delay: Duration::from_millis(10),
            max_delay: Duration::from_millis(20),
            ..Default::default()
        }
    }

    /// Serves the recorded events; the first connection drops after
    /// `cut` events. `honor` says whether the server obeys Last-Event-ID.
    fn flaky_server(cut: usize, honor: bool) -> (u16, Arc<Mutex<Vec<Option<String>>>>) {
        let seen = Arc::new(Mutex::new(Vec::new()));
        let log = seen.clone();
        let events = recorded();
        let port = serve(move |req| {
            if req.path == "/v2/sessions/s1" {
                return Resp::Json(
                    200,
                    json!({"id":"s1","state":"running","exitCode":null,"events":0,"startedAt":1})
                        .to_string(),
                );
            }
            let mut log = log.lock().unwrap();
            let first = log.is_empty();
            log.push(req.last_event_id.clone());
            let after = req.last_event_id.and_then(|v| v.parse::<u64>().ok());
            let from = if honor {
                after.map_or(0, |n| n as usize + 1)
            } else {
                0
            };
            if first {
                Resp::Sse(sse(&events[from..cut]))
            } else {
                Resp::Sse(sse(&events[from..]) + &end_event("exited"))
            }
        });
        (port, seen)
    }

    fn follow_to_end(port: u16) -> Conversation {
        let c = client(port);
        let info = c.session_info("s1").unwrap();
        let mut s = Session {
            client: c.clone(),
            id: "s1".into(),
            reader: c.follow_session_with("s1", fast()),
            conversation: Conversation::new(),
            info,
            connection: None,
        };
        run_to_end(&mut s);
        s.conversation().clone()
    }

    #[test]
    fn reconnect_mid_stream_gives_the_same_conversation() {
        let expected = Conversation::from_events(&recorded());
        for cut in [3, 6, 8] {
            let (port, seen) = flaky_server(cut, true);
            assert_eq!(follow_to_end(port), expected, "cut at {cut}");
            let seen = seen.lock().unwrap();
            assert_eq!(seen[0], None);
            assert_eq!(seen[1], Some((cut - 1).to_string()));
        }
    }

    #[test]
    fn a_server_that_replays_everything_gives_no_duplicates() {
        let expected = Conversation::from_events(&recorded());
        let (port, _) = flaky_server(7, false);
        assert_eq!(follow_to_end(port), expected);
    }

    #[test]
    fn writes_go_to_the_session_routes() {
        let calls: Arc<Mutex<Vec<(String, String, String)>>> = Arc::default();
        let log = calls.clone();
        let port = serve(move |req| {
            log.lock()
                .unwrap()
                .push((req.method.clone(), req.path.clone(), req.body.clone()));
            if req.path.ends_with("/events") {
                return Resp::Sse(end_event("exited"));
            }
            if req.path == "/v2/sessions/s1/files" {
                return Resp::Json(200, json!({"files":["tasks/a.md"]}).to_string());
            }
            if req.path.contains("/files/content") {
                return Resp::Json(200, json!({"path":"tasks/a.md","content":"hi"}).to_string());
            }
            if req.path.ends_with("/messages") && req.body.contains("busy") {
                return Resp::Json(
                    409,
                    json!({"error":"refused","message":"not running"}).to_string(),
                );
            }
            Resp::Json(200, info_json("running"))
        });
        let c = client(port);
        let mut s = Session::start(&c, "make it", SessionFlow::Project).unwrap();
        assert_eq!(s.id(), "s1");
        s.send("hello").unwrap();
        assert!(matches!(s.send("busy"), Err(ClientError::Refused(_))));
        s.answer(
            "q 1",
            &[
                Answer::One("Rust".into()),
                Answer::Many(vec!["a".into(), "b".into()]),
            ],
        )
        .unwrap();
        s.stop().unwrap();
        s.refresh_files().unwrap();
        assert_eq!(s.conversation().files(), ["tasks/a.md"]);
        assert_eq!(s.file_content("tasks/a.md").unwrap(), "hi");
        // Sending shows nothing in the chat until the server's event comes.
        assert!(s
            .conversation()
            .items()
            .iter()
            .all(|i| !matches!(i, Item::User { .. })));
        let calls = calls.lock().unwrap();
        let post = |path: &str| calls.iter().find(|c| c.0 == "POST" && c.1 == path).cloned();
        assert_eq!(
            post("/v2/sessions").unwrap().2,
            r#"{"flow":"project","prompt":"make it"}"#
        );
        assert_eq!(
            post("/v2/sessions/s1/messages").unwrap().2,
            r#"{"text":"hello"}"#
        );
        assert_eq!(
            post("/v2/sessions/s1/questions/q%201/answer").unwrap().2,
            r#"{"answers":["Rust",["a","b"]]}"#
        );
        assert!(post("/v2/sessions/s1/stop").is_some());
    }
}
