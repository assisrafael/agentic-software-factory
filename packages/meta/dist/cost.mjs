// packages/meta/src/commands/cost.ts
import { fileURLToPath } from "node:url";
import path4 from "node:path";

// packages/meta/src/data/factory/events.ts
import fs from "node:fs";
import path from "node:path";
var eventsFile = (factory) => path.join(factory, ".dispatcher", "events.jsonl");
var isEvent = (v) => {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const o = v;
  return typeof o.t === "number" && Number.isFinite(o.t) && typeof o.type === "string";
};
function parseEvents(text) {
  const events = [];
  let malformed = 0;
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      const v = JSON.parse(line);
      if (isEvent(v)) events.push(v);
      else malformed++;
    } catch {
      malformed++;
    }
  }
  return { events, malformed };
}
function readEvents(factory) {
  const file = eventsFile(factory);
  let text;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (e) {
    const code = e.code;
    const why = code === "ENOENT" ? "file not found" : `cannot read: ${e.message}`;
    return { events: [], malformed: 0, reason: `${file}: ${why}` };
  }
  return { ...parseEvents(text), reason: null };
}

// packages/meta/src/data/factory/tasks.ts
import fs4 from "node:fs";

// packages/core/src/config/defaults.ts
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

// packages/core/src/tasks/frontmatter.ts
var FM = /^---\n([\s\S]*?)\n---/;
function parseFrontmatter(text) {
  const m = text.match(FM);
  const fm = {};
  if (m) {
    for (const l of m[1].split("\n")) {
      const kv = stripComment(l).match(/^([A-Za-z0-9_]+):\s*(.*)$/);
      if (kv) fm[kv[1]] = parseScalar(kv[2]);
    }
  }
  return fm;
}

// packages/core/src/tasks/files.ts
import fs2 from "node:fs";
import path2 from "node:path";

// packages/core/src/tasks/types.ts
var PRIORITIES = ["low", "medium", "high", "critical"];
var PROJECT_STATUSES = ["draft", "planning", "active", "paused", "done", "cancelled"];
var DEFAULT_TASK_SOURCES = ["project", "adhoc"];

// packages/core/src/tasks/files.ts
var projectsDir = (ctx) => path2.join(ctx.control, "projects");
var tasksDir = (ctx) => path2.join(ctx.control, "tasks");
var gardenerDir = (ctx) => path2.join(ctx.control, ".dispatcher", "gardener");
var mdFiles = (dir) => fs2.existsSync(dir) ? fs2.readdirSync(dir).filter((x) => x.endsWith(".md")).sort() : [];
function listProjects(ctx) {
  const root = projectsDir(ctx);
  if (!fs2.existsSync(root)) return [];
  const out = [];
  for (const d of fs2.readdirSync(root).sort()) {
    const dir = path2.join(root, d);
    const file = path2.join(dir, "project.md");
    if (!fs2.existsSync(file)) continue;
    const text = fs2.readFileSync(file, "utf8");
    const fm = parseFrontmatter(text);
    const priority = String(fm.priority);
    out.push({
      name: d,
      dir,
      file,
      fm,
      id: String(fm.id ?? ""),
      status: String(fm.status ?? "active"),
      priority: PRIORITIES.includes(priority) ? priority : "medium",
      title: (text.match(/^# (.+)$/m) || [])[1] || d
    });
  }
  return out;
}
function readTask(full, project = null, source = "adhoc", withText = false) {
  const text = fs2.readFileSync(full, "utf8");
  const file = path2.basename(full);
  return {
    name: file.replace(/\.md$/, ""),
    file: full,
    fm: parseFrontmatter(text),
    title: (text.match(/^# (.+)$/m) || [])[1] || file,
    project,
    source: project ? "project" : source,
    ...withText ? { text } : {}
  };
}
function listTasks(ctx, opts = {}) {
  const want = new Set(opts.sources ?? DEFAULT_TASK_SOURCES);
  const tasks = [];
  if (want.has("project"))
    for (const p of listProjects(ctx)) {
      const dir = path2.join(p.dir, "tasks");
      for (const f of mdFiles(dir)) tasks.push(readTask(path2.join(dir, f), p, "adhoc", opts.withText));
    }
  if (want.has("adhoc")) {
    const adhoc = tasksDir(ctx);
    for (const f of mdFiles(adhoc)) tasks.push(readTask(path2.join(adhoc, f), null, "adhoc", opts.withText));
  }
  if (want.has("gardener")) {
    const dir = gardenerDir(ctx);
    for (const f of mdFiles(dir)) tasks.push(readTask(path2.join(dir, f), null, "gardener", opts.withText));
  }
  return tasks;
}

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
import fs3 from "node:fs";
import path3 from "node:path";
var isFactoryFolder = (d) => fs3.existsSync(path3.join(d, "config.yml")) && fs3.existsSync(path3.join(d, "projects"));
function locatePluginRoot(o) {
  const env = o.env ?? process.env;
  return env.CLAUDE_PLUGIN_ROOT ? path3.resolve(env.CLAUDE_PLUGIN_ROOT) : path3.resolve(o.bundleDir, "..");
}
function locateFactory(o) {
  const env = o.env ?? process.env;
  const cwd = o.cwd ?? process.cwd();
  const root = locatePluginRoot(o);
  if (env.FACTORY_CONTROL) return path3.resolve(env.FACTORY_CONTROL);
  if (isFactoryFolder(cwd)) return cwd;
  const sibling = path3.join(root, "..", "factory-control");
  if (fs3.existsSync(sibling)) return path3.resolve(sibling);
  const sample = path3.join(root, "..", "..", "examples", "factory");
  if (fs3.existsSync(sample)) return path3.resolve(sample);
  return root;
}

// packages/meta/src/data/factory/tasks.ts
var str = (v) => v === void 0 || v === null || v === "" ? null : String(v);
var num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
function section(text, heading) {
  const lines = text.split("\n");
  const start = lines.findIndex((l) => l.trim() === `## ${heading}`);
  if (start === -1) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i].startsWith("## ")) {
      end = i;
      break;
    }
  }
  return lines.slice(start + 1, end).join("\n").trim();
}
function toTaskInfo(t) {
  const fm = t.fm;
  return {
    name: t.name,
    title: t.title,
    file: t.file,
    project: t.project ? t.project.name : null,
    status: str(fm.status) ?? "todo",
    repo: str(fm.repo),
    pr: str(fm.pr),
    branch: str(fm.branch),
    reviewVerdict: str(fm.review_verdict),
    reworkRound: num(fm.rework_round),
    conflictRound: num(fm.conflict_round),
    ciRound: num(fm.ci_round),
    review: section(fs4.readFileSync(t.file, "utf8"), "Review")
  };
}
var readTasks = (factory) => listTasks({ control: factory }).map(toTaskInfo);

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

// packages/meta/src/cost/compute.ts
var num2 = (v) => typeof v === "number" && Number.isFinite(v) ? v : 0;
var sum = (xs) => xs.reduce((a, b) => a + b, 0);
var round2 = (n) => Math.round(n * 100) / 100;
var round1 = (n) => Math.round(n * 10) / 10;
function runKind(type) {
  const m = /^(.+)_finished$/.exec(type);
  if (!m) return null;
  return m[1] === "worker" ? "builder" : m[1];
}
function isFailed(kind, e) {
  if (e.timed_out === true || e.limit === true) return true;
  if (kind === "builder") return typeof e.outcome === "string" && e.outcome !== "review" && e.outcome !== "done";
  if (kind === "resolver") return e.resolved === false;
  return false;
}
function extractRuns(events) {
  const sentBack = /* @__PURE__ */ new Map();
  for (const e of events) {
    if (e.type !== "sent_back" || !e.task) continue;
    const l = sentBack.get(e.task) ?? { rework: [], conflict: [] };
    (e.reason === "conflict" ? l.conflict : l.rework).push(e.t);
    sentBack.set(e.task, l);
  }
  const runs = [];
  for (const e of events) {
    const kind = runKind(e.type);
    if (!kind || !e.task) continue;
    const u = e.usage;
    const back = sentBack.get(e.task);
    let category = "first pass";
    if (isFailed(kind, e)) category = "failed";
    else if (kind === "resolver" || back?.conflict.some((t) => t < e.t)) category = "conflict";
    else if (back?.rework.some((t) => t < e.t)) category = "rework";
    runs.push({
      task: e.task,
      kind,
      tokensIn: u ? num2(u.in) + num2(u.cache_read) + num2(u.cache_create) : null,
      tokensOut: u ? num2(u.out) : null,
      costUsd: typeof u?.cost_usd === "number" && Number.isFinite(u.cost_usd) ? u.cost_usd : null,
      wallMs: num2(e.wall_ms),
      model: u?.models?.length ? [...u.models].sort().join(" + ") : "unknown",
      category
    });
  }
  return runs;
}
var tokens = (rs) => sum(rs.map((r) => (r.tokensIn ?? 0) + (r.tokensOut ?? 0)));
var wall = (rs) => sum(rs.map((r) => r.wallMs));
function costOf(rs) {
  const known = rs.filter((r) => r.costUsd !== null);
  return {
    usd: known.length ? Math.round(sum(known.map((r) => r.costUsd)) * 1e6) / 1e6 : null,
    missing: rs.length - known.length
  };
}
var usdCell = (usd) => usd === null ? "unavailable" : usd.toFixed(2);
var secs = (ms) => round1(ms / 1e3);
function groupBy(xs, key) {
  const out = /* @__PURE__ */ new Map();
  for (const x of xs) {
    const k = key(x);
    const l = out.get(k);
    if (l) l.push(x);
    else out.set(k, [x]);
  }
  return out;
}
var NO_EVENTS = (reason) => reason ?? "events.jsonl has no agent runs";
function buildCostReport(input) {
  const events = [...input.events].sort((a, b) => a.t - b.t);
  const allRuns = extractRuns(events);
  const planning = allRuns.filter((r) => r.kind === "planner" || r.kind === "scout");
  const runs = allRuns.filter((r) => r.kind !== "planner" && r.kind !== "scout");
  const title = "Cost and efficiency report";
  const notes = [];
  if (!allRuns.length) {
    const why = NO_EVENTS(input.eventsReason ?? null);
    const u = (name, unit) => unavailable(name, why, unit);
    return {
      title,
      notes,
      sections: [
        {
          title: "Totals",
          metrics: [
            u("Input tokens (incl. cache)", "tokens"),
            u("Output tokens", "tokens"),
            u("Wall time", "s"),
            u("Cost", "USD")
          ]
        },
        { title: "Per merged line and PR", metrics: [u("Tokens per merged line"), u("Tokens per merged PR")] },
        { title: "Cost", metrics: [u("Total cost", "USD"), u("Cost share of rework, conflicts and failed runs", "%")] },
        { title: "Rework, conflicts and failed runs", metrics: [u("Share of tokens"), u("Share of wall time")] }
      ]
    };
  }
  const byTask = groupBy(runs, (r) => r.task);
  const taskNames = [
    .../* @__PURE__ */ new Set([...byTask.keys(), ...input.tasks.filter((t) => t.status !== "todo").map((t) => t.name)])
  ].sort();
  const status = new Map(input.tasks.map((t) => [t.name, t.status]));
  const noUsage = taskNames.filter((n) => !(byTask.get(n) ?? []).some((r) => r.tokensIn !== null));
  const withUsage = taskNames.filter((n) => !noUsage.includes(n));
  const taskRows = withUsage.map((n) => {
    const rs = byTask.get(n);
    return [
      n,
      status.get(n) ?? "removed",
      rs.length,
      sum(rs.map((r) => r.tokensIn ?? 0)),
      sum(rs.map((r) => r.tokensOut ?? 0)),
      secs(wall(rs)),
      rs.filter((r) => r.category !== "first pass").length
    ];
  });
  const taskTable = {
    columns: [
      "Task",
      "Status",
      "Runs",
      "Input tokens",
      "Output tokens",
      "Wall time (s)",
      "Runs spent on rework, conflicts or failures"
    ],
    rows: taskRows
  };
  const doneBy = /* @__PURE__ */ new Map();
  for (const e of events) if (e.type === "done" && e.task) doneBy.set(e.task, e);
  const merged = withUsage.filter((n) => doneBy.has(n));
  const mergedNoUsage = [...doneBy.keys()].filter((n) => !withUsage.includes(n)).sort();
  const mergedRuns = merged.flatMap((n) => byTask.get(n));
  const lines = sum(merged.map((n) => num2(doneBy.get(n).added) + num2(doneBy.get(n).removed)));
  const hasLines = merged.some((n) => doneBy.get(n).added !== void 0 || doneBy.get(n).removed !== void 0);
  const noMerged = "no merged task has recorded usage";
  const eff = [
    merged.length ? { name: "Merged PRs", value: merged.length } : unavailable("Merged PRs", noMerged),
    hasLines && lines > 0 ? { name: "Merged lines (added + removed)", value: lines } : unavailable(
      "Merged lines (added + removed)",
      hasLines ? "merged tasks changed no lines" : "no `done` event recorded lines"
    )
  ];
  const ratio = (name, total2, n, unit, ok, why) => {
    const v = ok && n > 0 ? round1(total2 / n) : null;
    return v === null ? unavailable(name, ok ? noMerged : why, unit) : { name, value: v, unit };
  };
  const lineOk = hasLines && lines > 0 && merged.length > 0;
  const lineWhy = merged.length ? "no merged lines recorded" : noMerged;
  eff.push(
    ratio("Tokens per merged line", tokens(mergedRuns), lines, "tokens", lineOk, lineWhy),
    ratio("Wall time per merged line", secs(wall(mergedRuns)), lines, "s", lineOk, lineWhy),
    ratio("Tokens per merged PR", tokens(mergedRuns), merged.length, "tokens", merged.length > 0, noMerged),
    ratio("Wall time per merged PR", secs(wall(mergedRuns)), merged.length, "s", merged.length > 0, noMerged)
  );
  const modelRows = [...groupBy(allRuns, (r) => r.model)].sort(([a], [b]) => a.localeCompare(b)).map(([m, rs]) => [
    m,
    rs.length,
    sum(rs.map((r) => r.tokensIn ?? 0)),
    sum(rs.map((r) => r.tokensOut ?? 0)),
    secs(wall(rs))
  ]);
  const totalTokens = tokens(allRuns);
  const totalWall = wall(allRuns);
  const share = (rs, f, total2) => total2 > 0 ? round1(100 * f(rs) / total2) : null;
  const cats = ["rework", "conflict", "failed"];
  const catRuns = (c) => allRuns.filter((r) => r.category === c);
  const shareMetrics = [];
  for (const c of cats) {
    const label = c === "rework" ? "Rework" : c === "conflict" ? "Merge conflicts (resolvers)" : "Failed or retried runs";
    const t = share(catRuns(c), tokens, totalTokens);
    const w = share(catRuns(c), wall, totalWall);
    shareMetrics.push(
      t === null ? unavailable(`${label}: share of tokens`, "no tokens recorded", "%") : { name: `${label}: share of tokens`, value: t, unit: "%" },
      w === null ? unavailable(`${label}: share of wall time`, "no wall time recorded", "%") : { name: `${label}: share of wall time`, value: w, unit: "%" }
    );
  }
  const rowsByCat = ["first pass", ...cats].map((c) => {
    const rs = catRuns(c);
    return [c, rs.length, tokens(rs), secs(wall(rs))];
  });
  const total = costOf(allRuns);
  const projectOf = (n) => {
    const t = input.tasks.find((x) => x.name === n);
    return t?.project === void 0 ? "(unknown project)" : t.project ?? "(ad hoc)";
  };
  const costRows = (groups) => [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([k, rs]) => {
    const c = costOf(rs);
    return [k, rs.length, c.missing, usdCell(c.usd)];
  });
  const costCols = (first) => [first, "Runs", "Runs without recorded cost", "Cost (USD)"];
  const costShare = (c) => {
    const label = c === "rework" ? "Rework" : c === "conflict" ? "Merge conflicts (resolvers)" : "Failed or retried runs";
    const name = `${label}: share of cost`;
    const rs = catRuns(c);
    if (total.usd === null || total.usd <= 0) return unavailable(name, "no run recorded a cost", "%");
    if (!rs.length) return { name, value: 0, unit: "%" };
    const k = costOf(rs);
    if (k.usd === null) return unavailable(name, `none of the ${rs.length} run(s) recorded a cost`, "%");
    return { name, value: round1(100 * k.usd / total.usd), unit: "%" };
  };
  const costSection = {
    title: "Cost",
    metrics: total.usd === null ? [unavailable("Total cost", "no run recorded a cost (all ran before cost recording)", "USD")] : [{ name: "Total cost", value: round2(total.usd), unit: "USD" }],
    tables: [
      { title: "Cost per task", columns: costCols("Task"), rows: costRows(groupBy(runs, (r) => r.task)) },
      {
        title: "Cost per project",
        columns: costCols("Project"),
        rows: costRows(groupBy(runs, (r) => projectOf(r.task)))
      },
      { title: "Cost per model", columns: costCols("Model"), rows: costRows(groupBy(allRuns, (r) => r.model)) },
      // Auditor runs are listed as their own role; factories without audits get no extra table.
      ...allRuns.some((r) => r.kind === "auditor") ? [{ title: "Cost per role", columns: costCols("Role"), rows: costRows(groupBy(allRuns, (r) => r.kind)) }] : []
    ],
    notes: [
      total.missing ? `${total.missing} of ${allRuns.length} run(s) have no recorded cost (runs before cost recording, or a failed run): they are shown as unavailable and left out of every sum, so a total can be lower than the real spend.` : "Every run recorded its cost.",
      ...planning.length ? ["Planner and scout runs count in the total and per model but belong to no task or project."] : []
    ]
  };
  const costShares = cats.map(costShare);
  const sections = [
    {
      title: "Totals",
      metrics: [
        { name: "Agent runs", value: allRuns.length },
        { name: "Input tokens (incl. cache)", value: sum(allRuns.map((r) => r.tokensIn ?? 0)), unit: "tokens" },
        { name: "Output tokens", value: sum(allRuns.map((r) => r.tokensOut ?? 0)), unit: "tokens" },
        { name: "Wall time", value: secs(totalWall), unit: "s" },
        total.usd === null ? unavailable("Cost", "no run recorded a cost", "USD") : { name: "Cost", value: round2(total.usd), unit: "USD" }
      ],
      notes: planning.length ? [`${planning.length} planner or scout run(s) count in the totals and by model but belong to no task.`] : []
    },
    { title: "Per task", tables: [taskTable] },
    costSection,
    {
      title: "Per merged line and PR",
      metrics: eff,
      notes: mergedNoUsage.length ? [`Merged tasks without usage are left out here: ${mergedNoUsage.join(", ")}.`] : []
    },
    {
      title: "By model",
      tables: [{ columns: ["Model", "Runs", "Input tokens", "Output tokens", "Wall time (s)"], rows: modelRows }]
    },
    {
      title: "By effort",
      metrics: [
        unavailable(
          "Tokens by effort",
          "the effort of a run is not recorded on events (only the configured effort, which can change between runs)"
        )
      ]
    },
    {
      title: "Rework, conflicts and failed runs",
      metrics: [...shareMetrics, ...costShares],
      tables: [
        { title: "Runs by category", columns: ["Category", "Runs", "Tokens", "Wall time (s)"], rows: rowsByCat }
      ],
      notes: [
        "Each run is counted once: failed (timeout, usage limit, error, unresolved conflict) before conflict (resolvers and builder or reviewer runs after a conflict send-back) before rework (runs after a review send-back)."
      ]
    }
  ];
  if (noUsage.length)
    notes.push(
      `${noUsage.length} task(s) have no recorded usage (they ran before metrics existed) and are not counted as zero cost: ${noUsage.join(", ")}.`
    );
  return { title, notes, sections };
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
function parseArgs(argv, specs, o) {
  const all = [...common, ...specs];
  const flags = {};
  for (const s of specs) if (s.default !== void 0) flags[s.name] = s.default;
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
function helpText(command, summary2, specs) {
  const rows = [...common, ...specs].map((s) => {
    const arg = s.type === "boolean" ? "" : s.type === "number" ? " <n>" : " <value>";
    const def = s.default === void 0 ? "" : ` (default: ${s.default})`;
    return [`  --${s.name}${arg}`, `${s.description}${def}`];
  });
  const width = Math.max(...rows.map(([a]) => a.length));
  return [
    `Usage: ${command} [flags]`,
    "",
    summary2,
    "",
    "Flags:",
    ...rows.map(([a, d]) => `${a.padEnd(width)}  ${d}`),
    ""
  ].join("\n");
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
      tables: (s.tables ?? []).map((t) => ({ title: t.title ?? null, columns: t.columns, rows: t.rows })),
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
function tableLines(t) {
  const out = [];
  if (t.title) out.push(`**${t.title}**`, "");
  out.push(`| ${t.columns.map(cell).join(" | ")} |`, `| ${t.columns.map(() => "---").join(" | ")} |`);
  for (const row of t.rows) out.push(`| ${row.map(cell).join(" | ")} |`);
  return out;
}
function renderMarkdown(r) {
  const lines = [`# ${r.title}`, ""];
  for (const n of r.notes ?? []) lines.push(`> ${n}`);
  if (r.notes?.length) lines.push("");
  for (const s of r.sections) {
    lines.push(`## ${s.title}`, "");
    if (s.metrics?.length) lines.push(...s.metrics.map(metricLine), "");
    for (const t of s.tables ?? []) lines.push(...tableLines(t), "");
    for (const n of s.notes ?? []) lines.push(`> ${n}`);
    if (s.notes?.length) lines.push("");
  }
  const missing = unavailableMetrics(r);
  if (missing.length) {
    lines.push("## Unavailable", "");
    for (const { section: section2, metric } of missing) lines.push(`- ${section2} / ${metric.name}: ${reasonOf(metric)}`);
    lines.push("");
  }
  return lines.join("\n").replace(/\n+$/, "\n");
}

// packages/meta/src/commands/cost.ts
var summary = "Reports what the factory spends to deliver: tokens and wall time per task, line, PR, model and waste.";
var bundleDir = path4.dirname(fileURLToPath(import.meta.url));
try {
  const args = parseArgs(process.argv.slice(2), [], { bundleDir });
  if (args.help) {
    process.stdout.write(helpText("node packages/meta/dist/cost.mjs", summary, []));
  } else {
    const ev = readEvents(args.factory);
    const tasks = readTasks(args.factory).map((t) => ({ name: t.name, status: t.status, project: t.project }));
    const report = buildCostReport({ events: ev.events, tasks, eventsReason: ev.reason });
    process.stdout.write(args.json ? renderJson(report) : renderMarkdown(report));
  }
} catch (e) {
  console.error(e instanceof ArgError ? `${e.message}
` : `cost: ${e.message}
`);
  process.exitCode = 1;
}
