// packages/meta/src/commands/overview.ts
import path5 from "node:path";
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
  let section2 = null;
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
      section2 = key;
      sub = null;
      sections[section2] ??= {};
      continue;
    }
    if (section2 && indent.length > 0 && value === "") {
      const cur = sections[section2][key];
      if (cur !== null && typeof cur === "object" && !Array.isArray(cur)) {
        sub = key;
        continue;
      }
    }
    if (section2 && indent.length > 0) {
      const sec = sections[section2];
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
import path from "node:path";

// packages/core/src/tasks/types.ts
var PRIORITIES = ["low", "medium", "high", "critical"];
var PROJECT_STATUSES = ["draft", "planning", "active", "paused", "done", "cancelled"];
var DEFAULT_TASK_SOURCES = ["project", "adhoc"];

// packages/core/src/tasks/files.ts
var projectsDir = (ctx) => path.join(ctx.control, "projects");
var tasksDir = (ctx) => path.join(ctx.control, "tasks");
var gardenerDir = (ctx) => path.join(ctx.control, ".dispatcher", "gardener");
var mdFiles = (dir) => fs2.existsSync(dir) ? fs2.readdirSync(dir).filter((x) => x.endsWith(".md")).sort() : [];
function listProjects(ctx) {
  const root = projectsDir(ctx);
  if (!fs2.existsSync(root)) return [];
  const out = [];
  for (const d of fs2.readdirSync(root).sort()) {
    const dir = path.join(root, d);
    const file = path.join(dir, "project.md");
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
  const file = path.basename(full);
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
      const dir = path.join(p.dir, "tasks");
      for (const f of mdFiles(dir)) tasks.push(readTask(path.join(dir, f), p, "adhoc", opts.withText));
    }
  if (want.has("adhoc")) {
    const adhoc = tasksDir(ctx);
    for (const f of mdFiles(adhoc)) tasks.push(readTask(path.join(adhoc, f), null, "adhoc", opts.withText));
  }
  if (want.has("gardener")) {
    const dir = gardenerDir(ctx);
    for (const f of mdFiles(dir)) tasks.push(readTask(path.join(dir, f), null, "gardener", opts.withText));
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

// packages/core/src/tasks/review.ts
var normVerdict = (v) => v.trim().toLowerCase().replace(/[\s-]+/g, "_");
var VERDICT = /^(approved|changes_requested|failed|pending)$/;
function sectionBody(markdown) {
  const m = /^## Review[ \t]*$/m.exec(markdown);
  if (!m) return "";
  const rest = markdown.slice(m.index + m[0].length);
  const end = rest.search(/\n## /);
  return end === -1 ? rest : rest.slice(0, end);
}
function splitLocation(s) {
  const t2 = s.trim();
  if (t2 === "" || /[\s`]/.test(t2)) return null;
  const colon = t2.indexOf(":");
  const file = colon === -1 ? t2 : t2.slice(0, colon);
  const tail = colon === -1 ? "" : t2.slice(colon + 1);
  if (file === "" || !(file.includes(".") || file.includes("/"))) return null;
  if (tail !== "") {
    const m = /^~?(\d+)(?:-\d+)?$/.exec(tail);
    if (!m?.[1]) return null;
    return { file, line: Number(m[1]) };
  }
  return file.includes("/") ? { file } : null;
}
var SEVERITY = /^(?:\*\*)?(must[- ]fix|nit|info)(?:\*\*)?(?=[\s:,.\-–—]|$)/i;
function reviewerFinding(first, cont) {
  const m = SEVERITY.exec(first);
  if (!m || !m[1]) return null;
  const severity = m[1].toLowerCase().replace(" ", "-");
  let rest = first.slice(m[0].length);
  rest = rest.replace(/^\s*[:,\-–—]?\s*/, "");
  let file;
  let line;
  const tick = /^`([^`]+)`/.exec(rest);
  if (tick?.[1]) {
    const loc = splitLocation(tick[1]);
    if (loc) {
      file = loc.file;
      line = loc.line;
      rest = rest.slice(tick[0].length).replace(/^\s*[:,\-–—]?\s*/, "");
    }
  }
  const text = [rest, ...cont.map((c) => c.trim())].join(" ").trim();
  return { severity, ...file ? { file } : {}, ...line ? { line } : {}, text };
}
function humanFindings(lines) {
  const out = [];
  let cur = null;
  const flush = () => {
    if (cur) out.push({ ...cur, text: cur.text.trim() });
    cur = null;
  };
  for (const l of lines) {
    const inline = /^\s{2}- (.+?), ([^\s,:]+?)(?::(\d+))?:\s*$/.exec(l);
    if (inline?.[2]) {
      flush();
      cur = { severity: "must-fix", file: inline[2], ...inline[3] ? { line: Number(inline[3]) } : {}, text: "" };
      continue;
    }
    if (/^- .+\(\w+\):\s*$/.test(l)) {
      flush();
      cur = { severity: "must-fix", text: "" };
      continue;
    }
    const q = /^\s*> ?(.*)$/.exec(l);
    if (q && cur) cur.text += `${cur.text ? " " : ""}${q[1]}`;
  }
  flush();
  return out.filter((f) => f.text || f.file);
}
function ciFindings(lines) {
  const out = [];
  for (const l of lines) {
    const m = /^- check: (.+)$/.exec(l);
    if (m?.[1]) out.push({ severity: "must-fix", text: `check: ${m[1].trim()}` });
  }
  return out;
}
function parseHead(line) {
  const prefix = "### Round ";
  if (!line.startsWith(prefix)) return null;
  let end = prefix.length;
  while (end < line.length && line.charCodeAt(end) >= 48 && line.charCodeAt(end) <= 57) end++;
  if (end === prefix.length && line[end] === "?") end++;
  const num4 = line.slice(prefix.length, end);
  if (!num4) return null;
  let rest = line.slice(end);
  let date;
  if (rest.startsWith(" (")) {
    const close = rest.indexOf(")");
    if (close !== -1) {
      date = rest.slice(2, close);
      rest = rest.slice(close + 1);
    }
  }
  const t2 = rest.trim();
  if (t2 === "") return [line, num4, date, void 0];
  if (!t2.startsWith("- ") && t2 !== "-") return null;
  return [line, num4, date, t2.slice(1).trim()];
}
function parseReview(markdown) {
  const body = sectionBody(markdown);
  const rounds = [];
  const parts = body.split(/^(?=### )/m).filter((p) => p.startsWith("### "));
  for (const part of parts) {
    const lines = part.split("\n");
    const head = parseHead(lines[0] ?? "");
    if (!head) continue;
    const rest = lines.slice(1);
    let verdict = normVerdict(head[3] ?? "");
    if (!VERDICT.test(verdict)) {
      const v = /\*\*Verdict: ([a-z_ -]+)\*\*/i.exec(part);
      verdict = v?.[1] ? normVerdict(v[1]) : "";
    }
    const src = /^source: (ci|human)\b/m.exec(part)?.[1];
    const source = src ?? "reviewer";
    let findings;
    if (source === "ci") findings = ciFindings(rest);
    else if (source === "human") findings = humanFindings(rest);
    else {
      findings = [];
      for (let i = 0; i < rest.length; i++) {
        const m = /^- (.*)$/.exec(rest[i] ?? "");
        if (!m) continue;
        const cont = [];
        while (i + 1 < rest.length && /^\s+\S/.test(rest[i + 1] ?? "")) cont.push(rest[++i] ?? "");
        const f = reviewerFinding(m[1] ?? "", cont);
        if (f) findings.push(f);
      }
    }
    rounds.push({
      round: head[1] === "?" || !head[1] ? null : Number(head[1]),
      date: head[2] ?? "",
      source,
      verdict,
      findings
    });
  }
  return rounds;
}

// packages/core/src/locations/index.ts
import fs3 from "node:fs";
import path2 from "node:path";
var isFactoryFolder = (d) => fs3.existsSync(path2.join(d, "config.yml")) && fs3.existsSync(path2.join(d, "projects"));
function locatePluginRoot(o) {
  const env = o.env ?? process.env;
  return env.CLAUDE_PLUGIN_ROOT ? path2.resolve(env.CLAUDE_PLUGIN_ROOT) : path2.resolve(o.bundleDir, "..");
}
function locateFactory(o) {
  const env = o.env ?? process.env;
  const cwd = o.cwd ?? process.cwd();
  const root = locatePluginRoot(o);
  if (env.FACTORY_CONTROL) return path2.resolve(env.FACTORY_CONTROL);
  if (isFactoryFolder(cwd)) return cwd;
  const sibling = path2.join(root, "..", "factory-control");
  if (fs3.existsSync(sibling)) return path2.resolve(sibling);
  const sample = path2.join(root, "..", "..", "examples", "factory");
  if (fs3.existsSync(sample)) return path2.resolve(sample);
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
function helpText(command, summary2, specs2) {
  const rows = [...common, ...specs2].map((s) => {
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
    for (const { section: section2, metric } of missing) lines.push(`- ${section2} / ${metric.name}: ${reasonOf(metric)}`);
    lines.push("");
  }
  return lines.join("\n").replace(/\n+$/, "\n");
}

// packages/meta/src/data/factory/events.ts
import fs4 from "node:fs";
import path3 from "node:path";
var eventsFile = (factory) => path3.join(factory, ".dispatcher", "events.jsonl");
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
    text = fs4.readFileSync(file, "utf8");
  } catch (e) {
    const code = e.code;
    const why = code === "ENOENT" ? "file not found" : `cannot read: ${e.message}`;
    return { events: [], malformed: 0, reason: `${file}: ${why}` };
  }
  return { ...parseEvents(text), reason: null };
}
var byTime = (events) => [...events].sort((a, b) => a.t - b.t);
function groupByTask(events) {
  const out = /* @__PURE__ */ new Map();
  for (const e of byTime(events)) {
    if (typeof e.task !== "string" || !e.task) continue;
    const list = out.get(e.task);
    if (list) list.push(e);
    else out.set(e.task, [e]);
  }
  return out;
}

// packages/meta/src/data/factory/tasks.ts
import fs5 from "node:fs";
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
function toTaskInfo(t2) {
  const fm = t2.fm;
  return {
    name: t2.name,
    title: t2.title,
    file: t2.file,
    project: t2.project ? t2.project.name : null,
    status: str(fm.status) ?? "todo",
    repo: str(fm.repo),
    pr: str(fm.pr),
    branch: str(fm.branch),
    reviewVerdict: str(fm.review_verdict),
    reworkRound: num(fm.rework_round),
    conflictRound: num(fm.conflict_round),
    ciRound: num(fm.ci_round),
    review: section(fs5.readFileSync(t2.file, "utf8"), "Review")
  };
}
var readTasks = (factory) => listTasks({ control: factory }).map(toTaskInfo);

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
    else if (kind === "resolver" || back?.conflict.some((t2) => t2 < e.t)) category = "conflict";
    else if (back?.rework.some((t2) => t2 < e.t)) category = "rework";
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
    .../* @__PURE__ */ new Set([...byTask.keys(), ...input.tasks.filter((t2) => t2.status !== "todo").map((t2) => t2.name)])
  ].sort();
  const status = new Map(input.tasks.map((t2) => [t2.name, t2.status]));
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
  const share3 = (rs, f, total2) => total2 > 0 ? round1(100 * f(rs) / total2) : null;
  const cats = ["rework", "conflict", "failed"];
  const catRuns = (c) => allRuns.filter((r) => r.category === c);
  const shareMetrics = [];
  for (const c of cats) {
    const label = c === "rework" ? "Rework" : c === "conflict" ? "Merge conflicts (resolvers)" : "Failed or retried runs";
    const t2 = share3(catRuns(c), tokens, totalTokens);
    const w = share3(catRuns(c), wall, totalWall);
    shareMetrics.push(
      t2 === null ? unavailable(`${label}: share of tokens`, "no tokens recorded", "%") : { name: `${label}: share of tokens`, value: t2, unit: "%" },
      w === null ? unavailable(`${label}: share of wall time`, "no wall time recorded", "%") : { name: `${label}: share of wall time`, value: w, unit: "%" }
    );
  }
  const rowsByCat = ["first pass", ...cats].map((c) => {
    const rs = catRuns(c);
    return [c, rs.length, tokens(rs), secs(wall(rs))];
  });
  const total = costOf(allRuns);
  const projectOf = (n) => {
    const t2 = input.tasks.find((x) => x.name === n);
    return t2?.project === void 0 ? "(unknown project)" : t2.project ?? "(ad hoc)";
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

// packages/meta/src/delivery/compute.ts
var REWORK_REASONS2 = ["review", "human", "ci"];
var MIN = 6e4;
function isoWeek(ms) {
  const d = new Date(ms);
  const day = (d.getUTCDay() + 6) % 7;
  const thursday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day + 3));
  const year = thursday.getUTCFullYear();
  const jan1 = Date.UTC(year, 0, 1);
  const week = Math.floor((thursday.getTime() - jan1) / 864e5 / 7) + 1;
  return `${year}-W${String(week).padStart(2, "0")}`;
}
function weeksBetween(from, to) {
  const out = [];
  const start = weekStart(from);
  const end = weekStart(to);
  for (let t2 = start; t2 <= end; t2 += 7 * 864e5) out.push(isoWeek(t2));
  return out;
}
function weekStart(key) {
  const [y, w] = key.split("-W").map(Number);
  const jan4 = new Date(Date.UTC(y, 0, 4));
  const monday = Date.UTC(y, 0, 4 - (jan4.getUTCDay() + 6) % 7);
  return monday + (w - 1) * 7 * 864e5;
}
function stat(values) {
  if (!values.length) return { count: 0, median: null, mean: null };
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  const median = s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  return { count: s.length, median, mean: s.reduce((a, b) => a + b, 0) / s.length };
}
var when = (e) => {
  const at = Date.parse(e.at);
  return Number.isFinite(at) ? at : e.t;
};
function taskFigures(task, events) {
  const ev = byTime(events);
  const first = (type) => ev.find((e) => e.type === type);
  const rework = { review: 0, human: 0, ci: 0 };
  const sentBack = ev.filter((e) => e.type === "sent_back" && e.reason !== "conflict");
  if (sentBack.length) {
    for (const e of sentBack) {
      const r = e.reason === "human" || e.reason === "ci" ? e.reason : "review";
      rework[r]++;
    }
  } else if (task.reworkRound > 0) {
    const r = task.reworkReason === "human" || task.reworkReason === "ci" ? task.reworkReason : "review";
    rework[r] = task.reworkRound;
  }
  const eligible = first("eligible");
  const started = first("builder_started") ?? first("worker_started");
  const done = first("done");
  return {
    task,
    hasEvents: ev.length > 0,
    rework,
    reworkTotal: rework.review + rework.human + rework.ci,
    ciFailed: task.ciRound > 0 || rework.ci > 0,
    leadMs: eligible && done ? done.t - eligible.t : null,
    queueMs: eligible && started ? started.t - eligible.t : null,
    doneWeek: done ? isoWeek(when(done)) : null
  };
}
var isStarted = (s) => s !== "todo" && s !== "cancelled";
function group(figs) {
  const done = figs.filter((f) => f.task.status === "done");
  return {
    tasks: figs.length,
    done: done.length,
    blocked: figs.filter((f) => f.task.status === "blocked").length,
    cancelled: figs.filter((f) => f.task.status === "cancelled").length,
    firstPass: { done: done.filter((f) => f.reworkTotal === 0).length, of: done.length },
    lead: stat(figs.flatMap((f) => f.leadMs === null ? [] : [f.leadMs])),
    queue: stat(figs.flatMap((f) => f.queueMs === null ? [] : [f.queueMs]))
  };
}
function computeDelivery(input) {
  const byTask = groupByTask(input.events);
  const agent = input.tasks.filter((t2) => !t2.human);
  const figs = agent.map((t2) => taskFigures(t2, byTask.get(t2.name) ?? []));
  const g = group(figs);
  const started = figs.filter((f) => isStarted(f.task.status));
  const byReason = { review: 0, human: 0, ci: 0 };
  for (const f of started) for (const r of REWORK_REASONS2) if (f.rework[r] > 0) byReason[r]++;
  const withPr = figs.filter((f) => f.task.pr !== null);
  const weekFigs = figs.filter((f) => f.doneWeek !== null);
  const keys = weekFigs.map((f) => f.doneWeek).sort();
  const weeks = keys.length ? weeksBetween(keys[0], keys.at(-1)).map((week) => {
    const fs7 = weekFigs.filter((f) => f.doneWeek === week);
    const gw = group(fs7);
    return { week, done: fs7.length || null, lead: gw.lead, queue: gw.queue };
  }) : [];
  const names = [...new Set(figs.map((f) => f.task.project))].sort(
    (a, b) => a === null ? 1 : b === null ? -1 : a.localeCompare(b)
  );
  return {
    agentTasks: agent.length,
    humanTasksLeftOut: input.tasks.length - agent.length,
    hasEvents: input.events.length > 0,
    eventsReason: input.eventsReason ?? null,
    malformed: input.malformed ?? 0,
    statusCounts: { done: g.done, blocked: g.blocked, cancelled: g.cancelled },
    firstPass: g.firstPass,
    rework: {
      started: started.length,
      any: started.filter((f) => f.reworkTotal > 0).length,
      byReason
    },
    ci: { withPr: withPr.length, failed: withPr.filter((f) => f.ciFailed).length },
    lead: g.lead,
    queue: g.queue,
    weeks,
    projects: names.map((project) => ({ project, ...group(figs.filter((f) => f.task.project === project)) }))
  };
}
var toMinutes = (ms) => ms === null ? null : Math.round(ms / MIN * 100) / 100;

// packages/meta/src/delivery/load.ts
var num3 = (v) => Number.isFinite(Number(v)) ? Number(v) : 0;
var str2 = (v) => v === void 0 || v === null || v === "" ? null : String(v);
function readDeliveryInput(factory) {
  const tasks = listTasks({ control: factory }).map((t2) => ({
    name: t2.name,
    project: t2.project ? t2.project.name : null,
    status: str2(t2.fm.status) ?? "todo",
    human: String(t2.fm.assignee ?? "agent").trim().toLowerCase() === "human",
    pr: str2(t2.fm.pr),
    reworkRound: num3(t2.fm.rework_round),
    ciRound: num3(t2.fm.ci_round),
    reworkReason: str2(t2.fm.rework_reason)
  }));
  const ev = readEvents(factory);
  return { tasks, events: ev.events, malformed: ev.malformed, eventsReason: ev.reason };
}

// packages/meta/src/delivery/report.ts
var pct = (n, of) => Math.round(n / of * 1e3) / 10;
var share = (name, n, of, why) => of === 0 ? unavailable(name, why, "%") : { name, value: pct(n, of), unit: "%" };
function buildReport(d) {
  const noTasks = "no agent tasks in the factory";
  const noEvents = d.eventsReason ?? "events.jsonl has no events";
  const durations = (label, s, ok) => ok && s.count > 0 ? [
    { name: `${label} median`, value: toMinutes(s.median), unit: "min" },
    { name: `${label} mean`, value: toMinutes(s.mean), unit: "min" }
  ] : ["median", "mean"].map(
    (k) => unavailable(
      `${label} ${k}`,
      !ok ? noEvents : `no task has both ${label === "Lead time" ? "eligible and done" : "eligible and builder_started"} events`,
      "min"
    )
  );
  const reworkMetrics = [
    share("Rework rate (any reason)", d.rework.any, d.rework.started, "no agent task has started"),
    ...REWORK_REASONS2.map(
      (r) => share(`Rework rate, ${r}`, d.rework.byReason[r], d.rework.started, "no agent task has started")
    )
  ];
  const table = (title, rows, first, cols) => ({
    title,
    columns: [first, ...cols],
    rows
  });
  const groupRow = (label, g) => [
    label,
    g.tasks,
    g.done,
    g.blocked,
    g.cancelled,
    g.firstPass.of ? pct(g.firstPass.done, g.firstPass.of) : null,
    toMinutes(g.lead.median),
    toMinutes(g.lead.mean),
    toMinutes(g.queue.median),
    toMinutes(g.queue.mean)
  ];
  const notes = [
    `Agent tasks only: ${d.humanTasksLeftOut} human task(s) left out.`,
    "Lead time = eligible to done; queue time = eligible to builder start; times in minutes. Rework counts review, human and CI send-backs, not merge conflicts."
  ];
  if (d.malformed) notes.push(`${d.malformed} malformed line(s) in events.jsonl skipped.`);
  return {
    title: "Delivery success report",
    notes,
    sections: [
      {
        title: "Outcome",
        metrics: [
          { name: "Agent tasks", value: d.agentTasks, unit: "tasks" },
          share("Done", d.statusCounts.done, d.agentTasks, noTasks),
          share("Blocked", d.statusCounts.blocked, d.agentTasks, noTasks),
          share("Cancelled", d.statusCounts.cancelled, d.agentTasks, noTasks),
          share("First-pass approval rate", d.firstPass.done, d.firstPass.of, "no done agent task")
        ]
      },
      {
        title: "Rework and CI",
        metrics: [
          ...reworkMetrics,
          d.ci.withPr === 0 ? unavailable("CI-failure rate", "no task has a pull request, so there is no CI information", "%") : { name: "CI-failure rate", value: pct(d.ci.failed, d.ci.withPr), unit: "%" }
        ],
        notes: [
          "Rework rate: tasks with at least one send-back of that reason over agent tasks that started. CI-failure rate: tasks with a red CI round over tasks with a PR."
        ]
      },
      {
        title: "Lead and queue time",
        metrics: [...durations("Lead time", d.lead, d.hasEvents), ...durations("Queue time", d.queue, d.hasEvents)]
      },
      {
        title: "Trend by ISO week",
        tables: d.weeks.length ? [
          table(
            "Tasks done per week (weeks with none are empty)",
            d.weeks.map((w) => [
              w.week,
              w.done,
              toMinutes(w.lead.median),
              toMinutes(w.lead.mean),
              toMinutes(w.queue.median),
              toMinutes(w.queue.mean)
            ]),
            "week",
            ["done", "lead median (min)", "lead mean (min)", "queue median (min)", "queue mean (min)"]
          )
        ] : [],
        notes: d.weeks.length ? [] : ["No done event in events.jsonl, so there is no weekly trend."]
      },
      {
        title: "By project",
        tables: d.projects.length ? [
          table(
            "Per project",
            d.projects.map((p) => groupRow(p.project ?? "(ad hoc)", p)),
            "project",
            [
              "tasks",
              "done",
              "blocked",
              "cancelled",
              "first-pass (%)",
              "lead median (min)",
              "lead mean (min)",
              "queue median (min)",
              "queue mean (min)"
            ]
          )
        ] : [],
        notes: d.projects.length ? [] : [noTasks]
      }
    ]
  };
}

// packages/meta/src/quality/report.ts
import path4 from "node:path";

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
    const when2 = t(pr.date);
    const later = commits.filter((c) => t(c.date) > when2 && c.sha !== pr.sha);
    const revert = revertEvidence(pr, later);
    const fix = fixEvidence(pr, later, bySha);
    let shared;
    {
      const age = Math.max(0, opts.now.getTime() - when2);
      const partial = age < windowMs ? { observedDays: Math.floor(age / DAY_MS), windowDays: opts.windowDays } : void 0;
      const mine = new Set(pr.files);
      const ev = [];
      for (const other of records) {
        if (other.number === pr.number || t(other.date) <= when2 || t(other.date) - when2 > windowMs) continue;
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
var pct2 = (n, d) => d === 0 ? 0 : Math.round(n / d * 1e3) / 10;
function buildReport2(flags, opts, sourceNotes = []) {
  const sections = SIGNALS.map((id) => {
    const evaluated = flags.filter((f) => f.signals[id].state !== "skipped");
    const flagged = flags.filter((f) => f.signals[id].state === "flagged");
    const skipped = flags.length - evaluated.length;
    const reasons = [...new Set(flags.flatMap((f) => f.signals[id].state === "skipped" ? [f.signals[id]] : []))].map(
      (s) => s.state === "skipped" ? s.reason : ""
    );
    const section2 = { title: TITLES[id], notes: [CAVEATS[id]] };
    if (flags.length > 0 && evaluated.length === 0 && id === "red-ci") {
      section2.metrics = [
        unavailable("Flagged PRs", reasons[0] ?? "unavailable"),
        unavailable("Share of merged PRs", reasons[0] ?? "unavailable", "%")
      ];
      return section2;
    }
    section2.metrics = [
      { name: "Flagged PRs", value: flagged.length },
      { name: "Share of merged PRs", value: pct2(flagged.length, evaluated.length), unit: "%" },
      { name: "PRs evaluated", value: evaluated.length }
    ];
    if (skipped) {
      section2.notes.push(
        `${skipped} PR(s) not evaluated and left out of the share: ${[...new Set(reasons)].join("; ")}.`
      );
    }
    const partial = flags.filter((f) => {
      const s = f.signals[id];
      return s.state !== "skipped" && s.partial;
    }).length;
    if (partial) {
      section2.notes.push(
        `${partial} PR(s) evaluated partially: merged less than ${opts.windowDays} days ago, checked against the PRs that followed so far.`
      );
    }
    if (id === "red-ci") {
      const other = flags.filter((f) => f.otherRedCi.length);
      const byWf = /* @__PURE__ */ new Map();
      for (const f of other)
        for (const e of new Set(f.otherRedCi.map((x) => x.by))) byWf.set(e, (byWf.get(e) ?? 0) + 1);
      section2.notes.push(
        other.length ? `Informational, not flagged (non-gating workflows red): ${other.length} PR(s): ${[...byWf].map(([w, n]) => `${w} ${n}`).join(", ")}.` : "Informational, not flagged (non-gating workflows red): none."
      );
    }
    section2.tables = [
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
    return section2;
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
  return loadConfig(path4.join(factory, "config.yml")).quality.gating_workflows;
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

// packages/meta/src/review/report.ts
import fs6 from "node:fs";

// packages/meta/src/review/compute.ts
var PROBLEM_SIGNALS = ["revert", "fix-wording", "red-ci"];
var prNumber = (pr) => {
  const m = pr?.match(/(\d+)\s*$/);
  return m ? Number(m[1]) : null;
};
var taskId = (name) => name.match(/^[A-Z][A-Z0-9]*-\d+/)?.[0] ?? null;
function computeFindings(input) {
  if (!input.parsedRounds)
    return {
      findingRounds: null,
      findingsReason: input.parsedReason ?? "the task files' review sections were not read",
      findingEntriesSkipped: 0
    };
  const byRound = /* @__PURE__ */ new Map();
  let skipped = 0;
  for (const t2 of input.parsedRounds)
    for (const r of t2.rounds) {
      if (r.source !== "reviewer" || r.round === null) {
        skipped++;
        continue;
      }
      const f = byRound.get(r.round) ?? { round: r.round, entries: 0, findings: 0, mustFix: 0, nit: 0, info: 0 };
      f.entries++;
      for (const x of r.findings) {
        f.findings++;
        if (x.severity === "must-fix") f.mustFix++;
        else if (x.severity === "nit") f.nit++;
        else f.info++;
      }
      byRound.set(r.round, f);
    }
  const rounds = [...byRound.values()].sort((a, b) => a.round - b.round);
  return {
    findingRounds: rounds.length ? rounds : null,
    findingsReason: rounds.length ? null : "no task has a parsed reviewer round in its ## Review section",
    findingEntriesSkipped: skipped
  };
}
function computeReview(input) {
  const decisive = /* @__PURE__ */ new Map();
  let undecided = 0;
  for (const e of input.events) {
    if (e.type !== "reviewer_finished") continue;
    const v = String(e.verdict ?? "");
    if (v === "approved" || v === "changes_requested") {
      const list = decisive.get(e.task) ?? [];
      list.push(v);
      decisive.set(e.task, list);
    } else undecided++;
  }
  const byRound = /* @__PURE__ */ new Map();
  const roundsToApproval = /* @__PURE__ */ new Map();
  const approvedNames = [];
  let firstRound = 0;
  let sum2 = 0;
  let decisiveReviews = 0;
  for (const [name, verdicts] of decisive) {
    verdicts.forEach((v, i) => {
      const round = i + 1;
      const r = byRound.get(round) ?? { round, reviews: 0, approved: 0, changesRequested: 0 };
      r.reviews++;
      if (v === "approved") r.approved++;
      else r.changesRequested++;
      byRound.set(round, r);
      decisiveReviews++;
    });
    const at = verdicts.indexOf("approved");
    if (at >= 0) {
      approvedNames.push(name);
      roundsToApproval.set(at + 1, (roundsToApproval.get(at + 1) ?? 0) + 1);
      sum2 += at + 1;
      if (at === 0) firstRound++;
    }
  }
  const taskByName = new Map(input.tasks.map((t2) => [t2.name, t2]));
  const humanEvent = new Set(
    input.events.filter((e) => e.type === "sent_back" && e.reason === "human").map((e) => e.task)
  );
  const humanFix = approvedNames.filter((n) => taskByName.get(n)?.reworkReason === "human" || humanEvent.has(n));
  let flagged = null;
  let problems = null;
  let noMergedPr = 0;
  if (input.flags) {
    flagged = [];
    for (const n of approvedNames) {
      const t2 = taskByName.get(n);
      const num4 = prNumber(t2?.pr ?? null);
      const id = taskId(n);
      const f = input.flags.find(
        (x) => num4 !== null && x.number === num4 || num4 === null && id !== null && x.taskId === id
      );
      if (!f) {
        noMergedPr++;
        continue;
      }
      if (PROBLEM_SIGNALS.some((s) => f.signals[s].state === "flagged")) flagged.push(n);
    }
    problems = approvedNames.filter((n) => humanFix.includes(n) || flagged.includes(n));
  }
  return {
    decisiveReviews,
    undecidedReviews: undecided,
    rounds: [...byRound.values()].sort((a, b) => a.round - b.round),
    tasksReviewed: decisive.size,
    approvedTasks: approvedNames.length,
    roundsToApproval,
    meanRoundsToApproval: approvedNames.length ? Math.round(sum2 / approvedNames.length * 100) / 100 : null,
    firstRoundApprovals: firstRound,
    humanFix,
    flagged,
    problems,
    noMergedPr,
    ...computeFindings(input)
  };
}

// packages/meta/src/review/report.ts
var pct3 = (n, d) => Math.round(n / d * 1e3) / 10;
var share2 = (name, n, d, why) => d === 0 ? unavailable(name, why, "%") : { name, value: pct3(n, d), unit: "%" };
function findingsSection(s) {
  if (!s.findingRounds)
    return {
      title: "Findings",
      metrics: [
        unavailable("Findings per round", s.findingsReason ?? "no findings read"),
        unavailable("Must-fix share per round", s.findingsReason ?? "no findings read", "%"),
        unavailable("Severity per round", s.findingsReason ?? "no findings read")
      ]
    };
  const rows = s.findingRounds;
  const total = rows.reduce((a, r) => a + r.findings, 0);
  const must = rows.reduce((a, r) => a + r.mustFix, 0);
  return {
    title: "Findings",
    metrics: [
      { name: "Findings", value: total },
      share2("Must-fix share of all findings", must, total, "no findings in any round")
    ],
    tables: [
      {
        title: "Findings, must-fix share and severity per round",
        columns: [
          "round",
          "reviews",
          "findings",
          "findings per review",
          "must-fix",
          "nit",
          "info",
          "must-fix share (%)"
        ],
        rows: rows.map((r) => [
          r.round,
          r.entries,
          r.findings,
          Math.round(r.findings / r.entries * 100) / 100,
          r.mustFix,
          r.nit,
          r.info,
          r.findings === 0 ? "unavailable (no findings)" : pct3(r.mustFix, r.findings)
        ])
      }
    ],
    notes: [
      "Read from the ## Review section of each task file (the structured findings parser of @software-factory/core); only reviewer entries count, and an entry without findings (an approval) counts as a review with none.",
      ...s.findingEntriesSkipped ? [`${s.findingEntriesSkipped} entry(ies) left out: human or CI feedback, or no round number.`] : []
    ]
  };
}
function buildReport3(s, flagsReason, eventsReason) {
  const noApproval = "no approved review yet";
  const flagsWhy = flagsReason ?? "git and gh data unavailable";
  const dist = [...s.roundsToApproval.entries()].sort((a, b) => a[0] - b[0]);
  const notes = [
    "A round is the nth review of a task that ended in approved or changes_requested; failed or empty runs are left out.",
    "Post-approval problems count a task that had a human fix (`rework_reason: human`, a human send-back) or whose merged PR is flagged by revert, fix wording or red CI (the quality report, SFM-0007). Those signals are heuristics with false positives."
  ];
  if (eventsReason) notes.push(`events.jsonl: ${eventsReason}.`);
  if (s.undecidedReviews) notes.push(`${s.undecidedReviews} review run(s) without a verdict left out.`);
  return {
    title: "Review quality report",
    notes,
    sections: [
      {
        title: "Verdicts per round",
        metrics: [
          { name: "Reviews", value: s.decisiveReviews },
          { name: "Tasks reviewed", value: s.tasksReviewed }
        ],
        tables: [
          {
            columns: ["round", "reviews", "approved", "changes_requested"],
            rows: s.rounds.map((r) => [r.round, r.reviews, r.approved, r.changesRequested])
          }
        ]
      },
      {
        title: "Rounds to approval",
        metrics: [
          s.meanRoundsToApproval === null ? unavailable("Mean rounds to approval", noApproval) : { name: "Mean rounds to approval", value: s.meanRoundsToApproval },
          share2("First-round approval share", s.firstRoundApprovals, s.tasksReviewed, "no task reviewed yet")
        ],
        tables: [{ title: "Distribution", columns: ["rounds", "tasks"], rows: dist.map(([r, n]) => [r, n]) }]
      },
      findingsSection(s),
      {
        title: "Approved, then a problem",
        metrics: [
          { name: "Approved tasks", value: s.approvedTasks },
          share2("Human fix after approval", s.humanFix.length, s.approvedTasks, noApproval),
          s.flagged === null ? unavailable("Merged PR flagged (revert, fix wording, red CI)", flagsWhy, "%") : share2("Merged PR flagged (revert, fix wording, red CI)", s.flagged.length, s.approvedTasks, noApproval),
          s.problems === null ? unavailable("Post-approval problem rate", flagsWhy, "%") : share2("Post-approval problem rate", s.problems.length, s.approvedTasks, noApproval)
        ],
        notes: s.flagged === null || s.noMergedPr === 0 ? [] : [`${s.noMergedPr} approved task(s) have no merged PR among the flags and count as no problem.`],
        tables: s.problems?.length ? [{ title: "Tasks with a problem", columns: ["task"], rows: s.problems.map((n) => [n]) }] : []
      }
    ]
  };
}
async function readReview(factory) {
  const tasks = listTasks({ control: factory }).map((t2) => ({
    name: t2.name,
    pr: t2.fm.pr ? String(t2.fm.pr) : null,
    reworkReason: t2.fm.rework_reason ? String(t2.fm.rework_reason) : null
  }));
  const ev = readEvents(factory);
  const q = await readQuality({ windowDays: 14, now: /* @__PURE__ */ new Date(), gatingWorkflows: gatingWorkflows(factory) });
  const parsed = [];
  let parsedReason;
  try {
    for (const t2 of listTasks({ control: factory }))
      parsed.push({ task: t2.name, rounds: parseReview(fs6.readFileSync(t2.file, "utf8")) });
  } catch (e) {
    parsedReason = `task files unreadable: ${e.message}`;
  }
  const input = {
    tasks,
    parsedRounds: parsedReason ? null : parsed,
    parsedReason,
    events: ev.events,
    flags: q.ok ? q.flags : null,
    flagsReason: q.ok ? void 0 : q.unavailable
  };
  const stats = computeReview(input);
  return { stats, report: buildReport3(stats, input.flagsReason, ev.reason) };
}

// packages/meta/src/overview/report.ts
function defaultAreas(factory, windowDays) {
  return [
    { name: "Delivery", run: () => buildReport(computeDelivery(readDeliveryInput(factory))) },
    {
      name: "Cost",
      run: () => {
        const ev = readEvents(factory);
        const tasks = readTasks(factory).map((t2) => ({ name: t2.name, status: t2.status, project: t2.project }));
        return buildCostReport({ events: ev.events, tasks, eventsReason: ev.reason });
      }
    },
    {
      name: "Quality",
      run: async () => {
        const opts = { windowDays, now: /* @__PURE__ */ new Date(), gatingWorkflows: gatingWorkflows(factory) };
        const r = await readQuality(opts);
        if (!r.ok) throw new Error(r.unavailable);
        return buildReport2(r.flags, opts, r.notes);
      }
    },
    { name: "Review", run: async () => (await readReview(factory)).report }
  ];
}
function headline(r) {
  return r.sections.flatMap((s) => (s.metrics ?? []).map((m) => ({ ...m, name: `${s.title}: ${m.name}` })));
}
async function buildOverview(areas) {
  const sections = [];
  for (const a of areas) {
    try {
      const r = await a.run();
      sections.push({ title: a.name, metrics: headline(r), notes: r.notes ?? [] });
    } catch (e) {
      sections.push({
        title: a.name,
        metrics: [unavailable("Report", `${a.name.toLowerCase()} report failed: ${e.message}`)]
      });
    }
  }
  return {
    title: "Factory overview",
    notes: ["Headline figures of the delivery, cost, quality and review reports; run each report for its tables."],
    sections
  };
}

// packages/meta/src/commands/overview.ts
var specs = [
  {
    name: "window-days",
    description: "days after a merge in which a later PR touching the same files counts (quality)",
    type: "number",
    default: 14
  }
];
var summary = "Summarizes the delivery, cost, quality and review reports with their main figures.";
try {
  const args = parseArgs(process.argv.slice(2), specs, { bundleDir: path5.dirname(fileURLToPath(import.meta.url)) });
  const windowDays = args.flags["window-days"];
  if (args.help) process.stdout.write(helpText("node packages/meta/dist/overview.mjs", summary, specs));
  else if (windowDays < 0) throw new ArgError("--window-days must not be negative");
  else {
    const report = await buildOverview(defaultAreas(args.factory, windowDays));
    process.stdout.write(args.json ? renderJson(report) : renderMarkdown(report));
  }
} catch (e) {
  if (!(e instanceof ArgError)) throw e;
  process.stderr.write(`${e.message}
`);
  process.exit(2);
}
