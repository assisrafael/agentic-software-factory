// packages/sf/src/sf-planner.ts
import fs6 from "node:fs";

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
    sync_base_before_rework: true,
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
  forge: { forgejo: {} },
  feedback: { authors: "collaborators" },
  tracker: {
    enabled: false,
    label: "factory",
    authors: "collaborators",
    status_labels: {
      todo: "factory:todo",
      doing: "factory:doing",
      review: "factory:review",
      done: "factory:done",
      blocked: "factory:blocked"
    },
    priority_labels: {
      low: "priority:low",
      medium: "priority:medium",
      high: "priority:high",
      critical: "priority:critical"
    }
  },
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
  retention: {
    logs_days: 30,
    events_max_mb: 20,
    tmp_sweep: true,
    tmp_sweep_hours: 2,
    tmp_sweep_patterns: ["sf-*", "core-tasks-*", "journal-*"]
  },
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
    forbidden_paths: {},
    checks: {},
    coverage: {}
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

// packages/core/src/redact.ts
var R = "[redacted]";
var PATTERNS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\bgithub_pat_[A-Za-z0-9_]{10,}/g,
  /\bgh[pousr]_[A-Za-z0-9]{10,}/g,
  /\bsk-ant-[A-Za-z0-9_-]{8,}/g,
  /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g
];
function redact(text, env = process.env) {
  let out = text;
  for (const [name, value] of Object.entries(env)) {
    if (value && value.length >= 8 && /(?:_TOKEN|_SECRET|_KEY)$/.test(name)) out = out.split(value).join(R);
  }
  for (const re of PATTERNS) out = out.replace(re, R);
  out = out.replace(
    /\b(Authorization:?\s*)?\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{6,}/gi,
    (m, a, s) => a || /^Bearer$/i.test(s) ? `${a ?? ""}${s} ${R}` : m
  );
  out = out.replace(/\b([a-z][a-z0-9+.-]*:\/\/)[^\s/@]*@/gi, `$1${R}@`);
  out = out.replace(/([?&;\s](?:access_token|token|auth|key|password)=)[^\s&#"'`]+/gi, `$1${R}`);
  return out;
}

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
var fmtValue = (v) => Array.isArray(v) ? `[${v.join(", ")}]` : String(v);
function setFieldsText(text, fields) {
  const m = text.match(FM);
  if (!m) throw new Error("no frontmatter");
  let block = m[1];
  for (const [k, v] of Object.entries(fields)) {
    if (v === null || v === void 0) continue;
    const re = new RegExp(`^${k}:.*$`, "m");
    block = re.test(block) ? block.replace(re, () => `${k}: ${fmtValue(v)}`) : `${block}
${k}: ${fmtValue(v)}`;
  }
  return `---
${block}
---${text.slice(m[0].length)}`;
}
function ts(d = /* @__PURE__ */ new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function appendLogText(text, msg) {
  const line = `- ${ts()} ${redact(msg)}`;
  const idx = text.indexOf("\n## Log");
  if (idx === -1) return `${text.trimEnd()}

## Log

${line}
`;
  const next = text.indexOf("\n## ", idx + 1);
  const end = next === -1 ? text.length : next;
  const section2 = text.slice(idx, end).trimEnd();
  return `${text.slice(0, idx)}${section2}
${line}
${text.slice(end)}`;
}
function appendLogOnceText(text, msg) {
  const idx = text.indexOf("\n## Log");
  if (idx !== -1) {
    const next = text.indexOf("\n## ", idx + 1);
    const lines = text.slice(idx, next === -1 ? text.length : next).split("\n").filter((l) => l.startsWith("- "));
    const last = lines[lines.length - 1];
    if (last !== void 0 && last.replace(/^- \d{4}-\d{2}-\d{2} \d{2}:\d{2} /, "- ") === `- ${redact(msg)}`)
      return text;
  }
  return appendLogText(text, msg);
}
function appendHistoryText(text, line) {
  let out = `${text.trimEnd()}
`;
  if (!out.includes("\n## History")) out += "\n## History\n";
  return `${out}- ${ts()} ${redact(line)}
`;
}
function appendReviewText(text, rawEntry) {
  const entry = redact(rawEntry);
  const idx = text.search(/^## Review[ \t]*$/m);
  if (idx === -1) return `${text.trimEnd()}

## Review

${entry}
`;
  const rest = text.slice(idx + 1);
  const m = rest.search(/\n## /);
  const end = m === -1 ? text.length : idx + 1 + m;
  return `${text.slice(0, end).trimEnd()}

${entry}
${text.slice(end)}`;
}

// packages/core/src/tasks/write.ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
var opts = { lockFile: null, timeoutMs: 5e3, staleMs: 3e4 };
function configureTaskWriter(o) {
  if (o.lockFile !== void 0) opts.lockFile = o.lockFile;
  if (o.timeoutMs !== void 0) opts.timeoutMs = o.timeoutMs;
  if (o.staleMs !== void 0) opts.staleMs = o.staleMs;
}
var sleepMs = (ms) => void Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM";
  }
}
function readHolder(lock) {
  try {
    const h = JSON.parse(fs.readFileSync(lock, "utf8"));
    return typeof h.pid === "number" ? h : null;
  } catch {
    return null;
  }
}
var stale = (h, lock) => {
  if (!h) {
    try {
      return Date.now() - fs.statSync(lock).mtimeMs > opts.staleMs;
    } catch {
      return false;
    }
  }
  if (h.host === os.hostname() && !alive(h.pid)) return true;
  return Date.now() - h.started > opts.staleMs;
};
function withLock(lock, fn) {
  fs.mkdirSync(path.dirname(lock), { recursive: true });
  const mine = JSON.stringify({ pid: process.pid, started: Date.now(), host: os.hostname() });
  const deadline = Date.now() + opts.timeoutMs;
  for (; ; ) {
    try {
      fs.writeFileSync(lock, mine, { flag: "wx" });
      break;
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
      const h = readHolder(lock);
      if (stale(h, lock)) {
        const again = readHolder(lock);
        if (JSON.stringify(again) === JSON.stringify(h)) fs.rmSync(lock, { force: true });
        continue;
      }
      if (Date.now() > deadline)
        throw new Error(
          `could not write the task file: ${lock} is held by pid ${h?.pid ?? "?"} (since ${h ? new Date(h.started).toISOString() : "?"}); waited ${opts.timeoutMs / 1e3}s`
        );
      sleepMs(10 + Math.floor(Math.random() * 20));
    }
  }
  try {
    return fn();
  } finally {
    if (readHolder(lock)?.pid === process.pid) fs.rmSync(lock, { force: true });
  }
}
var seq = 0;
var apply = (text, change) => {
  if (typeof change === "function") return change(text);
  let out = text;
  for (const op of change) {
    if ("set" in op) out = setFieldsText(out, op.set);
    else if ("log" in op) out = appendLogText(out, op.log);
    else if ("history" in op) out = appendHistoryText(out, op.history);
    else if ("review" in op) out = appendReviewText(out, op.review);
    else out = op.edit(out);
  }
  return out;
};
var sig = (st) => `${st.mtimeMs}:${st.size}`;
function updateTask(file, change) {
  const lock = opts.lockFile ?? path.join(path.dirname(file), `.${path.basename(file)}.lock`);
  withLock(lock, () => {
    for (let attempt = 1; ; attempt++) {
      const st = fs.statSync(file);
      const before = fs.readFileSync(file, "utf8");
      const after = apply(before, change);
      const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.${seq++}.tmp`);
      try {
        fs.writeFileSync(tmp, after, { mode: st.mode & 511 });
        fs.chmodSync(tmp, st.mode & 511);
        if (sig(fs.statSync(file)) === sig(st)) {
          fs.renameSync(tmp, file);
          return;
        }
      } finally {
        fs.rmSync(tmp, { force: true });
      }
      if (attempt >= 3) throw new Error(`${file} keeps changing while it is being updated (saved by hand?); try again`);
    }
  });
}
function createTaskFile(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.${seq++}.tmp`);
  try {
    fs.writeFileSync(tmp, content, { mode: 420 });
    fs.linkSync(tmp, file);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}
function setFields(file, fields) {
  updateTask(file, [{ set: fields }]);
}
function appendLog(file, msg) {
  updateTask(file, [{ log: msg }]);
}
function appendLogOnce(file, msg) {
  updateTask(file, (text) => appendLogOnceText(text, msg));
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
function filesBeforePlanner(ctx, project) {
  try {
    const file = path2.join(ctx.control, ".dispatcher", "planners", `${project}.json`);
    const { before } = JSON.parse(fs2.readFileSync(file, "utf8"));
    return Array.isArray(before) ? new Set(before.map(String)) : null;
  } catch {
    return null;
  }
}
function listTasks(ctx, opts2 = {}) {
  const want = new Set(opts2.sources ?? DEFAULT_TASK_SOURCES);
  const tasks = [];
  if (want.has("project"))
    for (const p of listProjects(ctx)) {
      const dir = path2.join(p.dir, "tasks");
      const files = mdFiles(dir);
      const before = filesBeforePlanner(ctx, p.name);
      for (const f of files) {
        const task = readTask(path2.join(dir, f), p, "adhoc", opts2.withText);
        tasks.push(before && !before.has(f) ? { ...task, unplanned: true } : task);
      }
    }
  if (want.has("adhoc")) {
    const adhoc = tasksDir(ctx);
    for (const f of mdFiles(adhoc)) tasks.push(readTask(path2.join(adhoc, f), null, "adhoc", opts2.withText));
  }
  if (want.has("gardener")) {
    const dir = gardenerDir(ctx);
    for (const f of mdFiles(dir)) tasks.push(readTask(path2.join(dir, f), null, "gardener", opts2.withText));
  }
  return tasks;
}
var depRefs = (t) => {
  const d = t.fm.depends_on;
  return (Array.isArray(d) ? d : d ? [d] : []).map(String);
};
var resolveDep = (tasks, ref) => tasks.find((x) => x.name === ref) ?? tasks.find((x) => x.name.startsWith(`${ref}-`)) ?? null;
var findTask = (ctx, ref, opts2 = {}) => resolveDep(listTasks(ctx, opts2), String(ref).replace(/\.md$/, ""));

// packages/core/src/tasks/store.ts
function fileTaskStore(ctx) {
  return {
    list: (opts2) => listTasks(ctx, opts2),
    read: (file, project, source, withText) => readTask(file, project, source, withText),
    find: (ref, opts2) => findTask(ctx, ref, opts2),
    setFields,
    appendLog,
    appendLogOnce,
    update: updateTask,
    create: createTaskFile
  };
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
    name: "issue",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "tracker import",
    description: "URL of the GitHub issue an imported task came from (`https://github.com/<owner>/<repo>/issues/<n>`)."
  },
  {
    name: "project",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "tracker import",
    description: "Name of the project an imported task belongs to (a folder under `projects/`)."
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
  {
    name: "feedback_summary",
    scope: T,
    type: "boolean",
    owner: "dispatcher",
    writtenBy: "feedback",
    description: "A summary comment is owed on the PR once the rework is approved (forge without thread replies)."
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
    name: "rework_sync_tries",
    scope: T,
    type: "number",
    owner: "dispatcher",
    writtenBy: "pass",
    description: "Resolver runs started to merge the base branch before a rework builder (not a round counter)."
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
  gardener_started: "A gardener run started (`repo`, `directory`).",
  gardener_finished: "A gardener run ended, with usage (`outcome`: committed, nothing, rejected, failed or blocked; `reason` when blocked).",
  gardener_pr_expired: "A gardener pull request still open after `gardener.pr_timeout_days` was closed and its directory marked as handled (`pr`, `directory`).",
  gardener_recovered: "A gardener run interrupted by a dispatcher restart was cleaned up and started again (`pid`).",
  cmd: "A command the dispatcher ran and waited for (`kind`, `ms`, `ok`, `start`, `pass`; `task` is the task it was for, null when shared). Timing for the wait report.",
  pass: "One scheduling pass ended (`pass`, `start`, `end`, `ms`, `slots_free`, `slots_max`, `max_beat_gap_ms`).",
  worker_finished: "Legacy name of `builder_finished`; still read by metrics."
};
var EVENT_TYPES = Object.keys(EVENT_SPECS);

// packages/core/src/tasks/validate.ts
import fs3 from "node:fs";
import path3 from "node:path";
var NAME_PART = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
var FORBIDDEN_SECTION = /^##?\s+(Log|Result|Review|Findings)\b/im;
var LENS = /^[a-z][a-z0-9]{0,31}$/;
var TASK_NUM = /^[A-Za-z0-9]+-(\d{4})-/;
function slugify(title) {
  const kebab = title.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-");
  let start = 0;
  let end = kebab.length;
  while (start < end && kebab[start] === "-") start++;
  while (end > start && kebab[end - 1] === "-") end--;
  let out = kebab.slice(start, end).slice(0, 48);
  while (out.endsWith("-")) out = out.slice(0, -1);
  return out;
}
function nextTaskNumber(tasksDir2) {
  let max = 0;
  if (fs3.existsSync(tasksDir2))
    for (const f of fs3.readdirSync(tasksDir2)) {
      const m = TASK_NUM.exec(f);
      if (m && f.endsWith(".md")) max = Math.max(max, Number(m[1]));
    }
  return max + 1;
}
var oneLine = (s) => typeof s === "string" && s.trim() !== "" && !/[\r\n]/.test(s);
function section(label, v) {
  if (typeof v !== "string" || !v.trim()) return `${label} is empty`;
  if (FORBIDDEN_SECTION.test(v))
    return `${label} must not contain a "## Log", "## Result", "## Review" or "## Findings" section`;
  if (/^#{1,2}\s/m.test(v)) return `${label} must not contain "#" or "##" headings (use "###" or lower)`;
  return null;
}
function reaches(tasks, from, target) {
  const seen = /* @__PURE__ */ new Set();
  const stack = [...from];
  while (stack.length) {
    const ref = stack.pop();
    if (ref === target) return true;
    const t = resolveDep(tasks, ref);
    if (!t || seen.has(t.name)) continue;
    seen.add(t.name);
    stack.push(...depRefs(t));
  }
  return false;
}
function validateNewTask(ctx, project, input, number) {
  const fail = (error) => ({ ok: false, error });
  if (!project.id || !/^[A-Za-z0-9]+$/.test(project.id)) return fail(`project ${project.name} has no valid id`);
  if (!oneLine(input.title)) return fail("title is empty or has several lines");
  if (input.status !== void 0 && input.status !== "todo")
    return fail(`status is always "todo" for a new task (got "${input.status}")`);
  const human = input.assignee !== void 0;
  if (human && input.assignee !== "human") return fail(`assignee can only be "human" (got "${input.assignee}")`);
  if (input.check !== void 0 && !human) return fail("check is only for human tasks (assignee: human)");
  if (input.check !== void 0 && !oneLine(input.check)) return fail("check must be one non-empty line");
  if (input.audit !== void 0) {
    if (!LENS.test(input.audit))
      return fail(`audit lens must be one simple lowercase word such as "security" (got "${input.audit}")`);
    if (human) return fail("an audit task cannot be a human task");
    if (input.repo === void 0) return fail("an audit task needs a repo");
  }
  if (input.repo !== void 0) {
    if (human) return fail("a human task has no repo");
    if (path3.isAbsolute(input.repo) || /^[A-Za-z]:[\\/]/.test(input.repo) || /^[~\\]/.test(input.repo))
      return fail(`repo must be a folder name under .repos/ or ".", never a path (got "${input.repo}")`);
    if (input.repo !== "." && !NAME_PART.test(input.repo))
      return fail(`repo must be a folder name under .repos/ or "." (got "${input.repo}")`);
    if (input.repo.includes("..")) return fail(`repo must be a folder name under .repos/ or "." (got "${input.repo}")`);
  }
  if (input.overlap !== void 0 && !["serialize", "off"].includes(input.overlap))
    return fail(`overlap is "serialize" or "off" (got "${input.overlap}")`);
  if (input.merge !== void 0 && !["auto", "manual"].includes(input.merge))
    return fail(`merge is "auto" or "manual" (got "${input.merge}")`);
  for (const t of input.touches ?? [])
    if (!oneLine(t) || /[,[\]]/.test(t))
      return fail(`touches entry "${t}" is empty or has a comma, bracket or newline`);
  for (const [label, v] of [
    ["Goal", input.goal],
    ["Details", input.details],
    ["Acceptance criteria", input.acceptance]
  ]) {
    const bad = section(label, v);
    if (bad) return fail(bad);
  }
  if (input.notes !== void 0 && input.notes.trim() !== "") {
    if (human) return fail("a human task has no Implementation notes (its Details are the steps)");
    const bad = section("Implementation notes", input.notes);
    if (bad) return fail(bad);
  }
  const slug = slugify(input.title);
  if (!slug) return fail("title has no letters or digits to build the file name from");
  const dir = path3.join(project.dir, "tasks");
  const num = number ?? nextTaskNumber(dir);
  if (num > 9999) return fail("the project has no task numbers left");
  const name = `${project.id}-${String(num).padStart(4, "0")}-${slug}`;
  const file = path3.join(dir, `${name}.md`);
  if (path3.dirname(path3.resolve(file)) !== path3.resolve(dir)) return fail("the task file would be outside the project");
  const tasks = fileTaskStore(ctx).list();
  const own = tasks.filter((t) => t.project?.name === project.name);
  const deps = [];
  for (const ref of input.depends_on ?? []) {
    if (!NAME_PART.test(ref)) return fail(`depends_on entry "${ref}" is not a task name`);
    const hit = resolveDep(own, ref) ?? tasks.find((t) => t.name === ref) ?? (/^T\d{5,}$/.test(ref) ? resolveDep(
      tasks.filter((t) => !t.project),
      ref
    ) : null);
    if (!hit) return fail(`depends_on "${ref}" is not a task of this project nor an existing task by name`);
    if (hit.name === name) return fail(`task depends on itself ("${ref}")`);
    deps.push(ref);
  }
  if (reaches(tasks, deps, name)) return fail(`depends_on would create a cycle through ${name}`);
  const fm = [
    "status: todo",
    ...human ? ["assignee: human"] : [],
    ...input.repo !== void 0 ? [`repo: ${input.repo}`] : [],
    `depends_on: [${deps.join(", ")}]`,
    ...input.audit !== void 0 ? [`audit: ${input.audit}`] : [],
    ...input.touches?.length ? [`touches: [${input.touches.map((t) => t.trim()).join(", ")}]`] : [],
    ...input.overlap !== void 0 ? [`overlap: ${input.overlap}`] : [],
    ...input.merge !== void 0 ? [`merge: ${input.merge}`] : [],
    ...input.check !== void 0 ? [`check: ${input.check.trim()}`] : []
  ];
  const notes = input.notes?.trim() ? `
## Implementation notes
${input.notes.trim()}
` : "";
  const text = `---
${fm.join("\n")}
---

# ${input.title.trim()}

## Goal
${input.goal.trim()}

## Details
${input.details.trim()}

## Acceptance criteria
${input.acceptance.trim()}
${notes}`;
  return { ok: true, name, file, text };
}
function addTask(ctx, projectName, input) {
  if (!NAME_PART.test(projectName)) return { ok: false, error: `"${projectName}" is not a project name` };
  const project = listProjects(ctx).find((p) => p.name === projectName);
  if (!project) return { ok: false, error: `no project "${projectName}"` };
  let number;
  for (let attempt = 0; attempt < 5; attempt++) {
    const r2 = validateNewTask(ctx, project, input, number);
    if (!r2.ok) return r2;
    try {
      fileTaskStore(ctx).create(r2.file, r2.text);
      return r2;
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
      number = nextTaskNumber(path3.dirname(r2.file));
    }
  }
  return { ok: false, error: "could not find a free task number" };
}

// packages/core/src/locations/index.ts
import fs4 from "node:fs";
import path4 from "node:path";
var isFactoryFolder = (d) => fs4.existsSync(path4.join(d, "config.yml")) && fs4.existsSync(path4.join(d, "projects"));
function locatePluginRoot(o) {
  const env = o.env ?? process.env;
  return env.CLAUDE_PLUGIN_ROOT ? path4.resolve(env.CLAUDE_PLUGIN_ROOT) : path4.resolve(o.bundleDir, "..");
}
function locateFactory(o) {
  const env = o.env ?? process.env;
  const cwd = o.cwd ?? process.cwd();
  const root = locatePluginRoot(o);
  if (env.FACTORY_CONTROL) return path4.resolve(env.FACTORY_CONTROL);
  if (isFactoryFolder(cwd)) return cwd;
  const sibling = path4.join(root, "..", "factory-control");
  if (fs4.existsSync(sibling)) return path4.resolve(sibling);
  const sample = path4.join(root, "..", "..", "examples", "factory");
  if (fs4.existsSync(sample)) return path4.resolve(sample);
  return root;
}
function locateWorkspace(factory, env = process.env) {
  if (env.FACTORY_WORKSPACE) return path4.resolve(env.FACTORY_WORKSPACE);
  for (let d = path4.resolve(factory); ; d = path4.dirname(d)) {
    if (fs4.existsSync(path4.join(d, ".repos"))) return d;
    if (path4.dirname(d) === d) return null;
  }
}
function locate(o) {
  const factory = locateFactory(o);
  return { pluginRoot: locatePluginRoot(o), factory, workspaceRoot: locateWorkspace(factory, o.env) };
}

// packages/sf/src/journal.ts
import fs5 from "node:fs";
import path6 from "node:path";

// packages/sf/src/lib-config.ts
import path5 from "node:path";
import { fileURLToPath } from "node:url";
var LOC = locate({ bundleDir: path5.dirname(fileURLToPath(import.meta.url)) });
var ROOT = LOC.pluginRoot;
var WORKSPACE = LOC.workspaceRoot ?? path5.dirname(LOC.factory);
var CONTROL = LOC.factory;
var TASKS_DIR = path5.join(CONTROL, "tasks");
var PROJECTS_DIR = path5.join(CONTROL, "projects");
var CONFIG_FILE = path5.join(CONTROL, "config.yml");
var STATE = path5.join(CONTROL, ".dispatcher");
configureTaskWriter({ lockFile: path5.join(STATE, "writer.lock") });
var BUILDERS = path5.join(STATE, "builders");
var LOGS = path5.join(STATE, "logs");
var LOCK = path5.join(STATE, "lock");
var BEAT = path5.join(STATE, "heartbeat");
var EVENTS = path5.join(STATE, "events.jsonl");
var ELIGIBLE = path5.join(STATE, "eligible.json");
var JOURNAL = path5.join(STATE, "journal");
var METRICS_MD = path5.join(STATE, "metrics.md");

// packages/sf/src/pr-summary.ts
var SUMMARY_SECTIONS = ["What changed", "How it was checked", "Notes for the reviewer"];
var REQUIRED = ["What changed", "How it was checked"];
var SUMMARY_FORMAT = 'a summary for a task with a repo has the sections "## What changed" (a few bullets), "## How it was checked" (the commands run and their results, and anything not run) and optionally "## Notes for the reviewer", in this order, with no text before the first heading; give it with `--summary -` on stdin';
function parseSummary(text) {
  const out = {};
  let key = null;
  let last = -1;
  const fail = (why) => ({ error: `${why}; ${SUMMARY_FORMAT}` });
  for (const line of text.split("\n")) {
    const h = /^#{2,3}[ \t]+(.*?)[ \t]*$/.exec(line);
    if (h) {
      const i = SUMMARY_SECTIONS.indexOf(h[1]);
      if (i < 0) return fail(`unknown heading "## ${h[1]}"`);
      if (i <= last) return fail(`heading "## ${h[1]}" is repeated or out of order`);
      last = i;
      key = h[1];
      out[key] = "";
    } else if (key) out[key] += `${line}
`;
    else if (line.trim()) return fail(`text before the first heading: "${line.trim().slice(0, 40)}"`);
  }
  for (const r2 of REQUIRED) {
    if (!(r2 in out)) return fail(`missing section "## ${r2}"`);
    if (!out[r2]?.trim()) return fail(`section "## ${r2}" is empty`);
  }
  return { ok: Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.trim()])) };
}

// packages/sf/src/journal.ts
var store = fileTaskStore({ control: CONTROL });
var ROLES = ["builder", "reviewer", "resolver", "planner", "auditor", "gardener"];
var isRole = (s) => ROLES.includes(String(s));
var MAX_LINE_BYTES = 4096;
var MAX_TEXT = 2e3;
var MAX_REF = 300;
var SEVERITIES = ["must-fix", "nit", "info"];
var AUDIT_SEVERITIES = ["critical", "high", "medium", "low", "info"];
var VALIDATION_STATES = ["confirmed", "unverified"];
var VERDICTS = ["approved", "changes_requested"];
var ENTRY_TYPES = {
  log: { required: ["text"], optional: [] },
  assumption: { required: ["text"], optional: [] },
  decision: { required: ["text"], optional: [] },
  finding: { required: ["severity", "text"], optional: ["file", "line"] },
  // an auditor's `finding` verb (VERB_TYPE): a structured finding that ends up in the task's `## Findings`
  audit_finding: { required: ["severity", "file", "evidence", "fix"], optional: ["line"] },
  // a reviewer's `validate` verb (VERB_TYPE): the state of one audit finding, by its number in `## Findings`
  finding_validation: { required: ["finding", "state", "reason"], optional: [] },
  verdict: { required: ["verdict", "sha"], optional: [] },
  result: { required: ["summary"], optional: [] },
  blocked: { required: ["reason"], optional: [] }
};
var FIELD_KIND = {
  text: "text",
  summary: "text",
  reason: "text",
  file: "ref",
  evidence: "text",
  fix: "text",
  sha: "ref",
  line: "line",
  severity: "severity",
  verdict: "verdict",
  finding: "line",
  state: "state"
};
var ENVELOPE = ["type", "ts", "run", "role"];
var LEGACY = { result: ["pr"] };
var ROLE_VERBS = {
  builder: ["log", "assumption", "decision", "result", "blocked"],
  reviewer: ["log", "finding", "validate", "verdict"],
  resolver: ["log", "blocked"],
  planner: ["log", "assumption", "decision"],
  auditor: ["log", "finding", "assumption", "decision", "result", "blocked"],
  gardener: ["log", "assumption", "decision", "result", "blocked"]
};
var VERB_TYPE = {
  auditor: { finding: "audit_finding" },
  reviewer: { validate: "finding_validation" }
};
var entryTypeOf = (role, verb) => VERB_TYPE[role]?.[verb] ?? verb;
var ROLE_REGISTRY = {
  builder: { journal: ROLE_VERBS.builder, direct: [] },
  reviewer: { journal: ROLE_VERBS.reviewer, direct: [] },
  resolver: { journal: ROLE_VERBS.resolver, direct: [] },
  planner: { journal: ROLE_VERBS.planner, direct: ["task add"] },
  auditor: { journal: ROLE_VERBS.auditor, direct: [] },
  gardener: { journal: ROLE_VERBS.gardener, direct: [] }
};
function validateEntry(e) {
  if (!e || typeof e !== "object" || Array.isArray(e)) return "not an object";
  const o = e;
  const spec = typeof o.type === "string" ? ENTRY_TYPES[o.type] : void 0;
  if (!spec) return `unknown entry type ${JSON.stringify(o.type)}`;
  for (const k of ["ts", "run"]) if (typeof o[k] !== "string" || !o[k]) return `missing ${k}`;
  if (!isRole(o.role)) return "missing or unknown role";
  for (const k of Object.keys(o))
    if (!ENVELOPE.includes(k) && !LEGACY[o.type]?.includes(k) && !spec.required.includes(k) && !spec.optional.includes(k))
      return `unknown field ${k} for ${o.type}`;
  for (const k of spec.required) if (o[k] === void 0 || o[k] === "") return `${o.type} needs ${k}`;
  for (const k of [...spec.required, ...spec.optional]) {
    const v = o[k];
    if (v === void 0) continue;
    switch (FIELD_KIND[k]) {
      case "text":
        if (typeof v !== "string" || v.length > MAX_TEXT) return `${k} is not text of at most ${MAX_TEXT} characters`;
        break;
      case "ref":
        if (typeof v !== "string" || v.length > MAX_REF) return `${k} is not text of at most ${MAX_REF} characters`;
        break;
      case "line":
        if (!Number.isInteger(v) || v < 1 || v > 1e7) return "line is not a positive integer";
        break;
      case "severity":
        {
          const allowed = o.type === "audit_finding" ? AUDIT_SEVERITIES : SEVERITIES;
          if (!allowed.includes(v)) return `severity must be ${allowed.join("|")}`;
        }
        break;
      case "state":
        if (!VALIDATION_STATES.includes(v))
          return `state must be ${VALIDATION_STATES.join("|")}`;
        break;
      case "verdict":
        if (!VERDICTS.includes(v)) return `verdict must be ${VERDICTS.join("|")}`;
        break;
    }
  }
  if (o.type === "audit_finding" && /[`\r\n]/.test(String(o.file)))
    return "file must not contain a backtick or a line break";
  if (o.type === "audit_finding" && o.line !== void 0 && (o.file === "." || /\/$/.test(String(o.file))))
    return "line is only allowed with a file, not with a folder or the whole repo (.)";
  return null;
}
function appendEntry(journal, entry) {
  const line = JSON.stringify(entry);
  if (Buffer.byteLength(line) > MAX_LINE_BYTES) throw new Error(`entry is larger than ${MAX_LINE_BYTES} bytes`);
  fs5.mkdirSync(path6.dirname(journal), { recursive: true });
  let prefix = "";
  try {
    const fd = fs5.openSync(journal, "r");
    try {
      const size = fs5.fstatSync(fd).size;
      if (size > 0) {
        const b = Buffer.alloc(1);
        fs5.readSync(fd, b, 0, 1, size - 1);
        if (b[0] !== 10) prefix = "\n";
      }
    } finally {
      fs5.closeSync(fd);
    }
  } catch {
  }
  fs5.appendFileSync(journal, `${prefix}${line}
`, { mode: 420 });
}

// packages/sf/src/agent-cli.ts
var FLAGS = {
  text: "text",
  severity: "severity",
  file: "file",
  line: "line",
  evidence: "evidence",
  fix: "fix",
  verdict: "verdict",
  sha: "sha",
  summary: "summary",
  reason: "reason",
  finding: "finding",
  state: "state"
};
var TEXT_FIELDS = ["text", "summary", "reason", "evidence", "fix"];
var OBSOLETE = ["pr"];
var IGNORED = ["task", "project", "role", "run", "journal"];
var usage = (role) => isRole(role) ? ROLE_VERBS[role].map((v) => {
  const s = ENTRY_TYPES[entryTypeOf(role, v)];
  return `  ${v} ${s.required.map((f) => `--${f} <${f}>`).join(" ")}${s.optional.map((f) => ` [--${f} <${f}>]`).join("")}`;
}).join("\n") : `roles: ${Object.keys(ROLE_VERBS).join(", ")}`;
function runAgentCli(argv, io) {
  const refuse = (msg) => ({ code: 2, out: `refused: ${msg}
` });
  const [roleArg, verb, ...rest] = argv;
  if (!roleArg || !isRole(roleArg)) return refuse(`first argument is a role (${Object.keys(ROLE_VERBS).join("|")})`);
  const role = roleArg;
  if (!verb) return refuse(`give a verb:
${usage(role)}`);
  if (!ROLE_VERBS[role].includes(verb)) return refuse(`a ${role} cannot use "${verb}"; allowed:
${usage(role)}`);
  const { FACTORY_TASK: task, FACTORY_ROLE: envRole, FACTORY_RUN: run, FACTORY_JOURNAL: journal } = io.env;
  if (!task || !run || !journal)
    return refuse("FACTORY_TASK, FACTORY_RUN and FACTORY_JOURNAL are not set; this is not a dispatched agent");
  if (envRole !== role) return refuse(`this agent is a ${envRole ?? "?"}, not a ${role}`);
  const type = entryTypeOf(role, verb);
  const spec = ENTRY_TYPES[type];
  const fields = {};
  const plain = [];
  const notes = [];
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    const m = a.match(/^--([a-z-]+)(?:=([\s\S]*))?$/);
    if (!m) {
      plain.push(a);
      continue;
    }
    const name = m[1];
    const value = m[2] !== void 0 ? m[2] : rest[++i];
    if (IGNORED.includes(name)) {
      notes.push(`--${name} ignored (the environment decides the task)`);
      continue;
    }
    if (OBSOLETE.includes(name) && verb === "result") {
      notes.push(`--${name} ignored (the dispatcher opens and records the pull request)`);
      continue;
    }
    const field = FLAGS[name];
    if (!field || !(spec.required.includes(field) || spec.optional.includes(field)))
      return refuse(`--${name} is not a flag of ${verb}:
${usage(role)}`);
    if (value === void 0) return refuse(`--${name} needs a value`);
    fields[field] = field === "line" || field === "finding" ? Number(value) : value;
  }
  for (const f of TEXT_FIELDS) if (fields[f] === "-") fields[f] = io.stdin().replace(/\s+$/, "");
  const textField = TEXT_FIELDS.find((f) => spec.required.includes(f));
  if (plain.length && textField && fields[textField] === void 0) fields[textField] = plain.join(" ");
  else if (plain.length) return refuse(`unexpected argument "${plain[0]}"`);
  if (role === "builder" && verb === "result" && io.env.FACTORY_PR_SUMMARY === "1") {
    const p = parseSummary(String(fields.summary ?? ""));
    if ("error" in p) return refuse(`--summary: ${p.error}`);
  }
  for (const f of [...TEXT_FIELDS, "file"]) if (typeof fields[f] === "string") fields[f] = redact(fields[f]);
  const entry = { type, ts: (io.now?.() ?? /* @__PURE__ */ new Date()).toISOString(), run, role, ...fields };
  const bad = validateEntry(entry);
  if (bad) return refuse(bad.replace(type, verb));
  try {
    appendEntry(journal, entry);
  } catch (e) {
    return refuse(
      e instanceof Error && /larger than/.test(e.message) ? `entry is larger than ${MAX_LINE_BYTES} bytes` : `cannot write the journal: ${e instanceof Error ? e.message : String(e)}`
    );
  }
  return { code: 0, out: `${[`ok: ${verb} recorded`, ...notes].join("; ")}
` };
}

// packages/sf/src/planner-cli.ts
var VERBS = [...ROLE_REGISTRY.planner.direct, ...ROLE_REGISTRY.planner.journal];
var plannerUsage = `  task add --title <title> [--repo <name|.>] [--depends-on <a,b>] [--touches <a,b>] [--assignee human] [--check <cmd>] [--audit <lens>]
           --goal <text> --details <text> --acceptance <text>   (one text may be "-": read from stdin;
           or --body - with "## Goal", "## Details" and "## Acceptance criteria" and an optional
           "## Implementation notes" sections on stdin; or --notes <text>)
  log <text>
  assumption <text>
  decision <text>`;
var FLAGS2 = [
  "title",
  "repo",
  "depends-on",
  "touches",
  "assignee",
  "check",
  "audit",
  "goal",
  "details",
  "acceptance",
  "notes",
  "body"
];
var IGNORED2 = ["task", "project", "role", "run", "journal", "status-note"];
var list = (v) => v.split(",").map((x) => x.trim()).filter(Boolean);
function parseBody(text) {
  const out = {};
  let key = null;
  for (const line of text.split("\n")) {
    const m = /^## (Goal|Details|Acceptance criteria|Implementation notes)\s*$/.exec(line);
    if (m) {
      key = m[1] === "Acceptance criteria" ? "acceptance" : m[1] === "Implementation notes" ? "notes" : m[1].toLowerCase();
      out[key] = "";
    } else if (key) out[key] += `${line}
`;
    else if (line.trim()) throw new Error(`--body: text before the first section: "${line.trim().slice(0, 40)}"`);
  }
  return out;
}
function runPlannerCli(argv, io) {
  const refuse = (msg) => ({
    code: 2,
    out: `refused: ${msg}
`
  });
  const [a, b, ...more] = argv;
  if (a !== "task") return runAgentCli(["planner", ...argv], io);
  if (b !== "add") return refuse(`a planner can only "task add"; allowed:
${VERBS.join(", ")}
${plannerUsage}`);
  const { FACTORY_TASK: project, FACTORY_ROLE: role, FACTORY_RUN: run, FACTORY_JOURNAL: journal } = io.env;
  const control = io.env.FACTORY_CONTROL;
  if (!project || !run || !journal || !control)
    return refuse(
      "FACTORY_TASK, FACTORY_RUN, FACTORY_JOURNAL and FACTORY_CONTROL are not set; this is not a dispatched planner"
    );
  if (role !== "planner") return refuse(`this agent is a ${role ?? "?"}, not a planner`);
  const v = {};
  const notes = [];
  for (let i = 0; i < more.length; i++) {
    const m = more[i].match(/^--([a-z-]+)(?:=([\s\S]*))?$/);
    if (!m) return refuse(`unexpected argument "${more[i]}"`);
    const name = m[1];
    const value = m[2] !== void 0 ? m[2] : more[++i];
    if (IGNORED2.includes(name)) {
      notes.push(`--${name} ignored (the environment decides the project)`);
      continue;
    }
    if (!FLAGS2.includes(name)) return refuse(`--${name} is not a flag of task add:
${plannerUsage}`);
    if (value === void 0) return refuse(`--${name} needs a value`);
    v[name] = v[name] !== void 0 && (name === "depends-on" || name === "touches") ? `${v[name]},${value}` : value;
  }
  let stdin = null;
  const readStdin = () => stdin ??= io.stdin();
  try {
    if (v.body === "-") {
      for (const [k, t] of Object.entries(parseBody(readStdin()))) if (v[k] === void 0) v[k] = t;
      delete v.body;
    } else if (v.body !== void 0) return refuse('--body only takes "-" (stdin)');
    const dashed = ["goal", "details", "acceptance", "notes"].filter((k) => v[k] === "-");
    if (dashed.length > 1)
      return refuse('only one of --goal/--details/--acceptance/--notes can be "-"; use --body - for several sections');
    for (const k of dashed) v[k] = readStdin();
  } catch (e) {
    return refuse(e instanceof Error ? e.message : String(e));
  }
  const input = {
    title: v.title ?? "",
    goal: v.goal ?? "",
    details: v.details ?? "",
    acceptance: v.acceptance ?? "",
    ...v.notes !== void 0 ? { notes: v.notes } : {},
    ...v.repo !== void 0 ? { repo: v.repo } : {},
    ...v["depends-on"] !== void 0 ? { depends_on: list(v["depends-on"]) } : {},
    ...v.touches !== void 0 ? { touches: list(v.touches) } : {},
    ...v.assignee !== void 0 ? { assignee: v.assignee } : {},
    ...v.check !== void 0 ? { check: v.check } : {},
    ...v.audit !== void 0 ? { audit: v.audit } : {}
  };
  let r2;
  try {
    r2 = addTask({ control }, project, input);
  } catch (e) {
    return refuse(`cannot write the task: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (!r2.ok) return refuse(r2.error);
  try {
    appendEntry(journal, {
      type: "log",
      ts: (/* @__PURE__ */ new Date()).toISOString(),
      run,
      role: "planner",
      text: `added task ${r2.name}`
    });
  } catch {
  }
  return { code: 0, out: `${[`ok: added ${r2.name}`, ...notes].join("; ")}
` };
}

// packages/sf/src/sf-planner.ts
var r = runPlannerCli(process.argv.slice(2), {
  env: process.env,
  stdin: () => fs6.readFileSync(0, "utf8")
});
(r.code ? process.stderr : process.stdout).write(r.out);
process.exitCode = r.code;
