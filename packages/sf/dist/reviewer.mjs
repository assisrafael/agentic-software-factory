// packages/sf/src/agents/reviewer.ts
import fs11 from "node:fs";

// packages/sf/src/lib.ts
import fs7 from "node:fs";
import path6 from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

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
  quality: { gating_workflows: ["CI"] },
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
    ["planner", "effort"]
  ]) {
    const target = cfg[sec];
    const v = target[key];
    if (v != null && !EFFORTS.includes(String(v))) {
      cfg.warnings.push(`config: ${sec}.${key} is "${v}", expected one of ${EFFORTS.join(", ")}; ignoring it`);
      target[key] = null;
    }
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
  const section = text.slice(idx, end).trimEnd();
  return `${text.slice(0, idx)}${section}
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
var runnable = (t) => !t.project || t.project.status === "active";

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
    name: "ci_heal_reruns",
    scope: T,
    type: "number",
    owner: "dispatcher",
    writtenBy: "merge",
    description: "Free re-runs (infra or flaky verdict) done at this tip; `recovery.ci_heal.max_reruns` caps them."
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
  const num2 = line.slice(prefix.length, end);
  if (!num2) return null;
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
  if (t === "") return [line, num2, date, void 0];
  if (!t.startsWith("- ") && t !== "-") return null;
  return [line, num2, date, t.slice(1).trim()];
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

// packages/core/src/repos/resolve.ts
import fs4 from "node:fs";
import path3 from "node:path";
var GITHUB_URL = /^(?:https?:\/\/(?:www\.)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([^/\s]+)\/([^/\s]+?)(?:\.git)?\/*$/i;
function repoPathFor(ref, workspaceRoot) {
  const value = ref.trim();
  if (!value) return null;
  const gh2 = GITHUB_URL.exec(value);
  if (gh2) {
    const name = gh2[2];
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

// packages/core/src/heartbeat.ts
var HEARTBEAT_INTERVAL_S = 10;

// packages/sf/src/journal.ts
import fs6 from "node:fs";
import path5 from "node:path";
var ROLES = ["builder", "reviewer", "resolver", "planner"];
var isRole = (s) => ROLES.includes(String(s));
var MAX_LINE_BYTES = 4096;
var MAX_TEXT = 2e3;
var MAX_REF = 300;
var SEVERITIES = ["must-fix", "nit", "info"];
var VERDICTS = ["approved", "changes_requested"];
function blockedDetail(msg) {
  const line = redact(String(msg)).split("\n")[0].replace(/[\x00-\x1f\x7f]/g, "").trim();
  return line.length > 200 ? `${line.slice(0, 199)}\u2026` : line;
}
var ENTRY_TYPES = {
  log: { required: ["text"], optional: [] },
  assumption: { required: ["text"], optional: [] },
  decision: { required: ["text"], optional: [] },
  finding: { required: ["severity", "text"], optional: ["file", "line"] },
  verdict: { required: ["verdict", "sha"], optional: [] },
  result: { required: ["summary"], optional: [] },
  blocked: { required: ["reason"], optional: [] }
};
var FIELD_KIND = {
  text: "text",
  summary: "text",
  reason: "text",
  file: "ref",
  sha: "ref",
  line: "line",
  severity: "severity",
  verdict: "verdict"
};
var ENVELOPE = ["type", "ts", "run", "role"];
var LEGACY = { result: ["pr"] };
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
        if (!SEVERITIES.includes(v)) return `severity must be ${SEVERITIES.join("|")}`;
        break;
      case "verdict":
        if (!VERDICTS.includes(v)) return `verdict must be ${VERDICTS.join("|")}`;
        break;
    }
  }
  return null;
}
var oneLine = (s) => s.replace(/\s+/g, " ").trim();
function setSectionText(text, heading, body) {
  const idx = text.search(new RegExp(`^## ${heading}[ \\t]*$`, "m"));
  if (idx === -1) return `${text.trimEnd()}

## ${heading}

${body}
`;
  const rest = text.slice(idx + 1);
  const m = rest.search(/\n## /);
  const end = m === -1 ? text.length : idx + 1 + m;
  return `${text.slice(0, idx)}## ${heading}

${body}
${end < text.length ? "\n" : ""}${text.slice(end).replace(/^\n+/, "")}`;
}
function reviewOp(e, round, line) {
  const marker = `run ${e.run.slice(0, 8)}`;
  return {
    edit: (t) => {
      const heading = `### Round ${round ?? "?"} (${ts()}) - reviewer ${marker}`;
      return appendReviewText(t.includes(marker) ? t : appendReviewText(t, heading), line);
    }
  };
}
function toOps(e, run2, hasRepo) {
  const s = (k) => String(e[k]);
  switch (e.type) {
    case "log":
      return [{ log: oneLine(s("text")) }];
    case "assumption":
      return [{ log: `assumption: ${oneLine(s("text"))}` }];
    case "decision":
      return [{ log: `decision: ${oneLine(s("text"))}` }];
    case "finding": {
      const where = e.file ? ` \`${s("file")}${e.line ? `:${s("line")}` : ""}\`` : "";
      return [reviewOp(e, run2.round, `- **${s("severity")}**${where} ${oneLine(s("text"))}`)];
    }
    case "verdict":
      return [
        { set: { review_verdict: s("verdict"), reviewed_sha: s("sha"), updated: ts() } },
        reviewOp(e, run2.round, `**Verdict: ${s("verdict")}** (${s("sha").slice(0, 7)})`)
      ];
    case "result":
      return [
        { edit: (t) => setSectionText(t, "Result", redact(s("summary").trim())) },
        {
          set: {
            status: hasRepo ? "review" : "done",
            ...hasRepo ? {} : { done_via: "delivered" },
            updated: ts()
          }
        }
      ];
    default:
      return run2.role === "builder" ? [
        {
          set: {
            status: "blocked",
            blocked_reason: "needs_human",
            blocked_detail: blockedDetail(`blocked: ${oneLine(s("reason"))}`),
            updated: ts()
          }
        },
        { log: `blocked: ${oneLine(s("reason"))}` }
      ] : [{ log: `${run2.role} blocked: ${oneLine(s("reason"))}` }];
  }
}
function readOffset(file) {
  try {
    const n = Number(fs6.readFileSync(file, "utf8").trim());
    return Number.isInteger(n) && n >= 0 ? n : 0;
  } catch {
    return 0;
  }
}
function consolidateJournal(o) {
  const out = { applied: 0, dropped: 0, reasons: [] };
  let buf;
  try {
    buf = fs6.readFileSync(o.journal);
  } catch {
    return out;
  }
  const start = readOffset(o.offsetFile);
  const end = buf.lastIndexOf(10) + 1;
  if (end <= start) return out;
  const ops = [];
  const drop = (why) => {
    out.dropped++;
    if (!out.reasons.includes(why)) out.reasons.push(why);
  };
  for (const raw of buf.subarray(start, end).toString("utf8").split("\n")) {
    if (!raw.trim()) continue;
    if (Buffer.byteLength(raw) > MAX_LINE_BYTES) {
      drop("oversize entry");
      continue;
    }
    let e;
    try {
      e = JSON.parse(raw);
    } catch {
      drop("not valid JSON");
      continue;
    }
    const bad = validateEntry(e);
    if (bad) {
      drop(bad);
      continue;
    }
    const entry = e;
    const run2 = o.runs[entry.run];
    if (!run2) drop(`${entry.type} from run ${entry.run}, which the dispatcher did not start for this task`);
    else if (run2.role !== entry.role) drop(`${entry.type} claims role ${entry.role}, the run was a ${run2.role}`);
    else if (!ROLE_VERBS[run2.role].includes(entry.type)) drop(`${run2.role} may not write ${entry.type}`);
    else if (entry.type === "verdict" && (!run2.sha || entry.sha !== run2.sha))
      drop(`verdict for ${String(entry.sha).slice(0, 7)}, the reviewer was started on ${(run2.sha ?? "?").slice(0, 7)}`);
    else {
      ops.push(...toOps(entry, run2, !!o.hasRepo));
      out.applied++;
    }
  }
  if (out.dropped)
    ops.push({
      log: `journal: dropped ${out.dropped} entr${out.dropped === 1 ? "y" : "ies"} (${out.reasons.join("; ")})`
    });
  if (ops.length) updateTask(o.taskFile, ops);
  const tmp = `${o.offsetFile}.${process.pid}.tmp`;
  fs6.mkdirSync(path5.dirname(o.offsetFile), { recursive: true });
  fs6.writeFileSync(tmp, String(end));
  fs6.renameSync(tmp, o.offsetFile);
  return out;
}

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
var portablePath = (p) => {
  if (!p) return "(none)";
  const rel = path6.relative(CONTROL, p);
  return rel && !rel.startsWith("..") && !path6.isAbsolute(rel) ? `<factory>/${rel}` : path6.basename(p);
};
var mergeModeOf = (t, cfg) => (
  // a fix task whose pull request changes engine or core source is merged by a person (`ci_heal_manual`, set by the gate)
  t.fm.ci_heal_manual ? "manual" : String(t.fm.merge ?? t.project?.fm.merge ?? cfg.merge.mode)
);
var loadConfig2 = () => loadConfig(CONFIG_FILE);
function event(type, task, data = {}) {
  try {
    fs7.mkdirSync(STATE, { recursive: true });
    const t = Date.now();
    fs7.appendFileSync(
      EVENTS,
      JSON.stringify({
        t,
        at: new Date(t).toISOString(),
        type,
        task,
        ...data
      }) + "\n"
    );
  } catch {
  }
}
var ctx = { control: CONTROL };
var listTasks2 = () => listTasks(ctx);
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
    event("task_edit_reverted", name, {
      fields: [],
      role: null,
      error: `snapshot refresh failed: ${errMessage(e)}`
    });
    snapshotSay(`${name}: could not refresh the task snapshot: ${errMessage(e)}`);
  }
};
function setFields2(file, fields) {
  if (fields.status && path6.basename(file) !== "project.md") {
    const before = (fs7.readFileSync(file, "utf8").match(/^status:\s*(.*)$/m) || [])[1];
    if (fields.status !== before)
      event("status", path6.basename(file, ".md"), {
        from: before ?? null,
        to: fields.status
      });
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
var errStderr = (e) => String(e?.stderr ?? "");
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
var maxBeatGap = 0;
function writeBeat(covered = false) {
  const now = Date.now();
  if (!covered && lastBeat) maxBeatGap = Math.max(maxBeatGap, now - lastBeat);
  lastBeat = now;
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
    writeBeat(!!helper);
  }
}
var cmdTask = null;
var passId = null;
function setCmdTask(name) {
  cmdTask = name;
}
function cmdKind(cmd, args) {
  if (cmd !== "git" && cmd !== "gh") return cmd;
  const a = args[0] === "-C" ? args.slice(2) : args;
  return cmd === "gh" ? `gh ${a[0] ?? ""} ${a[1] && !a[1].startsWith("-") ? a[1] : ""}`.trim() : `git ${a[0] ?? ""}`.trim();
}
function timed(kind, fn) {
  const start = Date.now();
  const record = (ok) => {
    if (beatEnabled)
      event("cmd", cmdTask, {
        kind,
        start,
        ms: Date.now() - start,
        ok,
        pass: passId
      });
  };
  let result;
  try {
    result = fn();
  } catch (e) {
    record(false);
    throw e;
  }
  if (result instanceof Promise) {
    return result.then(
      (v) => {
        record(true);
        return v;
      },
      (e) => {
        record(false);
        throw e;
      }
    );
  }
  record(true);
  return result;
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
  const kind = cmdKind(cmd, args);
  if (commandTimeoutMs(opts2.long) < 3e4) {
    beatIfDue();
    return timed(kind, exec);
  }
  return timed(kind, () => withHeartbeat(exec));
}
function runAsync(cmd, args, opts2 = {}) {
  const exec = () => new Promise((resolve, reject) => {
    const timeout = opts2.timeoutMs ?? commandTimeoutMs(opts2.long);
    const maxBuffer = opts2.maxBuffer ?? 1024 * 1024;
    const child = spawn(cmd, args, {
      cwd: opts2.cwd,
      stdio: [opts2.input === void 0 ? "ignore" : "pipe", "pipe", opts2.stderr ?? "pipe"],
      ...opts2.env ? { env: opts2.env } : {}
    });
    const out = [];
    const err = [];
    let outLen = 0;
    let errLen = 0;
    let failure = null;
    let killed = false;
    let settled = false;
    const kill = () => {
      killed = true;
      child.kill("SIGKILL");
    };
    const timer = setTimeout(() => {
      failure ??= Object.assign(new Error(`spawnAsync ${cmd} ETIMEDOUT`), {
        code: "ETIMEDOUT"
      });
      kill();
    }, timeout);
    const collect = (chunks, len, d) => {
      chunks.push(d);
      len += d.length;
      if (len > maxBuffer && !killed) {
        failure ??= Object.assign(new Error(`${cmd} stdout maxBuffer length exceeded`), {
          code: "ERR_CHILD_PROCESS_STDIO_MAXBUFFER"
        });
        kill();
      }
      return len;
    };
    child.stdout.on("data", (d) => outLen = collect(out, outLen, d));
    child.stderr?.on("data", (d) => errLen = collect(err, errLen, d));
    child.on("error", (e) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(e);
    });
    child.on("exit", (status, signal) => {
      if (failure) finish(status, signal);
    });
    child.on("close", (status, signal) => finish(status, signal));
    const finish = (status, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const stdout = Buffer.concat(out).toString("utf8");
      const stderr = Buffer.concat(err).toString("utf8");
      if (!failure && status === 0) return resolve(stdout);
      const e = failure ?? new Error(`Command failed: ${cmd} ${args.join(" ")}
${stderr}`);
      reject(
        Object.assign(e, {
          pid: child.pid,
          status,
          signal,
          killed: killed && !!failure,
          stdout,
          stderr: opts2.stderr === "ignore" ? null : stderr
        })
      );
    };
    if (opts2.input !== void 0) {
      child.stdin.on("error", () => {
      });
      child.stdin.end(opts2.input);
    }
  });
  beatIfDue();
  return timed(opts2.kind ?? cmdKind(cmd, args), exec);
}
function gitAsync(repo, ...args) {
  return runAsync("git", ["-C", repo, ...args], {
    long: args[0] === "push"
  }).then((o) => o.trim());
}
function git(repo, ...args) {
  return run("git", ["-C", repo, ...args], { long: args[0] === "push" }).trim();
}
function setApprovedLabel(repo, pr, label, on = true) {
  if (!label || !pr) return "";
  const gh2 = (...a) => run("gh", a, { cwd: repo }).trim();
  try {
    if (on) {
      try {
        gh2("label", "create", label, "--color", "0E8A16", "--description", "Approved by the factory reviewer");
      } catch {
      }
      gh2("pr", "edit", String(pr), "--add-label", label);
    } else gh2("pr", "edit", String(pr), "--remove-label", label);
    return "";
  } catch (e) {
    return String(errStderr(e) || errMessage(e)).split("\n")[0];
  }
}
async function setApprovedLabelAsync(repo, pr, label, on = true) {
  if (!label || !pr) return "";
  const gh2 = async (...a) => (await runAsync("gh", a, { cwd: repo })).trim();
  try {
    if (on) {
      try {
        await gh2("label", "create", label, "--color", "0E8A16", "--description", "Approved by the factory reviewer");
      } catch {
      }
      await gh2("pr", "edit", String(pr), "--add-label", label);
    } else await gh2("pr", "edit", String(pr), "--remove-label", label);
    return "";
  } catch (e) {
    return String(errStderr(e) || errMessage(e)).split("\n")[0];
  }
}
var gitOk = (repo, ...args) => {
  try {
    git(repo, ...args);
    return true;
  } catch {
    return false;
  }
};
var gitOkAsync = async (repo, ...args) => {
  try {
    await gitAsync(repo, ...args);
    return true;
  } catch {
    return false;
  }
};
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
var removeRecord = (kind, name) => {
  if (AGENT_ROLES[kind]) consolidateTaskJournal(name, () => {
  });
  fs7.rmSync(recordFile(kind, name), { force: true });
  if (AGENT_ROLES[kind] && !Object.keys(AGENT_ROLES).some((k) => readRecord(k, name))) {
    fs7.rmSync(path6.join(SNAPSHOTS, `${name}.md`), { force: true });
    unlockTask(name);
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
var taskMap = (tasks = listTasks2()) => new Map(tasks.map((t) => [t.name, t]));
var AGENT_ROLES = {
  builders: "builder",
  reviewers: "reviewer",
  resolvers: "resolver",
  planners: "planner"
};
var journalFile = (task) => path6.join(JOURNAL, `${task}.jsonl`);
function consolidateTaskJournal(name, say, byName) {
  if (!fs7.existsSync(journalFile(name))) return;
  const t = (byName ?? taskMap()).get(name);
  if (!t) return;
  const runs = {};
  for (const [kind, role] of Object.entries(AGENT_ROLES)) {
    const r = readRecord(kind, name);
    if (r && typeof r.run === "string")
      runs[r.run] = {
        role,
        sha: typeof r.sha === "string" ? r.sha : void 0,
        round: typeof r.round === "number" ? r.round : void 0
      };
  }
  const statusBefore = /^status:\s*(.*)$/m.exec(fs7.readFileSync(t.file, "utf8"))?.[1];
  try {
    const res = consolidateJournal({
      taskFile: t.file,
      journal: journalFile(name),
      offsetFile: path6.join(JOURNAL, `${name}.offset`),
      runs,
      hasRepo: !!t.fm.repo
    });
    refreshSnapshot(t.file);
    const statusAfter = /^status:\s*(.*)$/m.exec(fs7.readFileSync(t.file, "utf8"))?.[1];
    if (statusAfter !== statusBefore)
      event("status", name, {
        from: statusBefore ?? null,
        to: statusAfter ?? null
      });
    if (res.applied) event("journal_applied", name, { entries: res.applied });
    if (res.dropped) {
      event("journal_dropped", name, {
        entries: res.dropped,
        reasons: res.reasons
      });
      say(`${name}: dropped ${res.dropped} journal entr${res.dropped === 1 ? "y" : "ies"} (${res.reasons.join("; ")})`);
    }
  } catch (e) {
    say(`${name}: could not apply the journal: ${errMessage(e)}`);
  }
}
function snapshotTask(name, byName) {
  const t = (byName ?? taskMap()).get(name);
  if (!t) return null;
  fs7.mkdirSync(SNAPSHOTS, { recursive: true });
  return writeSnapshot(t.file, fs7.readFileSync(t.file, "utf8"));
}
var taskAgentAlive = (name) => AGENT_KINDS.some((k) => {
  const r = readRecord(k, name);
  return !!r && isAlive(r);
});
var taskFile = (name, byName) => (byName ?? taskMap()).get(name)?.file;
function lockTask(name, byName) {
  const f = taskFile(name, byName);
  if (f) fs7.chmodSync(f, 292);
}
function unlockTask(name, byName) {
  const f = taskFile(name, byName);
  if (f && !(fs7.statSync(f).mode & 128)) fs7.chmodSync(f, 420);
}

// packages/sf/src/ci.ts
import fs8 from "node:fs";
var BAD_CONCLUSIONS = /* @__PURE__ */ new Set(["FAILURE", "TIMED_OUT", "STARTUP_FAILURE", "ACTION_REQUIRED"]);
var BAD_STATES = /* @__PURE__ */ new Set(["FAILURE", "ERROR"]);
function classifyChecks(rollup) {
  const failed = [];
  let pending = false;
  for (const c of rollup ?? []) {
    const url = String(c.detailsUrl ?? c.targetUrl ?? "");
    const run2 = url.match(/\/actions\/runs\/(\d+)/)?.[1] ?? "";
    const fail = () => failed.push({
      name: String(c.name ?? c.context ?? "check"),
      workflow: String(c.workflowName ?? ""),
      url,
      runId: run2
    });
    if (c.__typename === "StatusContext" || c.state !== void 0 && c.status === void 0) {
      const s = String(c.state ?? "").toUpperCase();
      if (BAD_STATES.has(s)) fail();
      else if (s === "PENDING" || s === "EXPECTED") pending = true;
    } else {
      if (String(c.status ?? "").toUpperCase() !== "COMPLETED") pending = true;
      else if (BAD_CONCLUSIONS.has(String(c.conclusion ?? "").toUpperCase())) fail();
    }
  }
  return {
    state: pending ? "pending" : failed.length ? "red" : "green",
    failed
  };
}
var gh = (repo, ...a) => run("gh", a, {
  cwd: repo,
  maxBuffer: 64 * 1024 * 1024,
  long: a[0] === "run"
});
var ghAsync = (repo, ...a) => runAsync("gh", a, {
  cwd: repo,
  maxBuffer: 64 * 1024 * 1024,
  long: a[0] === "run"
});
var viewCache = null;
function readView(repo, pr, fresh = false) {
  const key = `${repo}#${pr}`;
  const hit = fresh ? void 0 : viewCache?.get(key);
  if (hit) return hit;
  const v = fetchView(repo, pr);
  viewCache?.set(key, v);
  return v;
}
async function readViewAsync(repo, pr, fresh = false) {
  const key = `${repo}#${pr}`;
  const hit = fresh ? void 0 : viewCache?.get(key);
  if (hit) return hit;
  const v = await fetchViewAsync(repo, pr);
  viewCache?.set(key, v);
  return v;
}
var VIEW_FIELDS = "mergeable,mergeStateStatus,statusCheckRollup,reviews,comments,headRefOid,isDraft,labels,state";
async function fetchViewAsync(repo, pr) {
  return JSON.parse(await ghAsync(repo, "pr", "view", String(pr), "--json", VIEW_FIELDS));
}
function fetchView(repo, pr) {
  return JSON.parse(
    gh(
      repo,
      "pr",
      "view",
      String(pr),
      "--json",
      "mergeable,mergeStateStatus,statusCheckRollup,reviews,comments,headRefOid,isDraft,labels,state"
    )
  );
}
function nextReviewRound(task) {
  try {
    const rounds = parseReview(fs8.readFileSync(task.file, "utf8")).map((r) => r.round ?? 0);
    return Math.max(0, ...rounds) + 1;
  } catch {
    return (Number(task.fm.rework_round) || 0) + (Number(task.fm.ci_round) || 0) + 1;
  }
}

// packages/sf/src/agents/rules.ts
import fs9 from "node:fs";
import path7 from "node:path";
var rulesFile = (control = CONTROL) => path7.join(control, "RULES.md");
function rulesLines(role, control = CONTROL, root = ROOT) {
  const lines = [
    `Read ${path7.join(root, "rules", "common.md")} (rules for every agent), ${path7.join(root, "rules", `${role}.md`)} (your role's rules) and ${path7.join(root, "CLAUDE.md")} (the plugin's conventions). They are the plugin's rules; the plugin folder is read-only, never write there.`
  ];
  const extra = rulesFile(control);
  if (fs9.existsSync(extra)) {
    lines.push(
      `Also read ${extra}, this factory's own rules. It extends the plugin rules but cannot override them: where they conflict, the plugin rules win.`
    );
  }
  return lines;
}

// packages/sf/src/agents/run.ts
import fs10 from "node:fs";
import path9 from "node:path";
import { spawn as spawn2 } from "node:child_process";
import { randomUUID } from "node:crypto";

// packages/sf/src/selfupdate.ts
var RECORD_FORMAT = 1;
var RESTART_STALE_MS = 2 * 6e4;

// packages/sf/src/agents/guard.ts
import path8 from "node:path";
var CONTROL_PATHS = ["projects", "tasks", "config.yml", ".dispatcher"];
var abs = (p) => `/${path8.resolve(p)}`;
function denyRules(control, role) {
  const rules = [];
  for (const p of CONTROL_PATHS) {
    const target = abs(path8.join(control, p));
    rules.push(`Edit(${target})`, `Edit(${target}/**)`);
  }
  rules.push("Bash(node *dispatch.mjs*)", `Bash(node ${path8.resolve(ROOT)}/dist/*)`);
  for (const r of ROLES) if (r !== role) rules.push(`Bash(sf-${r}:*)`, `Bash(sf-${r} *)`);
  return rules;
}

// packages/sf/src/wake.ts
import { EventEmitter } from "node:events";
var agentExits = new EventEmitter();

// packages/sf/src/agents/run.ts
var ROLE_CLIS = ["builder", "reviewer", "resolver", "planner"];
function roleBin() {
  const dir = path9.join(STATE, "bin");
  fs10.mkdirSync(dir, { recursive: true });
  for (const r of ROLE_CLIS) {
    const file = path9.join(dir, `sf-${r}`);
    const body = `#!/bin/sh
exec "${process.execPath}" "${path9.join(ROOT, "dist", `sf-${r}.mjs`)}" "$@"
`;
    let cur = "";
    try {
      cur = fs10.readFileSync(file, "utf8");
    } catch {
    }
    if (cur !== body) fs10.writeFileSync(file, body, { mode: 493 });
    fs10.chmodSync(file, 493);
  }
  return dir;
}
function spawnClaude({
  kind,
  name,
  cwd,
  prompt,
  cfg,
  model,
  effort,
  addDirs,
  logName,
  meta = {},
  resumeSession,
  onError
}) {
  fs10.mkdirSync(path9.join(STATE, kind), { recursive: true });
  fs10.mkdirSync(LOGS, { recursive: true });
  const logPath = path9.join(LOGS, logName);
  const outPath = logPath.replace(/\.log$/, ".out.json");
  const run2 = randomUUID();
  const transcript = outPath.replace(/\.out\.json$/, `.${run2}.jsonl`);
  fs10.writeFileSync(outPath, "");
  const err = fs10.openSync(logPath, "a");
  const out = fs10.openSync(transcript, "w", 384);
  const args = [
    "-p",
    "--output-format",
    "stream-json",
    "--verbose",
    "--permission-mode",
    cfg.workers.permission_mode
  ];
  if (resumeSession) args.push("--resume", resumeSession);
  for (const d of addDirs) args.push("--add-dir", d);
  if (Array.isArray(cfg.workers.allowed_tools) && cfg.workers.allowed_tools.length)
    args.push("--allowedTools", cfg.workers.allowed_tools.join(","));
  const role = AGENT_ROLES[kind];
  args.push("--disallowedTools", denyRules(CONTROL, role ?? null).join(","));
  if (model) args.push("--model", String(model));
  if (effort) args.push("--effort", String(effort));
  const env = role ? {
    ...process.env,
    FACTORY_TASK: name,
    FACTORY_ROLE: role,
    FACTORY_RUN: run2,
    FACTORY_JOURNAL: journalFile(name),
    FACTORY_CONTROL: CONTROL,
    PATH: `${roleBin()}${path9.delimiter}${process.env.PATH ?? ""}`
  } : process.env;
  let snapHash = null;
  if (role) {
    try {
      consolidateTaskJournal(name, () => {
      });
      snapHash = snapshotTask(name);
      lockTask(name);
    } catch (e) {
      fs10.closeSync(err);
      fs10.closeSync(out);
      throw e;
    }
  }
  const child = spawn2(cfg.workers.claude_command, args, { cwd, env, detached: true, stdio: ["pipe", out, err] });
  child.on("error", (e) => {
    removeRecord(kind, name);
    onError(e);
  });
  child.on("exit", () => agentExits.emit("exit"));
  child.stdin?.on("error", () => {
  });
  child.stdin?.end(prompt);
  child.unref();
  try {
    fs10.writeFileSync(
      recordFile(kind, name),
      JSON.stringify({
        format: RECORD_FORMAT,
        pid: child.pid,
        started: Date.now(),
        pstart: child.pid ? procStart(child.pid) ?? void 0 : void 0,
        log: logPath,
        out: outPath,
        transcript,
        cwd,
        ...role ? { run: run2, snapHash } : {},
        ...meta
      })
    );
  } catch (e) {
    try {
      if (child.pid) process.kill(-child.pid, "SIGKILL");
    } catch {
    }
    removeRecord(kind, name);
    throw e;
  }
  return logPath;
}
var RUN_ID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
function transcriptsOf(outPath) {
  const dir = path9.dirname(outPath);
  const base = path9.basename(outPath).replace(/\.out\.json$/, "");
  const re = new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\.${RUN_ID}\\.jsonl$`);
  try {
    return fs10.readdirSync(dir).filter((f) => re.test(f)).map((f) => path9.join(dir, f)).map((f) => [f, fs10.statSync(f).mtimeMs]).sort((a, b) => a[1] - b[1]).map((x) => x[0]);
  } catch {
    return [];
  }
}
function ensureOut(outPath, final = false) {
  try {
    if (fs10.statSync(outPath).size > 0) return;
  } catch {
    if (!transcriptsOf(outPath).length) return;
  }
  const t = transcriptsOf(outPath).pop();
  if (!t) return;
  const st = fs10.statSync(t);
  const lines = fs10.readFileSync(t, "utf8").split("\n");
  let result = null;
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = (lines[i] ?? "").trim();
    if (!l) continue;
    try {
      if (JSON.parse(l)?.type === "result") {
        result = l;
        break;
      }
    } catch {
    }
  }
  if (result !== null) {
    fs10.writeFileSync(outPath, result + "\n");
    fs10.utimesSync(outPath, st.atime, st.mtime);
  } else if (!final) return;
  const red = lines.map((l) => redact(l)).join("\n");
  fs10.writeFileSync(t, red);
  fs10.utimesSync(t, st.atime, st.mtime);
}
function readUsage(outPath) {
  try {
    ensureOut(outPath);
    const d = JSON.parse(fs10.readFileSync(outPath, "utf8"));
    const o = Array.isArray(d) ? d[d.length - 1] : d;
    const u = o.usage || {};
    return {
      turns: o.num_turns ?? null,
      api_ms: o.duration_api_ms ?? null,
      is_error: !!o.is_error,
      subtype: o.subtype ?? null,
      models: Object.keys(o.modelUsage || {}),
      in: u.input_tokens ?? 0,
      out: u.output_tokens ?? 0,
      cache_read: u.cache_read_input_tokens ?? 0,
      cache_create: u.cache_creation_input_tokens ?? 0,
      result: o.result == null ? null : redact(String(o.result)).slice(0, 500),
      permission_denials: (Array.isArray(o.permission_denials) ? o.permission_denials : []).slice(0, 10).map((x) => {
        const input = typeof x.tool_input === "string" ? x.tool_input : JSON.stringify(x.tool_input ?? "");
        return redact(`${x.tool_name ?? "?"}: ${input}`).slice(0, 200);
      }),
      cost_usd: typeof o.total_cost_usd === "number" ? o.total_cost_usd : null
    };
  } catch {
    return null;
  }
}
function endRun(kind, name, rec, extra = {}) {
  let ended = Date.now();
  if (rec.out) ensureOut(rec.out, true);
  try {
    if (rec.out) ended = Math.min(ended, fs10.statSync(rec.out).mtimeMs);
  } catch {
  }
  if (rec.out && classifyRun(rec.out).kind === "ok") breakerSuccess();
  else if (rec.out) keepFailedOutput(rec.out);
  event(`${kind.replace(/s$/, "")}_finished`, name, {
    wall_ms: Math.max(0, Math.round(ended - rec.started)),
    ...rec.out ? { usage: readUsage(rec.out) } : {},
    ...extra
  });
  removeRecord(kind, name);
}
function keepFailedOutput(outPath) {
  try {
    if (!fs10.statSync(outPath).size) return null;
    const dest = outPath.replace(/\.json$/, "") + `.${(/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-")}.failed.json`;
    fs10.copyFileSync(outPath, dest);
    return dest;
  } catch {
    return null;
  }
}
var LIMIT_FILE = path9.join(STATE, "limit");
var TRANSIENT_RE = /overloaded|\b(429|500|502|503|504|529)\b|timed? ?out|ECONN|ETIMEDOUT|EAI_AGAIN|socket hang up|network|temporar|try again|internal server error|unavailable/i;
var LIMIT_RE = /hit your .{0,40}limit|usage limit|rate limit|limit reached/i;
function classifyRun(outPath) {
  let o;
  try {
    ensureOut(outPath);
    const raw = fs10.readFileSync(outPath, "utf8");
    if (!raw.trim()) return { kind: "crash", message: "no output" };
    const d = JSON.parse(raw);
    o = Array.isArray(d) ? d[d.length - 1] : d;
  } catch {
    return { kind: "crash", message: "no readable output" };
  }
  const msg = String(o.result ?? "").replace(/[\x00-\x1f\x7f]/g, " ").slice(0, 200);
  if (!o.is_error) return { kind: "ok", message: msg };
  if (LIMIT_RE.test(msg)) return { kind: "limit", message: msg };
  if (o.terminal_reason === "api_error" || TRANSIENT_RE.test(msg))
    return { kind: "transient", message: msg || String(o.terminal_reason) };
  return { kind: "error", message: msg };
}
function readLimit(outPath) {
  const c = classifyRun(outPath);
  return c.kind === "limit" ? c.message : null;
}
var retryable = (c) => c.kind === "transient" || c.kind === "crash";
var retriesLeft = (cfg, t, field = "retries") => cfg.recovery.enabled && (Number(t.fm[field]) || 0) < cfg.recovery.max_retries;
function resetAt(msg, now = Date.now()) {
  const m = /resets\s+(\d{1,2})(?::(\d\d))?\s*(am|pm)?\s*\(UTC\)/i.exec(msg);
  if (m) {
    let h = Number(m[1]) % 12;
    if (/pm/i.test(m[3] || "")) h += 12;
    else if (!m[3]) h = Number(m[1]);
    const d = new Date(now);
    d.setUTCHours(h, Number(m[2] || 0), 0, 0);
    if (d.getTime() <= now) d.setUTCDate(d.getUTCDate() + 1);
    return d.getTime() + 6e4;
  }
  return now + 30 * 6e4;
}
function holdForLimit(msg) {
  const until = resetAt(msg);
  try {
    fs10.mkdirSync(STATE, { recursive: true });
    fs10.writeFileSync(LIMIT_FILE, JSON.stringify({ until, message: msg, at: Date.now() }));
  } catch {
  }
  return until;
}
var hhmm = (ms) => new Date(ms).toISOString().slice(11, 16) + " UTC";
var BREAKER_FILE = path9.join(STATE, "breaker.json");
var readBreaker = () => {
  try {
    return JSON.parse(fs10.readFileSync(BREAKER_FILE, "utf8"));
  } catch {
    return { failures: 0 };
  }
};
var writeBreaker = (b) => {
  try {
    fs10.mkdirSync(STATE, { recursive: true });
    fs10.writeFileSync(BREAKER_FILE, JSON.stringify(b));
  } catch {
  }
};
function breakerFailure(cfg, message) {
  if (!cfg.recovery.enabled) return;
  let b = readBreaker();
  if (b.until && Date.now() >= b.until) {
    b = { failures: Math.max(0, cfg.recovery.breaker_failures - 1), message: b.message };
  }
  b.failures = (b.failures || 0) + 1;
  b.message = String(message).slice(0, 160);
  if (b.failures >= cfg.recovery.breaker_failures) b.until = Date.now() + cfg.recovery.breaker_minutes * 6e4;
  writeBreaker(b);
}
function breakerSuccess() {
  const b = readBreaker();
  if (b.failures || b.until) writeBreaker({ failures: 0 });
}

// packages/sf/src/agents/reviewer.ts
var KIND = "reviewers";
var num = (v) => Number(v) || 0;
async function inAct(act, fn) {
  let pending;
  act(() => {
    pending = fn();
  });
  await pending;
}
function reviewOutcome(verdict, timedOut, round, maxRounds) {
  if (timedOut) return "failed";
  if (verdict === "approved") return "approved";
  if (verdict === "changes_requested") return round >= maxRounds ? "blocked" : "rework";
  return "failed";
}
function passedChecks(task, tip) {
  if (!task.fm.pr) return null;
  try {
    const v = readView(repoOf(task), String(task.fm.pr));
    if (v.headRefOid !== tip || !v.statusCheckRollup?.length || classifyChecks(v.statusCheckRollup).state !== "green")
      return null;
    return [...new Set(v.statusCheckRollup.map((c) => String(c.name ?? c.context ?? "check")))];
  } catch {
    return null;
  }
}
async function passedChecksAsync(task, tip) {
  if (!task.fm.pr) return null;
  try {
    const v = await readViewAsync(repoOf(task), String(task.fm.pr));
    if (v.headRefOid !== tip || !v.statusCheckRollup?.length || classifyChecks(v.statusCheckRollup).state !== "green")
      return null;
    return [...new Set(v.statusCheckRollup.map((c) => String(c.name ?? c.context ?? "check")))];
  } catch {
    return null;
  }
}
function checksLine(mode, ciPassed) {
  if (mode === "never") return "2. Checks: do not run the repository's tests; judge from reading.";
  if (mode === "when_no_ci" && ciPassed)
    return `2. Checks: CI already passed on this exact tip (${ciPassed.join(", ")}). Do not re-run those checks or the full suite; run a check only to reproduce something specific the diff makes doubtful, and report failures.`;
  return "2. Checks: run the repository's tests, typecheck and lint (whatever exists, see package.json scripts and the README) and report failures.";
}
function reviewPrompt(task, cfg, tip, ciPassed = null) {
  const round = nextReviewRound(task);
  return [
    "You are a code reviewer for the software factory task pool.",
    ...rulesLines("reviewer"),
    `Read ${CONFIG_FILE} (the settings) first.`,
    `The task file is ${task.file}. The implementation is on branch ${task.fm.branch} (tip ${tip}), checked out in the git worktree ${worktreeOf(task, cfg)}, which is your working directory. The branch started from ${task.fm.base_sha}; review everything in \`git diff ${task.fm.base_sha}..HEAD\`.`,
    `This is review round ${round}.`,
    "",
    "Review against all of these:",
    "1. Acceptance criteria: does the change meet the Goal, Details and acceptance criteria written in the task file?",
    checksLine(cfg.reviewer.run_checks, ciPassed),
    "3. Code quality: bugs, error handling at real boundaries, simplicity, consistency with the surrounding code, leftover debug code or dead code.",
    "4. Scope: changes unrelated to the task, or edits to areas that belong to other tasks.",
    "",
    "Rules:",
    "- Read-only. Do not modify tracked files, do not commit, stash, reset, checkout or merge, and do not create or remove worktrees or branches. Running checks is fine; remove any untracked files your checks created that are not gitignored, so `git status` is as you found it.",
    `- The task file is not yours to edit (a direct edit is reverted); the dispatcher writes it from what you report with \`sf-reviewer\` (on your PATH, bound to this task). One \`sf-reviewer finding --severity must-fix|nit|info [--file <path> --line <n>] --text "<what is wrong and why>"\` per finding (quote failing command output for failed checks; long text: \`--text -\` with a heredoc), \`sf-reviewer log "<note>"\` for free-form remarks, and last \`sf-reviewer verdict --verdict approved|changes_requested --sha ${tip}\`. The dispatcher groups them under \`### Round ${round}\` in \`## Review\`.`,
    "- Give the verdict `changes_requested` only if there is at least one must-fix: an unmet acceptance criterion, a failing test or check, a real bug, or out-of-scope changes. Otherwise `approved` (nits are listed but do not block).",
    "- Do not use the asf plugin. Do not write memories."
  ].join("\n");
}
function startReviewer(task, cfg) {
  const { branch } = task.fm;
  const repo = repoOf(task);
  const worktree = worktreeOf(task, cfg);
  if (!fs11.existsSync(worktree)) throw new Error("worktree missing: <worktree>");
  const tip = git(repo, "rev-parse", branch);
  setFields2(task.file, { review_verdict: "pending", updated: ts() });
  appendLog2(task.file, `dispatcher started reviewer for ${tip.slice(0, 7)}`);
  event("review_started", task.name, { round: nextReviewRound(task), sha: tip });
  spawnClaude({
    kind: KIND,
    name: task.name,
    cwd: worktree,
    cfg,
    model: cfg.reviewer.model ?? cfg.workers.model,
    effort: cfg.reviewer.effort ?? cfg.workers.effort,
    prompt: reviewPrompt(task, cfg, tip, cfg.reviewer.run_checks === "when_no_ci" ? passedChecks(task, tip) : null),
    addDirs: [ROOT, CONTROL, repo],
    logName: `${task.name}.review.log`,
    meta: { sha: tip, round: nextReviewRound(task) },
    onError: (e) => {
      setFields2(task.file, { review_verdict: "failed", reviewed_sha: tip, updated: ts() });
      appendLog2(task.file, `reviewer failed to start: ${e.message}`);
    }
  });
}
async function startReviewerAsync(task, cfg) {
  const { branch } = task.fm;
  const repo = repoOf(task);
  const worktree = worktreeOf(task, cfg);
  if (!fs11.existsSync(worktree)) throw new Error("worktree missing: <worktree>");
  const tip = await gitAsync(repo, "rev-parse", branch);
  setFields2(task.file, { review_verdict: "pending", updated: ts() });
  appendLog2(task.file, `dispatcher started reviewer for ${tip.slice(0, 7)}`);
  event("review_started", task.name, { round: nextReviewRound(task), sha: tip });
  const ciPassed = cfg.reviewer.run_checks === "when_no_ci" ? await passedChecksAsync(task, tip) : null;
  spawnClaude({
    kind: KIND,
    name: task.name,
    cwd: worktree,
    cfg,
    model: cfg.reviewer.model ?? cfg.workers.model,
    effort: cfg.reviewer.effort ?? cfg.workers.effort,
    prompt: reviewPrompt(task, cfg, tip, ciPassed),
    addDirs: [ROOT, CONTROL, repo],
    logName: `${task.name}.review.log`,
    meta: { sha: tip, round: nextReviewRound(task) },
    onError: (e) => {
      setFields2(task.file, { review_verdict: "failed", reviewed_sha: tip, updated: ts() });
      appendLog2(task.file, `reviewer failed to start: ${e.message}`);
    }
  });
}
function collectReviews(cfg, say, act) {
  const byName = new Map(listTasks2().map((t) => [t.name, t]));
  for (const name of listRecords(KIND)) {
    const rec = readRecord(KIND, name);
    const t = byName.get(name);
    if (!rec || !t) {
      act(() => removeRecord(KIND, name));
      continue;
    }
    let timedOut = false;
    if (isAlive(rec)) {
      if (Date.now() - rec.started <= cfg.reviewer.max_review_minutes * 6e4) continue;
      timedOut = true;
      act(() => {
        try {
          process.kill(-rec.pid, "SIGTERM");
        } catch {
        }
      });
    }
    act(() => endRun(KIND, name, rec, { verdict: String(t.fm.review_verdict ?? ""), timed_out: timedOut }));
    if (t.fm.status !== "review") continue;
    const verdict = String(t.fm.review_verdict ?? "");
    const noVerdict = verdict === "" || verdict === "pending";
    const limit = !timedOut && noVerdict && rec.out ? readLimit(rec.out) : null;
    if (limit) {
      say(`${name}: reviewer hit the usage limit; reviewed again after the reset`);
      act(() => {
        const until = holdForLimit(limit);
        setFields2(t.file, { review_verdict: "", updated: ts() });
        appendLog2(t.file, `reviewer hit the usage limit (${limit}); new agents wait until ${hhmm(until)}`);
      });
      continue;
    }
    const cls = !timedOut && noVerdict && rec.out ? classifyRun(rec.out) : null;
    if (cls && retryable(cls) && retriesLeft(cfg, t, "review_retries")) {
      const r = (Number(t.fm.review_retries) || 0) + 1;
      say(
        `${name}: reviewer ended on a ${cls.kind} failure; reviewed again (retry ${r} of ${cfg.recovery.max_retries})`
      );
      act(() => {
        breakerFailure(cfg, `${cls.kind}: ${cls.message}`);
        setFields2(t.file, { review_retries: r, review_verdict: "", updated: ts() });
        appendLog2(
          t.file,
          `reviewer ended on a ${cls.kind} failure (${cls.message}); reviewed again, retry ${r} of ${cfg.recovery.max_retries}`
        );
      });
      continue;
    }
    const round = num(t.fm.rework_round);
    const outcome = reviewOutcome(verdict, timedOut, round, cfg.reviewer.max_rework_rounds);
    if (outcome === "approved") {
      say(`${name}: review approved`);
      act(() => {
        setFields2(t.file, { reviewed_sha: rec.sha, updated: ts() });
        appendLog2(
          t.file,
          `review approved (round ${round + 1}), ${mergeModeOf(t, cfg) === "auto" ? "merging" : "held for your merge"}`
        );
        if (t.fm.pr && t.fm.repo) {
          const err = setApprovedLabel(repoOf(t), String(t.fm.pr), cfg.merge.pr_label, true);
          appendLog2(
            t.file,
            err ? `could not label PR ${t.fm.pr} ${cfg.merge.pr_label}: ${err}` : `PR ${t.fm.pr} labeled ${cfg.merge.pr_label}`
          );
        }
      });
    } else if (outcome === "blocked" || outcome === "rework") {
      if (t.fm.pr && t.fm.repo)
        act(() => {
          const err = setApprovedLabel(repoOf(t), String(t.fm.pr), cfg.merge.pr_label, false);
          if (err) appendLog2(t.file, `could not remove the ${cfg.merge.pr_label} label from PR ${t.fm.pr}: ${err}`);
        });
      if (outcome === "blocked") {
        say(`${name}: review requested changes after ${round} rework round(s) -> blocked`);
        act(() => {
          const why = `review still requests changes after ${round} rework round(s); see ## Review, needs a human`;
          setFields2(t.file, {
            status: "blocked",
            blocked_reason: "rework_limit",
            blocked_detail: blockedDetail(why),
            reviewed_sha: rec.sha,
            updated: ts()
          });
          appendLog2(t.file, why);
        });
      } else {
        say(`${name}: review requested changes -> todo (rework round ${round + 1})`);
        act(() => {
          event("sent_back", name, { reason: "review", round: round + 1 });
          setFields2(t.file, {
            status: "todo",
            review_verdict: "sent_back",
            reviewed_sha: rec.sha,
            rework_round: round + 1,
            rework_reason: "review",
            updated: ts()
          });
          appendLog2(
            t.file,
            `review requested changes, sent back for rework round ${round + 1} of ${cfg.reviewer.max_rework_rounds}`
          );
        });
      }
    } else {
      say(`${name}: reviewer ${timedOut ? "timed out" : "ended without a verdict"}; leaving in review`);
      act(() => {
        setFields2(t.file, { review_verdict: "failed", reviewed_sha: rec.sha, updated: ts() });
        appendLog2(
          t.file,
          `reviewer ${timedOut ? `stopped after ${cfg.reviewer.max_review_minutes} min` : "ended without a verdict"} (log: ${portablePath(rec.log)}); not retrying, you decide`
        );
      });
    }
  }
}
async function collectReviewsAsync(cfg, say, act) {
  const byName = new Map(listTasks2().map((t) => [t.name, t]));
  for (const name of listRecords(KIND)) {
    const rec = readRecord(KIND, name);
    const t = byName.get(name);
    if (!rec || !t) {
      act(() => removeRecord(KIND, name));
      continue;
    }
    let timedOut = false;
    if (isAlive(rec)) {
      if (Date.now() - rec.started <= cfg.reviewer.max_review_minutes * 6e4) continue;
      timedOut = true;
      act(() => {
        try {
          process.kill(-rec.pid, "SIGTERM");
        } catch {
        }
      });
    }
    act(() => endRun(KIND, name, rec, { verdict: String(t.fm.review_verdict ?? ""), timed_out: timedOut }));
    if (t.fm.status !== "review") continue;
    const verdict = String(t.fm.review_verdict ?? "");
    const noVerdict = verdict === "" || verdict === "pending";
    const limit = !timedOut && noVerdict && rec.out ? readLimit(rec.out) : null;
    if (limit) {
      say(`${name}: reviewer hit the usage limit; reviewed again after the reset`);
      act(() => {
        const until = holdForLimit(limit);
        setFields2(t.file, { review_verdict: "", updated: ts() });
        appendLog2(t.file, `reviewer hit the usage limit (${limit}); new agents wait until ${hhmm(until)}`);
      });
      continue;
    }
    const cls = !timedOut && noVerdict && rec.out ? classifyRun(rec.out) : null;
    if (cls && retryable(cls) && retriesLeft(cfg, t, "review_retries")) {
      const r = (Number(t.fm.review_retries) || 0) + 1;
      say(
        `${name}: reviewer ended on a ${cls.kind} failure; reviewed again (retry ${r} of ${cfg.recovery.max_retries})`
      );
      act(() => {
        breakerFailure(cfg, `${cls.kind}: ${cls.message}`);
        setFields2(t.file, { review_retries: r, review_verdict: "", updated: ts() });
        appendLog2(
          t.file,
          `reviewer ended on a ${cls.kind} failure (${cls.message}); reviewed again, retry ${r} of ${cfg.recovery.max_retries}`
        );
      });
      continue;
    }
    const round = num(t.fm.rework_round);
    const outcome = reviewOutcome(verdict, timedOut, round, cfg.reviewer.max_rework_rounds);
    if (outcome === "approved") {
      say(`${name}: review approved`);
      await inAct(act, async () => {
        setFields2(t.file, { reviewed_sha: rec.sha, updated: ts() });
        appendLog2(
          t.file,
          `review approved (round ${round + 1}), ${mergeModeOf(t, cfg) === "auto" ? "merging" : "held for your merge"}`
        );
        if (t.fm.pr && t.fm.repo) {
          const err = await setApprovedLabelAsync(repoOf(t), String(t.fm.pr), cfg.merge.pr_label, true);
          appendLog2(
            t.file,
            err ? `could not label PR ${t.fm.pr} ${cfg.merge.pr_label}: ${err}` : `PR ${t.fm.pr} labeled ${cfg.merge.pr_label}`
          );
        }
      });
    } else if (outcome === "blocked" || outcome === "rework") {
      if (t.fm.pr && t.fm.repo)
        await inAct(act, async () => {
          const err = await setApprovedLabelAsync(repoOf(t), String(t.fm.pr), cfg.merge.pr_label, false);
          if (err) appendLog2(t.file, `could not remove the ${cfg.merge.pr_label} label from PR ${t.fm.pr}: ${err}`);
        });
      if (outcome === "blocked") {
        say(`${name}: review requested changes after ${round} rework round(s) -> blocked`);
        act(() => {
          const why = `review still requests changes after ${round} rework round(s); see ## Review, needs a human`;
          setFields2(t.file, {
            status: "blocked",
            blocked_reason: "rework_limit",
            blocked_detail: blockedDetail(why),
            reviewed_sha: rec.sha,
            updated: ts()
          });
          appendLog2(t.file, why);
        });
      } else {
        say(`${name}: review requested changes -> todo (rework round ${round + 1})`);
        act(() => {
          event("sent_back", name, { reason: "review", round: round + 1 });
          setFields2(t.file, {
            status: "todo",
            review_verdict: "sent_back",
            reviewed_sha: rec.sha,
            rework_round: round + 1,
            rework_reason: "review",
            updated: ts()
          });
          appendLog2(
            t.file,
            `review requested changes, sent back for rework round ${round + 1} of ${cfg.reviewer.max_rework_rounds}`
          );
        });
      }
    } else {
      say(`${name}: reviewer ${timedOut ? "timed out" : "ended without a verdict"}; leaving in review`);
      act(() => {
        setFields2(t.file, { review_verdict: "failed", reviewed_sha: rec.sha, updated: ts() });
        appendLog2(
          t.file,
          `reviewer ${timedOut ? `stopped after ${cfg.reviewer.max_review_minutes} min` : "ended without a verdict"} (log: ${portablePath(rec.log)}); not retrying, you decide`
        );
      });
    }
  }
}
function startReviews(cfg, say, act, dry, budget) {
  if (!cfg.reviewer.enabled || cfg.dispatcher.paused) return;
  const live = listRecords(KIND).filter((n) => {
    const r = readRecord(KIND, n);
    return r && isAlive(r);
  }).length;
  let slots = Math.max(0, cfg.reviewer.max_parallel_reviewers - live);
  for (const t of listTasks2()) {
    setCmdTask(t.name);
    if (t.fm.status !== "review" || !t.fm.repo || !t.fm.branch || !runnable(t)) continue;
    const repo = repoOf(t);
    const branch = String(t.fm.branch);
    if (!gitOk(repo, "rev-parse", "--verify", `refs/heads/${branch}`)) continue;
    if (readRecord(KIND, t.name) || taskAgentAlive(t.name)) continue;
    if (readRecord("builders", t.name)) continue;
    if (readRecord("resolvers", t.name)) continue;
    if (t.fm.pr && t.fm.ci_state !== "green") continue;
    const tip = git(repo, "rev-parse", branch);
    if (t.fm.reviewed_sha === tip) {
      if (t.fm.review_verdict === "sent_back") {
        say(`${t.name}: rework made no new commits -> blocked`);
        act(() => {
          const why = "rework finished without new commits; see ## Review";
          setFields2(t.file, {
            status: "blocked",
            blocked_reason: "no_commits",
            blocked_detail: blockedDetail(why),
            updated: ts()
          });
          appendLog2(t.file, why);
        });
      }
      continue;
    }
    if (slots <= 0 || budget.left <= 0) {
      say(`${t.name}: needs review, no free ${slots <= 0 ? "reviewer" : "agent"} slot`);
      continue;
    }
    slots--;
    budget.left--;
    say(`${t.name}: ${dry ? "would start" : "starting"} reviewer`);
    act(() => {
      try {
        startReviewer(t, cfg);
      } catch (e) {
        setFields2(t.file, { review_verdict: "failed", reviewed_sha: tip, updated: ts() });
        appendLog2(t.file, `dispatcher could not start the reviewer: ${e.message}`);
        say(`${t.name}: could not start reviewer (${e.message})`);
      }
    });
  }
}
async function startReviewsAsync(cfg, say, act, dry, budget) {
  if (!cfg.reviewer.enabled || cfg.dispatcher.paused) return;
  const live = listRecords(KIND).filter((n) => {
    const r = readRecord(KIND, n);
    return r && isAlive(r);
  }).length;
  let slots = Math.max(0, cfg.reviewer.max_parallel_reviewers - live);
  for (const t of listTasks2()) {
    setCmdTask(t.name);
    if (t.fm.status !== "review" || !t.fm.repo || !t.fm.branch || !runnable(t)) continue;
    const repo = repoOf(t);
    const branch = String(t.fm.branch);
    if (!await gitOkAsync(repo, "rev-parse", "--verify", `refs/heads/${branch}`)) continue;
    if (readRecord(KIND, t.name) || taskAgentAlive(t.name)) continue;
    if (readRecord("builders", t.name)) continue;
    if (readRecord("resolvers", t.name)) continue;
    if (t.fm.pr && t.fm.ci_state !== "green") continue;
    const tip = await gitAsync(repo, "rev-parse", branch);
    if (t.fm.reviewed_sha === tip) {
      if (t.fm.review_verdict === "sent_back") {
        say(`${t.name}: rework made no new commits -> blocked`);
        act(() => {
          const why = "rework finished without new commits; see ## Review";
          setFields2(t.file, {
            status: "blocked",
            blocked_reason: "no_commits",
            blocked_detail: blockedDetail(why),
            updated: ts()
          });
          appendLog2(t.file, why);
        });
      }
      continue;
    }
    if (slots <= 0 || budget.left <= 0) {
      say(`${t.name}: needs review, no free ${slots <= 0 ? "reviewer" : "agent"} slot`);
      continue;
    }
    slots--;
    budget.left--;
    say(`${t.name}: ${dry ? "would start" : "starting"} reviewer`);
    await inAct(act, async () => {
      try {
        await startReviewerAsync(t, cfg);
      } catch (e) {
        setFields2(t.file, { review_verdict: "failed", reviewed_sha: tip, updated: ts() });
        appendLog2(t.file, `dispatcher could not start the reviewer: ${e.message}`);
        say(`${t.name}: could not start reviewer (${e.message})`);
      }
    });
  }
}
export {
  checksLine,
  collectReviews,
  collectReviewsAsync,
  passedChecks,
  passedChecksAsync,
  reviewOutcome,
  reviewPrompt,
  startReviews,
  startReviewsAsync
};
