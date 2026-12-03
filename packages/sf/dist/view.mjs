// packages/sf/src/view.ts
import fs11 from "node:fs";
import path9 from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath as fileURLToPath3 } from "node:url";

// packages/core/src/config/defaults.ts
var EFFORTS = ["low", "medium", "high", "xhigh", "max"];
var DEFAULTS = {
  dispatcher: {
    poll_interval_minutes: 1,
    max_parallel_workers: 3,
    stale_doing_hours: 2,
    paused: false,
    command_timeout_seconds: 120,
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
  human: { check_timeout_seconds: 20 },
  planner: { model: null, effort: null, max_minutes: 20 },
  resolver: { model: null, effort: null, max_minutes: 20 },
  scheduler: {
    overlap: "serialize",
    scout: true,
    max_parallel_scouts: 2,
    scout_minutes: 5,
    scout_model: null,
    scout_effort: null,
    ignore: ["**/dist/**"]
  },
  ci: { max_rounds: 3 },
  budget: { default_max_tokens: null },
  reviewer: {
    enabled: true,
    max_parallel_reviewers: 2,
    max_rework_rounds: 2,
    max_review_minutes: 30,
    run_checks: true,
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
  for (const raw of text.split("\n")) {
    const line = stripComment(raw).replace(/\s+$/, "");
    if (!line.trim()) continue;
    const m = line.match(/^(\s*)([A-Za-z0-9_]+):\s*(.*)$/);
    if (!m) continue;
    const indent = m[1];
    const key = m[2];
    const value = m[3];
    if (indent.length === 0 && value === "") {
      section = key;
      sections[section] ??= {};
      continue;
    }
    if (section && indent.length > 0) sections[section][key] = parseScalar(value);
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
  const line = `- ${ts()} ${msg}`;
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
  return `${out}- ${ts()} ${line}
`;
}
function appendReviewText(text, entry) {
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

// packages/core/src/locations/index.ts
import fs4 from "node:fs";
import path3 from "node:path";
var isFactoryFolder = (d) => fs4.existsSync(path3.join(d, "config.yml")) && fs4.existsSync(path3.join(d, "projects"));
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
  if (fs4.existsSync(sibling)) return path3.resolve(sibling);
  const sample = path3.join(root, "..", "..", "examples", "factory");
  if (fs4.existsSync(sample)) return path3.resolve(sample);
  return root;
}
function locateWorkspace(factory, env = process.env) {
  if (env.FACTORY_WORKSPACE) return path3.resolve(env.FACTORY_WORKSPACE);
  for (let d = path3.resolve(factory); ; d = path3.dirname(d)) {
    if (fs4.existsSync(path3.join(d, ".repos"))) return d;
    if (path3.dirname(d) === d) return null;
  }
}
function locate(o) {
  const factory = locateFactory(o);
  return { pluginRoot: locatePluginRoot(o), factory, workspaceRoot: locateWorkspace(factory, o.env) };
}

// packages/core/src/format/index.ts
import fs5 from "node:fs";
import path4 from "node:path";
var FORMAT_VERSION = 1;
var FORMAT_FILE = ".factory-version";
function readFormatVersion(factory) {
  try {
    const n = Number(fs5.readFileSync(path4.join(factory, FORMAT_FILE), "utf8").trim());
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

// packages/sf/src/lib.ts
import fs6 from "node:fs";
import path5 from "node:path";
import { fileURLToPath } from "node:url";

// packages/sf/src/journal.ts
var ROLE_VERBS = {
  builder: ["log", "assumption", "result", "blocked"],
  reviewer: ["log", "finding", "verdict"],
  resolver: ["log", "blocked"],
  planner: ["log", "assumption"]
};
var ROLE_REGISTRY = {
  builder: { journal: ROLE_VERBS.builder, direct: [] },
  reviewer: { journal: ROLE_VERBS.reviewer, direct: [] },
  resolver: { journal: ROLE_VERBS.resolver, direct: [] },
  planner: { journal: ROLE_VERBS.planner, direct: ["task add"] }
};

// packages/sf/src/lib.ts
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
var loadConfig2 = () => loadConfig(CONFIG_FILE);
function event(type, task, data = {}) {
  try {
    fs6.mkdirSync(STATE, { recursive: true });
    const t = Date.now();
    fs6.appendFileSync(EVENTS, JSON.stringify({ t, at: new Date(t).toISOString(), type, task, ...data }) + "\n");
  } catch {
  }
}
var ctx = { control: CONTROL };
var listProjects2 = () => listProjects(ctx);
var listTasks2 = () => listTasks(ctx);
var findTask2 = (ref) => findTask(ctx, String(ref));
var SNAPSHOTS = path5.join(STATE, "snapshots");
var snapshotOf = (file) => path5.join(SNAPSHOTS, path5.basename(file));
var refreshSnapshot = (file) => {
  if (!fs6.existsSync(snapshotOf(file))) return;
  try {
    fs6.copyFileSync(file, snapshotOf(file));
  } catch {
  }
};
function setFields2(file, fields) {
  if (fields.status && path5.basename(file) !== "project.md") {
    const before = (fs6.readFileSync(file, "utf8").match(/^status:\s*(.*)$/m) || [])[1];
    if (fields.status !== before)
      event("status", path5.basename(file, ".md"), { from: before ?? null, to: fields.status });
  }
  setFields(file, fields);
  refreshSnapshot(file);
}
function appendLog2(file, msg) {
  appendLog(file, msg);
  refreshSnapshot(file);
}
var procStart = (pid, procRoot = "/proc") => {
  try {
    const stat = fs6.readFileSync(`${procRoot}/${pid}/stat`, "utf8");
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
    const stat = fs6.readFileSync(`${procRoot}/${pid}/stat`, "utf8");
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
var recordFile = (kind, name) => path5.join(STATE, kind, `${name}.json`);
var readRecord = (kind, name) => {
  try {
    return JSON.parse(fs6.readFileSync(recordFile(kind, name), "utf8"));
  } catch {
    return null;
  }
};
var listRecords = (kind) => {
  try {
    return fs6.readdirSync(path5.join(STATE, kind)).filter((f) => f.endsWith(".json")).map((f) => f.replace(/\.json$/, ""));
  } catch {
    return [];
  }
};
var AGENT_KINDS = ["builders", "reviewers", "scouts", "resolvers", "planners"];
var liveAgentCounts = () => Object.fromEntries(
  AGENT_KINDS.map((k) => [
    k,
    listRecords(k).filter((name) => {
      const r = readRecord(k, name);
      return r && isAlive(r);
    }).length
  ])
);

// packages/sf/src/overlap.ts
var overlapMode = (t, cfg) => String(t.fm.overlap ?? t.project?.fm.overlap ?? cfg.scheduler.overlap) === "off" ? "off" : "serialize";

// packages/sf/src/metrics.ts
import fs7 from "node:fs";
import { fileURLToPath as fileURLToPath2 } from "node:url";

// packages/sf/src/human.ts
import path6 from "node:path";
var isHuman = (t) => String(t.fm.assignee ?? "agent").trim().toLowerCase() === "human";
var CHECKS = path6.join(STATE, "human-checks.json");
var CHECK_RESULTS = path6.join(STATE, "human-check-results.json");
function doneHumanTask(ref) {
  const t = findTask2(String(ref));
  if (!t) throw new Error(`no task "${ref}"`);
  if (!isHuman(t)) throw new Error(`${t.name} is not a human task (assignee: human); only those are closed by hand`);
  if (["done", "cancelled"].includes(String(t.fm.status))) throw new Error(`${t.name} is already ${t.fm.status}`);
  event("done", t.name, { why: "done by the human" });
  setFields2(t.file, { status: "done", updated: ts() });
  appendLog2(t.file, "done by the human");
  return `${t.name} done`;
}

// packages/sf/src/metrics.ts
var readEvents = () => {
  try {
    return fs7.readFileSync(EVENTS, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  } catch {
    return [];
  }
};
var dur = (ms) => {
  if (ms == null || Number.isNaN(ms)) return "-";
  const s = Math.round(ms / 1e3);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m${String(s % 60).padStart(2, "0")}s`;
  return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}m`;
};
var kfmt = (n) => n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(n);
var sum = (a) => a.reduce((x, y) => x + (y || 0), 0);
var avg = (a) => a.length ? sum(a) / a.length : null;
var budgetTokens = (u) => u ? (u.in || 0) + (u.out || 0) : 0;
function projectTokens() {
  const owner = /* @__PURE__ */ new Map();
  for (const t of listTasks2()) if (t.project) owner.set(t.name, t.project.id);
  for (const p of listProjects2()) owner.set(p.name, p.id);
  const used = /* @__PURE__ */ new Map();
  for (const e of readEvents()) {
    const id = owner.get(e.task);
    if (id && e.usage) used.set(id, (used.get(id) ?? 0) + budgetTokens(e.usage));
  }
  return used;
}
function projectLimit(p, defaultMax) {
  const v = p.fm.max_tokens ?? defaultMax;
  const n = Number(v);
  return v != null && v !== "" && Number.isFinite(n) && n > 0 ? n : null;
}
function compute() {
  const events = readEvents();
  const all_ = listTasks2();
  const status = new Map(all_.map((t) => [t.name, String(t.fm.status)]));
  const humans = new Set(all_.filter(isHuman).map((t) => t.name));
  const projectOf = new Map(all_.map((t) => [t.name, t.project ? t.project.id : "-"]));
  const projectNames = new Set(listProjects2().map((p) => p.name));
  const isProjectEvent = (name) => !status.has(name) && (projectNames.has(name) || !/^[A-Za-z][A-Za-z0-9]*-\d+/.test(name));
  const names = [.../* @__PURE__ */ new Set([...status.keys(), ...events.map((e) => e.task).filter((n) => !isProjectEvent(n))])].sort();
  const rows = names.map((name) => {
    const ev = events.filter((e) => e.task === name);
    const first = (type) => ev.find((e) => e.type === type);
    const all = (type) => ev.filter((e) => e.type === type);
    const builders = [...all("worker_finished"), ...all("builder_finished")];
    const reviewers = all("reviewer_finished");
    const usage = (list) => list.map((e) => e.usage).filter((u) => !!u);
    const tok = (list) => ({
      in: sum(usage(list).map((u) => u.in + u.cache_read + u.cache_create)),
      out: sum(usage(list).map((u) => u.out)),
      turns: sum(usage(list).map((u) => u.turns))
    });
    const done = first("done");
    const eligible = first("eligible");
    const started = first("builder_started") ?? first("worker_started");
    const sentBack = all("sent_back");
    return {
      task: name,
      project: projectOf.get(name) ?? "-",
      status: status.get(name) ?? "removed",
      work_ms: sum(builders.map((e) => e.wall_ms)),
      review_ms: sum(reviewers.map((e) => e.wall_ms)),
      queue_ms: eligible && started ? started.t - eligible.t : null,
      lead_ms: eligible && done ? done.t - eligible.t : null,
      builder_runs: builders.length,
      review_runs: reviewers.length,
      rework: sentBack.filter((e) => e.reason !== "conflict").length,
      conflicts: all("conflict").length + sentBack.filter((e) => e.reason === "conflict").length,
      blocked: all("status").filter((e) => e.to === "blocked").length,
      builder: tok(builders),
      reviewer: tok(reviewers),
      commits: done?.commits ?? null,
      files: done?.files ?? null,
      added: done?.added ?? null,
      removed: done?.removed ?? null,
      is_done: !!done,
      human: humans.has(name)
    };
  });
  const agentRows = rows.filter((r) => !r.human);
  const finished = agentRows.filter((r) => r.is_done);
  const total = (f) => sum(agentRows.map(f));
  const summary = {
    tasks: rows.length,
    done: rows.filter((r) => r.is_done).length,
    in_progress: rows.filter((r) => ["doing", "review"].includes(r.status)).length,
    blocked: rows.filter((r) => r.status === "blocked").length,
    todo: rows.filter((r) => r.status === "todo").length,
    first_pass_rate: finished.length ? finished.filter((r) => r.rework === 0).length / finished.length : null,
    avg_lead_ms: avg(finished.map((r) => r.lead_ms).filter((x) => x != null)),
    avg_work_ms: avg(finished.map((r) => r.work_ms)),
    avg_review_ms: avg(finished.map((r) => r.review_ms)),
    rework_rounds: total((r) => r.rework),
    conflicts: total((r) => r.conflicts),
    tokens_in: total((r) => r.builder.in + r.reviewer.in),
    tokens_out: total((r) => r.builder.out + r.reviewer.out),
    turns: total((r) => r.builder.turns + r.reviewer.turns),
    builder_tokens_in: total((r) => r.builder.in),
    builder_tokens_out: total((r) => r.builder.out),
    reviewer_tokens_in: total((r) => r.reviewer.in),
    reviewer_tokens_out: total((r) => r.reviewer.out),
    lines_added: total((r) => r.added),
    lines_removed: total((r) => r.removed),
    since: events[0]?.at ?? null
  };
  return { rows, summary, events };
}
function render({ rows, summary: s }, budgets = []) {
  const out = [];
  out.push(`# factory metrics`, "");
  out.push(
    `${s.done}/${s.tasks} done \xB7 ${s.in_progress} in progress \xB7 ${s.todo} todo \xB7 ${s.blocked} blocked${s.since ? ` \xB7 since ${s.since.slice(0, 16).replace("T", " ")}` : ""}`,
    ""
  );
  out.push(
    "| task | project | status | lead | queue | work | review | b/r runs | rework | conflicts | turns | tokens in/out (builder) | tokens in/out (reviewer) | commits | files | +/- |"
  );
  out.push("|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|");
  for (const r of rows) {
    out.push(
      `| ${r.task} | ${r.project} | ${r.status}${r.human ? " (human)" : ""} | ${dur(r.lead_ms)} | ${dur(r.queue_ms)} | ${dur(r.work_ms)} | ${dur(r.review_ms)} | ${r.builder_runs}/${r.review_runs} | ${r.rework} | ${r.conflicts} | ${r.builder.turns + r.reviewer.turns} | ${kfmt(r.builder.in)}/${kfmt(r.builder.out)} | ${kfmt(r.reviewer.in)}/${kfmt(r.reviewer.out)} | ${r.commits ?? "-"} | ${r.files ?? "-"} | ${r.added == null ? "-" : `+${r.added}/-${r.removed}`} |`
    );
  }
  const projects = [...new Set(rows.map((r) => r.project))].sort();
  if (projects.length > 1 || projects[0] && projects[0] !== "-") {
    out.push(
      "",
      "## By project",
      "",
      "| project | tasks | done | in progress | todo | blocked | cancelled | work | tokens in/out |",
      "|---|---|---|---|---|---|---|---|---|"
    );
    for (const pr of projects) {
      const rs = rows.filter((r) => r.project === pr);
      const n = (st) => rs.filter((r) => r.status === st).length;
      const tin = sum(rs.map((r) => r.builder.in + r.reviewer.in));
      const tout = sum(rs.map((r) => r.builder.out + r.reviewer.out));
      out.push(
        `| ${pr === "-" ? "(ad hoc)" : pr} | ${rs.length} | ${n("done")} | ${n("doing") + n("review")} | ${n("todo")} | ${n("blocked")} | ${n("cancelled")} | ${dur(sum(rs.map((r) => r.work_ms)))} | ${kfmt(tin)}/${kfmt(tout)} |`
      );
    }
  }
  const budgeted = budgets.filter((b) => b.used > 0 || b.limit != null);
  if (budgeted.length) {
    out.push("", "## Token budget by project", "", "| project | tokens used | budget | share |", "|---|---|---|---|");
    for (const b of budgeted)
      out.push(
        `| ${b.project} | ${kfmt(b.used)} | ${b.limit == null ? "unlimited" : kfmt(b.limit)} | ${b.limit == null ? "-" : `${Math.round(b.used / b.limit * 100)}%`} |`
      );
    out.push("", "Tokens count input + output of the project's agent runs; cache reads and writes are excluded.");
  }
  out.push("", "## Summary", "");
  out.push(
    `- First-pass approval (done tasks with no rework): ${s.first_pass_rate == null ? "-" : `${Math.round(s.first_pass_rate * 100)}%`}`
  );
  out.push(`- Average lead time ${dur(s.avg_lead_ms)} \xB7 work ${dur(s.avg_work_ms)} \xB7 review ${dur(s.avg_review_ms)}`);
  out.push(`- Rework rounds ${s.rework_rounds}, merge conflicts ${s.conflicts}`);
  out.push(
    `- Tokens: builders ${kfmt(s.builder_tokens_in)} in / ${kfmt(s.builder_tokens_out)} out, reviewers ${kfmt(s.reviewer_tokens_in)} in / ${kfmt(s.reviewer_tokens_out)} out (input includes cache reads and writes) \xB7 ${s.turns} turns`
  );
  out.push(`- Lines changed in done tasks: +${s.lines_added} / -${s.lines_removed}`);
  return out.join("\n") + "\n";
}
function budgetRows(defaultMax) {
  const used = projectTokens();
  return listProjects2().map((p) => ({ project: p.id, used: used.get(p.id) ?? 0, limit: projectLimit(p, defaultMax) }));
}
function timeline(name, events) {
  const rows = events.filter((e) => e.task === name);
  if (!rows.length) return `no events for ${name}
`;
  const t0 = rows[0]?.t ?? 0;
  return rows.map((e) => {
    const { t, at, type, task, usage, ...rest } = e;
    const u = usage ? ` ${(usage.models || []).join(",")} turns=${usage.turns} in=${kfmt(usage.in + usage.cache_read + usage.cache_create)} out=${kfmt(usage.out)}` : "";
    return `+${dur(t - t0).padEnd(7)} ${type.padEnd(18)} ${JSON.stringify(rest)}${u}`;
  }).join("\n") + "\n";
}
if (process.argv[1] === fileURLToPath2(import.meta.url)) {
  const arg = process.argv[2];
  const data = compute();
  if (arg === "--json") console.log(JSON.stringify({ summary: data.summary, tasks: data.rows }, null, 2));
  else if (arg) process.stdout.write(timeline(arg, data.events));
  else process.stdout.write(render(data, budgetRows(loadConfig2().budget.default_max_tokens)));
}

// packages/sf/src/agents/run.ts
import fs8 from "node:fs";
import path7 from "node:path";

// packages/sf/src/wake.ts
import { EventEmitter } from "node:events";
var agentExits = new EventEmitter();

// packages/sf/src/agents/run.ts
var LIMIT_FILE = path7.join(STATE, "limit");
function limitHold() {
  try {
    const h = JSON.parse(fs8.readFileSync(LIMIT_FILE, "utf8"));
    if (Date.now() < h.until) return h;
    fs8.rmSync(LIMIT_FILE, { force: true });
  } catch {
  }
  return null;
}
var hhmm = (ms) => new Date(ms).toISOString().slice(11, 16) + " UTC";
var BREAKER_FILE = path7.join(STATE, "breaker.json");
var readBreaker = () => {
  try {
    return JSON.parse(fs8.readFileSync(BREAKER_FILE, "utf8"));
  } catch {
    return { failures: 0 };
  }
};
var writeBreaker = (b) => {
  try {
    fs8.mkdirSync(STATE, { recursive: true });
    fs8.writeFileSync(BREAKER_FILE, JSON.stringify(b));
  } catch {
  }
};
function breakerHold(cfg) {
  const b = readBreaker();
  if (!b.until) return null;
  if (Date.now() < b.until) return b;
  writeBreaker({ failures: Math.max(0, cfg.recovery.breaker_failures - 1), message: b.message });
  return null;
}
function activeHold(cfg) {
  const l = limitHold();
  if (l) return { ...l, why: "usage limit" };
  const b = breakerHold(cfg);
  return b ? { ...b, why: "circuit breaker open after repeated failures" } : null;
}

// packages/sf/src/passerror.ts
import fs9 from "node:fs";
import path8 from "node:path";
var ERROR_FILE = path8.join(STATE, "error.json");
function readPassError(file = ERROR_FILE) {
  try {
    const e = JSON.parse(fs9.readFileSync(file, "utf8"));
    return typeof e?.count === "number" ? e : null;
  } catch {
    return null;
  }
}
var passErrorLine = (e) => `dispatcher pass failed ${e.count} time${e.count === 1 ? "" : "s"} in a row (last ${e.at}): ${e.message}`;

// packages/sf/src/selfupdate.ts
import fs10 from "node:fs";
var RESTART_STALE_MS = 2 * 6e4;
function readRestartMark(file) {
  try {
    const m = JSON.parse(fs10.readFileSync(file, "utf8"));
    return m && typeof m.at === "string" ? m : null;
  } catch {
    return fs10.existsSync(file) ? { from: { version: "?", hash: "" }, to: { version: "?", hash: "" }, at: "" } : null;
  }
}
function logTail(logFile, n = 5) {
  try {
    return fs10.readFileSync(logFile, "utf8").split("\n").filter((l) => l.trim()).slice(-n);
  } catch {
    return [];
  }
}
function restartFailure(file, logFile, live, now = Date.now()) {
  if (live) return null;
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

// packages/sf/src/view.ts
var STOP = path9.join(STATE, "stop");
var LOG = path9.join(STATE, "dispatcher.log");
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
  const parts = Object.entries(KIND).filter(([k]) => (a[k] ?? 0) > 0).map(([k, w]) => `${a[k]} ${w}${(a[k] ?? 0) > 1 ? "s" : ""}`);
  return [`agents ${a.total}/${v.maxAgents}`, ...parts].join(" \xB7 ");
};
var age = (s) => s < 60 ? `${Math.floor(s)}s` : s < 3600 ? `${Math.floor(s / 60)}m` : `${Math.floor(s / 3600)}h${String(Math.floor(s % 3600 / 60)).padStart(2, "0")}m`;
var kf = (n) => n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : `${n}`;
var fit = (t, w) => t.length > w ? `${t.slice(0, Math.max(1, w - 1))}\u2026` : t;
var readText = (f) => {
  try {
    return fs11.readFileSync(f, "utf8");
  } catch {
    return "";
  }
};
function metricsByTask() {
  const by = /* @__PURE__ */ new Map();
  const total = { work: 0, turns: 0, in: 0, out: 0 };
  for (const l of readText(path9.join(STATE, "metrics.tsv")).split("\n")) {
    const f = l.split("	");
    if (f.length < 7) continue;
    const m = { work: Number(f[2]) + Number(f[3]), turns: Number(f[4]), in: Number(f[5]), out: Number(f[6]) };
    by.set(clean(f[0]), m);
    total.work += m.work;
    total.turns += m.turns;
    total.in += m.in;
    total.out += m.out;
  }
  return { by, total };
}
function planningFor(name, now) {
  const r = readRecord("planners", name);
  return r && r.started && isAlive(r) ? age(Math.floor((now - r.started) / 1e3)) : "";
}
var mergeMode = (t, cfg) => String(t.fm.merge ?? t.project?.fm.merge ?? cfg.merge.mode);
function describe(t, now, mtime, cfg) {
  const fm = t.fm;
  const a = age((now - mtime) / 1e3);
  const started = (kind) => {
    const r = readRecord(kind, t.name);
    return r && r.started ? Math.floor((now - r.started) / 1e3) : null;
  };
  switch (fm.status) {
    case "doing": {
      const run = started("builders") ?? started("workers");
      const s = run != null ? `working ${age(run)}` : "starting";
      return fm.rework_round ? `rework ${fm.rework_round} \xB7 ${s}` : s;
    }
    case "review":
      switch (fm.review_verdict) {
        case "pending": {
          const run = started("reviewers");
          return run != null ? `reviewing ${age(run)}` : "reviewing";
        }
        case "approved":
          return mergeMode(t, cfg) !== "auto" ? `approved \xB7 held for you \xB7 ${a}` : `approved \xB7 merging \xB7 ${a}`;
        case "sent_back":
        case "changes_requested":
          return `rework queued \xB7 ${a}`;
        case "failed":
          return `review failed \xB7 ${a}`;
        default:
          return `awaiting review \xB7 ${a}`;
      }
    default:
      return null;
  }
}
function buildView(now = Date.now()) {
  const cfg = loadConfig2();
  const beat = Number(readText(BEAT).trim());
  const heartbeatAge = Number.isFinite(beat) && beat > 0 ? Math.floor(now / 1e3 - beat) : -1;
  const running = heartbeatAge >= 0 && heartbeatAge <= 60;
  const paused = cfg.dispatcher.paused === true;
  const { by, total } = metricsByTask();
  const agentCounts = liveAgentCounts();
  const tasks = listTasks2();
  let prStates = {};
  try {
    prStates = JSON.parse(readText(path9.join(STATE, "pr-state.json")));
  } catch {
  }
  const status = new Map(tasks.map((t) => [t.name, t.fm.status]));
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
      mtime = fs11.statSync(t.file).mtimeMs;
    } catch {
    }
    const m = by.get(t.name);
    const last = logOf(t);
    let info = describe(t, now, mtime, cfg);
    if (st === "blocked") info = `! ${last}`;
    else if (st === "cancelled") info = "cancelled";
    else if (st === "todo" && t.project && t.project.status === "paused") info = "project paused";
    else if (st === "todo")
      info = unmet ? `waits ${unmet}` : t.fm.rework_round ? `${t.fm.rework_reason === "human" ? "\u270E feedback \xB7 " : ""}rework ${t.fm.rework_round} queued` : "ready";
    else if (st === "done") info = m && m.work > 0 ? `took ${age(m.work / 1e3)}` : "";
    else if (info == null) info = st;
    const overlap = overlapMode(t, cfg);
    if (overlap === "off" && (t.fm.overlap != null || t.project?.fm.overlap != null) && st !== "done" && st !== "cancelled")
      info = info ? `${info} \xB7 overlap off` : "overlap off";
    let conflict = "";
    if (st === "review" && t.fm.review_verdict === "approved") {
      const seen = prStates[t.name];
      if (seen && seen.state === "CONFLICTING" && seen.sha === t.fm.reviewed_sha && now - seen.at < 6e5) {
        const rec = readRecord("resolvers", t.name);
        conflict = rec && isAlive(rec) ? "resolving" : "conflicts";
        info = conflict === "resolving" ? "\u26A0 conflicts \xB7 resolver running" : "\u26A0 conflicts with the base";
      }
    }
    const yours = st === "todo" && !unmet && isHuman(t);
    if (yours) {
      const id = (/^[A-Za-z]+-\d+/.exec(t.name) || [t.name])[0];
      const failing = t.fm.check && t.name in checkResults ? checkResults[t.name] : void 0;
      humanLines.push(
        clean(
          `${id} needs you: ${t.title || t.name} \xB7 /sf:task:done ${id}${t.fm.check ? ` \xB7 check: ${String(t.fm.check)}` : ""}${failing != null ? ` \xB7 check failing${failing ? `: ${failing}` : ""}` : ""}`
        )
      );
      info = t.project && t.project.status === "paused" ? "project paused" : "your turn";
    }
    return {
      name: clean(t.name),
      project: t.project ? clean(t.project.id) : "",
      status: st,
      stage: yours ? "you" : st,
      assignee: isHuman(t) ? "human" : "agent",
      rank: yours ? 0 : st === "todo" && unmet ? 5 : RANK[st] ?? 9,
      conflict,
      humanMerge: clean(String(t.fm.human_merge ?? "")),
      verdict: clean(t.fm.review_verdict ?? ""),
      merge: clean(mergeMode(t, cfg)),
      overlap,
      unmet,
      last,
      info: clean(info),
      stats: m && m.turns > 0 ? `${m.turns}t ${kf(m.in)}/${kf(m.out)}` : "",
      workSeconds: m ? m.work / 1e3 : 0
    };
  }).sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));
  const logTail2 = readText(LOG).split("\n").filter((l) => l.trim()).slice(-7).map(clean);
  const attention = [...humanLines];
  const notes = [];
  for (const r of rows) {
    if (r.status === "blocked") attention.push(`${r.name} blocked: ${r.last}`);
    if (r.status !== "review") continue;
    if (r.verdict === "approved" && r.humanMerge)
      attention.push(`${r.name} approved, touches protected paths (${r.humanMerge}): merge it by hand`);
    else if (r.verdict === "approved" && r.merge !== "auto")
      attention.push(`${r.name} approved, held for you: merge it by hand`);
    else if (r.verdict === "failed") attention.push(`${r.name}: review failed, read its ## Review and Log`);
    else if (r.verdict === "approved") {
      const mine = readText(LOG).split("\n").filter((l) => l.includes(`${r.name}:`)).slice(-4).map(clean);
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
  const restartFailed = restartFailure(path9.join(STATE, "restart.json"), LOG, running, now);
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
  for (const p of projects) {
    if (p.status === "active" && p.counts.total > 0 && p.counts.done === p.counts.total)
      attention.push(`${p.name} complete: close it with /sf:project:done ${p.id}`);
  }
  const spent = projectTokens();
  for (const p of listProjects2()) {
    const limit = projectLimit(p, cfg.budget.default_max_tokens);
    const n2 = spent.get(p.id) ?? 0;
    if (p.status === "paused" && limit != null && n2 >= limit)
      attention.push(
        `${clean(p.name)} paused: token budget reached (${n2} of ${limit}); raise max_tokens in its project.md, then /sf:project:resume ${clean(p.id)}`
      );
  }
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
    totals: total.turns > 0 ? `total ${total.turns}t \xB7 ${kf(total.in)} in / ${kf(total.out)} out \xB7 ${Math.floor(total.work / 6e4)}m work` : ""
  };
}
var MAX_BODY = 200 * 1024;
var cleanBody = (s) => s.replace(/[\x00-\x08\x0b-\x1f\x7f]/g, "").replace(/\r\n?/g, "\n");
function detail(kind, name, title, project, file) {
  let text;
  let mtime = 0;
  try {
    text = fs11.readFileSync(file, "utf8");
    mtime = fs11.statSync(file).mtimeMs;
  } catch {
    return { error: `cannot read ${kind} "${name}"` };
  }
  const m = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  const frontmatter = {};
  for (const [k, v] of Object.entries(m ? parseFrontmatter(`---
${m[1]}
---
`) : {}))
    frontmatter[clean(k)] = clean(fmtValue(v));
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
  d.canDone = canMarkDone(t, tasks);
  d.checkFailing = d.canDone ? failingCheck(t) : "";
  return d;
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
  fs11.writeFileSync(file, out);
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
  fs11.mkdirSync(STATE, { recursive: true });
  fs11.writeFileSync(STOP, String(Date.now()));
  return "stop requested (within 15 s); running agents keep going";
}
function startDispatcher() {
  const v = buildView();
  let lockAge = Infinity;
  try {
    lockAge = Date.now() - fs11.statSync(path9.join(STATE, "lock")).mtimeMs;
  } catch {
  }
  if (v.running || lockAge < 3e4) return "dispatcher is already running (or just started)";
  fs11.mkdirSync(STATE, { recursive: true });
  const out = fs11.openSync(LOG, "a");
  const here = path9.dirname(fileURLToPath3(import.meta.url));
  const dispatcher = [path9.join(here, "dispatch.mjs"), path9.join(here, "dispatch.ts")].find((f) => fs11.existsSync(f)) ?? path9.join(here, "dispatch.mjs");
  const child = spawn(process.execPath, [dispatcher, "run"], {
    cwd: ROOT,
    detached: true,
    stdio: ["ignore", out, out]
  });
  child.unref();
  return `dispatcher started (pid ${child.pid}); it lives in this container, so stopping the container stops it`;
}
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
  else if (cmd === "task") console.log(JSON.stringify(taskDetail(process.argv[3])));
  else if (cmd === "project") console.log(JSON.stringify(projectDetail(process.argv[3])));
  else if (cmd === "done") console.log(JSON.stringify({ message: markDone(process.argv[3]) }));
  else if (act[cmd]) console.log(JSON.stringify({ message: act[cmd]() }));
  else {
    console.error("usage: view [json|pause|resume|start|stop|task <name>|done <task>|project <id or name>]");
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
  requestStop,
  setPaused,
  startDispatcher,
  taskDetail
};
