#!/usr/bin/env node
var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __esm = (fn, res, err) => function __init() {
  if (err) throw err[0];
  try {
    return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
  } catch (e) {
    throw err = [e], e;
  }
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// packages/core/src/config/defaults.ts
var EFFORTS, DEFAULTS;
var init_defaults = __esm({
  "packages/core/src/config/defaults.ts"() {
    "use strict";
    EFFORTS = ["low", "medium", "high", "xhigh", "max"];
    DEFAULTS = {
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
  }
});

// packages/core/src/config/parse.ts
function stripComment(line2) {
  let q = null;
  for (let i = 0; i < line2.length; i++) {
    const c = line2[i];
    if (q) {
      if (c === q) q = null;
    } else if (c === '"' || c === "'") q = c;
    else if (c === "#" && (i === 0 || /\s/.test(line2[i - 1]))) return line2.slice(0, i);
  }
  return line2;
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
var init_parse = __esm({
  "packages/core/src/config/parse.ts"() {
    "use strict";
  }
});

// packages/core/src/config/load.ts
import fs from "node:fs";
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
    const line2 = stripComment(raw).replace(/\s+$/, "");
    if (!line2.trim()) continue;
    const m = line2.match(/^(\s*)([A-Za-z0-9_]+|"[^"]+"|'[^']+'|[A-Za-z0-9_.-]+):\s*(.*)$/);
    if (!m) continue;
    const indent = m[1];
    const rawKey = m[2];
    const key2 = /^(["']).*\1$/.test(rawKey) ? rawKey.slice(1, -1) : rawKey;
    const value = m[3];
    if (indent.length === 0 && value === "") {
      section2 = key2;
      sections[section2] ??= {};
      continue;
    }
    if (section2 && indent.length > 0) sections[section2][key2] = parseScalar(value);
  }
  cfg.warnings = [];
  for (const [sec, key2] of [
    ["workers", "effort"],
    ["reviewer", "effort"],
    ["planner", "effort"]
  ]) {
    const target = cfg[sec];
    const v = target[key2];
    if (v != null && !EFFORTS.includes(String(v))) {
      cfg.warnings.push(`config: ${sec}.${key2} is "${v}", expected one of ${EFFORTS.join(", ")}; ignoring it`);
      target[key2] = null;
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
var init_load = __esm({
  "packages/core/src/config/load.ts"() {
    "use strict";
    init_defaults();
    init_parse();
  }
});

// packages/core/src/config/index.ts
var init_config = __esm({
  "packages/core/src/config/index.ts"() {
    "use strict";
    init_defaults();
    init_load();
    init_parse();
  }
});

// packages/core/src/redact.ts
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
var R, PATTERNS;
var init_redact = __esm({
  "packages/core/src/redact.ts"() {
    "use strict";
    R = "[redacted]";
    PATTERNS = [
      /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
      /\bgithub_pat_[A-Za-z0-9_]{10,}/g,
      /\bgh[pousr]_[A-Za-z0-9]{10,}/g,
      /\bsk-ant-[A-Za-z0-9_-]{8,}/g,
      /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g
    ];
  }
});

// packages/core/src/tasks/frontmatter.ts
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
function appendLogText(text, msg2) {
  const line2 = `- ${ts()} ${redact(msg2)}`;
  const idx = text.indexOf("\n## Log");
  if (idx === -1) return `${text.trimEnd()}

## Log

${line2}
`;
  const next = text.indexOf("\n## ", idx + 1);
  const end = next === -1 ? text.length : next;
  const section2 = text.slice(idx, end).trimEnd();
  return `${text.slice(0, idx)}${section2}
${line2}
${text.slice(end)}`;
}
function appendHistoryText(text, line2) {
  let out = `${text.trimEnd()}
`;
  if (!out.includes("\n## History")) out += "\n## History\n";
  return `${out}- ${ts()} ${redact(line2)}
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
var FM, fmtValue;
var init_frontmatter = __esm({
  "packages/core/src/tasks/frontmatter.ts"() {
    "use strict";
    init_parse();
    init_redact();
    FM = /^---\n([\s\S]*?)\n---/;
    fmtValue = (v) => Array.isArray(v) ? `[${v.join(", ")}]` : String(v);
  }
});

// packages/core/src/tasks/write.ts
import fs2 from "node:fs";
import os from "node:os";
import path from "node:path";
function configureTaskWriter(o) {
  if (o.lockFile !== void 0) opts.lockFile = o.lockFile;
  if (o.timeoutMs !== void 0) opts.timeoutMs = o.timeoutMs;
  if (o.staleMs !== void 0) opts.staleMs = o.staleMs;
}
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
function appendLog(file, msg2) {
  updateTask(file, [{ log: msg2 }]);
}
var opts, sleepMs, stale, seq, apply, sig;
var init_write = __esm({
  "packages/core/src/tasks/write.ts"() {
    "use strict";
    init_frontmatter();
    opts = { lockFile: null, timeoutMs: 5e3, staleMs: 3e4 };
    sleepMs = (ms) => void Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
    stale = (h, lock) => {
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
    seq = 0;
    apply = (text, change) => {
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
    sig = (st) => `${st.mtimeMs}:${st.size}`;
  }
});

// packages/core/src/tasks/types.ts
var PRIORITIES, PROJECT_STATUSES;
var init_types = __esm({
  "packages/core/src/tasks/types.ts"() {
    "use strict";
    PRIORITIES = ["low", "medium", "high", "critical"];
    PROJECT_STATUSES = ["draft", "planning", "active", "paused", "done", "cancelled"];
  }
});

// packages/core/src/tasks/files.ts
import fs3 from "node:fs";
import path2 from "node:path";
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
var projectsDir, tasksDir, mdFiles, depRefs, resolveDep, findTask;
var init_files = __esm({
  "packages/core/src/tasks/files.ts"() {
    "use strict";
    init_frontmatter();
    init_types();
    projectsDir = (ctx2) => path2.join(ctx2.control, "projects");
    tasksDir = (ctx2) => path2.join(ctx2.control, "tasks");
    mdFiles = (dir) => fs3.existsSync(dir) ? fs3.readdirSync(dir).filter((x) => x.endsWith(".md")).sort() : [];
    depRefs = (t) => {
      const d = t.fm.depends_on;
      return (Array.isArray(d) ? d : d ? [d] : []).map(String);
    };
    resolveDep = (tasks, ref) => tasks.find((x) => x.name === ref) ?? tasks.find((x) => x.name.startsWith(`${ref}-`)) ?? null;
    findTask = (ctx2, ref) => resolveDep(listTasks(ctx2), String(ref).replace(/\.md$/, ""));
  }
});

// packages/core/src/tasks/fields.ts
var T, P, TP, TASK_STATUSES, REVIEW_VERDICTS, REWORK_REASONS, MERGE_MODES, OVERLAP_MODES, CI_STATES, FIELDS, FIELD_NAMES, EVENT_SPECS, EVENT_TYPES;
var init_fields = __esm({
  "packages/core/src/tasks/fields.ts"() {
    "use strict";
    init_types();
    T = ["task"];
    P = ["project"];
    TP = ["task", "project"];
    TASK_STATUSES = ["todo", "doing", "review", "done", "blocked", "cancelled"];
    REVIEW_VERDICTS = ["pending", "approved", "changes_requested", "sent_back", "failed"];
    REWORK_REASONS = ["review", "human", "ci"];
    MERGE_MODES = ["auto", "manual"];
    OVERLAP_MODES = ["serialize", "off"];
    CI_STATES = ["green", "pending", "red"];
    FIELDS = [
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
    FIELD_NAMES = new Set(FIELDS.map((f) => f.name));
    EVENT_SPECS = {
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
    EVENT_TYPES = Object.keys(EVENT_SPECS);
  }
});

// packages/core/src/tasks/phase.ts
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
var PR_STATE_MAX_AGE_MS;
var init_phase = __esm({
  "packages/core/src/tasks/phase.ts"() {
    "use strict";
    PR_STATE_MAX_AGE_MS = 6e5;
  }
});

// packages/core/src/tasks/records.ts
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
function parseLogRecord(line2) {
  if (!line2.startsWith("- ")) return null;
  let rest = line2.slice(2);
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
var LOG_RECORD_KINDS, STAMP;
var init_records = __esm({
  "packages/core/src/tasks/records.ts"() {
    "use strict";
    LOG_RECORD_KINDS = ["assumption", "decision"];
    STAMP = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/;
  }
});

// packages/core/src/tasks/review.ts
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
function reviewerFinding(first, cont) {
  const m = SEVERITY.exec(first);
  if (!m || !m[1]) return null;
  const severity = m[1].toLowerCase().replace(" ", "-");
  let rest = first.slice(m[0].length);
  rest = rest.replace(/^\s*[:,\-–—]?\s*/, "");
  let file;
  let line2;
  const tick = /^`([^`]+)`/.exec(rest);
  if (tick?.[1]) {
    const loc = splitLocation(tick[1]);
    if (loc) {
      file = loc.file;
      line2 = loc.line;
      rest = rest.slice(tick[0].length).replace(/^\s*[:,\-–—]?\s*/, "");
    }
  }
  const text = [rest, ...cont.map((c) => c.trim())].join(" ").trim();
  return { severity, ...file ? { file } : {}, ...line2 ? { line: line2 } : {}, text };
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
function parseHead(line2) {
  const prefix = "### Round ";
  if (!line2.startsWith(prefix)) return null;
  let end = prefix.length;
  while (end < line2.length && line2.charCodeAt(end) >= 48 && line2.charCodeAt(end) <= 57) end++;
  if (end === prefix.length && line2[end] === "?") end++;
  const num = line2.slice(prefix.length, end);
  if (!num) return null;
  let rest = line2.slice(end);
  let date;
  if (rest.startsWith(" (")) {
    const close = rest.indexOf(")");
    if (close !== -1) {
      date = rest.slice(2, close);
      rest = rest.slice(close + 1);
    }
  }
  const t = rest.trim();
  if (t === "") return [line2, num, date, void 0];
  if (!t.startsWith("- ") && t !== "-") return null;
  return [line2, num, date, t.slice(1).trim()];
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
var normVerdict, VERDICT, SEVERITY;
var init_review = __esm({
  "packages/core/src/tasks/review.ts"() {
    "use strict";
    normVerdict = (v) => v.trim().toLowerCase().replace(/[\s-]+/g, "_");
    VERDICT = /^(approved|changes_requested|failed|pending)$/;
    SEVERITY = /^(?:\*\*)?(must[- ]fix|nit|info)(?:\*\*)?(?=[\s:,.\-–—]|$)/i;
  }
});

// packages/core/src/tasks/validate.ts
var init_validate = __esm({
  "packages/core/src/tasks/validate.ts"() {
    "use strict";
    init_write();
    init_files();
  }
});

// packages/core/src/tasks/index.ts
var init_tasks = __esm({
  "packages/core/src/tasks/index.ts"() {
    "use strict";
    init_frontmatter();
    init_write();
    init_files();
    init_fields();
    init_phase();
    init_records();
    init_review();
    init_types();
    init_validate();
  }
});

// packages/core/src/repos/resolve.ts
import fs4 from "node:fs";
import path3 from "node:path";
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
var GITHUB_URL;
var init_resolve = __esm({
  "packages/core/src/repos/resolve.ts"() {
    "use strict";
    GITHUB_URL = /^(?:https?:\/\/(?:www\.)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([^/\s]+)\/([^/\s]+?)(?:\.git)?\/*$/i;
  }
});

// packages/core/src/repos/clone.ts
var init_clone = __esm({
  "packages/core/src/repos/clone.ts"() {
    "use strict";
    init_resolve();
  }
});

// packages/core/src/repos/index.ts
var init_repos = __esm({
  "packages/core/src/repos/index.ts"() {
    "use strict";
    init_resolve();
    init_clone();
  }
});

// packages/core/src/locations/index.ts
import fs5 from "node:fs";
import path4 from "node:path";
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
var isFactoryFolder;
var init_locations = __esm({
  "packages/core/src/locations/index.ts"() {
    "use strict";
    isFactoryFolder = (d) => fs5.existsSync(path4.join(d, "config.yml")) && fs5.existsSync(path4.join(d, "projects"));
  }
});

// packages/core/src/format/index.ts
import fs6 from "node:fs";
import path5 from "node:path";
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
var FORMAT_VERSION, FORMAT_FILE;
var init_format = __esm({
  "packages/core/src/format/index.ts"() {
    "use strict";
    FORMAT_VERSION = 1;
    FORMAT_FILE = ".factory-version";
  }
});

// packages/core/src/migrate.ts
var init_migrate = __esm({
  "packages/core/src/migrate.ts"() {
    "use strict";
    init_defaults();
    init_parse();
    init_format();
  }
});

// packages/core/src/graph/index.ts
function buildGraph(ctx2, opts2 = {}) {
  const nodes = /* @__PURE__ */ new Map();
  const edges = [];
  const node = (type, key2, label, extra = {}) => {
    const id = `${type}:${key2}`;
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
var str, list;
var init_graph = __esm({
  "packages/core/src/graph/index.ts"() {
    "use strict";
    init_files();
    str = (v) => v === void 0 || v === null ? "" : String(v);
    list = (v) => (Array.isArray(v) ? v : v ? [v] : []).map((s) => String(s).trim()).filter(Boolean);
  }
});

// packages/core/src/heartbeat.ts
var HEARTBEAT_FRESH_S, HEARTBEAT_INTERVAL_S;
var init_heartbeat = __esm({
  "packages/core/src/heartbeat.ts"() {
    "use strict";
    HEARTBEAT_FRESH_S = 90;
    HEARTBEAT_INTERVAL_S = 10;
  }
});

// packages/core/src/index.ts
var init_src = __esm({
  "packages/core/src/index.ts"() {
    "use strict";
    init_config();
    init_tasks();
    init_repos();
    init_locations();
    init_format();
    init_migrate();
    init_redact();
    init_graph();
    init_heartbeat();
  }
});

// packages/sf/src/journal.ts
var ROLE_VERBS, ROLE_REGISTRY;
var init_journal = __esm({
  "packages/sf/src/journal.ts"() {
    "use strict";
    init_src();
    ROLE_VERBS = {
      builder: ["log", "assumption", "decision", "result", "blocked"],
      reviewer: ["log", "finding", "verdict"],
      resolver: ["log", "blocked"],
      planner: ["log", "assumption", "decision"]
    };
    ROLE_REGISTRY = {
      builder: { journal: ROLE_VERBS.builder, direct: [] },
      reviewer: { journal: ROLE_VERBS.reviewer, direct: [] },
      resolver: { journal: ROLE_VERBS.resolver, direct: [] },
      planner: { journal: ROLE_VERBS.planner, direct: ["task add"] }
    };
  }
});

// packages/sf/src/lib.ts
import fs8 from "node:fs";
import path7 from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath as fileURLToPath2 } from "node:url";
function repoOf(t, workspace = WORKSPACE) {
  const ref = t.fm.repo;
  if (!ref) return void 0;
  const r = resolveRepo(String(ref), workspace);
  return r.path || String(ref);
}
function worktreeOf(t, cfg = loadConfig2(), workspace = WORKSPACE) {
  return path7.resolve(workspace, cfg.git.worktree_dir, t.name);
}
function event(type, task, data = {}) {
  try {
    fs8.mkdirSync(STATE, { recursive: true });
    const t = Date.now();
    fs8.appendFileSync(EVENTS, JSON.stringify({ t, at: new Date(t).toISOString(), type, task, ...data }) + "\n");
  } catch {
  }
}
function setFields2(file, fields) {
  if (fields.status && path7.basename(file) !== "project.md") {
    const before = (fs8.readFileSync(file, "utf8").match(/^status:\s*(.*)$/m) || [])[1];
    if (fields.status !== before)
      event("status", path7.basename(file, ".md"), { from: before ?? null, to: fields.status });
  }
  if (fields.status && fields.status !== "blocked" && (!("blocked_reason" in fields) || !("blocked_detail" in fields))) {
    const text = fs8.readFileSync(file, "utf8");
    if (!("blocked_reason" in fields) && /^blocked_reason:/m.test(text)) fields = { ...fields, blocked_reason: "" };
    if (!("blocked_detail" in fields) && /^blocked_detail:/m.test(text)) fields = { ...fields, blocked_detail: "" };
  }
  setFields(file, fields);
  refreshSnapshot(file);
}
function appendLog2(file, msg2) {
  appendLog(file, msg2);
  refreshSnapshot(file);
}
function commandTimeoutMs(long = false) {
  let key2 = "";
  try {
    const st = fs8.statSync(CONFIG_FILE);
    key2 = `${st.mtimeMs}:${st.size}`;
  } catch {
  }
  if (!timeoutCache || timeoutCache.key !== key2) {
    let s2 = 120;
    try {
      s2 = loadConfig2().dispatcher.command_timeout_seconds;
    } catch {
    }
    if (!(s2 > 0)) s2 = 120;
    timeoutCache = { key: key2, s: s2 };
  }
  const s = timeoutCache.s;
  return Math.round(s * 1e3 * (long ? LONG_FACTOR : 1));
}
function writeBeat() {
  lastBeat = Date.now();
  try {
    fs8.mkdirSync(STATE, { recursive: true });
    fs8.writeFileSync(BEAT, String(Math.floor(lastBeat / 1e3)));
  } catch {
  }
}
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
function run(cmd, args2, opts2 = {}) {
  const exec = () => execFileSync(cmd, args2, {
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
function git(repo, ...args2) {
  return run("git", ["-C", repo, ...args2], { long: args2[0] === "push" }).trim();
}
function baseBranch(repo, cfg) {
  if (cfg.git.base_branch) return cfg.git.base_branch;
  try {
    return git(repo, "symbolic-ref", "--short", "refs/remotes/origin/HEAD").replace(/^origin\//, "");
  } catch {
  }
  for (const b of ["main", "master"]) if (gitOk(repo, "rev-parse", "--verify", `refs/heads/${b}`)) return b;
  return git(repo, "rev-parse", "--abbrev-ref", "HEAD");
}
var LOC, ROOT, WORKSPACE, CONTROL, TASKS_DIR, PROJECTS_DIR, CONFIG_FILE, STATE, BUILDERS, LOGS, LOCK, BEAT, EVENTS, ELIGIBLE, JOURNAL, METRICS_MD, loadConfig2, ctx, listProjects2, listTasks2, findTask2, SNAPSHOTS, snapshotOf, hashOf, writeSnapshot, snapshotSay, refreshSnapshot, errMessage, LONG_FACTOR, timeoutCache, beatEnabled, lastBeat, beatIfDue, HELPER, gitOk, procStart, isAlive, recordFile, readRecord, listRecords, AGENT_KINDS, liveAgentCounts, AGENT_ROLES;
var init_lib = __esm({
  "packages/sf/src/lib.ts"() {
    "use strict";
    init_src();
    init_journal();
    init_journal();
    init_src();
    init_src();
    LOC = locate({ bundleDir: path7.dirname(fileURLToPath2(import.meta.url)) });
    ROOT = LOC.pluginRoot;
    WORKSPACE = LOC.workspaceRoot ?? path7.dirname(LOC.factory);
    CONTROL = LOC.factory;
    TASKS_DIR = path7.join(CONTROL, "tasks");
    PROJECTS_DIR = path7.join(CONTROL, "projects");
    CONFIG_FILE = path7.join(CONTROL, "config.yml");
    STATE = path7.join(CONTROL, ".dispatcher");
    configureTaskWriter({ lockFile: path7.join(STATE, "writer.lock") });
    BUILDERS = path7.join(STATE, "builders");
    LOGS = path7.join(STATE, "logs");
    LOCK = path7.join(STATE, "lock");
    BEAT = path7.join(STATE, "heartbeat");
    EVENTS = path7.join(STATE, "events.jsonl");
    ELIGIBLE = path7.join(STATE, "eligible.json");
    JOURNAL = path7.join(STATE, "journal");
    METRICS_MD = path7.join(STATE, "metrics.md");
    loadConfig2 = () => loadConfig(CONFIG_FILE);
    ctx = { control: CONTROL };
    listProjects2 = () => listProjects(ctx);
    listTasks2 = () => listTasks(ctx);
    findTask2 = (ref) => findTask(ctx, String(ref));
    SNAPSHOTS = path7.join(STATE, "snapshots");
    snapshotOf = (file) => path7.join(SNAPSHOTS, path7.basename(file));
    hashOf = (text) => createHash("sha256").update(text).digest("hex");
    writeSnapshot = (file, text) => {
      const snap = snapshotOf(file);
      fs8.rmSync(snap, { force: true });
      fs8.writeFileSync(snap, text, { mode: 420 });
      return hashOf(text);
    };
    snapshotSay = (line2) => console.error(line2);
    refreshSnapshot = (file) => {
      if (!fs8.existsSync(snapshotOf(file))) return;
      const name = path7.basename(file, ".md");
      let text;
      try {
        text = fs8.readFileSync(file, "utf8");
      } catch {
        return;
      }
      try {
        const h = hashOf(text);
        for (const kind of Object.keys(AGENT_ROLES)) {
          const r = readRecord(kind, name);
          if (r) fs8.writeFileSync(recordFile(kind, name), JSON.stringify({ ...r, snapHash: h }));
        }
        writeSnapshot(file, text);
      } catch (e) {
        event("task_edit_reverted", name, { fields: [], role: null, error: `snapshot refresh failed: ${errMessage(e)}` });
        snapshotSay(`${name}: could not refresh the task snapshot: ${errMessage(e)}`);
      }
    };
    errMessage = (e) => e instanceof Error ? e.message : String(e);
    LONG_FACTOR = 3;
    timeoutCache = null;
    beatEnabled = false;
    lastBeat = 0;
    beatIfDue = () => {
      if (beatEnabled && Date.now() - lastBeat >= HEARTBEAT_INTERVAL_S * 1e3) writeBeat();
    };
    HELPER = `const fs=require('node:fs');const [f,ms,pp]=process.argv.slice(1);const t=()=>{try{process.kill(+pp,0)}catch{process.exit(0)};try{fs.writeFileSync(f,String(Math.floor(Date.now()/1000)))}catch{}};setInterval(t,+ms);`;
    gitOk = (repo, ...args2) => {
      try {
        git(repo, ...args2);
        return true;
      } catch {
        return false;
      }
    };
    procStart = (pid, procRoot = "/proc") => {
      try {
        const stat = fs8.readFileSync(`${procRoot}/${pid}/stat`, "utf8");
        const n = Number(stat.slice(stat.lastIndexOf(")") + 2).split(" ")[19]);
        return Number.isFinite(n) ? n : null;
      } catch {
        return null;
      }
    };
    isAlive = (who, procRoot = "/proc") => {
      const pid = typeof who === "number" ? who : who.pid;
      try {
        process.kill(pid, 0);
      } catch {
        return false;
      }
      try {
        const stat = fs8.readFileSync(`${procRoot}/${pid}/stat`, "utf8");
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
    recordFile = (kind, name) => path7.join(STATE, kind, `${name}.json`);
    readRecord = (kind, name) => {
      try {
        return JSON.parse(fs8.readFileSync(recordFile(kind, name), "utf8"));
      } catch {
        return null;
      }
    };
    listRecords = (kind) => {
      try {
        return fs8.readdirSync(path7.join(STATE, kind)).filter((f) => f.endsWith(".json")).map((f) => f.replace(/\.json$/, ""));
      } catch {
        return [];
      }
    };
    AGENT_KINDS = ["builders", "reviewers", "scouts", "resolvers", "planners"];
    liveAgentCounts = () => Object.fromEntries(
      AGENT_KINDS.map((k2) => [
        k2,
        listRecords(k2).filter((name) => {
          const r = readRecord(k2, name);
          return r && isAlive(r);
        }).length
      ])
    );
    AGENT_ROLES = {
      builders: "builder",
      reviewers: "reviewer",
      resolvers: "resolver",
      planners: "planner"
    };
  }
});

// packages/sf/src/overlap.ts
import fs9 from "node:fs";
import path8 from "node:path";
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
  if (!repo || !branch || !fs9.existsSync(repo) || !gitOk(repo, "rev-parse", "--verify", `refs/heads/${branch}`))
    return out;
  try {
    const mb = git(repo, "merge-base", baseBranch(repo, cfg), branch);
    for (const f of git(repo, "diff", "--name-only", mb, branch).split("\n")) if (f) out.add(f);
    if (added) {
      for (const f of git(repo, "diff", "--name-only", "--diff-filter=A", mb, branch).split("\n")) if (f) added.add(f);
    }
    if (worktree && fs9.existsSync(worktree)) {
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
  const dir = wt && fs9.existsSync(wt) ? wt : repo;
  if (!paths.length || !dir || !fs9.existsSync(dir)) return out;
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
function readFootprints() {
  try {
    const j = JSON.parse(fs9.readFileSync(FOOTPRINTS_FILE, "utf8"));
    return Array.isArray(j.inflight) ? j.inflight : [];
  } catch {
    return [];
  }
}
var overlapMode, asList, stem, isGlob, gated, FOOTPRINTS_FILE;
var init_overlap = __esm({
  "packages/sf/src/overlap.ts"() {
    "use strict";
    init_lib();
    overlapMode = (t, cfg) => String(t.fm.overlap ?? t.project?.fm.overlap ?? cfg.scheduler.overlap) === "off" ? "off" : "serialize";
    asList = (v) => (Array.isArray(v) ? v : v ? [v] : []).map((s) => String(s).trim().replace(/^\.\//, "")).filter(Boolean);
    stem = (p) => p.split("*")[0] ?? "";
    isGlob = (p) => p.includes("*");
    gated = (t) => !t.fm.branch;
    FOOTPRINTS_FILE = path8.join(STATE, "footprints.json");
  }
});

// packages/sf/src/human.ts
import path9 from "node:path";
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
var isHuman, CHECKS, CHECK_RESULTS, NOT_ALLOWED, META;
var init_human = __esm({
  "packages/sf/src/human.ts"() {
    "use strict";
    init_lib();
    isHuman = (t) => String(t.fm.assignee ?? "agent").trim().toLowerCase() === "human";
    CHECKS = path9.join(STATE, "human-checks.json");
    CHECK_RESULTS = path9.join(STATE, "human-check-results.json");
    NOT_ALLOWED = "check not allowed: close it with /sf:task:done";
    META = new Set(";&|<>(){}$`*?~\\!#");
  }
});

// packages/sf/src/phase.ts
import fs10 from "node:fs";
import path10 from "node:path";
function readPrStates() {
  try {
    return JSON.parse(fs10.readFileSync(path10.join(STATE, "pr-state.json"), "utf8"));
  } catch {
    return {};
  }
}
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
var live;
var init_phase2 = __esm({
  "packages/sf/src/phase.ts"() {
    "use strict";
    init_src();
    init_lib();
    init_human();
    init_overlap();
    live = (kind, name) => {
      const r = readRecord(kind, name);
      return !!r && isAlive(r);
    };
  }
});

// packages/sf/src/prune.ts
import fs11 from "node:fs";
import path11 from "node:path";
import zlib from "node:zlib";
function readEventLines() {
  const lines = [];
  const skipped = [];
  for (const f of archives()) {
    try {
      lines.push(
        ...zlib.gunzipSync(fs11.readFileSync(path11.join(STATE, f))).toString("utf8").split("\n").filter(Boolean)
      );
    } catch {
      skipped.push(f);
    }
  }
  try {
    lines.push(...fs11.readFileSync(EVENTS, "utf8").split("\n").filter(Boolean));
  } catch {
  }
  return { lines, skipped };
}
var ARCHIVE, archives;
var init_prune = __esm({
  "packages/sf/src/prune.ts"() {
    "use strict";
    init_lib();
    ARCHIVE = /^events-\d{4}-\d{2}-\d{2}(-\d+)?\.jsonl\.gz$/;
    archives = () => {
      try {
        return fs11.readdirSync(STATE).filter((f) => ARCHIVE.test(f)).sort();
      } catch {
        return [];
      }
    };
  }
});

// packages/sf/src/budget.ts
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
function projectLimit(p, defaultMax) {
  return limitOf(p.fm.max_tokens ?? defaultMax);
}
function projectUsdLimit(p, defaultMax) {
  return limitOf(p.fm.max_usd ?? defaultMax);
}
var budgetTokens, empty, merge, limitOf, usd;
var init_budget = __esm({
  "packages/sf/src/budget.ts"() {
    "use strict";
    init_lib();
    init_prune();
    budgetTokens = (u) => u ? (u.in || 0) + (u.out || 0) : 0;
    empty = () => ({ tokens: 0, tokensIn: 0, tokensOut: 0, usd: 0, runs: 0 });
    merge = (s, o) => {
      s.tokens += o.tokens;
      s.tokensIn += o.tokensIn;
      s.tokensOut += o.tokensOut;
      s.usd += o.usd;
      s.runs += o.runs;
    };
    limitOf = (v) => {
      const n = Number(v);
      return v != null && v !== "" && Number.isFinite(n) && n > 0 ? n : null;
    };
    usd = (n) => `$${n.toFixed(2)}`;
  }
});

// packages/sf/src/selfupdate.ts
import fs12 from "node:fs";
function readRestartMark(file) {
  try {
    const m = JSON.parse(fs12.readFileSync(file, "utf8"));
    return m && typeof m.at === "string" ? m : null;
  } catch {
    return fs12.existsSync(file) ? { from: { version: "?", hash: "", recordFormat: 1 }, to: { version: "?", hash: "", recordFormat: 1 }, at: "" } : null;
  }
}
function logTail(logFile, n = 5) {
  try {
    return fs12.readFileSync(logFile, "utf8").split("\n").filter((l) => l.trim()).slice(-n);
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
var RESTART_STALE_MS;
var init_selfupdate = __esm({
  "packages/sf/src/selfupdate.ts"() {
    "use strict";
    RESTART_STALE_MS = 2 * 6e4;
  }
});

// packages/sf/src/agents/guard.ts
var init_guard = __esm({
  "packages/sf/src/agents/guard.ts"() {
    "use strict";
    init_journal();
    init_lib();
  }
});

// packages/sf/src/wake.ts
import { EventEmitter } from "node:events";
var agentExits;
var init_wake = __esm({
  "packages/sf/src/wake.ts"() {
    "use strict";
    agentExits = new EventEmitter();
  }
});

// packages/sf/src/agents/run.ts
import fs13 from "node:fs";
import path12 from "node:path";
function limitHold() {
  try {
    const h = JSON.parse(fs13.readFileSync(LIMIT_FILE, "utf8"));
    if (Date.now() < h.until) return h;
  } catch {
  }
  return null;
}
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
var LIMIT_FILE, hhmm, BREAKER_FILE, readBreaker;
var init_run = __esm({
  "packages/sf/src/agents/run.ts"() {
    "use strict";
    init_lib();
    init_selfupdate();
    init_guard();
    init_wake();
    init_src();
    LIMIT_FILE = path12.join(STATE, "limit");
    hhmm = (ms) => new Date(ms).toISOString().slice(11, 16) + " UTC";
    BREAKER_FILE = path12.join(STATE, "breaker.json");
    readBreaker = () => {
      try {
        return JSON.parse(fs13.readFileSync(BREAKER_FILE, "utf8"));
      } catch {
        return { failures: 0 };
      }
    };
  }
});

// packages/sf/src/passerror.ts
import fs14 from "node:fs";
import path13 from "node:path";
function readPassError(file = ERROR_FILE) {
  try {
    const e = JSON.parse(fs14.readFileSync(file, "utf8"));
    return typeof e?.count === "number" ? e : null;
  } catch {
    return null;
  }
}
var ERROR_FILE, passErrorLine;
var init_passerror = __esm({
  "packages/sf/src/passerror.ts"() {
    "use strict";
    init_lib();
    ERROR_FILE = path13.join(STATE, "error.json");
    passErrorLine = (e) => `dispatcher pass failed ${e.count} time${e.count === 1 ? "" : "s"} in a row (last ${e.at}): ${e.message}`;
  }
});

// packages/sf/src/graph.ts
import fs15 from "node:fs";
import path14 from "node:path";
function currentGraph(cfg) {
  const tasks = listTasks2();
  const prStates = readPrStates();
  const inflight = inflightFootprints(tasks, cfg);
  return buildGraph({ control: CONTROL }, { phaseOf: (t) => phaseOf(t, { tasks, cfg, prStates, inflight }) });
}
function readGraphFile() {
  try {
    return fs15.readFileSync(GRAPH_FILE, "utf8");
  } catch {
    return null;
  }
}
var GRAPH_FILE;
var init_graph2 = __esm({
  "packages/sf/src/graph.ts"() {
    "use strict";
    init_src();
    init_lib();
    init_overlap();
    init_phase2();
    GRAPH_FILE = path14.join(STATE, "graph.json");
  }
});

// packages/sf/src/trace.ts
import fs16 from "node:fs";
function eventsOf(name, file) {
  let lines;
  try {
    lines = fs16.readFileSync(file, "utf8").split("\n").filter(Boolean);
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
  const text = fs16.readFileSync(t.file, "utf8");
  const fm = t.fm;
  const str2 = (k2) => fm[k2] === void 0 || fm[k2] === "" ? null : String(fm[k2]);
  const missing = [];
  let project = null;
  if (t.project) {
    const goal = section(fs16.readFileSync(t.project.file, "utf8"), "Goal");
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
    const ptext = fs16.readFileSync(t.project.file, "utf8");
    const line2 = ptext.match(/^- .*(?:status: planning|change approved).*$/m)?.[0];
    if (line2) people.push(`project approved by a person (project approve): ${line2.slice(2).trim()}`);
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
var section, bullets, SEP, realDeps, k;
var init_trace = __esm({
  "packages/sf/src/trace.ts"() {
    "use strict";
    init_src();
    init_lib();
    section = (text, heading) => {
      const m = new RegExp(`^## ${heading}[ \\t]*$`, "mi").exec(text);
      if (!m) return "";
      const rest = text.slice(m.index + m[0].length);
      const end = rest.search(/\n## /);
      return (end === -1 ? rest : rest.slice(0, end)).trim();
    };
    bullets = (s) => s.split("\n").map((l) => /^\s*(?:[-*]|\d+\.)\s+(?:\[[ xX]\]\s+)?(.*\S)\s*$/.exec(l)?.[1]).filter((x) => !!x);
    SEP = "";
    realDeps = () => ({
      git: (repo, args2) => run("git", ["-C", repo, ...args2], { stderr: "ignore" }).trim(),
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
    k = (n) => n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(n);
  }
});

// packages/sf/src/view.ts
var view_exports = {};
__export(view_exports, {
  age: () => age,
  agentsLine: () => agentsLine,
  buildView: () => buildView,
  clean: () => clean,
  fit: () => fit,
  kf: () => kf,
  markDone: () => markDone,
  projectDetail: () => projectDetail,
  readTail: () => readTail,
  requestStop: () => requestStop,
  setPaused: () => setPaused,
  startDispatcher: () => startDispatcher,
  taskDetail: () => taskDetail,
  traceText: () => traceText
});
import fs17 from "node:fs";
import path15 from "node:path";
import { spawn as spawn2 } from "node:child_process";
import { fileURLToPath as fileURLToPath3 } from "node:url";
function metricsByTask() {
  const by = /* @__PURE__ */ new Map();
  const total = { work: 0, turns: 0, in: 0, out: 0, usd: 0 };
  for (const l of readText(path15.join(STATE, "metrics.tsv")).split("\n")) {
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
    return logRecords(fs17.readFileSync(file, "utf8")).map((r) => ({ ...r, text: clean(r.text) }));
  } catch {
    return [];
  }
}
function reviewOf(file) {
  const rounds = (() => {
    try {
      return parseReview(fs17.readFileSync(file, "utf8"));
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
    for (const line2 of readText(t.file).split("\n")) {
      if (line2.startsWith("## ")) sec = line2;
      else if (sec === "## Log" && line2.startsWith("- ")) last = line2;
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
      mtime = fs17.statSync(t.file).mtimeMs;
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
  const restartFailed = restartFailure(path15.join(STATE, "restart.json"), LOG, running, now);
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
function detail(kind, name, title, project, file) {
  let text;
  let mtime = 0;
  try {
    text = fs17.readFileSync(file, "utf8");
    mtime = fs17.statSync(file).mtimeMs;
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
  fs17.writeFileSync(file, out);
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
  fs17.mkdirSync(STATE, { recursive: true });
  fs17.writeFileSync(STOP, String(Date.now()));
  return "stop requested (within 15 s); running agents keep going";
}
function startDispatcher() {
  const v = buildView();
  let lockAge = Infinity;
  try {
    lockAge = Date.now() - fs17.statSync(path15.join(STATE, "lock")).mtimeMs;
  } catch {
  }
  if (v.running || lockAge < 3e4) return "dispatcher is already running (or just started)";
  fs17.mkdirSync(STATE, { recursive: true });
  const out = fs17.openSync(LOG, "a");
  const here = path15.dirname(fileURLToPath3(import.meta.url));
  const dispatcher = [path15.join(here, "dispatch.mjs"), path15.join(here, "dispatch.ts")].find((f) => fs17.existsSync(f)) ?? path15.join(here, "dispatch.mjs");
  const child = spawn2(process.execPath, [dispatcher, "run"], {
    cwd: ROOT,
    detached: true,
    stdio: ["ignore", out, out]
  });
  child.unref();
  return `dispatcher started (pid ${child.pid}); it lives in this container, so stopping the container stops it`;
}
var STOP, LOG, clean, short, KIND, agentsLine, age, kf, fit, readText, readTail, mergeMode, MAX_BODY, cleanBody, plainName;
var init_view = __esm({
  "packages/sf/src/view.ts"() {
    "use strict";
    init_src();
    init_lib();
    init_overlap();
    init_phase2();
    init_budget();
    init_run();
    init_passerror();
    init_selfupdate();
    init_graph2();
    init_trace();
    init_human();
    STOP = path15.join(STATE, "stop");
    LOG = path15.join(STATE, "dispatcher.log");
    clean = (s) => String(s ?? "").replace(/[\x00-\x1f\x7f]/g, "");
    short = (n) => (/^\d+/.exec(n) || [n])[0];
    KIND = {
      builders: "builder",
      reviewers: "reviewer",
      scouts: "scout",
      resolvers: "resolver",
      planners: "planner"
    };
    agentsLine = (v) => {
      const a = v.agents ?? { total: 0 };
      const parts = Object.entries(KIND).filter(([k2]) => (a[k2] ?? 0) > 0).map(([k2, w]) => `${a[k2]} ${w}${(a[k2] ?? 0) > 1 ? "s" : ""}`);
      return [`agents ${a.total}/${v.maxAgents}`, ...parts].join(" \xB7 ");
    };
    age = (s) => s < 60 ? `${Math.floor(s)}s` : s < 3600 ? `${Math.floor(s / 60)}m` : `${Math.floor(s / 3600)}h${String(Math.floor(s % 3600 / 60)).padStart(2, "0")}m`;
    kf = (n) => n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : `${n}`;
    fit = (t, w) => t.length > w ? `${t.slice(0, Math.max(1, w - 1))}\u2026` : t;
    readText = (f) => {
      try {
        return fs17.readFileSync(f, "utf8");
      } catch {
        return "";
      }
    };
    readTail = (f, bytes = 64 * 1024) => {
      let fd;
      try {
        fd = fs17.openSync(f, "r");
        const size = fs17.fstatSync(fd).size;
        const start = Math.max(0, size - bytes);
        const buf = Buffer.alloc(size - start);
        fs17.readSync(fd, buf, 0, buf.length, start);
        const text = buf.toString("utf8");
        return start > 0 ? text.slice(text.indexOf("\n") + 1) : text;
      } catch {
        return "";
      } finally {
        if (fd !== void 0) fs17.closeSync(fd);
      }
    };
    mergeMode = (t, cfg) => String(t.fm.merge ?? t.project?.fm.merge ?? cfg.merge.mode);
    MAX_BODY = 200 * 1024;
    cleanBody = (s) => s.replace(/[\x00-\x08\x0b-\x1f\x7f]/g, "").replace(/\r\n?/g, "\n");
    plainName = (q) => typeof q === "string" && q.length > 0 && q.length <= 200 && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(q) && !q.includes("..");
    if (process.argv[1] === fileURLToPath3(import.meta.url)) {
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
  }
});

// packages/sf/src/errorlog.ts
init_src();
import fs7 from "node:fs";
import os2 from "node:os";
import path6 from "node:path";
import { fileURLToPath } from "node:url";
var MAX_BYTES = 200 * 1024;
function controlDir() {
  const dir = locateFactory({ bundleDir: path6.dirname(fileURLToPath(import.meta.url)) });
  return fs7.existsSync(path6.join(dir, "config.yml")) || process.env.FACTORY_CONTROL ? dir : os2.tmpdir();
}
function errorHeadline(err) {
  const text = String(err && err.stack ? `${err.name}: ${err.message}
${err.stack}` : err ?? "");
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const hit = lines.find((l) => /^(\w*Error)\b.*[:\[]/.test(l) || /\bERR_[A-Z_]+\b/.test(l));
  return (hit ?? lines[0] ?? "unknown error").slice(0, 300);
}
function logError(name, err) {
  try {
    const dir = path6.join(controlDir(), ".dispatcher");
    fs7.mkdirSync(dir, { recursive: true });
    const file = path6.join(dir, `${name}.log`);
    try {
      if (fs7.statSync(file).size > MAX_BYTES) fs7.renameSync(file, `${file}.1`);
    } catch {
    }
    const body = String(err && err.stack ? err.stack : err ?? "").replace(/\s+$/, "").slice(0, 2e4);
    fs7.appendFileSync(file, `[${(/* @__PURE__ */ new Date()).toISOString()}] ${errorHeadline(err)}
${body}

`);
    return file;
  } catch {
    return "";
  }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path6.resolve(process.argv[1])) {
  const [name, ...rest] = process.argv.slice(2);
  if (!name || !/^[a-z][a-z0-9-]*$/.test(name) || !rest.length) {
    console.error("usage: errorlog.mjs <name> <text>");
    process.exit(2);
  }
  console.log(logError(name, rest.join(" ")));
}

// packages/sf/src/watch.ts
var buildView2;
var setPaused2;
var requestStop2;
var startDispatcher2;
var age2;
var fit2;
var agentsLine2;
try {
  ({ buildView: buildView2, setPaused: setPaused2, requestStop: requestStop2, startDispatcher: startDispatcher2, age: age2, fit: fit2, agentsLine: agentsLine2 } = await Promise.resolve().then(() => (init_view(), view_exports)));
} catch (e) {
  const file = logError("watch", e);
  console.error(`watch: cannot load the engine: ${errorHeadline(e)}${file ? `
full error in ${file}` : ""}`);
  process.exit(1);
}
var args = process.argv.slice(2);
var every = 3;
var ascii = !!process.env.WATCH_ASCII;
var noColor = !!process.env.NO_COLOR;
var line = false;
for (const a of args) {
  if (a === "--ascii") ascii = true;
  else if (a === "--no-color") noColor = true;
  else if (a === "--line") line = true;
  else if (/^\d+$/.test(a)) every = Number(a);
}
var paint = (code) => (s) => noColor ? s : `\x1B[${code}m${s}\x1B[0m`;
var B = paint(1);
var D = paint(2);
var RED = paint(31);
var GRN = paint(32);
var YEL = paint(33);
var CYA = paint(36);
var GRY = paint(90);
var COLOR = {
  doing: CYA,
  review: YEL,
  blocked: RED,
  done: GRN,
  todo: GRY,
  you: paint(35)
};
var col = (s) => COLOR[s] ?? GRY;
var pick = (m, s) => m[s];
var icon = (s) => ascii ? pick({ doing: "*", review: "~", blocked: "x", done: "+", you: ">" }, s) ?? "." : pick({ doing: "\u25CF", review: "\u25D0", blocked: "\u2717", done: "\u2713", you: "\u261E" }, s) ?? "\u25CB";
var barChar = (s) => ascii ? pick({ done: "#", review: "=", doing: ">", blocked: "x" }, s) ?? "." : noColor ? pick({ done: "\u2588", review: "\u2593", doing: "\u2592", blocked: "\u259E" }, s) ?? "\u2591" : s === "todo" ? "\u2591" : "\u2588";
var showDone = false;
var msg = "";
var confirm = "";
function oneLine(v) {
  const c = v.counts;
  let s = `factory ${v.paused ? "paused" : v.running ? "up" : "DOWN"} ${c.done}/${c.total}`;
  if (c.doing) s += ` \xB7 ${c.doing} working`;
  if (c.review) s += ` \xB7 ${c.review} review`;
  if (v.attention.length) s += ` \xB7 ! ${v.attention.length} need you`;
  return s;
}
function draw() {
  const v = buildView2();
  if (line) {
    console.log(oneLine(v));
    return;
  }
  const cols = process.stdout.columns || 44;
  const lines = process.stdout.rows || 24;
  const c = v.counts;
  const cn = (k2) => c[k2] ?? 0;
  const out = [];
  const dotc = v.paused ? YEL : v.running ? GRN : RED;
  out.push(
    `${B("factory")} ${dotc(ascii ? "*" : "\u25CF")} ${v.paused ? "paused" : v.running ? "running" : "stopped"}${v.heartbeatAge >= 0 ? ` ${D(`hb ${v.heartbeatAge}s`)}` : ""}  ${D(agentsLine2(v))}`
  );
  if (msg) out.push(YEL(fit2(msg, cols)));
  const bw = Math.max(10, cols - 11);
  const cell = (n) => n > 0 ? Math.max(1, Math.floor(n * bw / c.total)) : 0;
  const seg = { done: cell(c.done), review: cell(c.review), doing: cell(c.doing), blocked: cell(c.blocked), todo: 0 };
  seg.todo = Math.max(0, bw - seg.done - seg.review - seg.doing - seg.blocked);
  out.push(
    ["done", "review", "doing", "blocked", "todo"].map((s) => col(s)(barChar(s).repeat(seg[s] ?? 0))).join("") + ` ${c.done}/${c.total}`
  );
  out.push(
    D(
      fit2(
        ["doing", "review", "blocked", "todo"].filter((s) => cn(s) > 0).map((s) => `${cn(s)} ${s}`).join(" \xB7 "),
        cols
      )
    )
  );
  out.push("");
  if (v.attention.length) {
    out.push(`${B(YEL("NEEDS YOU"))} ${D(`(${v.attention.length})`)}`);
    for (const a of v.attention.slice(0, 3)) out.push(`${YEL("!")} ${fit2(a, cols - 2)}`);
    if (v.attention.length > 3) out.push(D(`  +${v.attention.length - 3} more`));
  } else out.push(D(`${ascii ? "+" : "\u2713"} nothing needs you`));
  for (const n of v.notes) out.push(D(fit2(`~ ${n}`, cols)));
  out.push("");
  const longest = Math.max(0, ...v.rows.map((r) => r.name.length));
  const namew = Math.max(12, Math.min(longest, Math.floor(cols * 2 / 5) - 3));
  const infow = cols - 10 - namew - 1;
  const tailLines = lines >= 36 ? 7 : lines >= 28 ? 4 : 0;
  const footLines = lines >= 24 ? 2 : 0;
  if (lines >= 20)
    out.push(D(fit2(`  ${"STAGE".padEnd(7)} ${"TASK".padEnd(namew)}${infow >= 8 ? " STATE" : ""}`, cols)));
  const room = Math.max(
    3,
    lines - 1 - out.length - (footLines ? footLines + 1 : 0) - (tailLines ? tailLines + 1 : 0) - 1
  );
  const visible = v.rows.filter((r) => showDone || r.status !== "done");
  for (const r of visible.slice(0, room)) {
    const info = infow >= 32 && r.stats && r.status !== "blocked" && r.status !== "todo" ? `${r.info}${r.info ? " \xB7 " : ""}${r.stats}` : r.info;
    const nm = fit2(r.name, namew);
    let l = `${col(r.stage)(`${icon(r.stage)} ${r.stage.padEnd(7)}`)} ${nm}`;
    if (infow >= 8 && info)
      l += `${" ".repeat(Math.max(0, namew - nm.length))} ${(r.status === "blocked" ? RED : D)(fit2(info, infow))}`;
    out.push(l);
  }
  if (visible.length > room) out.push(D(`  +${visible.length - room} more`));
  if (!showDone && c.done > 0)
    out.push(`${GRN(icon("done"))} ${D(fit2(`done ${c.done} \xB7 took ${age2(v.doneSeconds)} \xB7 d to show`, cols - 2))}`);
  if (footLines) {
    out.push("");
    if (v.totals) out.push(D(fit2(v.totals, cols)));
    out.push(D(fit2("t = turns, tokens in/out, finished runs only", cols)));
    out.push(D(fit2("keys: p pause/resume \xB7 s start \xB7 x stop \xB7 d done \xB7 q quit", cols)));
  }
  if (tailLines && v.logTail.length) {
    out.push("");
    for (const l of v.logTail.slice(-tailLines)) out.push(D(fit2(l.replace(/^\[\d{4}-/, "["), cols)));
  }
  process.stdout.write(`\x1B[H\x1B[J${out.slice(0, lines - 1).join("\n")}`);
}
function key(k2) {
  if (k2 !== "x" && k2 !== "q") confirm = "";
  switch (k2) {
    case "q":
    case "":
      process.exit(0);
      break;
    case "d":
      showDone = !showDone;
      break;
    case "a":
      ascii = !ascii;
      break;
    case "p":
      msg = setPaused2(!buildView2().paused);
      break;
    case "s":
      msg = startDispatcher2();
      break;
    case "x":
      if (!buildView2().running) msg = "dispatcher is not running";
      else if (confirm === "x") {
        msg = requestStop2();
        confirm = "";
      } else {
        confirm = "x";
        msg = "press x again to stop the dispatcher";
      }
      break;
    default:
      break;
  }
}
var lastError = "";
function safeDraw() {
  try {
    draw();
    lastError = "";
  } catch (e) {
    const head = errorHeadline(e);
    if (head !== lastError) logError("watch", e);
    lastError = head;
    if (!line)
      process.stdout.write(
        `\x1B[${process.stdout.rows || 24};1H\x1B[2K${YEL(fit2(`stale: ${head}`, process.stdout.columns || 44))}`
      );
  }
}
if (line) {
  try {
    draw();
  } catch (e) {
    logError("watch", e);
    console.log(`factory ? (${errorHeadline(e)})`);
  }
  process.exit(0);
}
var restore = () => process.stdout.write("\x1B[?25h\x1B[?1049l");
process.on("exit", restore);
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => process.exit(0));
process.stdout.write("\x1B[?1049h\x1B[?25l");
process.stdout.on("resize", safeDraw);
if (process.stdin.isTTY) {
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (k2) => {
    msg = "";
    try {
      key(k2);
    } catch (e) {
      msg = errorHeadline(e);
      logError("watch", e);
    }
    safeDraw();
  });
}
safeDraw();
setInterval(safeDraw, every * 1e3);
