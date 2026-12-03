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
  let section = null;
  for (const raw of text.split("\n")) {
    const line2 = stripComment(raw).replace(/\s+$/, "");
    if (!line2.trim()) continue;
    const m = line2.match(/^(\s*)([A-Za-z0-9_]+):\s*(.*)$/);
    if (!m) continue;
    const indent = m[1];
    const key2 = m[2];
    const value = m[3];
    if (indent.length === 0 && value === "") {
      section = key2;
      sections[section] ??= {};
      continue;
    }
    if (section && indent.length > 0) sections[section][key2] = parseScalar(value);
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
function appendLogText(text, msg2) {
  const line2 = `- ${ts()} ${msg2}`;
  const idx = text.indexOf("\n## Log");
  if (idx === -1) return `${text.trimEnd()}

## Log

${line2}
`;
  const next = text.indexOf("\n## ", idx + 1);
  const end = next === -1 ? text.length : next;
  const section = text.slice(idx, end).trimEnd();
  return `${text.slice(0, idx)}${section}
${line2}
${text.slice(end)}`;
}
function appendHistoryText(text, line2) {
  let out = `${text.trimEnd()}
`;
  if (!out.includes("\n## History")) out += "\n## History\n";
  return `${out}- ${ts()} ${line2}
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
var FM, fmtValue;
var init_frontmatter = __esm({
  "packages/core/src/tasks/frontmatter.ts"() {
    "use strict";
    init_parse();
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
var PRIORITIES;
var init_types = __esm({
  "packages/core/src/tasks/types.ts"() {
    "use strict";
    PRIORITIES = ["low", "medium", "high", "critical"];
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
    init_types();
    init_validate();
  }
});

// packages/core/src/repos/resolve.ts
var init_resolve = __esm({
  "packages/core/src/repos/resolve.ts"() {
    "use strict";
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
import fs4 from "node:fs";
import path3 from "node:path";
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
var isFactoryFolder;
var init_locations = __esm({
  "packages/core/src/locations/index.ts"() {
    "use strict";
    isFactoryFolder = (d) => fs4.existsSync(path3.join(d, "config.yml")) && fs4.existsSync(path3.join(d, "projects"));
  }
});

// packages/core/src/format/index.ts
import fs5 from "node:fs";
import path4 from "node:path";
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
  }
});

// packages/sf/src/journal.ts
var ROLE_VERBS, ROLE_REGISTRY;
var init_journal = __esm({
  "packages/sf/src/journal.ts"() {
    "use strict";
    init_src();
    ROLE_VERBS = {
      builder: ["log", "assumption", "result", "blocked"],
      reviewer: ["log", "finding", "verdict"],
      resolver: ["log", "blocked"],
      planner: ["log", "assumption"]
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
import fs7 from "node:fs";
import path6 from "node:path";
import { fileURLToPath as fileURLToPath2 } from "node:url";
function event(type, task, data = {}) {
  try {
    fs7.mkdirSync(STATE, { recursive: true });
    const t = Date.now();
    fs7.appendFileSync(EVENTS, JSON.stringify({ t, at: new Date(t).toISOString(), type, task, ...data }) + "\n");
  } catch {
  }
}
function setFields2(file, fields) {
  if (fields.status && path6.basename(file) !== "project.md") {
    const before = (fs7.readFileSync(file, "utf8").match(/^status:\s*(.*)$/m) || [])[1];
    if (fields.status !== before)
      event("status", path6.basename(file, ".md"), { from: before ?? null, to: fields.status });
  }
  setFields(file, fields);
  refreshSnapshot(file);
}
function appendLog2(file, msg2) {
  appendLog(file, msg2);
  refreshSnapshot(file);
}
var LOC, ROOT, WORKSPACE, CONTROL, TASKS_DIR, PROJECTS_DIR, CONFIG_FILE, STATE, BUILDERS, LOGS, LOCK, BEAT, EVENTS, ELIGIBLE, JOURNAL, METRICS_MD, loadConfig2, ctx, listProjects2, listTasks2, findTask2, SNAPSHOTS, snapshotOf, refreshSnapshot, procStart, isAlive, recordFile, readRecord, listRecords, AGENT_KINDS, liveAgentCounts;
var init_lib = __esm({
  "packages/sf/src/lib.ts"() {
    "use strict";
    init_src();
    init_journal();
    init_src();
    init_src();
    LOC = locate({ bundleDir: path6.dirname(fileURLToPath2(import.meta.url)) });
    ROOT = LOC.pluginRoot;
    WORKSPACE = LOC.workspaceRoot ?? path6.dirname(LOC.factory);
    CONTROL = LOC.factory;
    TASKS_DIR = path6.join(CONTROL, "tasks");
    PROJECTS_DIR = path6.join(CONTROL, "projects");
    CONFIG_FILE = path6.join(CONTROL, "config.yml");
    STATE = path6.join(CONTROL, ".dispatcher");
    configureTaskWriter({ lockFile: path6.join(STATE, "writer.lock") });
    BUILDERS = path6.join(STATE, "builders");
    LOGS = path6.join(STATE, "logs");
    LOCK = path6.join(STATE, "lock");
    BEAT = path6.join(STATE, "heartbeat");
    EVENTS = path6.join(STATE, "events.jsonl");
    ELIGIBLE = path6.join(STATE, "eligible.json");
    JOURNAL = path6.join(STATE, "journal");
    METRICS_MD = path6.join(STATE, "metrics.md");
    loadConfig2 = () => loadConfig(CONFIG_FILE);
    ctx = { control: CONTROL };
    listProjects2 = () => listProjects(ctx);
    listTasks2 = () => listTasks(ctx);
    findTask2 = (ref) => findTask(ctx, String(ref));
    SNAPSHOTS = path6.join(STATE, "snapshots");
    snapshotOf = (file) => path6.join(SNAPSHOTS, path6.basename(file));
    refreshSnapshot = (file) => {
      if (!fs7.existsSync(snapshotOf(file))) return;
      try {
        fs7.copyFileSync(file, snapshotOf(file));
      } catch {
      }
    };
    procStart = (pid, procRoot = "/proc") => {
      try {
        const stat = fs7.readFileSync(`${procRoot}/${pid}/stat`, "utf8");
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
    recordFile = (kind, name) => path6.join(STATE, kind, `${name}.json`);
    readRecord = (kind, name) => {
      try {
        return JSON.parse(fs7.readFileSync(recordFile(kind, name), "utf8"));
      } catch {
        return null;
      }
    };
    listRecords = (kind) => {
      try {
        return fs7.readdirSync(path6.join(STATE, kind)).filter((f) => f.endsWith(".json")).map((f) => f.replace(/\.json$/, ""));
      } catch {
        return [];
      }
    };
    AGENT_KINDS = ["builders", "reviewers", "scouts", "resolvers", "planners"];
    liveAgentCounts = () => Object.fromEntries(
      AGENT_KINDS.map((k) => [
        k,
        listRecords(k).filter((name) => {
          const r = readRecord(k, name);
          return r && isAlive(r);
        }).length
      ])
    );
  }
});

// packages/sf/src/overlap.ts
var overlapMode;
var init_overlap = __esm({
  "packages/sf/src/overlap.ts"() {
    "use strict";
    init_lib();
    overlapMode = (t, cfg) => String(t.fm.overlap ?? t.project?.fm.overlap ?? cfg.scheduler.overlap) === "off" ? "off" : "serialize";
  }
});

// packages/sf/src/human.ts
import path7 from "node:path";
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
var isHuman, CHECKS, CHECK_RESULTS;
var init_human = __esm({
  "packages/sf/src/human.ts"() {
    "use strict";
    init_lib();
    isHuman = (t) => String(t.fm.assignee ?? "agent").trim().toLowerCase() === "human";
    CHECKS = path7.join(STATE, "human-checks.json");
    CHECK_RESULTS = path7.join(STATE, "human-check-results.json");
  }
});

// packages/sf/src/metrics.ts
import fs8 from "node:fs";
import { fileURLToPath as fileURLToPath3 } from "node:url";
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
var readEvents, dur, kfmt, sum, avg, budgetTokens;
var init_metrics = __esm({
  "packages/sf/src/metrics.ts"() {
    "use strict";
    init_lib();
    init_human();
    readEvents = () => {
      try {
        return fs8.readFileSync(EVENTS, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
      } catch {
        return [];
      }
    };
    dur = (ms) => {
      if (ms == null || Number.isNaN(ms)) return "-";
      const s = Math.round(ms / 1e3);
      if (s < 60) return `${s}s`;
      const m = Math.floor(s / 60);
      if (m < 60) return `${m}m${String(s % 60).padStart(2, "0")}s`;
      return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}m`;
    };
    kfmt = (n) => n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(n);
    sum = (a) => a.reduce((x, y) => x + (y || 0), 0);
    avg = (a) => a.length ? sum(a) / a.length : null;
    budgetTokens = (u) => u ? (u.in || 0) + (u.out || 0) : 0;
    if (process.argv[1] === fileURLToPath3(import.meta.url)) {
      const arg = process.argv[2];
      const data = compute();
      if (arg === "--json") console.log(JSON.stringify({ summary: data.summary, tasks: data.rows }, null, 2));
      else if (arg) process.stdout.write(timeline(arg, data.events));
      else process.stdout.write(render(data, budgetRows(loadConfig2().budget.default_max_tokens)));
    }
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
import fs9 from "node:fs";
import path8 from "node:path";
function limitHold() {
  try {
    const h = JSON.parse(fs9.readFileSync(LIMIT_FILE, "utf8"));
    if (Date.now() < h.until) return h;
    fs9.rmSync(LIMIT_FILE, { force: true });
  } catch {
  }
  return null;
}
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
var LIMIT_FILE, hhmm, BREAKER_FILE, readBreaker, writeBreaker;
var init_run = __esm({
  "packages/sf/src/agents/run.ts"() {
    "use strict";
    init_lib();
    init_guard();
    init_wake();
    LIMIT_FILE = path8.join(STATE, "limit");
    hhmm = (ms) => new Date(ms).toISOString().slice(11, 16) + " UTC";
    BREAKER_FILE = path8.join(STATE, "breaker.json");
    readBreaker = () => {
      try {
        return JSON.parse(fs9.readFileSync(BREAKER_FILE, "utf8"));
      } catch {
        return { failures: 0 };
      }
    };
    writeBreaker = (b) => {
      try {
        fs9.mkdirSync(STATE, { recursive: true });
        fs9.writeFileSync(BREAKER_FILE, JSON.stringify(b));
      } catch {
      }
    };
  }
});

// packages/sf/src/passerror.ts
import fs10 from "node:fs";
import path9 from "node:path";
function readPassError(file = ERROR_FILE) {
  try {
    const e = JSON.parse(fs10.readFileSync(file, "utf8"));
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
    ERROR_FILE = path9.join(STATE, "error.json");
    passErrorLine = (e) => `dispatcher pass failed ${e.count} time${e.count === 1 ? "" : "s"} in a row (last ${e.at}): ${e.message}`;
  }
});

// packages/sf/src/selfupdate.ts
import fs11 from "node:fs";
function readRestartMark(file) {
  try {
    const m = JSON.parse(fs11.readFileSync(file, "utf8"));
    return m && typeof m.at === "string" ? m : null;
  } catch {
    return fs11.existsSync(file) ? { from: { version: "?", hash: "" }, to: { version: "?", hash: "" }, at: "" } : null;
  }
}
function logTail(logFile, n = 5) {
  try {
    return fs11.readFileSync(logFile, "utf8").split("\n").filter((l) => l.trim()).slice(-n);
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
var RESTART_STALE_MS;
var init_selfupdate = __esm({
  "packages/sf/src/selfupdate.ts"() {
    "use strict";
    RESTART_STALE_MS = 2 * 6e4;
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
  requestStop: () => requestStop,
  setPaused: () => setPaused,
  startDispatcher: () => startDispatcher,
  taskDetail: () => taskDetail
});
import fs12 from "node:fs";
import path10 from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath as fileURLToPath4 } from "node:url";
function metricsByTask() {
  const by = /* @__PURE__ */ new Map();
  const total = { work: 0, turns: 0, in: 0, out: 0 };
  for (const l of readText(path10.join(STATE, "metrics.tsv")).split("\n")) {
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
    prStates = JSON.parse(readText(path10.join(STATE, "pr-state.json")));
  } catch {
  }
  const status = new Map(tasks.map((t) => [t.name, t.fm.status]));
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
      mtime = fs12.statSync(t.file).mtimeMs;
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
  const restartFailed = restartFailure(path10.join(STATE, "restart.json"), LOG, running, now);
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
function detail(kind, name, title, project, file) {
  let text;
  let mtime = 0;
  try {
    text = fs12.readFileSync(file, "utf8");
    mtime = fs12.statSync(file).mtimeMs;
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
  fs12.writeFileSync(file, out);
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
  fs12.mkdirSync(STATE, { recursive: true });
  fs12.writeFileSync(STOP, String(Date.now()));
  return "stop requested (within 15 s); running agents keep going";
}
function startDispatcher() {
  const v = buildView();
  let lockAge = Infinity;
  try {
    lockAge = Date.now() - fs12.statSync(path10.join(STATE, "lock")).mtimeMs;
  } catch {
  }
  if (v.running || lockAge < 3e4) return "dispatcher is already running (or just started)";
  fs12.mkdirSync(STATE, { recursive: true });
  const out = fs12.openSync(LOG, "a");
  const here = path10.dirname(fileURLToPath4(import.meta.url));
  const dispatcher = [path10.join(here, "dispatch.mjs"), path10.join(here, "dispatch.ts")].find((f) => fs12.existsSync(f)) ?? path10.join(here, "dispatch.mjs");
  const child = spawn(process.execPath, [dispatcher, "run"], {
    cwd: ROOT,
    detached: true,
    stdio: ["ignore", out, out]
  });
  child.unref();
  return `dispatcher started (pid ${child.pid}); it lives in this container, so stopping the container stops it`;
}
var STOP, LOG, clean, short, KIND, agentsLine, age, kf, fit, readText, mergeMode, MAX_BODY, cleanBody, plainName;
var init_view = __esm({
  "packages/sf/src/view.ts"() {
    "use strict";
    init_src();
    init_lib();
    init_overlap();
    init_metrics();
    init_run();
    init_passerror();
    init_selfupdate();
    init_human();
    STOP = path10.join(STATE, "stop");
    LOG = path10.join(STATE, "dispatcher.log");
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
      const parts = Object.entries(KIND).filter(([k]) => (a[k] ?? 0) > 0).map(([k, w]) => `${a[k]} ${w}${(a[k] ?? 0) > 1 ? "s" : ""}`);
      return [`agents ${a.total}/${v.maxAgents}`, ...parts].join(" \xB7 ");
    };
    age = (s) => s < 60 ? `${Math.floor(s)}s` : s < 3600 ? `${Math.floor(s / 60)}m` : `${Math.floor(s / 3600)}h${String(Math.floor(s % 3600 / 60)).padStart(2, "0")}m`;
    kf = (n) => n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : `${n}`;
    fit = (t, w) => t.length > w ? `${t.slice(0, Math.max(1, w - 1))}\u2026` : t;
    readText = (f) => {
      try {
        return fs12.readFileSync(f, "utf8");
      } catch {
        return "";
      }
    };
    mergeMode = (t, cfg) => String(t.fm.merge ?? t.project?.fm.merge ?? cfg.merge.mode);
    MAX_BODY = 200 * 1024;
    cleanBody = (s) => s.replace(/[\x00-\x08\x0b-\x1f\x7f]/g, "").replace(/\r\n?/g, "\n");
    plainName = (q) => typeof q === "string" && q.length > 0 && q.length <= 200 && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(q) && !q.includes("..");
    if (process.argv[1] === fileURLToPath4(import.meta.url)) {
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
  }
});

// packages/sf/src/errorlog.ts
init_src();
import fs6 from "node:fs";
import os2 from "node:os";
import path5 from "node:path";
import { fileURLToPath } from "node:url";
var MAX_BYTES = 200 * 1024;
function controlDir() {
  const dir = locateFactory({ bundleDir: path5.dirname(fileURLToPath(import.meta.url)) });
  return fs6.existsSync(path5.join(dir, "config.yml")) || process.env.FACTORY_CONTROL ? dir : os2.tmpdir();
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
    const dir = path5.join(controlDir(), ".dispatcher");
    fs6.mkdirSync(dir, { recursive: true });
    const file = path5.join(dir, `${name}.log`);
    try {
      if (fs6.statSync(file).size > MAX_BYTES) fs6.renameSync(file, `${file}.1`);
    } catch {
    }
    const body = String(err && err.stack ? err.stack : err ?? "").replace(/\s+$/, "").slice(0, 2e4);
    fs6.appendFileSync(file, `[${(/* @__PURE__ */ new Date()).toISOString()}] ${errorHeadline(err)}
${body}

`);
    return file;
  } catch {
    return "";
  }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path5.resolve(process.argv[1])) {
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
  const cn = (k) => c[k] ?? 0;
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
function key(k) {
  if (k !== "x" && k !== "q") confirm = "";
  switch (k) {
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
  process.stdin.on("data", (k) => {
    msg = "";
    try {
      key(k);
    } catch (e) {
      msg = errorHeadline(e);
      logError("watch", e);
    }
    safeDraw();
  });
}
safeDraw();
setInterval(safeDraw, every * 1e3);
