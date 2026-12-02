#!/usr/bin/env node

// packages/sf/src/view.mjs
import fs5 from "node:fs";
import path4 from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath as fileURLToPath2 } from "node:url";

// packages/sf/src/lib.mjs
import fs3 from "node:fs";
import path2 from "node:path";
import { fileURLToPath } from "node:url";

// packages/core/src/config/defaults.ts
var EFFORTS = ["low", "medium", "high", "xhigh", "max"];
var DEFAULTS = {
  dispatcher: { poll_interval_minutes: 1, max_parallel_workers: 3, stale_doing_hours: 2, paused: false },
  git: { branch_prefix: "task/", worktree_dir: "../.worktrees", open_pr: true, draft_pr: false, base_branch: null },
  recovery: { enabled: true, max_retries: 3, backoff_minutes: 10, breaker_failures: 3, breaker_minutes: 30 },
  merge: {
    mode: "auto",
    rereview: "overlap",
    max_attempts: 3,
    max_conflict_rounds: 5,
    pr_label: "approved",
    pr_method: "squash"
  },
  planner: { model: null, effort: null, max_minutes: 20 },
  resolver: { model: null, effort: null, max_minutes: 20 },
  scheduler: {
    overlap: "serialize",
    scout: true,
    max_parallel_scouts: 2,
    scout_minutes: 5,
    scout_model: null,
    scout_effort: null
  },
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
var depRefs = (t) => {
  const d = t.fm.depends_on;
  return (Array.isArray(d) ? d : d ? [d] : []).map(String);
};
var resolveDep = (tasks, ref) => tasks.find((x) => x.name === ref) ?? tasks.find((x) => x.name.startsWith(`${ref}-`)) ?? null;

// packages/sf/src/lib.mjs
var ROOT = path2.resolve(path2.dirname(fileURLToPath(import.meta.url)), "..");
var CONTROL = process.env.FACTORY_CONTROL ? path2.resolve(process.env.FACTORY_CONTROL) : fs3.existsSync(path2.join(process.cwd(), "config.yml")) && fs3.existsSync(path2.join(process.cwd(), "projects")) ? process.cwd() : fs3.existsSync(path2.join(ROOT, "..", "factory-control")) ? path2.resolve(ROOT, "..", "factory-control") : fs3.existsSync(path2.join(ROOT, "..", "..", "examples", "factory")) ? path2.resolve(ROOT, "..", "..", "examples", "factory") : ROOT;
var TASKS_DIR = path2.join(CONTROL, "tasks");
var PROJECTS_DIR = path2.join(CONTROL, "projects");
var CONFIG_FILE = path2.join(CONTROL, "config.yml");
var STATE = path2.join(CONTROL, ".dispatcher");
var BUILDERS = path2.join(STATE, "builders");
var LOGS = path2.join(STATE, "logs");
var LOCK = path2.join(STATE, "lock");
var BEAT = path2.join(STATE, "heartbeat");
var EVENTS = path2.join(STATE, "events.jsonl");
var ELIGIBLE = path2.join(STATE, "eligible.json");
var METRICS_MD = path2.join(STATE, "metrics.md");
var loadConfig2 = () => loadConfig(CONFIG_FILE);
var ctx = { control: CONTROL };
var listProjects2 = () => listProjects(ctx);
var listTasks2 = () => listTasks(ctx);
var isAlive = (pid) => {
  try {
    process.kill(pid, 0);
  } catch {
    return false;
  }
  try {
    const stat = fs3.readFileSync(`/proc/${pid}/stat`, "utf8");
    return stat[stat.lastIndexOf(")") + 2] !== "Z";
  } catch {
    return true;
  }
};
var recordFile = (kind, name) => path2.join(STATE, kind, `${name}.json`);
var readRecord = (kind, name) => {
  try {
    return JSON.parse(fs3.readFileSync(recordFile(kind, name), "utf8"));
  } catch {
    return null;
  }
};

// packages/sf/src/agents/run.mjs
import fs4 from "node:fs";
import path3 from "node:path";
var LIMIT_FILE = path3.join(STATE, "limit");
function limitHold() {
  try {
    const h = JSON.parse(fs4.readFileSync(LIMIT_FILE, "utf8"));
    if (Date.now() < h.until) return h;
    fs4.rmSync(LIMIT_FILE, { force: true });
  } catch {
  }
  return null;
}
var hhmm = (ms) => new Date(ms).toISOString().slice(11, 16) + " UTC";
var BREAKER_FILE = path3.join(STATE, "breaker.json");
var readBreaker = () => {
  try {
    return JSON.parse(fs4.readFileSync(BREAKER_FILE, "utf8"));
  } catch {
    return { failures: 0 };
  }
};
var writeBreaker = (b) => {
  try {
    fs4.mkdirSync(STATE, { recursive: true });
    fs4.writeFileSync(BREAKER_FILE, JSON.stringify(b));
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

// packages/sf/src/view.mjs
var STOP = path4.join(STATE, "stop");
var LOG = path4.join(STATE, "dispatcher.log");
var clean = (s) => String(s ?? "").replace(/[\x00-\x1f\x7f]/g, "");
var short = (n) => (/^\d+/.exec(n) || [n])[0];
var age = (s) => s < 60 ? `${Math.floor(s)}s` : s < 3600 ? `${Math.floor(s / 60)}m` : `${Math.floor(s / 3600)}h${String(Math.floor(s % 3600 / 60)).padStart(2, "0")}m`;
var kf = (n) => n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : `${n}`;
var fit = (t, w) => t.length > w ? `${t.slice(0, Math.max(1, w - 1))}\u2026` : t;
var readText = (f) => {
  try {
    return fs5.readFileSync(f, "utf8");
  } catch {
    return "";
  }
};
function metricsByTask() {
  const by = /* @__PURE__ */ new Map();
  const total = { work: 0, turns: 0, in: 0, out: 0 };
  for (const l of readText(path4.join(STATE, "metrics.tsv")).split("\n")) {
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
  return r && r.started && isAlive(r.pid) ? age(Math.floor((now - r.started) / 1e3)) : "";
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
  const tasks = listTasks2();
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
  const RANK = { doing: 1, review: 2, blocked: 3, todo: 4, done: 6, cancelled: 7 };
  const rows = tasks.map((t) => {
    const st = String(t.fm.status ?? "");
    const unmet = depRefs(t).filter((d) => resolveDep(tasks, d)?.fm.status !== "done").map(short).join(",");
    let mtime = 0;
    try {
      mtime = fs5.statSync(t.file).mtimeMs;
    } catch {
    }
    const m = by.get(t.name);
    const last = logOf(t);
    let info = describe(t, now, mtime, cfg);
    if (st === "blocked") info = `! ${last}`;
    else if (st === "cancelled") info = "cancelled";
    else if (st === "todo" && t.project && t.project.status === "paused") info = "project paused";
    else if (st === "todo") info = unmet ? `waits ${unmet}` : t.fm.rework_round ? `rework ${t.fm.rework_round} queued` : "ready";
    else if (st === "done") info = m && m.work > 0 ? `took ${age(m.work / 1e3)}` : "";
    else if (info == null) info = st;
    return {
      name: clean(t.name),
      project: t.project ? clean(t.project.id) : "",
      status: st,
      rank: st === "todo" && unmet ? 5 : RANK[st] ?? 9,
      verdict: clean(t.fm.review_verdict ?? ""),
      merge: clean(mergeMode(t, cfg)),
      unmet,
      last,
      info: clean(info),
      stats: m && m.turns > 0 ? `${m.turns}t ${kf(m.in)}/${kf(m.out)}` : "",
      workSeconds: m ? m.work / 1e3 : 0
    };
  }).sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));
  const logTail = readText(LOG).split("\n").filter((l) => l.trim()).slice(-7).map(clean);
  const attention = [];
  const notes = [];
  for (const r of rows) {
    if (r.status === "blocked") attention.push(`${r.name} blocked: ${r.last}`);
    if (r.status !== "review") continue;
    if (r.verdict === "approved" && r.merge !== "auto") attention.push(`${r.name} approved, held for you: merge it by hand`);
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
  const active = rows.filter((r) => r.status === "doing" || r.status === "review" || r.status === "todo" && !r.unmet).length;
  const hold = activeHold(cfg);
  if (hold) attention.push(`${hold.why}: no new agents until ${hhmm(hold.until)}`);
  if (paused) attention.push("dispatcher is paused (dispatcher.paused in config.yml)");
  else if (!running && active > 0) attention.push("dispatcher is not running, work is waiting");
  const n = (s) => rows.filter((r) => r.status === s).length;
  const tally = (rs) => {
    const c = (s) => rs.filter((r) => r.status === s).length;
    return { total: rs.length - c("cancelled"), doing: c("doing"), review: c("review"), blocked: c("blocked"), todo: c("todo"), done: c("done"), cancelled: c("cancelled") };
  };
  const projects = listProjects2().map((p) => ({ id: clean(p.id), name: clean(p.name), status: clean(p.status), priority: p.priority, planning: planningFor(p.name, now), counts: tally(rows.filter((r) => r.project === p.id)) })).sort((a, b) => PRIORITIES.indexOf(b.priority) - PRIORITIES.indexOf(a.priority) || a.name.localeCompare(b.name));
  const adhoc = rows.filter((r) => !r.project);
  if (adhoc.length) projects.push({ id: "", name: "ad hoc", status: "active", priority: "", planning: "", counts: tally(adhoc) });
  const reviewing = rows.filter((r) => r.status === "review" && r.verdict === "pending").length;
  return {
    at: now,
    running,
    paused,
    heartbeatAge,
    maxAgents: String(cfg.dispatcher.max_parallel_workers ?? "?"),
    builders: n("doing"),
    reviewers: reviewing,
    counts: { total: rows.length - n("cancelled"), cancelled: n("cancelled"), doing: n("doing"), review: n("review"), blocked: n("blocked"), todo: n("todo"), done: n("done") },
    doneSeconds: rows.filter((r) => r.status === "done").reduce((a, r) => a + r.workSeconds, 0),
    projects,
    rows,
    attention,
    notes,
    logTail,
    totals: total.turns > 0 ? `total ${total.turns}t \xB7 ${kf(total.in)} in / ${kf(total.out)} out \xB7 ${Math.floor(total.work / 6e4)}m work` : ""
  };
}
function setPaused(paused) {
  const file = CONFIG_FILE;
  const src = readText(file);
  const out = src.replace(/^(\s+paused:\s*)(true|false)/m, `$1${paused}`);
  if (out === src && !new RegExp(`paused:\\s*${paused}`).test(src)) return `could not find dispatcher.paused in ${CONFIG_FILE}`;
  fs5.writeFileSync(file, out);
  return paused ? "paused: running agents finish, no new ones start" : "resumed: new agents start on the next cycle";
}
function requestStop() {
  const v = buildView();
  if (!v.running) return "dispatcher is not running";
  fs5.mkdirSync(STATE, { recursive: true });
  fs5.writeFileSync(STOP, String(Date.now()));
  return "stop requested (within 15 s); running agents keep going";
}
function startDispatcher() {
  const v = buildView();
  let lockAge = Infinity;
  try {
    lockAge = Date.now() - fs5.statSync(path4.join(STATE, "lock")).mtimeMs;
  } catch {
  }
  if (v.running || lockAge < 3e4) return "dispatcher is already running (or just started)";
  fs5.mkdirSync(STATE, { recursive: true });
  const out = fs5.openSync(LOG, "a");
  const child = spawn(process.execPath, [path4.join(path4.dirname(fileURLToPath2(import.meta.url)), "dispatch.mjs"), "run"], { cwd: ROOT, detached: true, stdio: ["ignore", out, out] });
  child.unref();
  return `dispatcher started (pid ${child.pid}); it lives in this container, so stopping the container stops it`;
}
if (process.argv[1] === fileURLToPath2(import.meta.url)) {
  const cmd = process.argv[2] || "json";
  const act = { pause: () => setPaused(true), resume: () => setPaused(false), stop: requestStop, start: startDispatcher };
  if (cmd === "json") console.log(JSON.stringify(buildView()));
  else if (act[cmd]) console.log(JSON.stringify({ message: act[cmd]() }));
  else {
    console.error("usage: view.mjs [json|pause|resume|start|stop]");
    process.exit(2);
  }
}

// packages/sf/src/watch.mjs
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
var COLOR = { doing: CYA, review: YEL, blocked: RED, done: GRN, todo: GRY };
var icon = (s) => ascii ? { doing: "*", review: "~", blocked: "x", done: "+" }[s] ?? "." : { doing: "\u25CF", review: "\u25D0", blocked: "\u2717", done: "\u2713" }[s] ?? "\u25CB";
var barChar = (s) => ascii ? { done: "#", review: "=", doing: ">", blocked: "x" }[s] ?? "." : noColor ? { done: "\u2588", review: "\u2593", doing: "\u2592", blocked: "\u259E" }[s] ?? "\u2591" : s === "todo" ? "\u2591" : "\u2588";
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
  const v = buildView();
  if (line) {
    console.log(oneLine(v));
    return;
  }
  const cols = process.stdout.columns || 44;
  const lines = process.stdout.rows || 24;
  const c = v.counts;
  const out = [];
  const dotc = v.paused ? YEL : v.running ? GRN : RED;
  out.push(`${B("factory")} ${dotc(ascii ? "*" : "\u25CF")} ${v.paused ? "paused" : v.running ? "running" : "stopped"}${v.heartbeatAge >= 0 ? ` ${D(`hb ${v.heartbeatAge}s`)}` : ""}  ${D(`builders ${v.builders} reviewers ${v.reviewers} \xB7 max agents ${v.maxAgents}`)}`);
  if (msg) out.push(YEL(fit(msg, cols)));
  const bw = Math.max(10, cols - 11);
  const cell = (n) => n > 0 ? Math.max(1, Math.floor(n * bw / c.total)) : 0;
  const seg = { done: cell(c.done), review: cell(c.review), doing: cell(c.doing), blocked: cell(c.blocked) };
  seg.todo = Math.max(0, bw - seg.done - seg.review - seg.doing - seg.blocked);
  out.push(["done", "review", "doing", "blocked", "todo"].map((s) => COLOR[s](barChar(s).repeat(seg[s]))).join("") + ` ${c.done}/${c.total}`);
  out.push(D(fit(["doing", "review", "blocked", "todo"].filter((s) => c[s] > 0).map((s) => `${c[s]} ${s}`).join(" \xB7 "), cols)));
  out.push("");
  if (v.attention.length) {
    out.push(`${B(YEL("NEEDS YOU"))} ${D(`(${v.attention.length})`)}`);
    for (const a of v.attention.slice(0, 3)) out.push(`${YEL("!")} ${fit(a, cols - 2)}`);
    if (v.attention.length > 3) out.push(D(`  +${v.attention.length - 3} more`));
  } else out.push(D(`${ascii ? "+" : "\u2713"} nothing needs you`));
  for (const n of v.notes) out.push(D(fit(`~ ${n}`, cols)));
  out.push("");
  const longest = Math.max(0, ...v.rows.map((r) => r.name.length));
  const namew = Math.max(12, Math.min(longest, Math.floor(cols * 2 / 5) - 3));
  const infow = cols - 10 - namew - 1;
  const tailLines = lines >= 36 ? 7 : lines >= 28 ? 4 : 0;
  const footLines = lines >= 24 ? 2 : 0;
  if (lines >= 20) out.push(D(fit(`  ${"STAGE".padEnd(7)} ${"TASK".padEnd(namew)}${infow >= 8 ? " STATE" : ""}`, cols)));
  const room = Math.max(3, lines - 1 - out.length - (footLines ? footLines + 1 : 0) - (tailLines ? tailLines + 1 : 0) - 1);
  const visible = v.rows.filter((r) => showDone || r.status !== "done");
  for (const r of visible.slice(0, room)) {
    const info = infow >= 32 && r.stats && r.status !== "blocked" && r.status !== "todo" ? `${r.info}${r.info ? " \xB7 " : ""}${r.stats}` : r.info;
    const nm = fit(r.name, namew);
    let l = `${(COLOR[r.status] ?? GRY)(`${icon(r.status)} ${r.status.padEnd(7)}`)} ${nm}`;
    if (infow >= 8 && info) l += `${" ".repeat(Math.max(0, namew - nm.length))} ${(r.status === "blocked" ? RED : D)(fit(info, infow))}`;
    out.push(l);
  }
  if (visible.length > room) out.push(D(`  +${visible.length - room} more`));
  if (!showDone && c.done > 0) out.push(`${GRN(icon("done"))} ${D(fit(`done ${c.done} \xB7 took ${age(v.doneSeconds)} \xB7 d to show`, cols - 2))}`);
  if (footLines) {
    out.push("");
    if (v.totals) out.push(D(fit(v.totals, cols)));
    out.push(D(fit("t = turns, tokens in/out, finished runs only", cols)));
    out.push(D(fit("keys: p pause/resume \xB7 s start \xB7 x stop \xB7 d done \xB7 q quit", cols)));
  }
  if (tailLines && v.logTail.length) {
    out.push("");
    for (const l of v.logTail.slice(-tailLines)) out.push(D(fit(l.replace(/^\[\d{4}-/, "["), cols)));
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
      msg = setPaused(!buildView().paused);
      break;
    case "s":
      msg = startDispatcher();
      break;
    case "x":
      if (!buildView().running) msg = "dispatcher is not running";
      else if (confirm === "x") {
        msg = requestStop();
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
if (line) {
  draw();
  process.exit(0);
}
var restore = () => process.stdout.write("\x1B[?25h\x1B[?1049l");
process.on("exit", restore);
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => process.exit(0));
process.stdout.write("\x1B[?1049h\x1B[?25l");
process.stdout.on("resize", draw);
if (process.stdin.isTTY) {
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (k) => {
    msg = "";
    key(k);
    draw();
  });
}
draw();
setInterval(draw, every * 1e3);
