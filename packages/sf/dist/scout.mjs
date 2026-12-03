// packages/sf/src/agents/scout.ts
import fs7 from "node:fs";

// packages/sf/src/lib.ts
import fs5 from "node:fs";
import path4 from "node:path";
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
import fs from "node:fs";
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
function setFields(file, fields) {
  const text = fs.readFileSync(file, "utf8");
  const m = text.match(FM);
  if (!m) throw new Error(`no frontmatter in ${file}`);
  let block = m[1];
  for (const [k, v] of Object.entries(fields)) {
    if (v === null || v === void 0) continue;
    const re = new RegExp(`^${k}:.*$`, "m");
    block = re.test(block) ? block.replace(re, () => `${k}: ${fmtValue(v)}`) : `${block}
${k}: ${fmtValue(v)}`;
  }
  fs.writeFileSync(file, `---
${block}
---${text.slice(m[0].length)}`);
}
function ts(d = /* @__PURE__ */ new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function appendLog(file, msg) {
  const text = fs.readFileSync(file, "utf8");
  const line = `- ${ts()} ${msg}`;
  const idx = text.indexOf("\n## Log");
  if (idx === -1) {
    fs.writeFileSync(file, `${text.replace(/\s+$/, "")}

## Log

${line}
`);
    return;
  }
  const next = text.indexOf("\n## ", idx + 1);
  const end = next === -1 ? text.length : next;
  const section = text.slice(idx, end).replace(/\s+$/, "");
  fs.writeFileSync(file, `${text.slice(0, idx)}${section}
${line}
${text.slice(end)}`);
}

// packages/core/src/tasks/files.ts
import fs2 from "node:fs";
import path from "node:path";

// packages/core/src/tasks/types.ts
var PRIORITIES = ["low", "medium", "high", "critical"];

// packages/core/src/tasks/files.ts
var projectsDir = (ctx2) => path.join(ctx2.control, "projects");
var tasksDir = (ctx2) => path.join(ctx2.control, "tasks");
var mdFiles = (dir) => fs2.existsSync(dir) ? fs2.readdirSync(dir).filter((x) => x.endsWith(".md")).sort() : [];
function listProjects(ctx2) {
  const root = projectsDir(ctx2);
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
function readTask(full, project = null) {
  const text = fs2.readFileSync(full, "utf8");
  const file = path.basename(full);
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
    const dir = path.join(p.dir, "tasks");
    for (const f of mdFiles(dir)) tasks.push(readTask(path.join(dir, f), p));
  }
  const adhoc = tasksDir(ctx2);
  for (const f of mdFiles(adhoc)) tasks.push(readTask(path.join(adhoc, f), null));
  return tasks;
}

// packages/core/src/repos/resolve.ts
import fs3 from "node:fs";
import path2 from "node:path";
var GITHUB_URL = /^(?:https?:\/\/(?:www\.)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([^/\s]+)\/([^/\s]+?)(?:\.git)?\/*$/i;
function repoPathFor(ref, workspaceRoot) {
  const value = ref.trim();
  if (!value) return null;
  const gh = GITHUB_URL.exec(value);
  if (gh) {
    const name = gh[2];
    if (!name || name === "." || name === "..") return null;
    return { path: path2.join(workspaceRoot, ".repos", name), kind: "url", name, url: value };
  }
  if (value === ".") return { path: path2.resolve(workspaceRoot), kind: "path" };
  if (path2.isAbsolute(value)) return { path: path2.resolve(value), kind: "path" };
  if (/^[A-Za-z0-9._-]+\/*$/.test(value)) {
    const name = value.replace(/\/+$/, "");
    if (name === "." || name === "..") return null;
    return { path: path2.join(workspaceRoot, ".repos", name), kind: "name", name };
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
  const isGit = exists && fs3.existsSync(path2.join(mapped.path, ".git"));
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

// packages/sf/src/lib.ts
var LOC = locate({ bundleDir: path4.dirname(fileURLToPath(import.meta.url)) });
var ROOT = LOC.pluginRoot;
var WORKSPACE = LOC.workspaceRoot ?? path4.dirname(LOC.factory);
var CONTROL = LOC.factory;
var TASKS_DIR = path4.join(CONTROL, "tasks");
var PROJECTS_DIR = path4.join(CONTROL, "projects");
var CONFIG_FILE = path4.join(CONTROL, "config.yml");
var STATE = path4.join(CONTROL, ".dispatcher");
var BUILDERS = path4.join(STATE, "builders");
var LOGS = path4.join(STATE, "logs");
var LOCK = path4.join(STATE, "lock");
var BEAT = path4.join(STATE, "heartbeat");
var EVENTS = path4.join(STATE, "events.jsonl");
var ELIGIBLE = path4.join(STATE, "eligible.json");
var METRICS_MD = path4.join(STATE, "metrics.md");
function repoOf(t, workspace = WORKSPACE) {
  const ref = t.fm.repo;
  if (!ref) return void 0;
  const r = resolveRepo(String(ref), workspace);
  return r.path || String(ref);
}
function event(type, task, data = {}) {
  try {
    fs5.mkdirSync(STATE, { recursive: true });
    const t = Date.now();
    fs5.appendFileSync(EVENTS, JSON.stringify({ t, at: new Date(t).toISOString(), type, task, ...data }) + "\n");
  } catch {
  }
}
var ctx = { control: CONTROL };
var listTasks2 = () => listTasks(ctx);
function setFields2(file, fields) {
  if (fields.status && path4.basename(file) !== "project.md") {
    const before = (fs5.readFileSync(file, "utf8").match(/^status:\s*(.*)$/m) || [])[1];
    if (fields.status !== before)
      event("status", path4.basename(file, ".md"), { from: before ?? null, to: fields.status });
  }
  setFields(file, fields);
}
var appendLog2 = appendLog;
var isAlive = (pid) => {
  try {
    process.kill(pid, 0);
  } catch {
    return false;
  }
  try {
    const stat = fs5.readFileSync(`/proc/${pid}/stat`, "utf8");
    return stat[stat.lastIndexOf(")") + 2] !== "Z";
  } catch {
    return true;
  }
};
var recordFile = (kind, name) => path4.join(STATE, kind, `${name}.json`);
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
    return fs5.readdirSync(path4.join(STATE, kind)).filter((f) => f.endsWith(".json")).map((f) => f.replace(/\.json$/, ""));
  } catch {
    return [];
  }
};

// packages/sf/src/overlap.ts
var overlapMode = (t, cfg) => String(t.fm.overlap ?? t.project?.fm.overlap ?? cfg.scheduler.overlap) === "off" ? "off" : "serialize";

// packages/sf/src/agents/run.ts
import fs6 from "node:fs";
import path5 from "node:path";
import { spawn } from "node:child_process";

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
  fs6.mkdirSync(path5.join(STATE, kind), { recursive: true });
  fs6.mkdirSync(LOGS, { recursive: true });
  const logPath = path5.join(LOGS, logName);
  const outPath = logPath.replace(/\.log$/, ".out.json");
  const err = fs6.openSync(logPath, "a");
  const out = fs6.openSync(outPath, "w");
  const args = ["-p", "--output-format", "json", "--permission-mode", cfg.workers.permission_mode];
  for (const d of addDirs) args.push("--add-dir", d);
  if (Array.isArray(cfg.workers.allowed_tools) && cfg.workers.allowed_tools.length)
    args.push("--allowedTools", cfg.workers.allowed_tools.join(","));
  if (model) args.push("--model", String(model));
  if (effort) args.push("--effort", String(effort));
  const child = spawn(cfg.workers.claude_command, args, { cwd, detached: true, stdio: ["pipe", out, err] });
  child.on("error", (e) => {
    removeRecord(kind, name);
    onError(e);
  });
  child.on("exit", () => agentExits.emit("exit"));
  child.stdin?.on("error", () => {
  });
  child.stdin?.end(prompt);
  child.unref();
  fs6.writeFileSync(
    recordFile(kind, name),
    JSON.stringify({ pid: child.pid, started: Date.now(), log: logPath, out: outPath, cwd, ...meta })
  );
  return logPath;
}
function readUsage(outPath) {
  try {
    const d = JSON.parse(fs6.readFileSync(outPath, "utf8"));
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
    if (rec.out) ended = Math.min(ended, fs6.statSync(rec.out).mtimeMs);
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
    if (!fs6.statSync(outPath).size) return null;
    const dest = outPath.replace(/\.json$/, "") + `.${(/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-")}.failed.json`;
    fs6.copyFileSync(outPath, dest);
    return dest;
  } catch {
    return null;
  }
}
var LIMIT_FILE = path5.join(STATE, "limit");
var TRANSIENT_RE = /overloaded|\b(429|500|502|503|504|529)\b|timed? ?out|ECONN|ETIMEDOUT|EAI_AGAIN|socket hang up|network|temporar|try again|internal server error|unavailable/i;
var LIMIT_RE = /hit your .{0,40}limit|usage limit|rate limit|limit reached/i;
function classifyRun(outPath) {
  let o;
  try {
    const raw = fs6.readFileSync(outPath, "utf8");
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
    fs6.mkdirSync(STATE, { recursive: true });
    fs6.writeFileSync(LIMIT_FILE, JSON.stringify({ until, message: msg, at: Date.now() }));
  } catch {
  }
  return until;
}
var hhmm = (ms) => new Date(ms).toISOString().slice(11, 16) + " UTC";
var BREAKER_FILE = path5.join(STATE, "breaker.json");
var readBreaker = () => {
  try {
    return JSON.parse(fs6.readFileSync(BREAKER_FILE, "utf8"));
  } catch {
    return { failures: 0 };
  }
};
var writeBreaker = (b) => {
  try {
    fs6.mkdirSync(STATE, { recursive: true });
    fs6.writeFileSync(BREAKER_FILE, JSON.stringify(b));
  } catch {
  }
};
function breakerSuccess() {
  const b = readBreaker();
  if (b.failures || b.until) writeBreaker({ failures: 0 });
}

// packages/sf/src/agents/scout.ts
var KIND = "scouts";
var hasTouches = (t) => Array.isArray(t.fm.touches) ? t.fm.touches.length > 0 : !!t.fm.touches;
var needsScout = (t, cfg) => cfg.scheduler.scout && overlapMode(t, cfg) !== "off" && t.fm.status === "todo" && !!t.fm.repo && !t.fm.branch && !hasTouches(t) && t.fm.scouted !== true;
var liveScouts = () => listRecords(KIND).filter((n) => {
  const r = readRecord(KIND, n);
  return r && isAlive(r.pid);
}).length;
var scoutsReady = () => listRecords(KIND).some((n) => {
  const r = readRecord(KIND, n);
  return r && !isAlive(r.pid);
});
function scoutPrompt(task) {
  return [
    "You are a scout for the software factory task pool. Your only job is to predict which files a task will edit.",
    `Read the task file ${task.file}. The repository is your working directory (${String(repoOf(task))}).`,
    "Look at the repository (list files, read the relevant ones) and work out which files the implementation will most likely create or modify, including its tests and styles.",
    "",
    "Rules:",
    "- Read-only. Do not modify, create or delete any file, and do not run git commands that change anything.",
    "- Be quick: a few reads, not a full investigation.",
    "- Be generous, not minimal: include every file you think the task could touch. A directory ending in / or a glob such as src/**/*.tsx is fine when unsure.",
    "- Paths are relative to the repository root, no leading slash.",
    '- Your final message must be ONLY a JSON array of strings, e.g. ["src/app.tsx","public/","test/todos.test.ts"]. No prose, no code fence.',
    "- Do not use the asf plugin. Do not write memories."
  ].join("\n");
}
function startScout(task, cfg) {
  appendLog2(task.file, "dispatcher started a scout to guess which files this task touches");
  event("scout_started", task.name, {});
  spawnClaude({
    kind: KIND,
    name: task.name,
    cwd: String(repoOf(task)),
    cfg,
    model: cfg.scheduler.scout_model ?? cfg.reviewer.model ?? cfg.workers.model,
    effort: cfg.scheduler.scout_effort ?? "low",
    prompt: scoutPrompt(task),
    addDirs: [ROOT, CONTROL],
    logName: `${task.name}.scout.log`,
    onError: (e) => {
      setFields2(task.file, { scouted: true, updated: ts() });
      appendLog2(task.file, `scout failed to start: ${e.message}; scheduling without a footprint`);
    }
  });
}
function parseTouches(text) {
  const m = String(text ?? "").match(/\[[\s\S]*\]/);
  if (!m) return [];
  let arr;
  try {
    arr = JSON.parse(m[0]);
  } catch {
    return [];
  }
  if (!Array.isArray(arr)) return [];
  const clean = arr.filter((s) => typeof s === "string").map((s) => s.trim().replace(/^\.\//, "")).filter((s) => s && !s.startsWith("/") && !s.includes("..") && !/[,\]\[#"']/.test(s));
  return [...new Set(clean)].slice(0, 30);
}
function answerOf(outPath) {
  try {
    const d = JSON.parse(fs7.readFileSync(outPath, "utf8"));
    const o = Array.isArray(d) ? d[d.length - 1] : d;
    return o.result;
  } catch {
    return null;
  }
}
function collectScouts(cfg, say, act) {
  const byName = new Map(listTasks2().map((t) => [t.name, t]));
  for (const name of listRecords(KIND)) {
    const rec = readRecord(KIND, name);
    const t = byName.get(name);
    if (!rec || !t) {
      act(() => removeRecord(KIND, name));
      continue;
    }
    let timedOut = false;
    if (isAlive(rec.pid)) {
      if (Date.now() - rec.started <= cfg.scheduler.scout_minutes * 6e4) continue;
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
      say(`${name}: scout hit the usage limit; scouted again after the reset`);
      act(() => {
        const until = holdForLimit(limit);
        endRun(KIND, name, rec, { limit: true });
        appendLog2(t.file, `scout hit the usage limit (${limit}); new agents wait until ${hhmm(until)}`);
      });
      continue;
    }
    const touches = timedOut ? [] : parseTouches(answerOf(rec.out));
    act(() => endRun(KIND, name, rec, { timed_out: timedOut, files: touches.length }));
    if (touches.length) {
      say(`${name}: scout guessed ${touches.join(", ")}`);
      act(() => {
        setFields2(t.file, { touches, scouted: true, updated: ts() });
        appendLog2(t.file, `scout guessed touches: ${touches.join(", ")}`);
      });
    } else {
      say(`${name}: scout gave no usable answer${timedOut ? " (timed out)" : ""}; scheduling without a footprint`);
      act(() => {
        setFields2(t.file, { scouted: true, updated: ts() });
        appendLog2(
          t.file,
          `scout ${timedOut ? "timed out" : "gave no usable answer"} (log: ${rec.log}); scheduling without a footprint`
        );
      });
    }
  }
}
export {
  answerOf,
  collectScouts,
  liveScouts,
  needsScout,
  parseTouches,
  scoutsReady,
  startScout
};
