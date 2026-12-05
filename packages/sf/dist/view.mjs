// packages/sf/src/view.ts
import fs16 from "node:fs";
import path14 from "node:path";
import { spawn as spawn2 } from "node:child_process";
import { fileURLToPath as fileURLToPath2 } from "node:url";

// packages/core/src/config/defaults.ts
var EFFORTS = ["low", "medium", "high", "xhigh", "max"];
var DEFAULTS = {
  dispatcher: {
    poll_interval_minutes: 1,
    max_parallel_workers: 3,
    stale_doing_hours: 2,
    paused: false,
    command_timeout_seconds: 120,
    min_free_mb: 256,
    max_pass_failures: 10,
    exit_when_idle: false
  },
  git: { branch_prefix: "task/", worktree_dir: ".worktrees", open_pr: true, draft_pr: false, base_branch: null },
  recovery: { enabled: true, max_retries: 3, backoff_minutes: 10, breaker_failures: 3, breaker_minutes: 30 },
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
      ".oxlintrc.json"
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
  ci: { max_rounds: 3 },
  setup: {},
  fixups: {},
  budget: { default_max_tokens: null, default_max_usd: null },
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
  workers: {
    run_tests: true,
    on_ambiguity: "assume",
    max_task_hours: 4,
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
      sections[section2] ??= {};
      continue;
    }
    if (section2 && indent.length > 0) sections[section2][key] = parseScalar(value);
  }
  cfg.warnings = [];
  for (const [sec, key] of [
    ["workers", "effort"],
    ["reviewer", "effort"],
    ["planner", "effort"]
  ]) {
    const target = cfg[sec];
    const v = target[key];
    if (v != null && !EFFORTS.includes(String(v))) {
      cfg.warnings.push(`config: ${sec}.${key} is "${v}", expected one of ${EFFORTS.join(", ")}; ignoring it`);
      target[key] = null;
    }
  }
  const rc = cfg.reviewer.run_checks;
  if (rc === true) cfg.reviewer.run_checks = "when_no_ci";
  else if (rc === false) cfg.reviewer.run_checks = "never";
  else if (!["always", "when_no_ci", "never"].includes(String(rc))) {
    cfg.warnings.push(`config: reviewer.run_checks is "${rc}", expected always, when_no_ci or never; using when_no_ci`);
    cfg.reviewer.run_checks = "when_no_ci";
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
  return cfg;
}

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
  for (const [k2, v] of Object.entries(fields)) {
    if (v === null || v === void 0) continue;
    const re = new RegExp(`^${k2}:.*$`, "m");
    block = re.test(block) ? block.replace(re, () => `${k2}: ${fmtValue(v)}`) : `${block}
${k2}: ${fmtValue(v)}`;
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
import fs2 from "node:fs";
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
    const h = JSON.parse(fs2.readFileSync(lock, "utf8"));
    return typeof h.pid === "number" ? h : null;
  } catch {
    return null;
  }
}
var stale = (h, lock) => {
  if (!h) {
    try {
      return Date.now() - fs2.statSync(lock).mtimeMs > opts.staleMs;
    } catch {
      return false;
    }
  }
  if (h.host === os.hostname() && !alive(h.pid)) return true;
  return Date.now() - h.started > opts.staleMs;
};
function withLock(lock, fn) {
  fs2.mkdirSync(path.dirname(lock), { recursive: true });
  const mine = JSON.stringify({ pid: process.pid, started: Date.now(), host: os.hostname() });
  const deadline = Date.now() + opts.timeoutMs;
  for (; ; ) {
    try {
      fs2.writeFileSync(lock, mine, { flag: "wx" });
      break;
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
      const h = readHolder(lock);
      if (stale(h, lock)) {
        const again = readHolder(lock);
        if (JSON.stringify(again) === JSON.stringify(h)) fs2.rmSync(lock, { force: true });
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
    if (readHolder(lock)?.pid === process.pid) fs2.rmSync(lock, { force: true });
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
      const st = fs2.statSync(file);
      const before = fs2.readFileSync(file, "utf8");
      const after = apply(before, change);
      const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.${seq++}.tmp`);
      try {
        fs2.writeFileSync(tmp, after, { mode: st.mode & 511 });
        fs2.chmodSync(tmp, st.mode & 511);
        if (sig(fs2.statSync(file)) === sig(st)) {
          fs2.renameSync(tmp, file);
          return;
        }
      } finally {
        fs2.rmSync(tmp, { force: true });
      }
      if (attempt >= 3) throw new Error(`${file} keeps changing while it is being updated (saved by hand?); try again`);
    }
  });
}
function setFields(file, fields) {
  updateTask(file, [{ set: fields }]);
}
function appendLog(file, msg) {
  updateTask(file, [{ log: msg }]);
}

// packages/core/src/tasks/files.ts
import fs3 from "node:fs";
import path2 from "node:path";

// packages/core/src/tasks/types.ts
var PRIORITIES = ["low", "medium", "high", "critical"];
var PROJECT_STATUSES = ["draft", "planning", "active", "paused", "done", "cancelled"];

// packages/core/src/tasks/files.ts
var projectsDir = (ctx2) => path2.join(ctx2.control, "projects");
var tasksDir = (ctx2) => path2.join(ctx2.control, "tasks");
var mdFiles = (dir) => fs3.existsSync(dir) ? fs3.readdirSync(dir).filter((x) => x.endsWith(".md")).sort() : [];
function listProjects(ctx2) {
  const root = projectsDir(ctx2);
  if (!fs3.existsSync(root)) return [];
  const out = [];
  for (const d of fs3.readdirSync(root).sort()) {
    const dir = path2.join(root, d);
    const file = path2.join(dir, "project.md");
    if (!fs3.existsSync(file)) continue;
    const text = fs3.readFileSync(file, "utf8");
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
function readTask(full, project = null) {
  const text = fs3.readFileSync(full, "utf8");
  const file = path2.basename(full);
  return {
    name: file.replace(/\.md$/, ""),
    file: full,
    fm: parseFrontmatter(text),
    title: (text.match(/^# (.+)$/m) || [])[1] || file,
    project
  };
}
function listTasks(ctx2) {
  const tasks = [];
  for (const p of listProjects(ctx2)) {
    const dir = path2.join(p.dir, "tasks");
    for (const f of mdFiles(dir)) tasks.push(readTask(path2.join(dir, f), p));
  }
  const adhoc = tasksDir(ctx2);
  for (const f of mdFiles(adhoc)) tasks.push(readTask(path2.join(adhoc, f), null));
  return tasks;
}
var depRefs = (t) => {
  const d = t.fm.depends_on;
  return (Array.isArray(d) ? d : d ? [d] : []).map(String);
};
var resolveDep = (tasks, ref) => tasks.find((x) => x.name === ref) ?? tasks.find((x) => x.name.startsWith(`${ref}-`)) ?? null;
var findTask = (ctx2, ref) => resolveDep(listTasks(ctx2), String(ref).replace(/\.md$/, ""));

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
  builder_started: "A builder started (`round`, `reason`).",
  scout_started: "A scout started.",
  review_started: "A reviewer started (`round`, `sha`).",
  resolver_started: "A conflict resolver started (`files`, `round`).",
  planner_started: "A project planner started.",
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
  worker_finished: "Legacy name of `builder_finished`; still read by metrics."
};
var EVENT_TYPES = Object.keys(EVENT_SPECS);

// packages/core/src/tasks/phase.ts
var PR_STATE_MAX_AGE_MS = 6e5;
function taskPhase(task, ctx2) {
  const fm = task.fm;
  const ag = ctx2.agents ?? {};
  switch (fm.status) {
    case "done":
      return { phase: "done" };
    case "cancelled":
      return { phase: "cancelled" };
    case "blocked":
      return { phase: "blocked", blocked_reason: fm.blocked_reason ? String(fm.blocked_reason) : void 0 };
    case "doing":
      return { phase: "building" };
    case "review": {
      if (ag.resolver) return { phase: "resolving", resolverRunning: true };
      const approved = fm.review_verdict === "approved";
      const seen = ctx2.pr;
      if (approved && seen && seen.state === "CONFLICTING" && seen.sha === fm.reviewed_sha && (ctx2.now ?? Date.now()) - seen.at < PR_STATE_MAX_AGE_MS)
        return { phase: "resolving", resolverRunning: false };
      if (approved) return { phase: "approved_waiting_merge" };
      if (fm.review_verdict === "sent_back" || fm.review_verdict === "changes_requested")
        return { phase: "rework_queued", reason: "review" };
      if (fm.review_verdict === "pending") return { phase: "reviewing" };
      if (fm.pr && (fm.ci_state === "pending" || fm.ci_state === "red")) return { phase: "awaiting_ci" };
      return { phase: "awaiting_review" };
    }
    case "todo":
    default: {
      if (ctx2.unmetDeps.length) return { phase: "waiting_deps", deps: ctx2.unmetDeps };
      if (ctx2.human) return { phase: "human_step" };
      if (Number(fm.rework_round) > 0 || Number(fm.ci_round) > 0 || fm.rework_reason)
        return { phase: "rework_queued", reason: fm.rework_reason ? String(fm.rework_reason) : "review" };
      if (ctx2.heldBy) return { phase: "held", by: ctx2.heldBy };
      return { phase: "eligible" };
    }
  }
}

// packages/core/src/tasks/records.ts
var LOG_RECORD_KINDS = ["assumption", "decision"];
function logBody(markdown) {
  const lines = markdown.split(/\r?\n/);
  const start = lines.findIndex((l) => l.trimEnd() === "## Log");
  if (start === -1) return [];
  const out = [];
  for (const l of lines.slice(start + 1)) {
    if (l.startsWith("## ")) break;
    out.push(l);
  }
  return out;
}
var STAMP = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/;
function parseLogRecord(line) {
  if (!line.startsWith("- ")) return null;
  let rest = line.slice(2);
  let ts2 = "";
  const stamp = rest.slice(0, 16);
  if (STAMP.test(stamp) && rest[16] === " ") {
    ts2 = stamp;
    rest = rest.slice(17);
  }
  for (const kind of LOG_RECORD_KINDS) {
    const prefix = `${kind}:`;
    if (rest.startsWith(prefix)) {
      const text = rest.slice(prefix.length).trim();
      return text === "" ? null : { kind, ts: ts2, text };
    }
  }
  return null;
}
function logRecords(markdown) {
  const out = [];
  for (const l of logBody(markdown)) {
    const r = parseLogRecord(l);
    if (r) out.push(r);
  }
  return out;
}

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
  const t = s.trim();
  if (t === "" || /[\s`]/.test(t)) return null;
  const colon = t.indexOf(":");
  const file = colon === -1 ? t : t.slice(0, colon);
  const tail = colon === -1 ? "" : t.slice(colon + 1);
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
  const num = line.slice(prefix.length, end);
  if (!num) return null;
  let rest = line.slice(end);
  let date;
  if (rest.startsWith(" (")) {
    const close = rest.indexOf(")");
    if (close !== -1) {
      date = rest.slice(2, close);
      rest = rest.slice(close + 1);
    }
  }
  const t = rest.trim();
  if (t === "") return [line, num, date, void 0];
  if (!t.startsWith("- ") && t !== "-") return null;
  return [line, num, date, t.slice(1).trim()];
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
function reviewCounts(rounds) {
  let mustFix = 0;
  let nits = 0;
  let withMust = 0;
  for (const r of rounds) {
    const m = r.findings.filter((f) => f.severity === "must-fix").length;
    mustFix += m;
    nits += r.findings.filter((f) => f.severity === "nit").length;
    if (m > 0) withMust++;
  }
  return { rounds: rounds.length, mustFix, nits, roundsWithMustFix: withMust };
}

// packages/core/src/repos/resolve.ts
import fs4 from "node:fs";
import path3 from "node:path";
var GITHUB_URL = /^(?:https?:\/\/(?:www\.)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([^/\s]+)\/([^/\s]+?)(?:\.git)?\/*$/i;
function repoPathFor(ref, workspaceRoot) {
  const value = ref.trim();
  if (!value) return null;
  const gh = GITHUB_URL.exec(value);
  if (gh) {
    const name = gh[2];
    if (!name || name === "." || name === "..") return null;
    return { path: path3.join(workspaceRoot, ".repos", name), kind: "url", name, url: value };
  }
  if (value === ".") return { path: path3.resolve(workspaceRoot), kind: "path" };
  if (path3.isAbsolute(value)) return { path: path3.resolve(value), kind: "path" };
  if (/^[A-Za-z0-9._-]+\/*$/.test(value)) {
    const name = value.replace(/\/+$/, "");
    if (name === "." || name === "..") return null;
    return { path: path3.join(workspaceRoot, ".repos", name), kind: "name", name };
  }
  return null;
}
function resolveRepo(ref, workspaceRoot) {
  const mapped = repoPathFor(ref, workspaceRoot);
  if (!mapped) {
    return {
      ref,
      path: "",
      exists: false,
      isGit: false,
      ok: false,
      error: `invalid repo reference "${ref}": use a repo name, a GitHub URL or an absolute path`
    };
  }
  const exists = isDir(mapped.path);
  const isGit = exists && fs4.existsSync(path3.join(mapped.path, ".git"));
  const base = { ref, path: mapped.path, exists, isGit };
  if (exists && isGit) return { ...base, ok: true };
  let error;
  if (!exists) {
    if (mapped.kind === "path") error = `repo path ${mapped.path} does not exist: fix the path in repo:`;
    else {
      const clone = mapped.url ? `git clone ${mapped.url} ${mapped.path}` : `git clone <url> ${mapped.path}`;
      error = `repo "${mapped.name}" is not cloned at ${mapped.path}: clone it (${clone}) or fix the name in repo:`;
    }
  } else error = `${mapped.path} exists but is not a git repo: clone the repo there or fix repo:`;
  return { ...base, ok: false, error };
}
function isDir(p) {
  try {
    return fs4.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

// packages/core/src/locations/index.ts
import fs5 from "node:fs";
import path4 from "node:path";
var isFactoryFolder = (d) => fs5.existsSync(path4.join(d, "config.yml")) && fs5.existsSync(path4.join(d, "projects"));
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
  if (fs5.existsSync(sibling)) return path4.resolve(sibling);
  const sample = path4.join(root, "..", "..", "examples", "factory");
  if (fs5.existsSync(sample)) return path4.resolve(sample);
  return root;
}
function locateWorkspace(factory, env = process.env) {
  if (env.FACTORY_WORKSPACE) return path4.resolve(env.FACTORY_WORKSPACE);
  for (let d = path4.resolve(factory); ; d = path4.dirname(d)) {
    if (fs5.existsSync(path4.join(d, ".repos"))) return d;
    if (path4.dirname(d) === d) return null;
  }
}
function locate(o) {
  const factory = locateFactory(o);
  return { pluginRoot: locatePluginRoot(o), factory, workspaceRoot: locateWorkspace(factory, o.env) };
}

// packages/core/src/format/index.ts
import fs6 from "node:fs";
import path5 from "node:path";
var FORMAT_VERSION = 1;
var FORMAT_FILE = ".factory-version";
function readFormatVersion(factory) {
  try {
    const n = Number(fs6.readFileSync(path5.join(factory, FORMAT_FILE), "utf8").trim());
    return Number.isInteger(n) && n >= 0 ? n : 0;
  } catch {
    return 0;
  }
}
function formatProblem(factory, supported = FORMAT_VERSION) {
  const found = readFormatVersion(factory);
  if (found === supported) return null;
  return found < supported ? `factory format version ${found} is not supported (this plugin supports version ${supported}): run /sf:factory:migrate` : `factory format version ${found} is newer than this plugin supports (version ${supported}): update the plugin`;
}

// packages/core/src/graph/index.ts
var str = (v) => v === void 0 || v === null ? "" : String(v);
var list = (v) => (Array.isArray(v) ? v : v ? [v] : []).map((s) => String(s).trim()).filter(Boolean);
function buildGraph(ctx2, opts2 = {}) {
  const nodes = /* @__PURE__ */ new Map();
  const edges = [];
  const node = (type, key, label, extra = {}) => {
    const id = `${type}:${key}`;
    if (!nodes.has(id)) nodes.set(id, { id, type, label, ...extra });
    return id;
  };
  const edge = (from, to, type, extra = {}) => {
    edges.push({ from, to, type, ...extra });
  };
  const projects = listProjects(ctx2);
  const tasks = listTasks(ctx2);
  for (const p of projects)
    node("project", p.name, p.title, { projectId: p.id, status: p.status, priority: p.priority });
  const taskIds = /* @__PURE__ */ new Map();
  for (const t of tasks) taskIds.set(t.name, node("task", t.name, t.title, { status: str(t.fm.status) }));
  for (const t of tasks) {
    const id = taskIds.get(t.name);
    const fm = t.fm;
    const n = nodes.get(id);
    if (t.project) edge(id, `project:${t.project.name}`, "member_of");
    if (fm.assignee) n.assignee = str(fm.assignee);
    const repo = str(fm.repo);
    if (repo) edge(id, node("repo", repo, repo), "in_repo");
    const branch = str(fm.branch);
    if (branch) edge(id, node("branch", `${repo}:${branch}`, branch, { repo }), "on_branch");
    const worktree = str(fm.worktree);
    if (worktree) edge(id, node("worktree", worktree, worktree), "in_worktree");
    const pr = str(fm.pr);
    if (pr) edge(id, node("pr", pr, pr), "has_pr");
    for (const [field, type] of [
      ["base_sha", "based_on"],
      ["reviewed_sha", "reviewed_at"]
    ]) {
      const sha = str(fm[field]);
      if (sha) edge(id, node("commit", sha, sha.slice(0, 7), { repo }), type);
    }
    for (const f of list(fm.touches)) edge(id, node("file", `${repo}:${f}`, f, { repo }), "touches");
    for (const ref of depRefs(t)) {
      const target = resolveDep(tasks, ref);
      if (target) edge(id, taskIds.get(target.name), "depends_on");
      else edge(id, `task:${ref}`, "depends_on", { dangling: true });
    }
    const bd = str(fm.blocked_dep);
    if (bd) {
      const target = resolveDep(tasks, bd);
      if (target) edge(id, taskIds.get(target.name), "blocked_by");
      else edge(id, `task:${bd}`, "blocked_by", { dangling: true });
    }
    if (opts2.phaseOf) {
      const ph = opts2.phaseOf(t);
      n.phase = ph.phase;
      if (ph.by) {
        const target = resolveDep(tasks, ph.by);
        if (target) edge(id, taskIds.get(target.name), "held_by", { computed: true });
        else edge(id, `task:${ph.by}`, "held_by", { computed: true, dangling: true });
      }
      for (const d of ph.deps ?? []) {
        const target = resolveDep(tasks, d);
        if (target) edge(id, taskIds.get(target.name), "waiting_on", { computed: true });
        else edge(id, `task:${d}`, "waiting_on", { computed: true, dangling: true });
      }
    }
  }
  return { nodes: [...nodes.values()], edges, computedAt: (opts2.now ?? /* @__PURE__ */ new Date()).toISOString() };
}

// packages/core/src/heartbeat.ts
var HEARTBEAT_FRESH_S = 90;
var HEARTBEAT_INTERVAL_S = 10;

// packages/sf/src/lib.ts
import fs7 from "node:fs";
import path6 from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

// packages/sf/src/journal.ts
var ROLE_VERBS = {
  builder: ["log", "assumption", "decision", "result", "blocked"],
  reviewer: ["log", "finding", "verdict"],
  resolver: ["log", "blocked"],
  planner: ["log", "assumption", "decision"]
};
var ROLE_REGISTRY = {
  builder: { journal: ROLE_VERBS.builder, direct: [] },
  reviewer: { journal: ROLE_VERBS.reviewer, direct: [] },
  resolver: { journal: ROLE_VERBS.resolver, direct: [] },
  planner: { journal: ROLE_VERBS.planner, direct: ["task add"] }
};

// packages/sf/src/lib.ts
var LOC = locate({ bundleDir: path6.dirname(fileURLToPath(import.meta.url)) });
var ROOT = LOC.pluginRoot;
var WORKSPACE = LOC.workspaceRoot ?? path6.dirname(LOC.factory);
var CONTROL = LOC.factory;
var TASKS_DIR = path6.join(CONTROL, "tasks");
var PROJECTS_DIR = path6.join(CONTROL, "projects");
var CONFIG_FILE = path6.join(CONTROL, "config.yml");
var STATE = path6.join(CONTROL, ".dispatcher");
configureTaskWriter({ lockFile: path6.join(STATE, "writer.lock") });
var BUILDERS = path6.join(STATE, "builders");
var LOGS = path6.join(STATE, "logs");
var LOCK = path6.join(STATE, "lock");
var BEAT = path6.join(STATE, "heartbeat");
var EVENTS = path6.join(STATE, "events.jsonl");
var ELIGIBLE = path6.join(STATE, "eligible.json");
var JOURNAL = path6.join(STATE, "journal");
var METRICS_MD = path6.join(STATE, "metrics.md");
function repoOf(t, workspace = WORKSPACE) {
  const ref = t.fm.repo;
  if (!ref) return void 0;
  const r = resolveRepo(String(ref), workspace);
  return r.path || String(ref);
}
function worktreeOf(t, cfg = loadConfig2(), workspace = WORKSPACE) {
  return path6.resolve(workspace, cfg.git.worktree_dir, t.name);
}
var loadConfig2 = () => loadConfig(CONFIG_FILE);
function event(type, task, data = {}) {
  try {
    fs7.mkdirSync(STATE, { recursive: true });
    const t = Date.now();
    fs7.appendFileSync(EVENTS, JSON.stringify({ t, at: new Date(t).toISOString(), type, task, ...data }) + "\n");
  } catch {
  }
}
var ctx = { control: CONTROL };
var listProjects2 = () => listProjects(ctx);
var listTasks2 = () => listTasks(ctx);
var findTask2 = (ref) => findTask(ctx, String(ref));
var SNAPSHOTS = path6.join(STATE, "snapshots");
var snapshotOf = (file) => path6.join(SNAPSHOTS, path6.basename(file));
var hashOf = (text) => createHash("sha256").update(text).digest("hex");
var writeSnapshot = (file, text) => {
  const snap = snapshotOf(file);
  fs7.rmSync(snap, { force: true });
  fs7.writeFileSync(snap, text, { mode: 420 });
  return hashOf(text);
};
var snapshotSay = (line) => console.error(line);
var refreshSnapshot = (file) => {
  if (!fs7.existsSync(snapshotOf(file))) return;
  const name = path6.basename(file, ".md");
  let text;
  try {
    text = fs7.readFileSync(file, "utf8");
  } catch {
    return;
  }
  try {
    const h = hashOf(text);
    for (const kind of Object.keys(AGENT_ROLES)) {
      const r = readRecord(kind, name);
      if (r) fs7.writeFileSync(recordFile(kind, name), JSON.stringify({ ...r, snapHash: h }));
    }
    writeSnapshot(file, text);
  } catch (e) {
    event("task_edit_reverted", name, { fields: [], role: null, error: `snapshot refresh failed: ${errMessage(e)}` });
    snapshotSay(`${name}: could not refresh the task snapshot: ${errMessage(e)}`);
  }
};
function setFields2(file, fields) {
  if (fields.status && path6.basename(file) !== "project.md") {
    const before = (fs7.readFileSync(file, "utf8").match(/^status:\s*(.*)$/m) || [])[1];
    if (fields.status !== before)
      event("status", path6.basename(file, ".md"), { from: before ?? null, to: fields.status });
  }
  if (fields.status && fields.status !== "blocked" && (!("blocked_reason" in fields) || !("blocked_detail" in fields))) {
    const text = fs7.readFileSync(file, "utf8");
    if (!("blocked_reason" in fields) && /^blocked_reason:/m.test(text)) fields = { ...fields, blocked_reason: "" };
    if (!("blocked_detail" in fields) && /^blocked_detail:/m.test(text)) fields = { ...fields, blocked_detail: "" };
  }
  setFields(file, fields);
  refreshSnapshot(file);
}
function appendLog2(file, msg) {
  appendLog(file, msg);
  refreshSnapshot(file);
}
var errMessage = (e) => e instanceof Error ? e.message : String(e);
var LONG_FACTOR = 3;
var timeoutCache = null;
function commandTimeoutMs(long = false) {
  let key = "";
  try {
    const st = fs7.statSync(CONFIG_FILE);
    key = `${st.mtimeMs}:${st.size}`;
  } catch {
  }
  if (!timeoutCache || timeoutCache.key !== key) {
    let s2 = 120;
    try {
      s2 = loadConfig2().dispatcher.command_timeout_seconds;
    } catch {
    }
    if (!(s2 > 0)) s2 = 120;
    timeoutCache = { key, s: s2 };
  }
  const s = timeoutCache.s;
  return Math.round(s * 1e3 * (long ? LONG_FACTOR : 1));
}
var beatEnabled = false;
var lastBeat = 0;
function writeBeat() {
  lastBeat = Date.now();
  try {
    fs7.mkdirSync(STATE, { recursive: true });
    fs7.writeFileSync(BEAT, String(Math.floor(lastBeat / 1e3)));
  } catch {
  }
}
var beatIfDue = () => {
  if (beatEnabled && Date.now() - lastBeat >= HEARTBEAT_INTERVAL_S * 1e3) writeBeat();
};
var HELPER = `const fs=require('node:fs');const [f,ms,pp]=process.argv.slice(1);const t=()=>{try{process.kill(+pp,0)}catch{process.exit(0)};try{fs.writeFileSync(f,String(Math.floor(Date.now()/1000)))}catch{}};setInterval(t,+ms);`;
function withHeartbeat(fn) {
  if (!beatEnabled) return fn();
  beatIfDue();
  let helper;
  try {
    helper = spawn(process.execPath, ["-e", HELPER, BEAT, String(HEARTBEAT_INTERVAL_S * 1e3), String(process.pid)], {
      stdio: "ignore"
    });
    helper.unref();
  } catch {
  }
  try {
    return fn();
  } finally {
    helper?.kill("SIGKILL");
    writeBeat();
  }
}
function run(cmd, args, opts2 = {}) {
  const exec = () => execFileSync(cmd, args, {
    cwd: opts2.cwd,
    encoding: "utf8",
    stdio: [opts2.input === void 0 ? "ignore" : "pipe", "pipe", opts2.stderr ?? "pipe"],
    ...opts2.input === void 0 ? {} : { input: opts2.input },
    ...opts2.env ? { env: opts2.env } : {},
    timeout: commandTimeoutMs(opts2.long),
    killSignal: "SIGKILL",
    ...opts2.maxBuffer ? { maxBuffer: opts2.maxBuffer } : {}
  });
  if (commandTimeoutMs(opts2.long) < 3e4) {
    beatIfDue();
    return exec();
  }
  return withHeartbeat(exec);
}
function git(repo, ...args) {
  return run("git", ["-C", repo, ...args], { long: args[0] === "push" }).trim();
}
var gitOk = (repo, ...args) => {
  try {
    git(repo, ...args);
    return true;
  } catch {
    return false;
  }
};
function baseBranch(repo, cfg) {
  if (cfg.git.base_branch) return cfg.git.base_branch;
  try {
    return git(repo, "symbolic-ref", "--short", "refs/remotes/origin/HEAD").replace(/^origin\//, "");
  } catch {
  }
  for (const b of ["main", "master"]) if (gitOk(repo, "rev-parse", "--verify", `refs/heads/${b}`)) return b;
  return git(repo, "rev-parse", "--abbrev-ref", "HEAD");
}
var procStart = (pid, procRoot = "/proc") => {
  try {
    const stat = fs7.readFileSync(`${procRoot}/${pid}/stat`, "utf8");
    const n = Number(stat.slice(stat.lastIndexOf(")") + 2).split(" ")[19]);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
};
var isAlive = (who, procRoot = "/proc") => {
  const pid = typeof who === "number" ? who : who.pid;
  try {
    process.kill(pid, 0);
  } catch {
    return false;
  }
  try {
    const stat = fs7.readFileSync(`${procRoot}/${pid}/stat`, "utf8");
    if (stat[stat.lastIndexOf(")") + 2] === "Z") return false;
    if (typeof who !== "number" && typeof who.pstart === "number") {
      const now = procStart(pid, procRoot);
      if (now !== null && now !== who.pstart) return false;
    }
    return true;
  } catch {
    return true;
  }
};
var recordFile = (kind, name) => path6.join(STATE, kind, `${name}.json`);
var readRecord = (kind, name) => {
  try {
    return JSON.parse(fs7.readFileSync(recordFile(kind, name), "utf8"));
  } catch {
    return null;
  }
};
var listRecords = (kind) => {
  try {
    return fs7.readdirSync(path6.join(STATE, kind)).filter((f) => f.endsWith(".json")).map((f) => f.replace(/\.json$/, ""));
  } catch {
    return [];
  }
};
var AGENT_KINDS = ["builders", "reviewers", "scouts", "resolvers", "planners"];
var liveAgentCounts = () => Object.fromEntries(
  AGENT_KINDS.map((k2) => [
    k2,
    listRecords(k2).filter((name) => {
      const r = readRecord(k2, name);
      return r && isAlive(r);
    }).length
  ])
);
var AGENT_ROLES = {
  builders: "builder",
  reviewers: "reviewer",
  resolvers: "resolver",
  planners: "planner"
};

// packages/sf/src/overlap.ts
import fs8 from "node:fs";
import path7 from "node:path";
var overlapMode = (t, cfg) => String(t.fm.overlap ?? t.project?.fm.overlap ?? cfg.scheduler.overlap) === "off" ? "off" : "serialize";
var asList = (v) => (Array.isArray(v) ? v : v ? [v] : []).map((s) => String(s).trim().replace(/^\.\//, "")).filter(Boolean);
var stem = (p) => p.split("*")[0] ?? "";
var isGlob = (p) => p.includes("*");
function entriesOverlap(a, b) {
  if (!isGlob(a) && !isGlob(b)) {
    const x2 = a.replace(/\/$/, "");
    const y2 = b.replace(/\/$/, "");
    return x2 === y2 || x2.startsWith(`${y2}/`) || y2.startsWith(`${x2}/`);
  }
  const x = stem(a);
  const y = stem(b);
  return x.startsWith(y) || y.startsWith(x);
}
function changedFiles(t, cfg, added) {
  const { branch } = t.fm;
  const repo = repoOf(t);
  const worktree = worktreeOf(t, cfg);
  const out = /* @__PURE__ */ new Set();
  if (!repo || !branch || !fs8.existsSync(repo) || !gitOk(repo, "rev-parse", "--verify", `refs/heads/${branch}`))
    return out;
  try {
    const mb = git(repo, "merge-base", baseBranch(repo, cfg), branch);
    for (const f of git(repo, "diff", "--name-only", mb, branch).split("\n")) if (f) out.add(f);
    if (added) {
      for (const f of git(repo, "diff", "--name-only", "--diff-filter=A", mb, branch).split("\n")) if (f) added.add(f);
    }
    if (worktree && fs8.existsSync(worktree)) {
      for (const l of git(worktree, "status", "--porcelain").split("\n"))
        if (l.length > 3) {
          const f = l.slice(3).replace(/^.* -> /, "");
          out.add(f);
          if (added && (l.startsWith("??") || l[0] === "A")) added.add(f);
        }
    }
  } catch {
  }
  return out;
}
function globRe(g) {
  let re = "";
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === "*") {
      if (g[i + 1] === "*") {
        i++;
        if (g[i + 1] === "/") {
          i++;
          re += "(?:.*/)?";
        } else re += ".*";
      } else re += "[^/]*";
    } else if (c === "?") re += "[^/]";
    else re += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`);
}
function markedGenerated(t, paths) {
  const out = /* @__PURE__ */ new Set();
  const repo = repoOf(t);
  const wt = repo ? worktreeOf(t) : void 0;
  const dir = wt && fs8.existsSync(wt) ? wt : repo;
  if (!paths.length || !dir || !fs8.existsSync(dir)) return out;
  try {
    const parts = git(dir, "check-attr", "-z", "linguist-generated", "--", ...paths).split("\0");
    for (let i = 0; i + 2 < parts.length; i += 3)
      if (!["unspecified", "unset", "false"].includes(parts[i + 2])) out.add(parts[i]);
  } catch {
  }
  return out;
}
function dropSoft(cfg, entries) {
  const res = (cfg.scheduler.soft_paths ?? []).map(globRe);
  return entries.filter((e) => !res.some((r) => r.test(e) || r.test(e.endsWith("/") ? e : `${e}/`)));
}
function dropGenerated(t, cfg, entries) {
  const res = (cfg.scheduler.ignore ?? []).map(globRe);
  const byConfig = (e) => res.some((r) => r.test(e) || r.test(e.endsWith("/") ? e : `${e}/`));
  const rest = entries.filter((e) => !byConfig(e));
  const probe = (e) => e.endsWith("/") ? `${e}x` : e;
  const marked = markedGenerated(t, rest.filter((e) => !isGlob(e)).map(probe));
  return rest.filter((e) => isGlob(e) || !marked.has(probe(e)));
}
function footprint(t, cfg, added) {
  const all = [.../* @__PURE__ */ new Set([...asList(t.fm.touches), ...changedFiles(t, cfg, added)])];
  return dropSoft(cfg, dropGenerated(t, cfg, all));
}
var gated = (t) => !t.fm.branch;
function inflightFootprints(tasks, cfg) {
  return tasks.filter((t) => (t.fm.status === "doing" || t.fm.status === "review") && t.fm.repo && overlapMode(t, cfg) !== "off").map((t) => {
    const added = /* @__PURE__ */ new Set();
    const files = footprint(t, cfg, added);
    return { name: t.name, repo: repoOf(t), files, ...added.size ? { added: [...added] } : {} };
  });
}
function overlapWith(mine, o) {
  const added = new Set(o.added ?? []);
  for (const a of mine)
    for (const b of o.files) {
      if (a.endsWith("/") && added.has(b)) continue;
      if (entriesOverlap(a, b)) return a === b ? a : `${a} ~ ${b}`;
    }
  return null;
}
function blockedBy(t, inflight, cfg) {
  if (overlapMode(t, cfg) === "off" || !t.fm.repo || !gated(t)) return null;
  const mine = footprint(t, cfg);
  if (!mine.length) return null;
  for (const o of inflight) {
    if (o.repo !== repoOf(t) || o.name === t.name) continue;
    const on = overlapWith(mine, o);
    if (on) return { by: o.name, on };
  }
  return null;
}
var FOOTPRINTS_FILE = path7.join(STATE, "footprints.json");
function readFootprints() {
  try {
    const j = JSON.parse(fs8.readFileSync(FOOTPRINTS_FILE, "utf8"));
    return Array.isArray(j.inflight) ? j.inflight : [];
  } catch {
    return [];
  }
}

// packages/sf/src/phase.ts
import fs9 from "node:fs";
import path9 from "node:path";

// packages/sf/src/human.ts
import path8 from "node:path";
var isHuman = (t) => String(t.fm.assignee ?? "agent").trim().toLowerCase() === "human";
var CHECKS = path8.join(STATE, "human-checks.json");
var CHECK_RESULTS = path8.join(STATE, "human-check-results.json");
var NOT_ALLOWED = "check not allowed: close it with /sf:task:done";
var META = new Set(";&|<>(){}$`*?~\\!#");
function doneHumanTask(ref) {
  const t = findTask2(String(ref));
  if (!t) throw new Error(`no task "${ref}"`);
  if (!isHuman(t)) throw new Error(`${t.name} is not a human task (assignee: human); only those are closed by hand`);
  if (["done", "cancelled"].includes(String(t.fm.status))) throw new Error(`${t.name} is already ${t.fm.status}`);
  event("done", t.name, { why: "done by the human", via: "done_by_hand" });
  setFields2(t.file, { status: "done", done_via: "done_by_hand", updated: ts() });
  appendLog2(t.file, "done by the human");
  return `${t.name} done`;
}

// packages/sf/src/phase.ts
function readPrStates() {
  try {
    return JSON.parse(fs9.readFileSync(path9.join(STATE, "pr-state.json"), "utf8"));
  } catch {
    return {};
  }
}
var live = (kind, name) => {
  const r = readRecord(kind, name);
  return !!r && isAlive(r);
};
function phaseOf(t, o) {
  const unmetDeps = depRefs(t).filter((d) => resolveDep(o.tasks, d)?.fm.status !== "done");
  const inflight = o.inflight ?? inflightFootprints(o.tasks, o.cfg);
  const ctx2 = {
    unmetDeps: unmetDeps.map((d) => String(d)),
    human: isHuman(t),
    heldBy: t.fm.status === "todo" && !unmetDeps.length ? blockedBy(t, inflight, o.cfg)?.by ?? null : null,
    agents: {
      builder: live("builders", t.name),
      reviewer: live("reviewers", t.name),
      resolver: live("resolvers", t.name)
    },
    pr: (o.prStates ?? readPrStates())[t.name] ?? null,
    now: o.now
  };
  return taskPhase(t, ctx2);
}
function phaseLabel(p) {
  switch (p.phase) {
    case "waiting_deps":
      return `waits ${(p.deps ?? []).join(",")}`;
    case "held":
      return `held \xB7 overlaps ${p.by}`;
    case "eligible":
      return "ready";
    case "building":
      return "building";
    case "awaiting_ci":
      return "awaiting CI";
    case "awaiting_review":
      return "awaiting review";
    case "reviewing":
      return "reviewing";
    case "approved_waiting_merge":
      return "approved";
    case "resolving":
      return p.resolverRunning ? "conflicts \xB7 resolver running" : "conflicts with the base";
    case "rework_queued":
      return `${p.reason === "human" ? "feedback \xB7 " : p.reason === "ci" ? "CI \xB7 " : ""}rework queued`;
    case "human_step":
      return "your turn";
    case "blocked":
      return p.blocked_reason ? `blocked [${p.blocked_reason}]` : "blocked";
    case "done":
      return "done";
    case "cancelled":
      return "cancelled";
  }
}

// packages/sf/src/prune.ts
import fs10 from "node:fs";
import path10 from "node:path";
import zlib from "node:zlib";
var ARCHIVE = /^events-\d{4}-\d{2}-\d{2}(-\d+)?\.jsonl\.gz$/;
var archives = () => {
  try {
    return fs10.readdirSync(STATE).filter((f) => ARCHIVE.test(f)).sort();
  } catch {
    return [];
  }
};
function readEventLines() {
  const lines = [];
  const skipped = [];
  for (const f of archives()) {
    try {
      lines.push(
        ...zlib.gunzipSync(fs10.readFileSync(path10.join(STATE, f))).toString("utf8").split("\n").filter(Boolean)
      );
    } catch {
      skipped.push(f);
    }
  }
  try {
    lines.push(...fs10.readFileSync(EVENTS, "utf8").split("\n").filter(Boolean));
  } catch {
  }
  return { lines, skipped };
}

// packages/sf/src/budget.ts
var budgetTokens = (u) => u ? (u.in || 0) + (u.out || 0) : 0;
var empty = () => ({ tokens: 0, tokensIn: 0, tokensOut: 0, usd: 0, runs: 0 });
var merge = (s, o) => {
  s.tokens += o.tokens;
  s.tokensIn += o.tokensIn;
  s.tokensOut += o.tokensOut;
  s.usd += o.usd;
  s.runs += o.runs;
};
function spendBySubject() {
  const by = /* @__PURE__ */ new Map();
  for (const l of readEventLines().lines) {
    let e;
    try {
      e = JSON.parse(l);
    } catch {
      continue;
    }
    const u = e.usage;
    if (!e.task || !u) continue;
    let s = by.get(e.task);
    if (!s) by.set(e.task, s = empty());
    merge(s, {
      tokens: budgetTokens(u),
      tokensIn: (u.in || 0) + (u.cache_read || 0) + (u.cache_create || 0),
      tokensOut: u.out || 0,
      usd: typeof u.cost_usd === "number" ? u.cost_usd : 0,
      runs: 1
    });
  }
  return by;
}
function projectSpend() {
  const owner = /* @__PURE__ */ new Map();
  for (const t of listTasks2()) if (t.project) owner.set(t.name, t.project.id);
  for (const p of listProjects2()) owner.set(p.name, p.id);
  const used = /* @__PURE__ */ new Map();
  for (const [subject, s] of spendBySubject()) {
    const id = owner.get(subject);
    if (!id) continue;
    let t = used.get(id);
    if (!t) used.set(id, t = empty());
    merge(t, s);
  }
  return used;
}
var limitOf = (v) => {
  const n = Number(v);
  return v != null && v !== "" && Number.isFinite(n) && n > 0 ? n : null;
};
function projectLimit(p, defaultMax) {
  return limitOf(p.fm.max_tokens ?? defaultMax);
}
function projectUsdLimit(p, defaultMax) {
  return limitOf(p.fm.max_usd ?? defaultMax);
}
var usd = (n) => `$${n.toFixed(2)}`;

// packages/sf/src/agents/run.ts
import fs12 from "node:fs";
import path11 from "node:path";

// packages/sf/src/selfupdate.ts
import fs11 from "node:fs";
var RESTART_STALE_MS = 2 * 6e4;
function readRestartMark(file) {
  try {
    const m = JSON.parse(fs11.readFileSync(file, "utf8"));
    return m && typeof m.at === "string" ? m : null;
  } catch {
    return fs11.existsSync(file) ? { from: { version: "?", hash: "", recordFormat: 1 }, to: { version: "?", hash: "", recordFormat: 1 }, at: "" } : null;
  }
}
function logTail(logFile, n = 5) {
  try {
    return fs11.readFileSync(logFile, "utf8").split("\n").filter((l) => l.trim()).slice(-n);
  } catch {
    return [];
  }
}
function restartFailure(file, logFile, live2, now = Date.now()) {
  if (live2) return null;
  const m = readRestartMark(file);
  if (!m) return null;
  const at = Date.parse(m.at);
  if (Number.isFinite(at) && now - at < RESTART_STALE_MS) return null;
  const ver = m.from.version === m.to.version ? m.to.version : `${m.from.version} -> ${m.to.version}`;
  const tail = logTail(logFile).map((l) => l.replace(/[\x00-\x1f\x7f]/g, ""));
  return [
    `self-update restart failed (${ver}): no dispatcher running after the restart; fix the code, then /sf:dispatcher:start`,
    ...tail
  ];
}

// packages/sf/src/wake.ts
import { EventEmitter } from "node:events";
var agentExits = new EventEmitter();

// packages/sf/src/agents/run.ts
var LIMIT_FILE = path11.join(STATE, "limit");
function limitHold() {
  try {
    const h = JSON.parse(fs12.readFileSync(LIMIT_FILE, "utf8"));
    if (Date.now() < h.until) return h;
  } catch {
  }
  return null;
}
var hhmm = (ms) => new Date(ms).toISOString().slice(11, 16) + " UTC";
var BREAKER_FILE = path11.join(STATE, "breaker.json");
var readBreaker = () => {
  try {
    return JSON.parse(fs12.readFileSync(BREAKER_FILE, "utf8"));
  } catch {
    return { failures: 0 };
  }
};
function breakerHold(_cfg) {
  const b = readBreaker();
  return b.until && Date.now() < b.until ? b : null;
}
function activeHold(cfg) {
  const l = limitHold();
  if (l) return { ...l, why: "usage limit" };
  const b = breakerHold(cfg);
  return b ? { ...b, why: "circuit breaker open after repeated failures" } : null;
}

// packages/sf/src/passerror.ts
import fs13 from "node:fs";
import path12 from "node:path";
var ERROR_FILE = path12.join(STATE, "error.json");
function readPassError(file = ERROR_FILE) {
  try {
    const e = JSON.parse(fs13.readFileSync(file, "utf8"));
    return typeof e?.count === "number" ? e : null;
  } catch {
    return null;
  }
}
var passErrorLine = (e) => `dispatcher pass failed ${e.count} time${e.count === 1 ? "" : "s"} in a row (last ${e.at}): ${e.message}`;

// packages/sf/src/graph.ts
import fs14 from "node:fs";
import path13 from "node:path";
var GRAPH_FILE = path13.join(STATE, "graph.json");
function currentGraph(cfg) {
  const tasks = listTasks2();
  const prStates = readPrStates();
  const inflight = inflightFootprints(tasks, cfg);
  return buildGraph({ control: CONTROL }, { phaseOf: (t) => phaseOf(t, { tasks, cfg, prStates, inflight }) });
}
function readGraphFile() {
  try {
    return fs14.readFileSync(GRAPH_FILE, "utf8");
  } catch {
    return null;
  }
}

// packages/sf/src/trace.ts
import fs15 from "node:fs";
var section = (text, heading) => {
  const m = new RegExp(`^## ${heading}[ \\t]*$`, "mi").exec(text);
  if (!m) return "";
  const rest = text.slice(m.index + m[0].length);
  const end = rest.search(/\n## /);
  return (end === -1 ? rest : rest.slice(0, end)).trim();
};
var bullets = (s) => s.split("\n").map((l) => /^\s*(?:[-*]|\d+\.)\s+(?:\[[ xX]\]\s+)?(.*\S)\s*$/.exec(l)?.[1]).filter((x) => !!x);
function eventsOf(name, file) {
  let lines;
  try {
    lines = fs15.readFileSync(file, "utf8").split("\n").filter(Boolean);
  } catch {
    return [];
  }
  const out = [];
  for (const l of lines) {
    try {
      const e = JSON.parse(l);
      if (e && e.task === name && typeof e.t === "number") out.push(e);
    } catch {
    }
  }
  return out;
}
var SEP = "";
function commitsOf(deps, repo, base, branch) {
  for (const tip of [branch, `origin/${branch}`]) {
    try {
      const out = deps.git(repo, [
        "log",
        "--reverse",
        `--format=%H${SEP}%s${SEP}%(trailers:key=Factory-Task,valueonly,separator=%x2c)`,
        `${base}..${tip}`
      ]);
      return out.split("\n").filter(Boolean).map((l) => {
        const [sha = "", subject = "", trailer = ""] = l.split(SEP);
        return {
          sha,
          subject,
          factoryTask: trailer.split(",").map((s) => s.trim()).filter(Boolean)
        };
      });
    } catch {
    }
  }
  return null;
}
function traceTask(t, deps, repoPath = void 0) {
  const text = fs15.readFileSync(t.file, "utf8");
  const fm = t.fm;
  const str2 = (k2) => fm[k2] === void 0 || fm[k2] === "" ? null : String(fm[k2]);
  const missing = [];
  let project = null;
  if (t.project) {
    const goal = section(fs15.readFileSync(t.project.file, "utf8"), "Goal");
    project = { id: t.project.id, title: t.project.title, goal };
    if (!goal) missing.push("project goal");
  } else missing.push("project (ad hoc task)");
  const acceptance = bullets(section(text, "Acceptance criteria"));
  if (!acceptance.length) missing.push("acceptance criteria");
  const repo = str2("repo");
  const branch = str2("branch");
  const baseSha = str2("base_sha");
  if (!branch) missing.push("branch");
  const rounds = parseReview(text);
  const reviews = rounds.map((r) => ({
    round: r.round,
    date: r.date,
    source: r.source,
    verdict: r.verdict,
    mustFix: r.findings.filter((f) => f.severity === "must-fix").length
  }));
  if (!reviews.length) missing.push("review rounds");
  let commits = [];
  const where = repoPath ?? repo ?? void 0;
  if (where && branch && baseSha) {
    const c = commitsOf(deps, where, baseSha, branch);
    if (c) commits = c;
    else missing.push("commits (branch not found in the repo)");
  } else missing.push("commits (no repo, branch or base_sha)");
  const prUrl = str2("pr");
  let pr = null;
  let merge2 = null;
  const people = [];
  if (!prUrl) missing.push("pull request");
  else {
    const info = deps.pr(prUrl, where);
    pr = { url: prUrl, state: info?.state ?? null };
    if (info?.mergeCommit?.oid) merge2 = { sha: info.mergeCommit.oid, by: info.mergedBy?.login ?? null };
    if (!info) missing.push("pull request state (gh unavailable)");
  }
  if (!merge2 && String(fm.status) === "done" && prUrl) missing.push("merge commit");
  if (!merge2 && String(fm.status) !== "done") missing.push("merge (not merged yet)");
  const ci = { state: str2("ci_state"), rounds: Number(fm.ci_round) || 0 };
  if (!ci.state) missing.push("CI state");
  const runs = [];
  const events = eventsOf(t.name, deps.eventsFile);
  for (const e of events) {
    if (!e.type.endsWith("_finished")) continue;
    const u = e.usage ?? null;
    runs.push({
      role: e.type.replace(/_finished$/, "").replace("worker", "builder"),
      at: e.t,
      seconds: typeof e.wall_ms === "number" ? Math.round(e.wall_ms / 1e3) : null,
      models: u?.models ?? [],
      tokensIn: u?.in ?? 0,
      tokensOut: u?.out ?? 0,
      ...u?.is_error !== void 0 ? { isError: u.is_error } : {},
      ...u?.subtype ? { subtype: u.subtype } : {},
      ...u?.result != null ? { result: u.result } : {},
      ...u?.permission_denials?.length ? { permissionDenials: u.permission_denials } : {},
      ...typeof u?.cost_usd === "number" ? { costUsd: u.cost_usd } : {}
    });
  }
  if (!runs.length) missing.push("agent runs (no events)");
  const totals = runs.reduce(
    (a, r) => ({ in: a.in + r.tokensIn, out: a.out + r.tokensOut, usd: a.usd + (r.costUsd ?? 0) }),
    { in: 0, out: 0, usd: 0 }
  );
  if (t.project) {
    const ptext = fs15.readFileSync(t.project.file, "utf8");
    const line = ptext.match(/^- .*(?:status: planning|change approved).*$/m)?.[0];
    if (line) people.push(`project approved by a person (project approve): ${line.slice(2).trim()}`);
  }
  for (const e of events)
    if (e.type === "done" && e.via === "done_by_hand") people.push("task closed by a person (task done)");
  if (fm.human_merge) people.push("PR held for a human merge (protected paths)");
  if (str2("done_via") === "merged_by_person") people.push(`PR merged by ${merge2?.by ?? "a person"} on GitHub`);
  return {
    task: t.name,
    title: t.title,
    status: String(fm.status ?? ""),
    doneVia: str2("done_via"),
    project,
    acceptance,
    repo,
    branch,
    baseSha,
    pr,
    ci,
    reviews,
    commits,
    merge: merge2,
    runs,
    totals,
    people,
    missing
  };
}
var realDeps = () => ({
  git: (repo, args) => run("git", ["-C", repo, ...args], { stderr: "ignore" }).trim(),
  pr: (url, repo) => {
    try {
      return JSON.parse(
        run("gh", ["pr", "view", url, "--json", "state,mergeCommit,mergedBy"], { cwd: repo, stderr: "ignore" })
      );
    } catch {
      return null;
    }
  },
  eventsFile: EVENTS
});
var k = (n) => n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(n);
function formatTrace(r) {
  const out = [`${r.task}: ${r.title}`, `status: ${r.status}${r.doneVia ? ` (done via ${r.doneVia})` : ""}`];
  out.push("", `project: ${r.project ? `${r.project.id} ${r.project.title}` : "-"}`);
  if (r.project?.goal) out.push(`goal: ${r.project.goal.replace(/\s+/g, " ")}`);
  out.push("", "acceptance criteria:", ...r.acceptance.length ? r.acceptance.map((a) => `  - ${a}`) : ["  -"]);
  out.push("", `repo: ${r.repo ?? "-"}  branch: ${r.branch ?? "-"}  base: ${r.baseSha?.slice(0, 7) ?? "-"}`);
  out.push(`PR: ${r.pr ? `${r.pr.url}${r.pr.state ? ` (${r.pr.state})` : ""}` : "-"}`);
  out.push(`CI: ${r.ci.state ?? "-"}, ${r.ci.rounds} failed round${r.ci.rounds === 1 ? "" : "s"}`);
  out.push("", "reviews:");
  if (!r.reviews.length) out.push("  -");
  for (const v of r.reviews)
    out.push(`  round ${v.round ?? "?"} ${v.date} ${v.source}: ${v.verdict || "no verdict"}, ${v.mustFix} must-fix`);
  out.push("", "commits:");
  if (!r.commits.length) out.push("  -");
  for (const c of r.commits)
    out.push(`  ${c.sha.slice(0, 7)} ${c.subject}  [Factory-Task: ${c.factoryTask.join(",") || "none"}]`);
  out.push("", `merge: ${r.merge ? `${r.merge.sha.slice(0, 7)}${r.merge.by ? ` by ${r.merge.by}` : ""}` : "-"}`);
  out.push("", "runs:");
  if (!r.runs.length) out.push("  -");
  for (const u of r.runs) {
    const cost = typeof u.costUsd === "number" ? `, $${u.costUsd.toFixed(2)}` : "";
    const err = u.isError ? `, ERROR${u.subtype ? ` (${u.subtype})` : ""}` : "";
    out.push(
      `  ${u.role} ${u.seconds ?? "?"}s: ${u.models.join(",") || "unknown model"}, ${k(u.tokensIn)} in / ${k(u.tokensOut)} out${cost}${err}`
    );
    if (u.permissionDenials?.length) out.push(`    permission denials: ${u.permissionDenials.join("; ")}`);
    if (u.result) out.push(`    result: ${u.result.replace(/\s+/g, " ").slice(0, 200)}`);
  }
  if (r.runs.length)
    out.push(`  total: ${k(r.totals.in)} in / ${k(r.totals.out)} out, ${"$" + r.totals.usd.toFixed(2)}`);
  out.push("", "people:", ...r.people.length ? r.people.map((p) => `  - ${p}`) : ["  -"]);
  if (r.missing.length) out.push("", `missing: ${r.missing.join("; ")}`);
  return out.join("\n");
}
function traceOf(ref, deps = realDeps()) {
  const t = findTask2(String(ref));
  if (!t) throw new Error(`no task "${ref}"`);
  return traceTask(t, deps, repoOf(t));
}

// packages/sf/src/view.ts
var STOP = path14.join(STATE, "stop");
var LOG = path14.join(STATE, "dispatcher.log");
var clean = (s) => String(s ?? "").replace(/[\x00-\x1f\x7f]/g, "");
var short = (n) => (/^\d+/.exec(n) || [n])[0];
var KIND = {
  builders: "builder",
  reviewers: "reviewer",
  scouts: "scout",
  resolvers: "resolver",
  planners: "planner"
};
var agentsLine = (v) => {
  const a = v.agents ?? { total: 0 };
  const parts = Object.entries(KIND).filter(([k2]) => (a[k2] ?? 0) > 0).map(([k2, w]) => `${a[k2]} ${w}${(a[k2] ?? 0) > 1 ? "s" : ""}`);
  return [`agents ${a.total}/${v.maxAgents}`, ...parts].join(" \xB7 ");
};
var age = (s) => s < 60 ? `${Math.floor(s)}s` : s < 3600 ? `${Math.floor(s / 60)}m` : `${Math.floor(s / 3600)}h${String(Math.floor(s % 3600 / 60)).padStart(2, "0")}m`;
var kf = (n) => n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : `${n}`;
var fit = (t, w) => t.length > w ? `${t.slice(0, Math.max(1, w - 1))}\u2026` : t;
var readText = (f) => {
  try {
    return fs16.readFileSync(f, "utf8");
  } catch {
    return "";
  }
};
var readTail = (f, bytes = 64 * 1024) => {
  let fd;
  try {
    fd = fs16.openSync(f, "r");
    const size = fs16.fstatSync(fd).size;
    const start = Math.max(0, size - bytes);
    const buf = Buffer.alloc(size - start);
    fs16.readSync(fd, buf, 0, buf.length, start);
    const text = buf.toString("utf8");
    return start > 0 ? text.slice(text.indexOf("\n") + 1) : text;
  } catch {
    return "";
  } finally {
    if (fd !== void 0) fs16.closeSync(fd);
  }
};
function metricsByTask() {
  const by = /* @__PURE__ */ new Map();
  const total = { work: 0, turns: 0, in: 0, out: 0, usd: 0 };
  for (const l of readText(path14.join(STATE, "metrics.tsv")).split("\n")) {
    const f = l.split("	");
    if (f.length < 7) continue;
    const m = {
      work: Number(f[2]) + Number(f[3]),
      turns: Number(f[4]),
      in: Number(f[5]),
      out: Number(f[6]),
      usd: Number(f[12]) || 0
    };
    by.set(clean(f[0]), m);
    total.work += m.work;
    total.turns += m.turns;
    total.in += m.in;
    total.out += m.out;
    total.usd += m.usd;
  }
  return { by, total };
}
function recordsOf(file) {
  try {
    return logRecords(fs16.readFileSync(file, "utf8")).map((r) => ({ ...r, text: clean(r.text) }));
  } catch {
    return [];
  }
}
function reviewOf(file) {
  const rounds = (() => {
    try {
      return parseReview(fs16.readFileSync(file, "utf8"));
    } catch {
      return [];
    }
  })();
  const c = reviewCounts(rounds);
  return { mustFix: c.mustFix, nits: c.nits, rounds };
}
function planningFor(name, now) {
  const r = readRecord("planners", name);
  return r && r.started && isAlive(r) ? age(Math.floor((now - r.started) / 1e3)) : "";
}
var mergeMode = (t, cfg) => String(t.fm.merge ?? t.project?.fm.merge ?? cfg.merge.mode);
function describe(t, p, now, mtime, cfg) {
  const fm = t.fm;
  const a = age((now - mtime) / 1e3);
  const started = (kind) => {
    const r = readRecord(kind, t.name);
    return r && r.started ? Math.floor((now - r.started) / 1e3) : null;
  };
  switch (p.phase) {
    case "building": {
      const run2 = started("builders") ?? started("workers");
      const s = run2 != null ? `working ${age(run2)}` : "starting";
      return fm.rework_round ? `rework ${fm.rework_round} \xB7 ${s}` : s;
    }
    case "reviewing": {
      const run2 = started("reviewers");
      return run2 != null ? `reviewing ${age(run2)}` : "reviewing";
    }
    case "approved_waiting_merge":
      return mergeMode(t, cfg) !== "auto" ? `approved \xB7 held for you \xB7 ${a}` : `approved \xB7 merging \xB7 ${a}`;
    case "rework_queued":
      return fm.status === "review" ? `rework queued \xB7 ${a}` : p.reason === "ci" ? phaseLabel(p) : `${p.reason === "human" ? "\u270E feedback \xB7 " : ""}rework ${fm.rework_round} queued`;
    case "awaiting_ci":
      return `awaiting CI \xB7 ${a}`;
    case "awaiting_review":
      return fm.review_verdict === "failed" ? `review failed \xB7 ${a}` : `awaiting review \xB7 ${a}`;
    case "resolving":
      return `\u26A0 ${phaseLabel(p)}`;
    case "done":
      return null;
    default:
      return phaseLabel(p);
  }
}
function buildView(now = Date.now()) {
  const cfg = loadConfig2();
  const beat = Number(readText(BEAT).trim());
  const heartbeatAge = Number.isFinite(beat) && beat > 0 ? Math.floor(now / 1e3 - beat) : -1;
  const running = heartbeatAge >= 0 && heartbeatAge <= HEARTBEAT_FRESH_S;
  const paused = cfg.dispatcher.paused === true;
  const { by, total } = metricsByTask();
  const agentCounts = liveAgentCounts();
  const tasks = listTasks2();
  const prStates = readPrStates();
  const inflight = readFootprints();
  const logOf = (t) => {
    let sec = "";
    let last = "";
    for (const line of readText(t.file).split("\n")) {
      if (line.startsWith("## ")) sec = line;
      else if (sec === "## Log" && line.startsWith("- ")) last = line;
    }
    return clean(last.replace(/^- [0-9-]+ [0-9:]+ /, ""));
  };
  let checkResults = {};
  try {
    checkResults = JSON.parse(readText(CHECK_RESULTS));
  } catch {
  }
  const humanLines = [];
  const RANK = { doing: 1, review: 2, blocked: 3, todo: 4, done: 6, cancelled: 7 };
  const rows = tasks.map((t) => {
    const st = String(t.fm.status ?? "");
    const unmet = depRefs(t).filter((d) => resolveDep(tasks, d)?.fm.status !== "done").map(short).join(",");
    let mtime = 0;
    try {
      mtime = fs16.statSync(t.file).mtimeMs;
    } catch {
    }
    const m = by.get(t.name);
    const last = logOf(t);
    const ph = phaseOf(t, { tasks, cfg, prStates, inflight, now });
    let info = describe(t, ph, now, mtime, cfg);
    if (ph.phase === "blocked")
      info = `! ${t.fm.blocked_reason ? `[${clean(String(t.fm.blocked_reason))}] ` : ""}${t.fm.blocked_detail ? clean(String(t.fm.blocked_detail)) : last}`;
    else if (st === "todo" && t.project && t.project.status === "paused") info = "project paused";
    else if (ph.phase === "done") info = m && m.work > 0 ? `took ${age(m.work / 1e3)}` : "";
    else if (info == null) info = st;
    const overlap = overlapMode(t, cfg);
    if (overlap === "off" && (t.fm.overlap != null || t.project?.fm.overlap != null) && st !== "done" && st !== "cancelled")
      info = info ? `${info} \xB7 overlap off` : "overlap off";
    const conflict = ph.phase === "resolving" ? ph.resolverRunning ? "resolving" : "conflicts" : "";
    const yours = ph.phase === "human_step";
    if (yours) {
      const id = (/^[A-Za-z]+-\d+/.exec(t.name) || [t.name])[0];
      const failing = t.fm.check && t.name in checkResults ? checkResults[t.name] : void 0;
      humanLines.push(
        clean(
          `${id} needs you: ${t.title || t.name} \xB7 /sf:task:done ${id}${t.fm.check ? ` \xB7 check: ${String(t.fm.check)}` : ""}${failing === NOT_ALLOWED ? ` \xB7 ${failing}` : failing != null ? ` \xB7 check failing${failing ? `: ${failing}` : ""}` : ""}`
        )
      );
      info = t.project && t.project.status === "paused" ? "project paused" : "your turn";
    }
    return {
      name: clean(t.name),
      project: t.project ? clean(t.project.id) : "",
      status: st,
      phase: ph.phase,
      stage: yours ? "you" : st,
      assignee: isHuman(t) ? "human" : "agent",
      rank: yours ? 0 : st === "todo" && unmet ? 5 : RANK[st] ?? 9,
      conflict,
      humanMerge: clean(String(t.fm.human_merge ?? "")),
      verdict: clean(t.fm.review_verdict ?? ""),
      merge: clean(mergeMode(t, cfg)),
      overlap,
      unmet,
      last: st === "blocked" && t.fm.blocked_detail ? clean(String(t.fm.blocked_detail)) : last,
      blockedReason: st === "blocked" ? clean(String(t.fm.blocked_reason ?? "")) : "",
      info: clean(info),
      stats: m && m.turns > 0 ? `${m.turns}t ${usd(m.usd)}` : "",
      workSeconds: m ? m.work / 1e3 : 0,
      review: reviewOf(t.file),
      records: recordsOf(t.file)
    };
  }).sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));
  const logText = readTail(LOG);
  const logLinesAll = logText.split("\n");
  const logTail2 = logLinesAll.filter((l) => l.trim()).slice(-7).map(clean);
  const attention = [...humanLines];
  const notes = [];
  for (const r of rows) {
    if (r.status === "blocked")
      attention.push(`${r.name} blocked${r.blockedReason ? ` (${r.blockedReason})` : ""}: ${r.last}`);
    if (r.status !== "review") continue;
    if (r.verdict === "approved" && r.humanMerge)
      attention.push(`${r.name} approved, touches protected paths (${r.humanMerge}): merge it by hand`);
    else if (r.verdict === "approved" && r.merge !== "auto")
      attention.push(`${r.name} approved, held for you: merge it by hand`);
    else if (/not pushed, needs a person: run `task push /.test(r.last))
      attention.push(`${r.name}: PR head was not written by the factory; ${r.last.replace(/^.*needs a person: /, "")}`);
    else if (r.verdict === "failed") attention.push(`${r.name}: review failed, read its ## Review and Log`);
    else if (r.verdict === "approved") {
      const mine = logLinesAll.filter((l) => l.includes(`${r.name}:`)).slice(-4).map(clean);
      let streak = 0;
      for (const l of mine) streak = l.includes("waiting to merge") ? streak + 1 : 0;
      const why = (mine[mine.length - 1] || "").split("waiting to merge: ")[1] ?? "";
      if (streak >= 2) attention.push(`${r.name} approved, still cannot merge: ${why}`);
      else if (streak === 1) notes.push(`${r.name} approved, merge waiting (retries next pass): ${why}`);
    }
  }
  const active = rows.filter(
    (r) => r.status === "doing" || r.status === "review" || r.status === "todo" && !r.unmet
  ).length;
  const hold = activeHold(cfg);
  if (hold) attention.push(`${hold.why}: no new agents until ${hhmm(hold.until ?? 0)}`);
  const passError = readPassError();
  if (passError) attention.unshift(passErrorLine(passError));
  const restartFailed = restartFailure(path14.join(STATE, "restart.json"), LOG, running, now);
  if (restartFailed) attention.unshift(clean(restartFailed.join(" | ")));
  if (paused) attention.push("dispatcher is paused (dispatcher.paused in config.yml)");
  else if (!running && active > 0) attention.push("dispatcher is not running, work is waiting");
  const n = (s) => rows.filter((r) => r.status === s).length;
  const tally = (rs) => {
    const c = (s) => rs.filter((r) => r.status === s).length;
    return {
      total: rs.length - c("cancelled"),
      doing: c("doing"),
      review: c("review"),
      blocked: c("blocked"),
      todo: c("todo"),
      done: c("done"),
      cancelled: c("cancelled")
    };
  };
  const projects = listProjects2().map((p) => ({
    id: clean(p.id),
    name: clean(p.name),
    status: clean(p.status),
    priority: p.priority,
    planning: planningFor(p.name, now),
    counts: tally(rows.filter((r) => r.project === p.id))
  })).sort(
    (a, b) => PRIORITIES.indexOf(b.priority) - PRIORITIES.indexOf(a.priority) || a.name.localeCompare(b.name)
  );
  const ready = projects.filter((p) => p.status === "active" && p.counts.total > 0 && p.counts.done === p.counts.total);
  const spent = projectSpend();
  for (const p of listProjects2()) {
    const usdLimit = projectUsdLimit(p, cfg.budget.default_max_usd);
    const dollars = spent.get(p.id)?.usd ?? 0;
    if (p.status === "paused" && usdLimit != null && dollars >= usdLimit)
      attention.push(
        `${clean(p.name)} paused: dollar budget reached (${usd(dollars)} of ${usd(usdLimit)}); raise max_usd in its project.md, then /sf:project:resume ${clean(p.id)}`
      );
    const limit = projectLimit(p, cfg.budget.default_max_tokens);
    const n2 = spent.get(p.id)?.tokens ?? 0;
    if (p.status === "paused" && limit != null && n2 >= limit)
      attention.push(
        `${clean(p.name)} paused: token budget reached (${n2} of ${limit}); raise max_tokens in its project.md, then /sf:project:resume ${clean(p.id)}`
      );
  }
  if (ready.length === 1) {
    const p = ready[0];
    attention.push(`${p.name} complete: close it with /sf:project:done ${p.id}`);
  } else if (ready.length > 1)
    attention.push(`${ready.length} projects ready to close: ${ready.map((p) => p.id).join(", ")}`);
  const adhoc = rows.filter((r) => !r.project);
  if (adhoc.length)
    projects.push({
      id: "",
      name: "ad hoc",
      status: "active",
      priority: "",
      planning: "",
      counts: tally(adhoc)
    });
  const reviewing = rows.filter((r) => r.status === "review" && r.verdict === "pending").length;
  return {
    at: now,
    running,
    paused,
    heartbeatAge,
    maxAgents: String(cfg.dispatcher.max_parallel_workers ?? "?"),
    builders: n("doing"),
    reviewers: reviewing,
    agents: { ...agentCounts, total: Object.values(agentCounts).reduce((a, b) => a + b, 0) },
    counts: {
      total: rows.length - n("cancelled"),
      cancelled: n("cancelled"),
      doing: n("doing"),
      review: n("review"),
      blocked: n("blocked"),
      todo: n("todo"),
      done: n("done")
    },
    doneSeconds: rows.filter((r) => r.status === "done").reduce((a, r) => a + r.workSeconds, 0),
    projects,
    rows,
    attention,
    notes,
    logTail: logTail2,
    totals: total.turns > 0 ? `total ${total.turns}t \xB7 ${usd(total.usd)} \xB7 ${Math.floor(total.work / 6e4)}m work` : ""
  };
}
var MAX_BODY = 200 * 1024;
var cleanBody = (s) => s.replace(/[\x00-\x08\x0b-\x1f\x7f]/g, "").replace(/\r\n?/g, "\n");
function detail(kind, name, title, project, file) {
  let text;
  let mtime = 0;
  try {
    text = fs16.readFileSync(file, "utf8");
    mtime = fs16.statSync(file).mtimeMs;
  } catch {
    return { error: `cannot read ${kind} "${name}"` };
  }
  const m = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  const frontmatter = {};
  for (const [k2, v] of Object.entries(m ? parseFrontmatter(`---
${m[1]}
---
`) : {}))
    frontmatter[clean(k2)] = clean(fmtValue(v));
  let body = cleanBody(m ? text.slice(m[0].length) : text);
  if (Buffer.byteLength(body) > MAX_BODY)
    body = `${Buffer.from(body).subarray(0, MAX_BODY).toString("utf8").replace(/\uFFFD$/, "")}

[\u2026 cut: the file is larger than ${MAX_BODY / 1024} KB]`;
  return {
    kind,
    name: clean(name),
    title: clean(title),
    project: clean(project),
    frontmatter,
    body,
    updated: Math.floor(mtime)
  };
}
var plainName = (q) => typeof q === "string" && q.length > 0 && q.length <= 200 && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(q) && !q.includes("..");
function taskDetail(query) {
  if (!plainName(query)) return { error: `not a task name: "${clean(query)}"` };
  const tasks = listTasks2();
  const q = query.toLowerCase();
  let hits = tasks.filter((t2) => t2.name.toLowerCase() === q);
  if (!hits.length) hits = tasks.filter((t2) => t2.name.toLowerCase().startsWith(q));
  if (!hits.length) return { error: `no task "${query}"` };
  if (hits.length > 1) return { error: `"${query}" is ambiguous: ${hits.map((t2) => t2.name).join(", ")}` };
  const t = hits[0];
  const d = detail("task", t.name, t.title, t.project ? t.project.id : "", t.file);
  if ("error" in d) return d;
  d.records = recordsOf(t.file);
  d.phase = phaseLabel(phaseOf(t, { tasks, cfg: loadConfig2() }));
  d.canDone = canMarkDone(t, tasks);
  d.checkFailing = d.canDone ? failingCheck(t) : "";
  return d;
}
function traceText(query) {
  if (!plainName(query)) return { error: `not a task name: "${clean(query)}"` };
  try {
    return { trace: formatTrace(traceOf(String(query))) };
  } catch (e) {
    return { error: clean(e.message) };
  }
}
function canMarkDone(t, tasks) {
  return isHuman(t) && t.fm.status === "todo" && depRefs(t).every((d) => resolveDep(tasks, d)?.fm.status === "done");
}
function failingCheck(t) {
  if (!t.fm.check) return "";
  try {
    const r = JSON.parse(readText(CHECK_RESULTS));
    return t.name in r ? clean(r[t.name]) || "failed" : "";
  } catch {
    return "";
  }
}
function projectDetail(query) {
  if (!plainName(query)) return { error: `not a project id or name: "${clean(query)}"` };
  const q = query.toLowerCase();
  const ps = listProjects2();
  const p = ps.find((x) => x.id.toLowerCase() === q) ?? ps.find((x) => x.name.toLowerCase() === q);
  if (!p) return { error: `no project "${query}"` };
  return detail("project", p.name, p.title, p.id, p.file);
}
function setPaused(paused) {
  const file = CONFIG_FILE;
  const src = readText(file);
  const out = src.replace(/^(\s+paused:\s*)(true|false)/m, `$1${paused}`);
  if (out === src && !new RegExp(`paused:\\s*${paused}`).test(src))
    return `could not find dispatcher.paused in ${CONFIG_FILE}`;
  fs16.writeFileSync(file, out);
  return paused ? "paused: running agents finish, no new ones start" : "resumed: new agents start on the next cycle";
}
function markDone(ref) {
  const tasks = listTasks2();
  const t = tasks.find((x) => x.name === ref);
  if (!t) return `no task "${clean(ref ?? "")}"`;
  try {
    if (isHuman(t) && !["done", "cancelled"].includes(String(t.fm.status)) && !canMarkDone(t, tasks))
      return `${t.name} is not your turn yet: its dependencies are not done`;
    return doneHumanTask(t.name);
  } catch (e) {
    return clean(e.message);
  }
}
function requestStop() {
  const v = buildView();
  if (!v.running) return "dispatcher is not running";
  fs16.mkdirSync(STATE, { recursive: true });
  fs16.writeFileSync(STOP, String(Date.now()));
  return "stop requested (within 15 s); running agents keep going";
}
function startDispatcher() {
  const v = buildView();
  let lockAge = Infinity;
  try {
    lockAge = Date.now() - fs16.statSync(path14.join(STATE, "lock")).mtimeMs;
  } catch {
  }
  if (v.running || lockAge < 3e4) return "dispatcher is already running (or just started)";
  fs16.mkdirSync(STATE, { recursive: true });
  const out = fs16.openSync(LOG, "a");
  const here = path14.dirname(fileURLToPath2(import.meta.url));
  const dispatcher = [path14.join(here, "dispatch.mjs"), path14.join(here, "dispatch.ts")].find((f) => fs16.existsSync(f)) ?? path14.join(here, "dispatch.mjs");
  const child = spawn2(process.execPath, [dispatcher, "run"], {
    cwd: ROOT,
    detached: true,
    stdio: ["ignore", out, out]
  });
  child.unref();
  return `dispatcher started (pid ${child.pid}); it lives in this container, so stopping the container stops it`;
}
if (process.argv[1] === fileURLToPath2(import.meta.url)) {
  const cmd = process.argv[2] || "json";
  const problem = formatProblem(CONTROL);
  if (problem) {
    console.error(problem);
    process.exit(1);
  }
  const act = {
    pause: () => setPaused(true),
    resume: () => setPaused(false),
    stop: requestStop,
    start: startDispatcher
  };
  if (cmd === "json") console.log(JSON.stringify(buildView()));
  else if (cmd === "graph") console.log(readGraphFile()?.trim() ?? JSON.stringify(currentGraph(loadConfig2())));
  else if (cmd === "task") console.log(JSON.stringify(taskDetail(process.argv[3])));
  else if (cmd === "trace") console.log(JSON.stringify(traceText(process.argv[3])));
  else if (cmd === "project") console.log(JSON.stringify(projectDetail(process.argv[3])));
  else if (cmd === "done") console.log(JSON.stringify({ message: markDone(process.argv[3]) }));
  else if (act[cmd]) console.log(JSON.stringify({ message: act[cmd]() }));
  else {
    console.error(
      "usage: view [json|graph|pause|resume|start|stop|task <name>|trace <task>|done <task>|project <id or name>]"
    );
    process.exit(2);
  }
}
export {
  age,
  agentsLine,
  buildView,
  clean,
  fit,
  kf,
  markDone,
  projectDetail,
  readTail,
  requestStop,
  setPaused,
  startDispatcher,
  taskDetail,
  traceText
};
