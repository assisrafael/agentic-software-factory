//! Typed models of the control server's JSON answers (API v2, see
//! docs/factory-control-api.schema.json). Unknown fields are ignored, as the
//! API allows the server to add fields within v2. Fields the schema leaves
//! open stay `serde_json::Value`.

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct Health {
    pub status: String,
    pub server: String,
    pub api_version: String,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct ProjectSummary {
    pub id: String,
    pub name: String,
    pub title: String,
    pub status: String,
    pub priority: String,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct ProjectList {
    pub projects: Vec<ProjectSummary>,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct TaskSummary {
    pub name: String,
    pub title: String,
    /// Project id; empty for an ad hoc task.
    pub project: String,
    pub status: String,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct TaskList {
    pub tasks: Vec<TaskSummary>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum DetailKind {
    Task,
    Project,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct TimelineEntry {
    pub at: f64,
    pub source: String,
    pub text: String,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct Rounds {
    pub rework: f64,
    pub ci: f64,
    pub conflict: f64,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct RunFact {
    pub role: String,
    pub tokens: f64,
    pub cost: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct Facts {
    pub reason: String,
    pub detail: String,
    pub rounds: Rounds,
    pub retries: f64,
    pub tokens: f64,
    #[serde(default)]
    pub cost: Option<f64>,
    #[serde(rename = "lastRun")]
    pub last_run: String,
    #[serde(default)]
    pub review: Option<Value>,
    #[serde(default)]
    pub audit: Option<Value>,
    pub runs: Vec<RunFact>,
}

/// A task or a project in full. The task-only fields are empty for a project.
#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct Detail {
    pub kind: DetailKind,
    pub name: String,
    pub title: String,
    pub project: String,
    pub frontmatter: BTreeMap<String, String>,
    pub body: String,
    /// File time in milliseconds.
    pub updated: i64,
    #[serde(default, rename = "canDone")]
    pub can_done: Option<bool>,
    #[serde(default)]
    pub phase: Option<String>,
    #[serde(default, rename = "waitsFor")]
    pub waits_for: Vec<String>,
    #[serde(default, rename = "checkFailing")]
    pub check_failing: Option<String>,
    #[serde(default)]
    pub records: Vec<Value>,
    #[serde(default)]
    pub timeline: Vec<TimelineEntry>,
    #[serde(default)]
    pub facts: Option<Facts>,
    #[serde(default)]
    pub actions: Vec<String>,
    #[serde(default, rename = "projectActions")]
    pub project_actions: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Deserialize)]
pub struct Counts {
    pub total: f64,
    pub doing: f64,
    pub review: f64,
    pub blocked: f64,
    pub todo: f64,
    pub done: f64,
    pub cancelled: f64,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct DayCost {
    pub day: String,
    pub usd: f64,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct ProjectCost {
    pub usd: f64,
    #[serde(rename = "maxUsd")]
    pub max_usd: Option<f64>,
    pub tokens: f64,
    #[serde(rename = "maxTokens")]
    pub max_tokens: Option<f64>,
    pub remaining: Option<f64>,
    pub share: Option<f64>,
    #[serde(rename = "perDay")]
    pub per_day: Vec<DayCost>,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct DashboardProject {
    pub id: String,
    pub name: String,
    pub status: String,
    pub priority: String,
    pub planning: String,
    pub counts: Counts,
    #[serde(rename = "workSeconds")]
    pub work_seconds: f64,
    pub goal: String,
    pub milestones: String,
    pub cost: ProjectCost,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct Agents {
    pub total: f64,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct ReviewSummary {
    #[serde(rename = "mustFix")]
    pub must_fix: f64,
    pub nits: f64,
    pub rounds: Vec<Value>,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct TaskRow {
    pub name: String,
    pub project: String,
    pub status: String,
    pub phase: String,
    pub stage: String,
    /// `agent` or `human`.
    pub assignee: String,
    pub rank: f64,
    pub conflict: String,
    #[serde(rename = "humanMerge")]
    pub human_merge: String,
    pub verdict: String,
    pub merge: String,
    pub overlap: String,
    pub unmet: String,
    pub last: String,
    #[serde(rename = "blockedReason")]
    pub blocked_reason: String,
    pub info: String,
    pub stats: String,
    #[serde(rename = "workSeconds")]
    pub work_seconds: f64,
    pub review: ReviewSummary,
    pub records: Vec<Value>,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct HeldPr {
    pub task: String,
    pub project: String,
    pub pr: String,
    pub ci: String,
    pub verdict: String,
    pub why: String,
    pub paths: String,
    pub queued: bool,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct AttentionItem {
    pub text: String,
    pub action: String,
    /// `task`, `project` or empty.
    pub kind: String,
    pub target: String,
    pub pr: String,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct Dashboard {
    pub at: f64,
    #[serde(rename = "usageLimits")]
    pub usage_limits: Vec<Value>,
    #[serde(rename = "usageHold")]
    pub usage_hold: String,
    #[serde(rename = "box")]
    pub box_info: Option<Value>,
    pub running: bool,
    pub paused: bool,
    #[serde(rename = "heartbeatAge")]
    pub heartbeat_age: f64,
    #[serde(rename = "maxAgents")]
    pub max_agents: String,
    pub builders: f64,
    pub reviewers: f64,
    pub agents: Agents,
    pub counts: Counts,
    pub projects: Vec<DashboardProject>,
    #[serde(default)]
    pub estimate: Option<Value>,
    pub rows: Vec<TaskRow>,
    #[serde(rename = "heldPrs")]
    pub held_prs: Vec<HeldPr>,
    #[serde(default)]
    pub weekly: Value,
    pub attention: Vec<String>,
    #[serde(rename = "attentionItems")]
    pub attention_items: Vec<AttentionItem>,
    pub notes: Vec<String>,
    #[serde(rename = "logTail")]
    pub log_tail: Vec<String>,
    pub totals: String,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct GraphNode {
    /// `<type>:<key>`.
    pub id: String,
    #[serde(rename = "type")]
    pub kind: String,
    pub label: String,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct GraphEdge {
    pub from: String,
    pub to: String,
    #[serde(rename = "type")]
    pub kind: String,
    #[serde(default)]
    pub dangling: bool,
    #[serde(default)]
    pub computed: bool,
}

#[derive(Debug, Clone, Default, PartialEq, Deserialize)]
pub struct Graph {
    pub nodes: Vec<GraphNode>,
    pub edges: Vec<GraphEdge>,
    #[serde(rename = "computedAt")]
    pub computed_at: String,
}

/// The error body every failing route sends.
#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct ErrorBody {
    pub error: String,
    pub message: String,
}

/// A task to add (`POST /v2/tasks`). Only the title is required.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct NewTask {
    pub title: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub goal: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub details: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub acceptance: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub project: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub priority: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub overlap: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub merge: Option<String>,
}

/// A project to draft (`POST /v2/projects`).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct NewProject {
    pub name: String,
    pub id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub priority: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub goal: Option<String>,
}

/// What a field change applies to.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FieldTarget {
    Task,
    Project,
}

/// A project action (`POST /v2/projects/{id}/{action}`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ProjectAction {
    Approve,
    Pause,
    Resume,
    Cancel,
    Done,
}

impl ProjectAction {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Approve => "approve",
            Self::Pause => "pause",
            Self::Resume => "resume",
            Self::Cancel => "cancel",
            Self::Done => "done",
        }
    }
}

/// A task action (`POST /v2/tasks/{name}/{action}`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TaskAction {
    Retry,
    Cancel,
    Done,
}

impl TaskAction {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Retry => "retry",
            Self::Cancel => "cancel",
            Self::Done => "done",
        }
    }
}

/// Answer of a write that only reports what the engine said.
#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct WriteDone {
    pub ok: bool,
    #[serde(default)]
    pub message: String,
}

/// Answer of `POST /v2/tasks`.
#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct TaskAdded {
    pub ok: bool,
    #[serde(default)]
    pub message: String,
    pub task: String,
}

/// Answer of `POST /v2/projects`.
#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct ProjectDrafted {
    pub ok: bool,
    #[serde(default)]
    pub message: String,
    pub project: String,
}

/// Answer of `GET /v2/dispatcher`.
#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct DispatcherState {
    pub running: bool,
    pub paused: bool,
    #[serde(rename = "heartbeatAge", default)]
    pub heartbeat_age: Option<f64>,
}

/// Answer of `POST /v2/dispatcher/pause` and `/resume`.
#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct DispatcherDone {
    pub ok: bool,
    #[serde(default)]
    pub message: String,
    pub state: DispatcherState,
}
