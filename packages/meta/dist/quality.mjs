// packages/meta/src/commands/quality.ts
import path3 from "node:path";
import { fileURLToPath } from "node:url";

// packages/core/src/config/defaults.ts
var EFFORTS = ["low", "medium", "high", "xhigh", "max"];
var AGENT_CONFIG_PATHS = [
  ".claude/**",
  ".mcp.json",
  "**/CLAUDE.md",
  "**/CLAUDE.local.md",
  "packages/sf/rules/**"
];
var DEFAULTS = {
  dispatcher: {
    poll_interval_minutes: 1,
    max_parallel_workers: 3,
    stale_doing_hours: 2,
    freeze_gap_minutes: 30,
    paused: false,
    command_timeout_seconds: 120,
    min_free_mb: 256,
    max_pass_failures: 10,
    exit_when_idle: false,
    max_network_calls: 4,
    max_heavy_commands: 1
  },
  git: { branch_prefix: "task/", worktree_dir: ".worktrees", open_pr: true, draft_pr: false, base_branch: null },
  recovery: {
    enabled: true,
    max_retries: 3,
    backoff_minutes: 10,
    breaker_failures: 3,
    breaker_minutes: 30,
    ci_heal: { enabled: true, mode: "propose", daily_limit: 3, max_reruns: 2 }
  },
  merge: {
    mode: "auto",
    rereview: "overlap",
    rereview_paths: ["packages/*/src/**"],
    max_attempts: 3,
    max_conflict_rounds: 5,
    pr_label: "approved",
    pr_label_hold: "do-not-merge",
    pr_label_human: "needs-human-merge",
    protected_paths: [
      ".github/**",
      ".githooks/**",
      "package.json",
      "pnpm-lock.yaml",
      "**/CODEOWNERS",
      ".oxlintrc.json",
      "**/.gitattributes",
      ...AGENT_CONFIG_PATHS
    ],
    pr_method: "squash"
  },
  feedback: { authors: "collaborators" },
  human: {
    check_timeout_seconds: 20,
    check_allow: [
      "gh api",
      "gh repo view",
      "gh run list",
      "git ls-remote",
      "test ",
      "[ ",
      "curl -fsS",
      "dig",
      "nslookup"
    ]
  },
  planner: { model: null, effort: null, max_minutes: 20 },
  resolver: { model: null, effort: null, max_minutes: 20 },
  scheduler: {
    overlap: "serialize",
    scout: true,
    max_parallel_scouts: 2,
    scout_minutes: 5,
    scout_model: null,
    scout_effort: null,
    ignore: ["**/dist/**"],
    soft_paths: ["**/README.md", "**/*.md", "**/test/**"]
  },
  ci: { max_rounds: 3, required_checks: [], start_wait_minutes: 30 },
  quality: { gating_workflows: ["CI"] },
  control_sync: {
    mode: "off",
    interval_minutes: 10,
    paths: ["tasks/", "projects/", "ideas/"],
    author_name: null,
    author_email: null
  },
  setup: {},
  fixups: {},
  budget: { default_max_tokens: null, default_max_usd: null, weekly_usage_guard_pct: null },
  status_line: { disk_warn_mb: 51200, disk_alert_mb: 20480, usage_7d_pct: 70 },
  retention: { logs_days: 30, events_max_mb: 20 },
  reviewer: {
    enabled: true,
    max_parallel_reviewers: 2,
    max_rework_rounds: 2,
    max_review_minutes: 30,
    run_checks: "when_no_ci",
    model: null,
    effort: null
  },
  auditor: { model: "opus", effort: "high", max_minutes: 30, max_parallel_auditors: 1 },
  gardener: {
    model: "sonnet",
    effort: "low",
    max_tokens: 2e5,
    max_files: 5,
    max_changed_lines: 150,
    pr_timeout_days: 7,
    tools: {},
    forbidden_paths: {}
  },
  workers: {
    run_tests: true,
    on_ambiguity: "assume",
    max_task_hours: 4,
    max_parallel_builders: null,
    claude_command: "claude",
    model: null,
    effort: null,
    permission_mode: "auto",
    allowed_tools: null
  }
};

// packages/core/src/config/load.ts
import fs from "node:fs";

// packages/core/src/config/parse.ts
function stripComment(line) {
  let q = null;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === q) q = null;
    } else if (c === '"' || c === "'") q = c;
    else if (c === "#" && (i === 0 || /\s/.test(line[i - 1]))) return line.slice(0, i);
  }
  return line;
}
function splitList(s) {
  const out = [];
  let cur = "";
  let q = null;
  for (const c of s) {
    if (q) {
      cur += c;
      if (c === q) q = null;
    } else if (c === '"' || c === "'") {
      q = c;
      cur += c;
    } else if (c === ",") {
      out.push(cur);
      cur = "";
    } else cur += c;
  }
  if (cur.trim() !== "") out.push(cur);
  return out;
}
function parseScalar(v) {
  v = v.trim();
  if (v === "") return null;
  if (v.startsWith("[") && v.endsWith("]"))
    return splitList(v.slice(1, -1)).map(parseScalar).filter((x) => x !== null);
  if (v.startsWith('"') && v.endsWith('"') || v.startsWith("'") && v.endsWith("'")) return v.slice(1, -1);
  if (v === "true") return true;
  if (v === "false") return false;
  if (v === "null" || v === "~") return null;
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  return v;
}

// packages/core/src/config/load.ts
function loadConfig(configFile) {
  const cfg = structuredClone(DEFAULTS);
  let text = "";
  try {
    text = fs.readFileSync(configFile, "utf8");
  } catch {
    return cfg;
  }
  const sections = cfg;
  let section = null;
  let sub = null;
  for (const raw of text.split("\n")) {
    const line = stripComment(raw).replace(/\s+$/, "");
    if (!line.trim()) continue;
    const m = line.match(/^(\s*)([A-Za-z0-9_]+|"[^"]+"|'[^']+'|[A-Za-z0-9_.-]+):\s*(.*)$/);
    if (!m) continue;
    const indent = m[1];
    const rawKey = m[2];
    const key = /^(["']).*\1$/.test(rawKey) ? rawKey.slice(1, -1) : rawKey;
    const value = m[3];
    if (indent.length === 0 && value === "") {
      section = key;
      sub = null;
      sections[section] ??= {};
      continue;
    }
    if (section && indent.length > 0 && value === "") {
      const cur = sections[section][key];
      if (cur !== null && typeof cur === "object" && !Array.isArray(cur)) {
        sub = key;
        continue;
      }
    }
    if (section && indent.length > 0) {
      const sec = sections[section];
      const subPad = sub && typeof sec[sub] === "object" ? sec[sub] : null;
      if (subPad && indent.length >= 4) subPad[key] = parseScalar(value);
      else {
        sub = null;
        sec[key] = parseScalar(value);
      }
    }
  }
  cfg.warnings = [];
  for (const [sec, key] of [
    ["workers", "effort"],
    ["reviewer", "effort"],
    ["planner", "effort"],
    ["gardener", "effort"]
  ]) {
    const target = cfg[sec];
    const v = target[key];
    if (v != null && !EFFORTS.includes(String(v))) {
      cfg.warnings.push(`config: ${sec}.${key} is "${v}", expected one of ${EFFORTS.join(", ")}; ignoring it`);
      target[key] = null;
    }
  }
  {
    const n = cfg.workers.max_parallel_builders;
    if (n != null && (typeof n !== "number" || !Number.isInteger(n) || n < 1)) {
      cfg.warnings.push(
        "config: workers.max_parallel_builders must be a whole number of 1 or more or null; using null"
      );
      cfg.workers.max_parallel_builders = null;
    }
  }
  for (const k of ["max_network_calls", "max_heavy_commands"]) {
    const n = cfg.dispatcher[k];
    if (typeof n !== "number" || !Number.isInteger(n) || n < 1) {
      cfg.warnings.push(`config: dispatcher.${k} must be a whole number of 1 or more; using ${DEFAULTS.dispatcher[k]}`);
      cfg.dispatcher[k] = DEFAULTS.dispatcher[k];
    }
  }
  for (const k of ["disk_warn_mb", "disk_alert_mb", "usage_7d_pct"]) {
    const n = cfg.status_line[k];
    if (typeof n !== "number" || !Number.isFinite(n) || n < 0) {
      cfg.warnings.push(`config: status_line.${k} must be a number of 0 or more; using ${DEFAULTS.status_line[k]}`);
      cfg.status_line[k] = DEFAULTS.status_line[k];
    }
  }
  const fg = cfg.dispatcher.freeze_gap_minutes;
  const poll = Number(cfg.dispatcher.poll_interval_minutes);
  if (typeof fg !== "number" || !Number.isFinite(fg) || fg <= 0) {
    cfg.warnings.push(
      `config: dispatcher.freeze_gap_minutes must be a number of minutes above 0; using ${DEFAULTS.dispatcher.freeze_gap_minutes}`
    );
    cfg.dispatcher.freeze_gap_minutes = DEFAULTS.dispatcher.freeze_gap_minutes;
  } else if (Number.isFinite(poll) && fg < poll) {
    cfg.warnings.push(
      `config: dispatcher.freeze_gap_minutes (${fg}) is below dispatcher.poll_interval_minutes (${poll}); using ${DEFAULTS.dispatcher.freeze_gap_minutes}`
    );
    cfg.dispatcher.freeze_gap_minutes = DEFAULTS.dispatcher.freeze_gap_minutes;
  }
  const guard = cfg.budget.weekly_usage_guard_pct;
  if (guard != null && (typeof guard !== "number" || !Number.isFinite(guard) || guard < 1 || guard > 100)) {
    cfg.warnings.push("config: budget.weekly_usage_guard_pct must be a number from 1 to 100 or null; the guard is off");
    cfg.budget.weekly_usage_guard_pct = null;
  }
  const heal = cfg.recovery.ci_heal;
  if (!["propose", "auto"].includes(String(heal.mode))) {
    cfg.warnings.push(`config: recovery.ci_heal.mode is "${heal.mode}", expected propose or auto; using propose`);
    heal.mode = "propose";
  }
  for (const k of ["daily_limit", "max_reruns"]) {
    const n = heal[k];
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0) {
      cfg.warnings.push(
        `config: recovery.ci_heal.${k} must be a whole number of 0 or more; using ${DEFAULTS.recovery.ci_heal[k]}`
      );
      heal[k] = DEFAULTS.recovery.ci_heal[k];
    }
  }
  const rc = cfg.reviewer.run_checks;
  if (rc === true) cfg.reviewer.run_checks = "when_no_ci";
  else if (rc === false) cfg.reviewer.run_checks = "never";
  else if (!["always", "when_no_ci", "never"].includes(String(rc))) {
    cfg.warnings.push(`config: reviewer.run_checks is "${rc}", expected always, when_no_ci or never; using when_no_ci`);
    cfg.reviewer.run_checks = "when_no_ci";
  }
  const gw = cfg.quality.gating_workflows;
  if (!Array.isArray(gw) || !gw.every((x) => typeof x === "string")) {
    cfg.warnings.push("config: quality.gating_workflows must be a flow list like [CI]; using the default");
    cfg.quality.gating_workflows = [...DEFAULTS.quality.gating_workflows];
  }
  const cs = cfg.control_sync;
  if (!["off", "commit", "push"].includes(String(cs.mode))) {
    cfg.warnings.push(`config: control_sync.mode is "${cs.mode}", expected off, commit or push; using off`);
    cs.mode = "off";
  }
  const iv = cs.interval_minutes;
  if (typeof iv !== "number" || !Number.isInteger(iv) || iv < 1) {
    cfg.warnings.push(
      `config: control_sync.interval_minutes must be a whole number of 1 or more; using ${DEFAULTS.control_sync.interval_minutes}`
    );
    cs.interval_minutes = DEFAULTS.control_sync.interval_minutes;
  }
  const cp = cs.paths;
  if (!Array.isArray(cp) || !cp.every((x) => typeof x === "string" && x.trim() !== "")) {
    cfg.warnings.push("config: control_sync.paths must be a flow list like [tasks/, projects/]; using the default");
    cs.paths = [...DEFAULTS.control_sync.paths];
  }
  for (const k of ["author_name", "author_email"]) {
    const v = cs[k];
    if (v != null && (typeof v !== "string" || v.trim() === "")) {
      cfg.warnings.push(`config: control_sync.${k} must be a non-empty text or null; using null`);
      cs[k] = null;
    }
  }
  const rc2 = cfg.ci.required_checks;
  if (!Array.isArray(rc2) || !rc2.every((x) => typeof x === "string")) {
    cfg.warnings.push("config: ci.required_checks must be a flow list like [checks]; using the default (empty)");
    cfg.ci.required_checks = [];
  }
  const sw = Number(cfg.ci.start_wait_minutes);
  if (!Number.isFinite(sw) || sw < 0) {
    cfg.warnings.push("config: ci.start_wait_minutes must be a number of minutes, 0 or more; using 30");
    cfg.ci.start_wait_minutes = DEFAULTS.ci.start_wait_minutes;
  }
  const allow = cfg.human.check_allow;
  if (!Array.isArray(allow) || !allow.every((x) => typeof x === "string")) {
    cfg.warnings.push('config: human.check_allow must be a flow list like [gh api, "test "]; using the defaults');
    cfg.human.check_allow = [...DEFAULTS.human.check_allow];
  }
  for (const [sec, want] of [
    ["setup", "a command string"],
    ["fixups", "a list like [pnpm format, pnpm build]"]
  ]) {
    const map = cfg[sec];
    for (const [repo, v] of Object.entries(map)) {
      const ok = sec === "setup" ? typeof v === "string" && v.trim() !== "" : Array.isArray(v) && v.every((x) => typeof x === "string");
      if (!ok) {
        if (v !== null) cfg.warnings.push(`config: ${sec}.${repo} must be ${want}; ignoring it`);
        delete map[repo];
      }
    }
  }
  for (const k of ["max_tokens", "max_files", "max_changed_lines", "pr_timeout_days"]) {
    const n = cfg.gardener[k];
    if (typeof n !== "number" || !Number.isInteger(n) || n < 1) {
      cfg.warnings.push(`config: gardener.${k} must be a whole number of 1 or more; using ${DEFAULTS.gardener[k]}`);
      cfg.gardener[k] = DEFAULTS.gardener[k];
    }
  }
  for (const sec of ["tools", "forbidden_paths"]) {
    const map = cfg.gardener[sec];
    if (map === null || typeof map !== "object" || Array.isArray(map)) {
      cfg.warnings.push(`config: gardener.${sec} must be a map of repo to a list; ignoring it`);
      cfg.gardener[sec] = {};
      continue;
    }
    const m = map;
    for (const [repo, v] of Object.entries(m)) {
      if (!Array.isArray(v) || !v.every((x) => typeof x === "string")) {
        if (v !== null)
          cfg.warnings.push(`config: gardener.${sec}.${repo} must be a flow list like [a, b]; ignoring it`);
        delete m[repo];
      }
    }
  }
  return cfg;
}

// packages/core/src/tasks/types.ts
var PRIORITIES = ["low", "medium", "high", "critical"];
var PROJECT_STATUSES = ["draft", "planning", "active", "paused", "done", "cancelled"];

// packages/core/src/tasks/fields.ts
var T = ["task"];
var P = ["project"];
var TP = ["task", "project"];
var TASK_STATUSES = ["todo", "doing", "review", "done", "blocked", "cancelled"];
var REVIEW_VERDICTS = ["pending", "approved", "changes_requested", "sent_back", "failed"];
var REWORK_REASONS = ["review", "human", "ci"];
var MERGE_MODES = ["auto", "manual"];
var OVERLAP_MODES = ["serialize", "off"];
var CI_STATES = ["green", "pending", "red"];
var FIELDS = [
  // identity and planning (people and the planner)
  {
    name: "id",
    scope: P,
    type: "string",
    owner: "human",
    writtenBy: "planner, `sf-planner`",
    description: "Project id: 2 to 6 capital letters, unique, fixed."
  },
  {
    name: "status",
    scope: TP,
    type: "enum",
    values: [...TASK_STATUSES, ...PROJECT_STATUSES.filter((s) => !TASK_STATUSES.includes(s))],
    owner: "dispatcher",
    writtenBy: "dispatcher, builder (via journal), people",
    description: "Task: todo, doing, review, done, blocked, cancelled. Project: draft, planning, active, paused, done, cancelled."
  },
  {
    name: "priority",
    scope: P,
    type: "enum",
    values: PRIORITIES,
    owner: "human",
    writtenBy: "person or planner",
    description: "Project priority; critical is picked first."
  },
  {
    name: "repo",
    scope: T,
    type: "string",
    owner: "human",
    writtenBy: "person or planner",
    description: "Repo the task changes: a folder under `.repos/`, a GitHub URL or `.`. Omitted for research or writing tasks."
  },
  {
    name: "repos",
    scope: P,
    type: "list",
    owner: "human",
    writtenBy: "person or planner",
    description: "Repos the project uses; missing ones are cloned when the project is approved."
  },
  {
    name: "depends_on",
    scope: T,
    type: "list",
    owner: "human",
    writtenBy: "person or planner",
    description: "Task names that must be done first."
  },
  {
    name: "touches",
    scope: T,
    type: "list",
    owner: "agent",
    writtenBy: "person, planner or scout",
    description: "Files, directories or globs the task will edit; overlapping tasks run one at a time."
  },
  {
    name: "assignee",
    scope: T,
    type: "enum",
    values: ["agent", "human"],
    owner: "human",
    writtenBy: "person or planner",
    description: "`human` marks a step only a person can do."
  },
  {
    name: "audit",
    scope: T,
    type: "string",
    owner: "human",
    writtenBy: "person or planner",
    description: "Marks the task as an audit and names its lens, one lowercase word such as `security`. Needs a `repo`; never a human task."
  },
  {
    name: "category",
    scope: T,
    type: "string",
    owner: "agent",
    writtenBy: "gardener",
    description: "Gardener records only: the clean-up category the record belongs to."
  },
  {
    name: "dir_hash",
    scope: T,
    type: "string",
    owner: "agent",
    writtenBy: "gardener",
    description: "Gardener records only: hash of the directory the clean-up covers, to tell when it changed."
  },
  {
    name: "check",
    scope: T,
    type: "string",
    owner: "human",
    writtenBy: "person or planner",
    description: "Human tasks only: a shell command whose exit 0 completes the task."
  },
  {
    name: "merge",
    scope: TP,
    type: "enum",
    values: MERGE_MODES,
    owner: "human",
    writtenBy: "person",
    description: "Overrides `merge.mode` for the task or project."
  },
  {
    name: "overlap",
    scope: TP,
    type: "enum",
    values: OVERLAP_MODES,
    owner: "human",
    writtenBy: "person",
    description: "Overrides `scheduler.overlap` for the task or project."
  },
  {
    name: "protected_paths",
    scope: TP,
    type: "list",
    owner: "human",
    writtenBy: "person",
    description: "Globs a PR may not change without a human merge, added to `merge.protected_paths`."
  },
  {
    name: "max_tokens",
    scope: P,
    type: "number",
    owner: "human",
    writtenBy: "person",
    description: "Token budget of the project (input plus output); overrides `budget.default_max_tokens`."
  },
  {
    name: "max_usd",
    scope: P,
    type: "number",
    owner: "human",
    writtenBy: "person",
    description: "Dollar budget of the project (`total_cost_usd` of its agent runs); overrides `budget.default_max_usd`."
  },
  {
    name: "change",
    scope: P,
    type: "enum",
    values: ["draft", "planning"],
    owner: "dispatcher",
    writtenBy: "projects, planner",
    description: "A requested change to an active project: `draft` while it is being written, `planning` once approved."
  },
  // task lifecycle (dispatcher)
  {
    name: "branch",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "builder start",
    description: "The task branch."
  },
  {
    name: "base_sha",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "builder start",
    description: "The base branch commit the task branch started from."
  },
  {
    name: "started",
    scope: T,
    type: "timestamp",
    owner: "dispatcher",
    writtenBy: "builder start",
    description: "When the builder last started."
  },
  {
    name: "updated",
    scope: T,
    type: "timestamp",
    owner: "dispatcher",
    writtenBy: "every writer",
    description: "When the dispatcher last changed the task; `stale_doing_hours` counts from it."
  },
  {
    name: "pr",
    scope: T,
    type: "string",
    owner: "agent",
    writtenBy: "builder (`sf-builder result --pr`)",
    description: "URL of the pull request."
  },
  {
    name: "resume",
    scope: T,
    type: "boolean",
    owner: "dispatcher",
    writtenBy: "project resume, builder start",
    description: "The task was running when its project was paused; the builder continues instead of restarting."
  },
  {
    name: "scouted",
    scope: T,
    type: "boolean",
    owner: "dispatcher",
    writtenBy: "scout",
    description: "A scout already guessed `touches` (or failed); it is not scouted again."
  },
  {
    name: "blocked_reason",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "dispatcher, journal",
    description: "Code explaining `status: blocked` (see docs/TAXONOMY.md); cleared when the task leaves `blocked`."
  },
  {
    name: "blocked_detail",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "dispatcher, journal",
    description: "First line of the detail behind `blocked_reason` (redacted, capped), captured when the task is blocked; cleared when it leaves `blocked`."
  },
  {
    name: "done_via",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "finish, journal, human tasks",
    description: "Why the task is `done`: `merged_by_dispatcher`, `merged_by_person`, `delivered`, `check_passed` or `done_by_hand` (see docs/TAXONOMY.md)."
  },
  {
    name: "blocked_dep",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "pass",
    description: "The cancelled dependency that blocked the task."
  },
  // retries (self-healing)
  {
    name: "retries",
    scope: T,
    type: "number",
    owner: "dispatcher",
    writtenBy: "builder",
    description: "Automatic builder retries after a transient failure; reset when the task reaches review."
  },
  {
    name: "publish_failures",
    scope: T,
    type: "number",
    owner: "dispatcher",
    writtenBy: "builder",
    description: "Consecutive passes in which publishing the branch (push, PR create or edit) failed; at `recovery.max_retries` the task blocks as `publish_failed`. Reset to 0 on success."
  },
  {
    name: "nudged",
    scope: T,
    type: "boolean",
    owner: "dispatcher",
    writtenBy: "builder",
    description: "The builder ended ok without reporting `result` or `blocked` and was resumed once with a nudge; a second such exit blocks. Cleared when the task reaches review."
  },
  {
    name: "retry_after",
    scope: T,
    type: "number",
    owner: "dispatcher",
    writtenBy: "builder",
    description: "Epoch milliseconds before which a retry does not start (backoff)."
  },
  {
    name: "review_retries",
    scope: T,
    type: "number",
    owner: "dispatcher",
    writtenBy: "reviewer",
    description: "Automatic re-reviews after a transient reviewer failure."
  },
  // review and rework
  {
    name: "review_verdict",
    scope: T,
    type: "enum",
    values: REVIEW_VERDICTS,
    owner: "agent",
    writtenBy: "reviewer (journal), dispatcher",
    description: "Outcome of the latest review."
  },
  {
    name: "reviewed_sha",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "reviewer, merge",
    description: "The branch tip that was last reviewed."
  },
  {
    name: "rework_round",
    scope: T,
    type: "number",
    owner: "dispatcher",
    writtenBy: "reviewer, feedback",
    description: "Rework rounds sent back by review or human feedback."
  },
  {
    name: "rework_reason",
    scope: T,
    type: "enum",
    values: REWORK_REASONS,
    owner: "dispatcher",
    writtenBy: "reviewer, feedback, merge",
    description: "Why the task went back to the builder."
  },
  {
    name: "feedback_at",
    scope: T,
    type: "timestamp",
    owner: "dispatcher",
    writtenBy: "feedback",
    description: "Time of the latest PR feedback already handled."
  },
  {
    name: "feedback_threads",
    scope: T,
    type: "list",
    owner: "dispatcher",
    writtenBy: "feedback",
    description: "Ids of the PR review threads already sent to the builder."
  },
  // merge and CI
  {
    name: "conflict_round",
    scope: T,
    type: "number",
    owner: "dispatcher",
    writtenBy: "merge",
    description: "Resolver rounds spent on merge conflicts."
  },
  {
    name: "merge_attempts",
    scope: T,
    type: "number",
    owner: "dispatcher",
    writtenBy: "merge",
    description: "Failed merge attempts; `merge.max_attempts` blocks the task."
  },
  {
    name: "human_merge",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "merge",
    description: "Protected files that hold the PR for a human merge."
  },
  {
    name: "human_hold",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "merge",
    description: "Why the approved PR waits for a person (`merge: manual`, `protected path` or both); set once the PR carries the human-merge label."
  },
  {
    name: "ci_state",
    scope: T,
    type: "enum",
    values: CI_STATES,
    owner: "dispatcher",
    writtenBy: "merge",
    description: "State of the PR checks at the last pass."
  },
  {
    name: "ci_round",
    scope: T,
    type: "number",
    owner: "dispatcher",
    writtenBy: "merge",
    description: "Rework rounds caused by red CI; `ci.max_rounds` blocks the task."
  },
  {
    name: "ci_rerun_sha",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "merge",
    description: "The tip whose failed CI jobs were already rerun once."
  },
  {
    name: "ci_rerun_at",
    scope: T,
    type: "number",
    owner: "dispatcher",
    writtenBy: "merge",
    description: "Epoch milliseconds of that rerun."
  },
  {
    name: "ci_heal_reruns",
    scope: T,
    type: "number",
    owner: "dispatcher",
    writtenBy: "merge",
    description: "Free re-runs (infra or flaky verdict) done at this tip; `recovery.ci_heal.max_reruns` caps them."
  },
  {
    name: "ci_format_free",
    scope: T,
    type: "number",
    owner: "dispatcher",
    writtenBy: "merge",
    description: "Format-only CI rework rounds already given for free (the first one does not count as a CI round)."
  },
  {
    name: "ci_signature",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "ci-heal",
    description: "On a fix task filed for red CI: the failure signature key it fixes (one open fix task per signature)."
  },
  {
    name: "ci_heal_manual",
    scope: T,
    type: "boolean",
    owner: "dispatcher",
    writtenBy: "merge",
    description: "On a fix task whose pull request changes engine or core source: merge mode is manual."
  },
  {
    name: "ci_heal_scan_sha",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "merge",
    description: "On a fix task: the branch tip whose diff was last scanned (scan and path limits)."
  },
  {
    name: "ci_heal_filed_at",
    scope: T,
    type: "number",
    owner: "dispatcher",
    writtenBy: "ci-heal",
    description: "Epoch milliseconds when the fix task was filed; counted against `recovery.ci_heal.daily_limit`."
  },
  {
    name: "ci_heal_fix",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "ci-heal",
    description: "The fix task a blocked task waits on (red CI shared with others); cleared when it is retried."
  },
  {
    name: "ci_heal_key",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "ci-heal",
    description: "The failure signature key behind `ci_heal_fix`."
  },
  {
    name: "ci_heal_retried",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "ci-heal",
    description: "Comma-separated signature keys this task was already retried for after a fix task; each is retried once."
  },
  {
    name: "ci_wait_sha",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "merge",
    description: "The tip whose required CI checks were first seen missing or failed to start (see `ci_wait_at`)."
  },
  {
    name: "ci_wait_at",
    scope: T,
    type: "number",
    owner: "dispatcher",
    writtenBy: "merge",
    description: 'Epoch milliseconds when that wait began; `ci.start_wait_minutes` later the task shows "CI did not run".'
  },
  {
    name: "ci_no_run",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "merge",
    description: "The tip CI did not run on, after the wait; `none` once checks appeared. Shown under NEEDS YOU."
  },
  {
    name: "ci_seen",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "merge",
    description: 'The tip for which "no checks configured" was already noted.'
  }
];
var FIELD_NAMES = new Set(FIELDS.map((f) => f.name));
var EVENT_SPECS = {
  eligible: "A task became eligible to start (first time seen).",
  status: "A task changed status (`from`, `to`).",
  done: "A task finished (`why`, `via`, plus merge stats).",
  sent_back: "A task went back to the builder (`reason`, `round`).",
  ci_verdict: "A task blocked at the CI round limit got a verdict on its red CI (`verdict`, `why`, `signatures`, `base`, `other_prs`, `file_in_diff`, `flipped`); log only.",
  ci_heal_rerun: "A red PR with an infra or flaky verdict had its failed jobs re-run without counting a CI round (`verdict`, `why`, `checks`, `rerun`).",
  ci_heal_fix_filed: "A fix task was filed for a red-CI failure signature shared with the base or other PRs (`signature`, `for`, `mode`).",
  ci_heal_fix_refused: "A fix task's pull request was refused by the diff scan or the path limits (`refusals`).",
  ci_heal_waiting: "A red PR was blocked on the fix task for its failure (`signature`, `fix`) without counting a CI round.",
  ci_heal_retry: "A task waiting on a finished fix task was put back to todo once (`signature`, `fix`).",
  ci_format_round: "A red PR failing only on formatting was sent back with the formatter diff (`free` 1 for the free first round, `round`).",
  review_recovered: "A stuck rejected review (no agent working on it) was sent back for rework (`round`, `limit`, `sha`).",
  builder_started: "A builder started (`round`, `reason`).",
  scout_started: "A scout started.",
  review_started: "A reviewer started (`round`, `sha`).",
  resolver_started: "A conflict resolver started (`files`, `round`).",
  planner_started: "A project planner started.",
  auditor_started: "An auditor started (`lens`).",
  conflict: "The PR conflicts with the base (`round`, `files`).",
  synced: "The base branch was merged into the task branch.",
  journal_applied: "Entries of an agent journal were applied (`entries`).",
  journal_dropped: "Entries of an agent journal were dropped (`entries`, `reasons`).",
  task_edit_reverted: "An agent edit of a task file was reverted (`fields`, `role`).",
  builder_finished: "A builder run ended, with usage.",
  reviewer_finished: "A reviewer run ended, with usage.",
  scout_finished: "A scout run ended, with usage.",
  resolver_finished: "A resolver run ended, with usage.",
  planner_finished: "A planner run ended, with usage.",
  auditor_finished: "An auditor run ended, with usage (`outcome`, `timed_out`).",
  auditor_timeout: "An auditor ran past `auditor.max_minutes` and was stopped (`minutes`).",
  auditor_retry: "An auditor ended on a transient failure and the task was put back for another run (`kind`, `retry`).",
  cmd: "A command the dispatcher ran and waited for (`kind`, `ms`, `ok`, `start`, `pass`; `task` is the task it was for, null when shared). Timing for the wait report.",
  pass: "One scheduling pass ended (`pass`, `start`, `end`, `ms`, `slots_free`, `slots_max`, `max_beat_gap_ms`).",
  worker_finished: "Legacy name of `builder_finished`; still read by metrics."
};
var EVENT_TYPES = Object.keys(EVENT_SPECS);

// packages/core/src/locations/index.ts
import fs2 from "node:fs";
import path from "node:path";
var isFactoryFolder = (d) => fs2.existsSync(path.join(d, "config.yml")) && fs2.existsSync(path.join(d, "projects"));
function locatePluginRoot(o) {
  const env = o.env ?? process.env;
  return env.CLAUDE_PLUGIN_ROOT ? path.resolve(env.CLAUDE_PLUGIN_ROOT) : path.resolve(o.bundleDir, "..");
}
function locateFactory(o) {
  const env = o.env ?? process.env;
  const cwd = o.cwd ?? process.cwd();
  const root = locatePluginRoot(o);
  if (env.FACTORY_CONTROL) return path.resolve(env.FACTORY_CONTROL);
  if (isFactoryFolder(cwd)) return cwd;
  const sibling = path.join(root, "..", "factory-control");
  if (fs2.existsSync(sibling)) return path.resolve(sibling);
  const sample = path.join(root, "..", "..", "examples", "factory");
  if (fs2.existsSync(sample)) return path.resolve(sample);
  return root;
}

// packages/meta/src/report/args.ts
var ArgError = class extends Error {
};
var common = [
  { name: "json", description: "print the report as JSON", type: "boolean" },
  { name: "help", description: "show this help", type: "boolean" },
  {
    name: "factory",
    description: "factory folder (default: $FACTORY_CONTROL, else the resolved factory folder)",
    type: "string"
  }
];
function parseArgs(argv, specs2, o) {
  const all = [...common, ...specs2];
  const flags = {};
  for (const s of specs2) if (s.default !== void 0) flags[s.name] = s.default;
  const positionals = [];
  let json = false;
  let help = false;
  let factory;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith("--")) {
      positionals.push(arg);
      continue;
    }
    const eq = arg.indexOf("=");
    const name = eq === -1 ? arg.slice(2) : arg.slice(2, eq);
    const spec = all.find((s) => s.name === name);
    if (!spec) throw new ArgError(`unknown flag: --${name}`);
    let value = eq === -1 ? void 0 : arg.slice(eq + 1);
    if (spec.type === "boolean") {
      if (value !== void 0) throw new ArgError(`--${name} takes no value`);
    } else if (value === void 0) {
      value = argv[++i];
      if (value === void 0) throw new ArgError(`--${name} needs a value`);
    }
    let parsed = true;
    if (spec.type === "string") parsed = value;
    if (spec.type === "number") {
      parsed = Number(value);
      if (value.trim() === "" || !Number.isFinite(parsed))
        throw new ArgError(`--${name} needs a number, got "${value}"`);
    }
    if (name === "json") json = true;
    else if (name === "help") help = true;
    else if (name === "factory") factory = parsed;
    else flags[name] = parsed;
  }
  return {
    json,
    help,
    factory: factory ? factory : locateFactory({ bundleDir: o.bundleDir, env: o.env, cwd: o.cwd }),
    flags,
    positionals
  };
}
function helpText(command, summary, specs2) {
  const rows = [...common, ...specs2].map((s) => {
    const arg = s.type === "boolean" ? "" : s.type === "number" ? " <n>" : " <value>";
    const def = s.default === void 0 ? "" : ` (default: ${s.default})`;
    return [`  --${s.name}${arg}`, `${s.description}${def}`];
  });
  const width = Math.max(...rows.map(([a]) => a.length));
  return [
    `Usage: ${command} [flags]`,
    "",
    summary,
    "",
    "Flags:",
    ...rows.map(([a, d]) => `${a.padEnd(width)}  ${d}`),
    ""
  ].join("\n");
}

// packages/meta/src/report/types.ts
function unavailable(name, reason, unit) {
  return unit === void 0 ? { name, value: null, unavailable: reason } : { name, value: null, unit, unavailable: reason };
}
function isUnavailable(m) {
  return m.value === null;
}
function reasonOf(m) {
  return m.unavailable ?? "no reason given";
}
function unavailableMetrics(r) {
  const out = [];
  for (const s of r.sections)
    for (const m of s.metrics ?? []) if (isUnavailable(m)) out.push({ section: s.title, metric: m });
  return out;
}

// packages/meta/src/report/json.ts
function toJsonValue(r) {
  return {
    title: r.title,
    notes: r.notes ?? [],
    sections: r.sections.map((s) => ({
      title: s.title,
      metrics: (s.metrics ?? []).map((m) => ({
        name: m.name,
        value: m.value,
        unit: m.unit ?? null,
        unavailable: isUnavailable(m) ? reasonOf(m) : null
      })),
      tables: (s.tables ?? []).map((t2) => ({ title: t2.title ?? null, columns: t2.columns, rows: t2.rows })),
      notes: s.notes ?? []
    }))
  };
}
function renderJson(r) {
  return JSON.stringify(toJsonValue(r), null, 2) + "\n";
}

// packages/meta/src/report/markdown.ts
var cell = (v) => v === null ? "\u2014" : String(v).replace(/[\\|]/g, "\\$&").replace(/\r?\n/g, " ");
function metricLine(m) {
  if (isUnavailable(m)) return `- ${m.name}: unavailable (${reasonOf(m)})`;
  return `- ${m.name}: ${m.value}${m.unit ? ` ${m.unit}` : ""}`;
}
function tableLines(t2) {
  const out = [];
  if (t2.title) out.push(`**${t2.title}**`, "");
  out.push(`| ${t2.columns.map(cell).join(" | ")} |`, `| ${t2.columns.map(() => "---").join(" | ")} |`);
  for (const row of t2.rows) out.push(`| ${row.map(cell).join(" | ")} |`);
  return out;
}
function renderMarkdown(r) {
  const lines = [`# ${r.title}`, ""];
  for (const n of r.notes ?? []) lines.push(`> ${n}`);
  if (r.notes?.length) lines.push("");
  for (const s of r.sections) {
    lines.push(`## ${s.title}`, "");
    if (s.metrics?.length) lines.push(...s.metrics.map(metricLine), "");
    for (const t2 of s.tables ?? []) lines.push(...tableLines(t2), "");
    for (const n of s.notes ?? []) lines.push(`> ${n}`);
    if (s.notes?.length) lines.push("");
  }
  const missing = unavailableMetrics(r);
  if (missing.length) {
    lines.push("## Unavailable", "");
    for (const { section, metric } of missing) lines.push(`- ${section} / ${metric.name}: ${reasonOf(metric)}`);
    lines.push("");
  }
  return lines.join("\n").replace(/\n+$/, "\n");
}

// packages/meta/src/quality/report.ts
import path2 from "node:path";

// packages/meta/src/data/git/runner.ts
import { execFile } from "node:child_process";
var TIMEOUT_MS = 12e4;
var GIT_READ = /* @__PURE__ */ new Set(["log", "show", "rev-parse", "rev-list", "remote"]);
var GH_READ = /* @__PURE__ */ new Set(["pr", "run", "api"]);
var GH_PR_READ = /* @__PURE__ */ new Set(["list", "view"]);
function isReadOnly(cmd, args) {
  if (cmd === "git") return GIT_READ.has(args[0] ?? "");
  if (!GH_READ.has(args[0] ?? "")) return false;
  if (args[0] === "pr") return GH_PR_READ.has(args[1] ?? "");
  if (args[0] === "run") return args[1] === "list" || args[1] === "view";
  return !args.some(
    (a) => a === "-X" || a === "--method" || a === "-f" || a === "-F" || a === "--input" || a === "--field" || a === "--raw-field"
  );
}
var defaultRunner = (cmd, args, opts) => new Promise((resolve) => {
  if (!isReadOnly(cmd, args)) {
    resolve({ ok: false, stdout: "", stderr: `refused non-read command: ${cmd} ${args[0]}`, code: "EREFUSED" });
    return;
  }
  execFile(
    cmd,
    args,
    { cwd: opts.cwd, timeout: TIMEOUT_MS, maxBuffer: 64 * 1024 * 1024, encoding: "utf8" },
    (err, stdout, stderr) => {
      if (!err) resolve({ ok: true, stdout });
      else {
        const e = err;
        resolve({
          ok: false,
          stdout: stdout ?? "",
          stderr: e.killed ? `timed out after ${TIMEOUT_MS / 1e3}s` : stderr ?? "",
          code: e.code ?? null
        });
      }
    }
  );
});
function reasonFor(cmd, r) {
  const text = r.stderr.toLowerCase();
  if (r.code === "ENOENT") return `${cmd} not found`;
  if (text.includes("timed out")) return `${cmd} timed out`;
  if (text.includes("rate limit")) return "rate limit exceeded";
  if (/gh auth login|not logged in|authentication|gh_token/.test(text)) return "gh not authenticated";
  if (/no git remotes|none of the git remotes|no such remote|not a github/.test(text)) return "no remote";
  if (text.includes("not a git repository")) return "not a git repository";
  const first = r.stderr.trim().split("\n")[0];
  return `${cmd} failed (${r.code ?? "error"})${first ? `: ${first}` : ""}`;
}
async function run(runner, cmd, args, cwd) {
  let r;
  try {
    r = await runner(cmd, args, { cwd });
  } catch (e) {
    r = { ok: false, stdout: "", stderr: String(e), code: e.code ?? null };
  }
  return r.ok ? { ok: true, data: r.stdout } : { ok: false, unavailable: reasonFor(cmd, r) };
}

// packages/meta/src/data/git/index.ts
var REC = "";
var FLD = "";
var END = "";
var LOG_FORMAT = `--format=${REC}%H${FLD}%cI${FLD}%P${FLD}%s${FLD}%b${END}`;
function parseCommits(out) {
  const commits = [];
  for (const rec of out.split(REC)) {
    if (!rec.trim()) continue;
    const end = rec.indexOf(END);
    const head = end < 0 ? rec : rec.slice(0, end);
    const [sha = "", date = "", parents = "", subject = "", body = ""] = head.split(FLD);
    const files = (end < 0 ? "" : rec.slice(end + 1)).split("\n").map((l) => l.trim()).filter(Boolean);
    commits.push({
      sha,
      date,
      subject,
      body: body.trim(),
      parents: parents.split(" ").filter(Boolean),
      files
    });
  }
  return commits;
}
async function readCommits(opts = {}) {
  const args = ["log", "--first-parent", "--name-only", LOG_FORMAT];
  if (opts.since) args.push(`--since=${opts.since}`);
  args.push(opts.branch ?? "main");
  const r = await run(opts.runner ?? defaultRunner, "git", args, opts.repo ?? process.cwd());
  return r.ok ? { ok: true, data: parseCommits(r.data) } : r;
}
function taskIdFor(branch, title) {
  const id = /^[A-Z][A-Z0-9]*-\d+/;
  const b = branch.match(/^task\/(.+)$/)?.[1];
  const fromBranch = b?.match(id)?.[0];
  if (fromBranch) return fromBranch;
  return title.match(/\b[A-Z][A-Z0-9]*-\d+\b/)?.[0] ?? null;
}
function parsePrs(json) {
  const raw = JSON.parse(json);
  return raw.map((p) => ({
    number: p.number,
    title: p.title,
    mergeCommit: p.mergeCommit?.oid ?? null,
    mergedAt: p.mergedAt,
    branch: p.headRefName,
    files: (p.files ?? []).map((f) => f.path),
    body: p.body ?? "",
    labels: (p.labels ?? []).map((l) => l.name),
    taskId: taskIdFor(p.headRefName, p.title)
  }));
}
async function readMergedPrs(opts = {}) {
  const args = [
    "pr",
    "list",
    "--state",
    "merged",
    "--limit",
    "500",
    "--json",
    "number,title,mergeCommit,mergedAt,headRefName,files,body,labels"
  ];
  if (opts.since) args.push("--search", `merged:>=${opts.since.slice(0, 10)}`);
  const r = await run(opts.runner ?? defaultRunner, "gh", args, opts.repo ?? process.cwd());
  if (!r.ok) return r;
  try {
    return { ok: true, data: parsePrs(r.data) };
  } catch {
    return { ok: false, unavailable: "gh returned unparseable output" };
  }
}
function parseRuns(json) {
  return JSON.parse(json).map((x) => ({
    headSha: x.headSha,
    conclusion: x.conclusion || null,
    createdAt: x.createdAt,
    workflow: x.workflowName
  }));
}
async function readCiRuns(opts = {}) {
  const args = [
    "run",
    "list",
    "--branch",
    opts.branch ?? "main",
    "--limit",
    "500",
    "--json",
    "headSha,conclusion,createdAt,workflowName"
  ];
  if (opts.since) args.push("--created", `>=${opts.since.slice(0, 10)}`);
  const r = await run(opts.runner ?? defaultRunner, "gh", args, opts.repo ?? process.cwd());
  if (!r.ok) return r;
  try {
    return { ok: true, data: parseRuns(r.data) };
  } catch {
    return { ok: false, unavailable: "gh returned unparseable output" };
  }
}

// packages/meta/src/quality/signals.ts
var SIGNALS = ["revert", "shared-files", "fix-wording", "red-ci"];
var DEFAULT_GATING_WORKFLOWS = ["CI"];
var DAY_MS = 864e5;
var FIX_WORDING = /\b(fix(es|ed|ing)?|hotfix|regress(ion|ions|ed)?|bug ?fix)\b/i;
var RED = /* @__PURE__ */ new Set(["failure", "timed_out", "startup_failure"]);
var t = (d) => Date.parse(d);
function prNumberOf(subject) {
  const m = subject.match(/\(#(\d+)\)\s*$/) ?? subject.match(/^Merge pull request #(\d+)/);
  return m ? Number(m[1]) : null;
}
var namesTask = (text, id) => new RegExp(`(?<![\\w-])${id}(?![\\w-])`).test(text);
var sameSha = (a, b) => a.length >= 7 && b.length >= 7 && (a.startsWith(b) || b.startsWith(a));
function buildRecords(input) {
  const ghBySha = /* @__PURE__ */ new Map();
  const ghByNumber = /* @__PURE__ */ new Map();
  for (const p of input.prs ?? []) {
    ghByNumber.set(p.number, p);
    if (p.mergeCommit) ghBySha.set(p.mergeCommit, p);
  }
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  for (const c of input.commits) {
    const number = prNumberOf(c.subject);
    if (number === null || seen.has(number)) continue;
    seen.add(number);
    const gh = ghByNumber.get(number) ?? ghBySha.get(c.sha);
    out.push({
      number,
      sha: c.sha,
      date: c.date,
      title: gh?.title ?? c.subject,
      text: [c.subject, c.body, gh?.title, gh?.body].filter(Boolean).join("\n"),
      files: gh?.files.length ? gh.files : c.files,
      taskId: gh?.taskId ?? taskIdFor("", c.subject) ?? taskIdFor("", c.body)
    });
  }
  return out.sort((a, b) => t(a.date) - t(b.date));
}
var shortSha = (s) => s.slice(0, 7);
function revertEvidence(pr, later) {
  const ev = [];
  for (const c of later) {
    const reverts = /^revert\b/i.test(c.subject) || /this reverts commit/i.test(c.body);
    if (!reverts) continue;
    const text = `${c.subject}
${c.body}`;
    const own = prNumberOf(c.subject);
    const named = [...text.matchAll(/#(\d+)/g)].some((m) => Number(m[1]) === pr.number && Number(m[1]) !== own);
    const bySha = [...c.body.matchAll(/reverts commit ([0-9a-f]{7,40})/gi)].some((m) => sameSha(m[1], pr.sha));
    if (named || bySha) ev.push({ by: shortSha(c.sha), detail: c.subject });
  }
  return ev;
}
function fixEvidence(pr, later, laterPrs) {
  const ev = [];
  for (const c of later) {
    const own = laterPrs.get(c.sha);
    const text = own ? own.text : `${c.subject}
${c.body}`;
    if (!FIX_WORDING.test(text)) continue;
    const ownNumber = own?.number ?? prNumberOf(c.subject);
    const byNumber = [...text.matchAll(/#(\d+)/g)].some(
      (m) => Number(m[1]) === pr.number && Number(m[1]) !== ownNumber
    );
    const byTask = pr.taskId !== null && namesTask(text, pr.taskId);
    if (byNumber || byTask) ev.push({ by: own ? `#${own.number}` : shortSha(c.sha), detail: c.subject });
  }
  return ev;
}
function ciState(pr, runs, why, gating) {
  if (!runs) return { signal: { state: "skipped", reason: why ?? "CI runs unavailable" }, other: [] };
  const mine = runs.filter((r) => sameSha(r.headSha, pr.sha) && t(r.createdAt) >= t(pr.date));
  if (!mine.length) return { signal: { state: "skipped", reason: "no CI run found for the merge commit" }, other: [] };
  const first = /* @__PURE__ */ new Map();
  for (const r of [...mine].sort((a, b) => t(a.createdAt) - t(b.createdAt))) {
    if (!first.has(r.workflow)) first.set(r.workflow, r);
  }
  const red = [...first.values()].filter((r) => r.conclusion !== null && RED.has(r.conclusion));
  const ev = (r) => ({ by: r.workflow, detail: `${r.conclusion} on ${shortSha(r.headSha)}` });
  const gate = red.filter((r) => gating.includes(r.workflow));
  const other = red.filter((r) => !gating.includes(r.workflow)).map(ev);
  if (gate.length) return { signal: { state: "flagged", evidence: gate.map(ev) }, other };
  if (![...first.keys()].some((w) => gating.includes(w)) && !other.length) {
    return { signal: { state: "skipped", reason: "no gating workflow run found for the merge commit" }, other };
  }
  return { signal: { state: "clear" }, other };
}
function computeFlags(input, opts) {
  const records = buildRecords(input);
  const bySha = new Map(records.map((r) => [r.sha, r]));
  const commits = [...input.commits].sort((a, b) => t(a.date) - t(b.date));
  const windowMs = opts.windowDays * DAY_MS;
  return records.map((pr) => {
    const when = t(pr.date);
    const later = commits.filter((c) => t(c.date) > when && c.sha !== pr.sha);
    const revert = revertEvidence(pr, later);
    const fix = fixEvidence(pr, later, bySha);
    let shared;
    {
      const age = Math.max(0, opts.now.getTime() - when);
      const partial = age < windowMs ? { observedDays: Math.floor(age / DAY_MS), windowDays: opts.windowDays } : void 0;
      const mine = new Set(pr.files);
      const ev = [];
      for (const other of records) {
        if (other.number === pr.number || t(other.date) <= when || t(other.date) - when > windowMs) continue;
        const common2 = other.files.filter((f) => mine.has(f));
        if (common2.length) ev.push({ by: `#${other.number}`, detail: common2.join(", ") });
      }
      shared = ev.length ? { state: "flagged", evidence: ev, partial } : { state: "clear", partial };
    }
    const ci = ciState(pr, input.ciRuns, input.ciUnavailable, opts.gatingWorkflows ?? DEFAULT_GATING_WORKFLOWS);
    return {
      number: pr.number,
      title: pr.title,
      taskId: pr.taskId,
      mergedAt: pr.date,
      signals: {
        revert: revert.length ? { state: "flagged", evidence: revert } : { state: "clear" },
        "shared-files": shared,
        "fix-wording": fix.length ? { state: "flagged", evidence: fix } : { state: "clear" },
        "red-ci": ci.signal
      },
      otherRedCi: ci.other
    };
  });
}

// packages/meta/src/quality/report.ts
var CAVEATS = {
  revert: "Caveat: a revert can be deliberate (a feature pulled back for product reasons), not a sign of low quality.",
  "shared-files": "Caveat: also catches normal follow-up work, shared hot files (lockfiles, indexes) and planned multi-step changes.",
  "fix-wording": 'Caveat: matches words, not intent; "fix" in an unrelated title, or a PR that only mentions the number, is a false positive.',
  "red-ci": "Caveat: red CI can come from a flaky test, an outage or an unrelated earlier break, not from this PR."
};
var TITLES = {
  revert: "Signal 1: revert",
  "shared-files": "Signal 2: shared files",
  "fix-wording": "Signal 3: fix wording",
  "red-ci": "Signal 4: red CI on main"
};
var pct = (n, d) => d === 0 ? 0 : Math.round(n / d * 1e3) / 10;
function buildReport(flags, opts, sourceNotes = []) {
  const sections = SIGNALS.map((id) => {
    const evaluated = flags.filter((f) => f.signals[id].state !== "skipped");
    const flagged = flags.filter((f) => f.signals[id].state === "flagged");
    const skipped = flags.length - evaluated.length;
    const reasons = [...new Set(flags.flatMap((f) => f.signals[id].state === "skipped" ? [f.signals[id]] : []))].map(
      (s) => s.state === "skipped" ? s.reason : ""
    );
    const section = { title: TITLES[id], notes: [CAVEATS[id]] };
    if (flags.length > 0 && evaluated.length === 0 && id === "red-ci") {
      section.metrics = [
        unavailable("Flagged PRs", reasons[0] ?? "unavailable"),
        unavailable("Share of merged PRs", reasons[0] ?? "unavailable", "%")
      ];
      return section;
    }
    section.metrics = [
      { name: "Flagged PRs", value: flagged.length },
      { name: "Share of merged PRs", value: pct(flagged.length, evaluated.length), unit: "%" },
      { name: "PRs evaluated", value: evaluated.length }
    ];
    if (skipped) {
      section.notes.push(
        `${skipped} PR(s) not evaluated and left out of the share: ${[...new Set(reasons)].join("; ")}.`
      );
    }
    const partial = flags.filter((f) => {
      const s = f.signals[id];
      return s.state !== "skipped" && s.partial;
    }).length;
    if (partial) {
      section.notes.push(
        `${partial} PR(s) evaluated partially: merged less than ${opts.windowDays} days ago, checked against the PRs that followed so far.`
      );
    }
    if (id === "red-ci") {
      const other = flags.filter((f) => f.otherRedCi.length);
      const byWf = /* @__PURE__ */ new Map();
      for (const f of other)
        for (const e of new Set(f.otherRedCi.map((x) => x.by))) byWf.set(e, (byWf.get(e) ?? 0) + 1);
      section.notes.push(
        other.length ? `Informational, not flagged (non-gating workflows red): ${other.length} PR(s): ${[...byWf].map(([w, n]) => `${w} ${n}`).join(", ")}.` : "Informational, not flagged (non-gating workflows red): none."
      );
    }
    section.tables = [
      {
        title: "Flagged PRs",
        columns: ["PR", "Task", "Title", "Linked by"],
        rows: flagged.map((f) => {
          const s = f.signals[id];
          let ev = s.state === "flagged" ? s.evidence.map((e) => `${e.by} (${e.detail})`).join("; ") : "";
          if (s.state === "flagged" && s.partial) {
            ev += ` [followed for ${s.partial.observedDays} of ${s.partial.windowDays} days]`;
          }
          return [`#${f.number}`, f.taskId, f.title, ev];
        })
      }
    ];
    return section;
  });
  return {
    title: "Quality after merge",
    notes: [
      `Window: ${opts.windowDays} days (used by the shared-files signal; a PR merged less than ${opts.windowDays} days ago is evaluated against the PRs that followed so far and marked partial).`,
      `Gating workflows: ${(opts.gatingWorkflows ?? DEFAULT_GATING_WORKFLOWS).join(", ")} (only a red run of these flags the red-CI signal; other red workflows are informational).`,
      `Merged PRs examined: ${flags.length}. The four signals are reported separately and never combined into one score.`,
      ...sourceNotes
    ],
    sections
  };
}
function gatingWorkflows(factory) {
  return loadConfig(path2.join(factory, "config.yml")).quality.gating_workflows;
}
async function readQuality(opts) {
  const commits = await readCommits(opts);
  if (!commits.ok) return commits;
  const prs = await readMergedPrs(opts);
  const ci = await readCiRuns(opts);
  const input = {
    commits: commits.data,
    prs: prs.ok ? prs.data : null,
    prsUnavailable: prs.ok ? void 0 : prs.unavailable,
    ciRuns: ci.ok ? ci.data : null,
    ciUnavailable: ci.ok ? void 0 : ci.unavailable
  };
  const notes = [];
  if (!prs.ok) notes.push(`gh unavailable (${prs.unavailable}): PRs are read from git history only.`);
  if (!ci.ok) notes.push(`CI runs unavailable: ${ci.unavailable}.`);
  return { ok: true, flags: computeFlags(input, opts), notes };
}

// packages/meta/src/commands/quality.ts
var specs = [
  {
    name: "window-days",
    description: "days after a merge in which a later PR touching the same files counts",
    type: "number",
    default: 14
  }
];
async function main() {
  const bundleDir = path3.dirname(fileURLToPath(import.meta.url));
  let args;
  try {
    args = parseArgs(process.argv.slice(2), specs, { bundleDir });
  } catch (e) {
    if (!(e instanceof ArgError)) throw e;
    console.error(e.message);
    process.exit(2);
  }
  if (args.help) {
    process.stdout.write(
      helpText(
        "quality.mjs",
        "Per merged PR, signs it was not good enough: revert, shared files, fix wording, red CI.",
        specs
      )
    );
    return;
  }
  const windowDays = args.flags["window-days"];
  if (windowDays < 0) {
    console.error("--window-days must not be negative");
    process.exit(2);
  }
  const opts = { windowDays, now: /* @__PURE__ */ new Date(), gatingWorkflows: gatingWorkflows(args.factory) };
  const r = await readQuality(opts);
  if (!r.ok) {
    console.error(`quality: ${r.unavailable}`);
    process.exit(1);
  }
  const report = buildReport(r.flags, opts, r.notes);
  process.stdout.write(args.json ? renderJson(report) : renderMarkdown(report));
}
await main();
