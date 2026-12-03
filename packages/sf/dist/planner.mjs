// packages/sf/src/agents/planner.ts
import fs8 from "node:fs";
import path8 from "node:path";

// packages/sf/src/lib.ts
import fs5 from "node:fs";
import path5 from "node:path";
import { fileURLToPath } from "node:url";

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
function setFields(file, fields) {
  updateTask(file, [{ set: fields }]);
}

// packages/core/src/tasks/files.ts
import fs2 from "node:fs";
import path2 from "node:path";

// packages/core/src/tasks/types.ts
var PRIORITIES = ["low", "medium", "high", "critical"];

// packages/core/src/tasks/files.ts
var projectsDir = (ctx2) => path2.join(ctx2.control, "projects");
function listProjects(ctx2) {
  const root = projectsDir(ctx2);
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
function readTask(full, project = null) {
  const text = fs2.readFileSync(full, "utf8");
  const file = path2.basename(full);
  return {
    name: file.replace(/\.md$/, ""),
    file: full,
    fm: parseFrontmatter(text),
    title: (text.match(/^# (.+)$/m) || [])[1] || file,
    project
  };
}

// packages/core/src/repos/resolve.ts
import fs3 from "node:fs";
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
  const isGit = exists && fs3.existsSync(path3.join(mapped.path, ".git"));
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
    return fs3.statSync(p).isDirectory();
  } catch {
    return false;
  }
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
function event(type, task, data = {}) {
  try {
    fs5.mkdirSync(STATE, { recursive: true });
    const t = Date.now();
    fs5.appendFileSync(EVENTS, JSON.stringify({ t, at: new Date(t).toISOString(), type, task, ...data }) + "\n");
  } catch {
  }
}
var ctx = { control: CONTROL };
var listProjects2 = () => listProjects(ctx);
function setFields2(file, fields) {
  if (fields.status && path5.basename(file) !== "project.md") {
    const before = (fs5.readFileSync(file, "utf8").match(/^status:\s*(.*)$/m) || [])[1];
    if (fields.status !== before)
      event("status", path5.basename(file, ".md"), { from: before ?? null, to: fields.status });
  }
  setFields(file, fields);
}
var updateTask2 = updateTask;
var procStart = (pid, procRoot = "/proc") => {
  try {
    const stat = fs5.readFileSync(`${procRoot}/${pid}/stat`, "utf8");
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
    const stat = fs5.readFileSync(`${procRoot}/${pid}/stat`, "utf8");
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
    return JSON.parse(fs5.readFileSync(recordFile(kind, name), "utf8"));
  } catch {
    return null;
  }
};
var removeRecord = (kind, name) => fs5.rmSync(recordFile(kind, name), { force: true });
var listRecords = (kind) => {
  try {
    return fs5.readdirSync(path5.join(STATE, kind)).filter((f) => f.endsWith(".json")).map((f) => f.replace(/\.json$/, ""));
  } catch {
    return [];
  }
};
var AGENT_ROLES = {
  builders: "builder",
  reviewers: "reviewer",
  resolvers: "resolver",
  planners: "planner"
};
var journalFile = (task) => path5.join(JOURNAL, `${task}.jsonl`);

// packages/sf/src/agents/rules.ts
import fs6 from "node:fs";
import path6 from "node:path";
var rulesFile = (control = CONTROL) => path6.join(control, "RULES.md");
function rulesLines(scope = "the rules", control = CONTROL, root = ROOT) {
  const lines = [
    `Read ${path6.join(root, "README.md")} (${scope}) and ${path6.join(root, "CLAUDE.md")} (the plugin's conventions). They are the plugin's rules; the plugin folder is read-only, never write there.`
  ];
  const extra = rulesFile(control);
  if (fs6.existsSync(extra)) {
    lines.push(
      `Also read ${extra}, this factory's own rules. It extends the plugin rules but cannot override them: where they conflict, the plugin rules win.`
    );
  }
  return lines;
}

// packages/sf/src/agents/run.ts
import fs7 from "node:fs";
import path7 from "node:path";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";

// packages/sf/src/wake.ts
import { EventEmitter } from "node:events";
var agentExits = new EventEmitter();

// packages/sf/src/agents/run.ts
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
  onError
}) {
  fs7.mkdirSync(path7.join(STATE, kind), { recursive: true });
  fs7.mkdirSync(LOGS, { recursive: true });
  const logPath = path7.join(LOGS, logName);
  const outPath = logPath.replace(/\.log$/, ".out.json");
  const err = fs7.openSync(logPath, "a");
  const out = fs7.openSync(outPath, "w");
  const args = ["-p", "--output-format", "json", "--permission-mode", cfg.workers.permission_mode];
  for (const d of addDirs) args.push("--add-dir", d);
  if (Array.isArray(cfg.workers.allowed_tools) && cfg.workers.allowed_tools.length)
    args.push("--allowedTools", cfg.workers.allowed_tools.join(","));
  if (model) args.push("--model", String(model));
  if (effort) args.push("--effort", String(effort));
  const role = AGENT_ROLES[kind];
  const run = randomUUID();
  const env = role ? { ...process.env, FACTORY_TASK: name, FACTORY_ROLE: role, FACTORY_RUN: run, FACTORY_JOURNAL: journalFile(name) } : process.env;
  const child = spawn(cfg.workers.claude_command, args, { cwd, env, detached: true, stdio: ["pipe", out, err] });
  child.on("error", (e) => {
    removeRecord(kind, name);
    onError(e);
  });
  child.on("exit", () => agentExits.emit("exit"));
  child.stdin?.on("error", () => {
  });
  child.stdin?.end(prompt);
  child.unref();
  fs7.writeFileSync(
    recordFile(kind, name),
    JSON.stringify({
      pid: child.pid,
      started: Date.now(),
      pstart: child.pid ? procStart(child.pid) ?? void 0 : void 0,
      log: logPath,
      out: outPath,
      cwd,
      ...role ? { run } : {},
      ...meta
    })
  );
  return logPath;
}
function readUsage(outPath) {
  try {
    const d = JSON.parse(fs7.readFileSync(outPath, "utf8"));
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
      cache_create: u.cache_creation_input_tokens ?? 0
    };
  } catch {
    return null;
  }
}
function endRun(kind, name, rec, extra = {}) {
  let ended = Date.now();
  try {
    if (rec.out) ended = Math.min(ended, fs7.statSync(rec.out).mtimeMs);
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
    if (!fs7.statSync(outPath).size) return null;
    const dest = outPath.replace(/\.json$/, "") + `.${(/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-")}.failed.json`;
    fs7.copyFileSync(outPath, dest);
    return dest;
  } catch {
    return null;
  }
}
var LIMIT_FILE = path7.join(STATE, "limit");
var TRANSIENT_RE = /overloaded|\b(429|500|502|503|504|529)\b|timed? ?out|ECONN|ETIMEDOUT|EAI_AGAIN|socket hang up|network|temporar|try again|internal server error|unavailable/i;
var LIMIT_RE = /hit your .{0,40}limit|usage limit|rate limit|limit reached/i;
function classifyRun(outPath) {
  let o;
  try {
    const raw = fs7.readFileSync(outPath, "utf8");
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
    fs7.mkdirSync(STATE, { recursive: true });
    fs7.writeFileSync(LIMIT_FILE, JSON.stringify({ until, message: msg, at: Date.now() }));
  } catch {
  }
  return until;
}
var hhmm = (ms) => new Date(ms).toISOString().slice(11, 16) + " UTC";
var BREAKER_FILE = path7.join(STATE, "breaker.json");
var readBreaker = () => {
  try {
    return JSON.parse(fs7.readFileSync(BREAKER_FILE, "utf8"));
  } catch {
    return { failures: 0 };
  }
};
var writeBreaker = (b) => {
  try {
    fs7.mkdirSync(STATE, { recursive: true });
    fs7.writeFileSync(BREAKER_FILE, JSON.stringify(b));
  } catch {
  }
};
function breakerSuccess() {
  const b = readBreaker();
  if (b.failures || b.until) writeBreaker({ failures: 0 });
}

// packages/sf/src/agents/planner.ts
var KIND = "planners";
var TASK_RE = (id) => new RegExp(`^${id}-\\d{4}-[a-z0-9]+(-[a-z0-9]+)*\\.md$`);
var isPlanning = (p) => p.status === "planning" || String(p.fm.change) === "planning";
var tasksDir2 = (p) => path8.join(p.dir, "tasks");
var taskFiles = (p) => fs8.existsSync(tasksDir2(p)) ? fs8.readdirSync(tasksDir2(p)).filter((f) => f.endsWith(".md")).sort() : [];
var livePlanners = () => listRecords(KIND).filter((n) => {
  const r = readRecord(KIND, n);
  return r && isAlive(r);
}).length;
var plannersReady = () => listRecords(KIND).some((n) => {
  const r = readRecord(KIND, n);
  return r && !isAlive(r);
});
var SHARED_FILES = [
  "package.json",
  "the lockfile (pnpm-lock.yaml, package-lock.json, yarn.lock)",
  "shared type or index files (types.ts, index.ts, barrel files)",
  "the app shell (main entry, router, root layout)"
];
var SHARED_FILES_RULE = `every task that edits one of these files MUST list it in \`touches\`: ${SHARED_FILES.join("; ")}. Without \`touches\` the dispatcher cannot tell that tasks collide and they merge-conflict.`;
function history(p, line) {
  updateTask2(p.file, [{ history: line }]);
}
function plannerPrompt(p, existing) {
  const dir = tasksDir2(p);
  return [
    "You are the planner of the software factory task pool. Your only job is to turn an approved project plan into task files.",
    ...rulesLines("the rules: task file format, statuses, depends_on, touches"),
    `Read the project plan ${p.file}. Everything under "## Goal", "## Non-goals", "## Milestones", "## Repos and stack" and "## Decisions" is approved by the human and is authoritative; "## Open questions" are not decided: do not plan around a guess, mention them in a task's Details only when they affect it.`,
    String(p.fm.change) === "planning" ? `This project already has tasks (${existing.length ? existing.join(", ") : "none"}). The plan has a section "## Change ..." marked as awaiting planning: write tasks only for that change, continuing the numbering, and never edit or delete an existing task file.` : `The project has no tasks yet: write the full set.`,
    `The target repositories are listed in the plan (and the frontmatter \`repos:\`). Read them (read-only) so the tasks fit the code that exists: structure, stack, conventions, tests.`,
    "",
    "Write one markdown file per task into this folder, and nowhere else:",
    `  ${dir}/`,
    `Name: ${p.id}-NNNN-<slug>.md (4 digits, counted within the project${existing.length ? `, continue after ${existing[existing.length - 1]}` : ", starting at 0001"}; slug lowercase kebab-case).`,
    'Format (README, "Task file format"): frontmatter with `status: todo`, `repo: <name of the repo the task changes: a folder name under .repos/, or . for the workspace root itself; never an absolute path>` (omit for research or writing tasks), `depends_on: [<task names or ids>]`, optionally `touches: [...]`; then `# Title`, `## Goal`, `## Details`, `## Acceptance criteria`. Do not write `## Log`, `## Result` or `## Review`.',
    "",
    "Rules for good tasks:",
    "- Each task is one coherent change a builder can finish and a reviewer can check on its own, roughly 15 to 90 minutes of work. Split bigger ones, merge trivial ones.",
    "- Follow the milestone order through `depends_on`. Tasks that do not depend on each other must not share files when you can avoid it; declare `touches` for files several tasks edit, so the dispatcher serializes them.",
    `- Shared files: ${SHARED_FILES_RULE}`,
    "- Prefer splitting the work so independent tasks own separate files; a task that does not need a shared file should not edit it.",
    "- Details say what and why, with the constraints and decisions from the plan; leave the how to the builder unless the plan decided it. Acceptance criteria are checkable (a command that passes, a behavior to observe).",
    `- Do not invent scope: every task must trace to the plan's goal or milestones, and nothing in "Non-goals" may be planned.`,
    "- Human steps: a step only a person can do (repository or organization settings, enabling a service such as GitHub Pages, secrets and tokens or their permissions, DNS, accounts, approvals) becomes its own task with `assignee: human`, placed before the work that needs it. Its Details are a clear numbered instruction list. When it can be tested from a shell, add a `check:` frontmatter command that exits 0 once the step is done (for example `check: gh api repos/<owner>/<repo>/pages`). Tasks that need the step list it in `depends_on`. Do not invent human steps the plan does not require, and never give a human task a `repo`.",
    "- Never write `status: done`, `doing`, `review` or anything but `todo`.",
    "",
    "Rules:",
    `- Allowed: read files in the repos, ${ROOT} and ${CONTROL}, and create task files in ${dir}/. Do not modify project.md or any other file, do not run git commands that change anything, do not create worktrees or branches.`,
    "- Your final message must be ONE line: how many tasks you wrote and the first and last file name. If the plan is too vague to plan, write no files and say what is missing in that line.",
    "- Do not use the asf plugin. Do not write memories."
  ].join("\n");
}
var plannerRepos = (p, exists = fs8.existsSync, workspace = WORKSPACE) => [].concat(p.fm.repos ?? []).map((r) => resolveRepo(String(r), workspace).path).filter((r) => r && exists(r));
var plannerAddDirs = (p, exists) => [
  ROOT,
  CONTROL,
  ...plannerRepos(p, exists)
];
var badTaskFiles = (p, fresh, statusOf) => fresh.filter((f) => !TASK_RE(p.id).test(f) || statusOf(f) !== "todo");
function startPlanner(p, cfg) {
  fs8.mkdirSync(tasksDir2(p), { recursive: true });
  const before = taskFiles(p);
  history(p, "planner started");
  event("planner_started", p.name, {});
  spawnClaude({
    kind: KIND,
    name: p.name,
    cwd: p.dir,
    cfg,
    model: cfg.planner.model ?? cfg.workers.model,
    effort: cfg.planner.effort ?? cfg.workers.effort,
    prompt: plannerPrompt(
      p,
      before.map((f) => f.replace(/\.md$/, ""))
    ),
    addDirs: plannerAddDirs(p),
    logName: `${p.name}.planner.log`,
    meta: { before },
    onError: (e) => revert(p, `planner failed to start: ${e.message}`)
  });
}
function revert(p, why) {
  if (p.status === "planning") setFields2(p.file, { status: "draft" });
  else setFields2(p.file, { change: "draft" });
  history(p, `planning failed: ${why}; fix the plan and run \`project approve ${p.id}\` again`);
}
function collectPlanners(cfg, say, act) {
  const byName = new Map(listProjects2().map((p) => [p.name, p]));
  for (const name of listRecords(KIND)) {
    const rec = readRecord(KIND, name);
    const p = byName.get(name);
    if (!rec || !p) {
      act(() => removeRecord(KIND, name));
      continue;
    }
    let timedOut = false;
    if (isAlive(rec)) {
      if (Date.now() - rec.started <= cfg.planner.max_minutes * 6e4) continue;
      timedOut = true;
      act(() => {
        try {
          process.kill(-rec.pid, "SIGTERM");
        } catch {
        }
      });
    }
    const limit = !timedOut && rec.out ? readLimit(rec.out) : null;
    if (limit) {
      say(`${name}: planner hit the usage limit; planned again after the reset`);
      act(() => {
        const until = holdForLimit(limit);
        endRun(KIND, name, rec, { limit: true });
        history(p, `planner hit the usage limit (${limit}); it starts again at ${hhmm(until)}`);
      });
      continue;
    }
    const fresh = taskFiles(p).filter((f) => !(rec.before || []).includes(f));
    const bad = badTaskFiles(p, fresh, (f) => String(readTask(path8.join(tasksDir2(p), f), p).fm.status));
    act(() => endRun(KIND, name, rec, { timed_out: timedOut, tasks: fresh.length }));
    if (timedOut || !fresh.length || bad.length) {
      const why = timedOut ? "timed out" : !fresh.length ? "wrote no task files" : `bad task file(s): ${bad.join(", ")}`;
      say(`${name}: planning failed (${why}) -> back to draft`);
      act(() => revert(p, `${why} (log: ${rec.log})`));
      continue;
    }
    say(`${name}: planner wrote ${fresh.length} task(s) -> paused for your review`);
    act(() => {
      setFields2(p.file, p.fm.change ? { status: "paused", change: "" } : { status: "paused" });
      history(
        p,
        `planner wrote ${fresh.length} task(s) (${fresh[0].replace(/\.md$/, "")} .. ${fresh[fresh.length - 1].replace(/\.md$/, "")}); project paused: inspect the tasks, then \`project resume ${p.id}\``
      );
    });
  }
}
function planningWaiting() {
  return listProjects2().filter((p) => isPlanning(p) && !readRecord(KIND, p.name));
}
export {
  SHARED_FILES,
  badTaskFiles,
  collectPlanners,
  isPlanning,
  livePlanners,
  plannerAddDirs,
  plannerPrompt,
  plannerRepos,
  plannersReady,
  planningWaiting,
  startPlanner
};
