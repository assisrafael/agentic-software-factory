// packages/sf/src/agents/planner.mjs
import fs3 from "node:fs";
import path3 from "node:path";

// packages/sf/src/lib.ts
import fs from "node:fs";
import path from "node:path";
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

// packages/sf/src/lib.ts
var ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
var CONTROL = process.env.FACTORY_CONTROL ? path.resolve(process.env.FACTORY_CONTROL) : fs.existsSync(path.join(process.cwd(), "config.yml")) && fs.existsSync(path.join(process.cwd(), "projects")) ? process.cwd() : fs.existsSync(path.join(ROOT, "..", "factory-control")) ? path.resolve(ROOT, "..", "factory-control") : fs.existsSync(path.join(ROOT, "..", "..", "examples", "factory")) ? path.resolve(ROOT, "..", "..", "examples", "factory") : ROOT;
var TASKS_DIR = path.join(CONTROL, "tasks");
var PROJECTS_DIR = path.join(CONTROL, "projects");
var CONFIG_FILE = path.join(CONTROL, "config.yml");
var STATE = path.join(CONTROL, ".dispatcher");
var BUILDERS = path.join(STATE, "builders");
var LOGS = path.join(STATE, "logs");
var LOCK = path.join(STATE, "lock");
var BEAT = path.join(STATE, "heartbeat");
var EVENTS = path.join(STATE, "events.jsonl");
var ELIGIBLE = path.join(STATE, "eligible.json");
var METRICS_MD = path.join(STATE, "metrics.md");
function event(type, task, data = {}) {
  try {
    fs.mkdirSync(STATE, { recursive: true });
    const t = Date.now();
    fs.appendFileSync(EVENTS, JSON.stringify({ t, at: new Date(t).toISOString(), type, task, ...data }) + "\n");
  } catch {
  }
}
var ts = () => {
  const d = /* @__PURE__ */ new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};
var PRIORITIES = ["low", "medium", "high", "critical"];
function parseFrontmatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---/);
  const fm = {};
  if (m) {
    for (const l of m[1].split("\n")) {
      const kv = stripComment(l).match(/^([A-Za-z0-9_]+):\s*(.*)$/);
      if (kv) fm[kv[1]] = parseScalar(kv[2]);
    }
  }
  return fm;
}
function listProjects() {
  if (!fs.existsSync(PROJECTS_DIR)) return [];
  const out = [];
  for (const d of fs.readdirSync(PROJECTS_DIR).sort()) {
    const dir = path.join(PROJECTS_DIR, d);
    const file = path.join(dir, "project.md");
    if (!fs.existsSync(file)) continue;
    const text = fs.readFileSync(file, "utf8");
    const fm = parseFrontmatter(text);
    out.push({
      name: d,
      dir,
      file,
      fm,
      id: String(fm.id ?? ""),
      status: String(fm.status ?? "active"),
      priority: PRIORITIES.includes(String(fm.priority)) ? String(fm.priority) : "medium",
      title: (text.match(/^# (.+)$/m) || [])[1] || d
    });
  }
  return out;
}
function readTask(full, project = null) {
  const text = fs.readFileSync(full, "utf8");
  const file = path.basename(full);
  const title = (text.match(/^# (.+)$/m) || [])[1] || file;
  return { name: file.replace(/\.md$/, ""), file: full, fm: parseFrontmatter(text), title, project };
}
var fmtValue = (v) => Array.isArray(v) ? `[${v.join(", ")}]` : String(v);
function setFields(file, fields) {
  let text = fs.readFileSync(file, "utf8");
  const m = text.match(/^---\n([\s\S]*?)\n---/);
  if (!m) throw new Error(`no frontmatter in ${file}`);
  let block = m[1];
  const before = (block.match(/^status:\s*(.*)$/m) || [])[1];
  if (fields.status && fields.status !== before && path.basename(file) !== "project.md") event("status", path.basename(file, ".md"), { from: before ?? null, to: fields.status });
  for (const [k, v] of Object.entries(fields)) {
    if (v === null || v === void 0) continue;
    const re = new RegExp(`^${k}:.*$`, "m");
    block = re.test(block) ? block.replace(re, () => `${k}: ${fmtValue(v)}`) : `${block}
${k}: ${fmtValue(v)}`;
  }
  text = `---
${block}
---` + text.slice(m[0].length);
  fs.writeFileSync(file, text);
}
var isAlive = (pid) => {
  try {
    process.kill(pid, 0);
  } catch {
    return false;
  }
  try {
    const stat = fs.readFileSync(`/proc/${pid}/stat`, "utf8");
    return stat[stat.lastIndexOf(")") + 2] !== "Z";
  } catch {
    return true;
  }
};
var recordFile = (kind, name) => path.join(STATE, kind, `${name}.json`);
var readRecord = (kind, name) => {
  try {
    return JSON.parse(fs.readFileSync(recordFile(kind, name), "utf8"));
  } catch {
    return null;
  }
};
var removeRecord = (kind, name) => fs.rmSync(recordFile(kind, name), { force: true });
var listRecords = (kind) => {
  try {
    return fs.readdirSync(path.join(STATE, kind)).filter((f) => f.endsWith(".json")).map((f) => f.replace(/\.json$/, ""));
  } catch {
    return [];
  }
};

// packages/sf/src/agents/run.mjs
import fs2 from "node:fs";
import path2 from "node:path";
import { spawn } from "node:child_process";
function spawnClaude({ kind, name, cwd, prompt, cfg, model, effort, addDirs, logName, meta = {}, onError }) {
  fs2.mkdirSync(path2.join(STATE, kind), { recursive: true });
  fs2.mkdirSync(LOGS, { recursive: true });
  const logPath = path2.join(LOGS, logName);
  const outPath = logPath.replace(/\.log$/, ".out.json");
  const err = fs2.openSync(logPath, "a");
  const out = fs2.openSync(outPath, "w");
  const args = ["-p", "--output-format", "json", "--permission-mode", cfg.workers.permission_mode];
  for (const d of addDirs) args.push("--add-dir", d);
  if (Array.isArray(cfg.workers.allowed_tools) && cfg.workers.allowed_tools.length) args.push("--allowedTools", cfg.workers.allowed_tools.join(","));
  if (model) args.push("--model", String(model));
  if (effort) args.push("--effort", String(effort));
  const child = spawn(cfg.workers.claude_command, args, { cwd, detached: true, stdio: ["pipe", out, err] });
  child.on("error", (e) => {
    removeRecord(kind, name);
    onError(e);
  });
  child.stdin.on("error", () => {
  });
  child.stdin.end(prompt);
  child.unref();
  fs2.writeFileSync(recordFile(kind, name), JSON.stringify({ pid: child.pid, started: Date.now(), log: logPath, out: outPath, cwd, ...meta }));
  return logPath;
}
function readUsage(outPath) {
  try {
    const d = JSON.parse(fs2.readFileSync(outPath, "utf8"));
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
    if (rec.out) ended = Math.min(ended, fs2.statSync(rec.out).mtimeMs);
  } catch {
  }
  if (rec.out && classifyRun(rec.out).kind === "ok") breakerSuccess();
  else if (rec.out) keepFailedOutput(rec.out);
  event(`${kind.replace(/s$/, "")}_finished`, name, { wall_ms: Math.max(0, Math.round(ended - rec.started)), ...rec.out ? { usage: readUsage(rec.out) } : {}, ...extra });
  removeRecord(kind, name);
}
function keepFailedOutput(outPath) {
  try {
    if (!fs2.statSync(outPath).size) return null;
    const dest = outPath.replace(/\.json$/, "") + `.${(/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-")}.failed.json`;
    fs2.copyFileSync(outPath, dest);
    return dest;
  } catch {
    return null;
  }
}
var LIMIT_FILE = path2.join(STATE, "limit");
var TRANSIENT_RE = /overloaded|\b(429|500|502|503|504|529)\b|timed? ?out|ECONN|ETIMEDOUT|EAI_AGAIN|socket hang up|network|temporar|try again|internal server error|unavailable/i;
var LIMIT_RE = /hit your .{0,40}limit|usage limit|rate limit|limit reached/i;
function classifyRun(outPath) {
  let o;
  try {
    const raw = fs2.readFileSync(outPath, "utf8");
    if (!raw.trim()) return { kind: "crash", message: "no output" };
    const d = JSON.parse(raw);
    o = Array.isArray(d) ? d[d.length - 1] : d;
  } catch {
    return { kind: "crash", message: "no readable output" };
  }
  const msg = String(o.result ?? "").replace(/[\x00-\x1f\x7f]/g, " ").slice(0, 200);
  if (!o.is_error) return { kind: "ok", message: msg };
  if (LIMIT_RE.test(msg)) return { kind: "limit", message: msg };
  if (o.terminal_reason === "api_error" || TRANSIENT_RE.test(msg)) return { kind: "transient", message: msg || String(o.terminal_reason) };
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
    fs2.mkdirSync(STATE, { recursive: true });
    fs2.writeFileSync(LIMIT_FILE, JSON.stringify({ until, message: msg, at: Date.now() }));
  } catch {
  }
  return until;
}
var hhmm = (ms) => new Date(ms).toISOString().slice(11, 16) + " UTC";
var BREAKER_FILE = path2.join(STATE, "breaker.json");
var readBreaker = () => {
  try {
    return JSON.parse(fs2.readFileSync(BREAKER_FILE, "utf8"));
  } catch {
    return { failures: 0 };
  }
};
var writeBreaker = (b) => {
  try {
    fs2.mkdirSync(STATE, { recursive: true });
    fs2.writeFileSync(BREAKER_FILE, JSON.stringify(b));
  } catch {
  }
};
function breakerSuccess() {
  const b = readBreaker();
  if (b.failures || b.until) writeBreaker({ failures: 0 });
}

// packages/sf/src/agents/planner.mjs
var KIND = "planners";
var TASK_RE = (id) => new RegExp(`^${id}-\\d{4}-[a-z0-9]+(-[a-z0-9]+)*\\.md$`);
var isPlanning = (p) => p.status === "planning" || String(p.fm.change) === "planning";
var tasksDir = (p) => path3.join(p.dir, "tasks");
var taskFiles = (p) => fs3.existsSync(tasksDir(p)) ? fs3.readdirSync(tasksDir(p)).filter((f) => f.endsWith(".md")).sort() : [];
var livePlanners = () => listRecords(KIND).filter((n) => {
  const r = readRecord(KIND, n);
  return r && isAlive(r.pid);
}).length;
var plannersReady = () => listRecords(KIND).some((n) => {
  const r = readRecord(KIND, n);
  return r && !isAlive(r.pid);
});
function history(p, line) {
  let text = fs3.readFileSync(p.file, "utf8").replace(/\s*$/, "\n");
  if (!text.includes("\n## History")) text += "\n## History\n";
  fs3.writeFileSync(p.file, `${text}- ${ts()} ${line}
`);
}
function plannerPrompt(p, existing) {
  const dir = tasksDir(p);
  return [
    "You are the planner of the software factory task pool. Your only job is to turn an approved project plan into task files.",
    `Read ${path3.join(ROOT, "README.md")} first (task file format, statuses, depends_on, touches) and ${path3.join(ROOT, "CLAUDE.md")} if it exists.`,
    `Read the project plan ${p.file}. Everything under "## Goal", "## Non-goals", "## Milestones", "## Repos and stack" and "## Decisions" is approved by the human and is authoritative; "## Open questions" are not decided: do not plan around a guess, mention them in a task's Details only when they affect it.`,
    String(p.fm.change) === "planning" ? `This project already has tasks (${existing.length ? existing.join(", ") : "none"}). The plan has a section "## Change ..." marked as awaiting planning: write tasks only for that change, continuing the numbering, and never edit or delete an existing task file.` : `The project has no tasks yet: write the full set.`,
    `The target repositories are listed in the plan (and the frontmatter \`repos:\`). Read them (read-only) so the tasks fit the code that exists: structure, stack, conventions, tests.`,
    "",
    "Write one markdown file per task into this folder, and nowhere else:",
    `  ${dir}/`,
    `Name: ${p.id}-NNNN-<slug>.md (4 digits, counted within the project${existing.length ? `, continue after ${existing[existing.length - 1]}` : ", starting at 0001"}; slug lowercase kebab-case).`,
    'Format (README, "Task file format"): frontmatter with `status: todo`, `repo: <absolute path of the repo the task changes>` (omit for research or writing tasks), `depends_on: [<task names or ids>]`, optionally `touches: [...]`; then `# Title`, `## Goal`, `## Details`, `## Acceptance criteria`. Do not write `## Log`, `## Result` or `## Review`.',
    "",
    "Rules for good tasks:",
    "- Each task is one coherent change a builder can finish and a reviewer can check on its own, roughly 15 to 90 minutes of work. Split bigger ones, merge trivial ones.",
    "- Follow the milestone order through `depends_on`. Tasks that do not depend on each other must not share files when you can avoid it; declare `touches` for files several tasks edit, so the dispatcher serializes them.",
    "- Details say what and why, with the constraints and decisions from the plan; leave the how to the builder unless the plan decided it. Acceptance criteria are checkable (a command that passes, a behavior to observe).",
    `- Do not invent scope: every task must trace to the plan's goal or milestones, and nothing in "Non-goals" may be planned.`,
    "- Never write `status: done`, `doing`, `review` or anything but `todo`.",
    "",
    "Rules:",
    `- Allowed: read files in the repos, ${ROOT} and ${CONTROL}, and create task files in ${dir}/. Do not modify project.md or any other file, do not run git commands that change anything, do not create worktrees or branches.`,
    "- Your final message must be ONE line: how many tasks you wrote and the first and last file name. If the plan is too vague to plan, write no files and say what is missing in that line.",
    "- Do not use the asf plugin. Do not write memories."
  ].join("\n");
}
function startPlanner(p, cfg) {
  fs3.mkdirSync(tasksDir(p), { recursive: true });
  const before = taskFiles(p);
  const repos = [].concat(p.fm.repos ?? []).map(String).filter((r) => r.startsWith("/") && fs3.existsSync(r));
  history(p, "planner started");
  event("planner_started", p.name, {});
  spawnClaude({
    kind: KIND,
    name: p.name,
    cwd: p.dir,
    cfg,
    model: cfg.planner.model ?? cfg.workers.model,
    effort: cfg.planner.effort ?? cfg.workers.effort,
    prompt: plannerPrompt(p, before.map((f) => f.replace(/\.md$/, ""))),
    addDirs: [ROOT, CONTROL, ...repos],
    logName: `${p.name}.planner.log`,
    meta: { before },
    onError: (e) => revert(p, `planner failed to start: ${e.message}`)
  });
}
function revert(p, why) {
  if (p.status === "planning") setFields(p.file, { status: "draft" });
  else setFields(p.file, { change: "draft" });
  history(p, `planning failed: ${why}; fix the plan and run \`project approve ${p.id}\` again`);
}
function collectPlanners(cfg, say, act) {
  const byName = new Map(listProjects().map((p) => [p.name, p]));
  for (const name of listRecords(KIND)) {
    const rec = readRecord(KIND, name);
    const p = byName.get(name);
    if (!rec || !p) {
      act(() => removeRecord(KIND, name));
      continue;
    }
    let timedOut = false;
    if (isAlive(rec.pid)) {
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
    const bad = fresh.filter((f) => !TASK_RE(p.id).test(f) || String(readTask(path3.join(tasksDir(p), f), p).fm.status) !== "todo");
    act(() => endRun(KIND, name, rec, { timed_out: timedOut, tasks: fresh.length }));
    if (timedOut || !fresh.length || bad.length) {
      const why = timedOut ? "timed out" : !fresh.length ? "wrote no task files" : `bad task file(s): ${bad.join(", ")}`;
      say(`${name}: planning failed (${why}) -> back to draft`);
      act(() => revert(p, `${why} (log: ${rec.log})`));
      continue;
    }
    say(`${name}: planner wrote ${fresh.length} task(s) -> paused for your review`);
    act(() => {
      setFields(p.file, p.fm.change ? { status: "paused", change: "" } : { status: "paused" });
      history(p, `planner wrote ${fresh.length} task(s) (${fresh[0].replace(/\.md$/, "")} .. ${fresh[fresh.length - 1].replace(/\.md$/, "")}); project paused: inspect the tasks, then \`project resume ${p.id}\``);
    });
  }
}
function planningWaiting() {
  return listProjects().filter((p) => isPlanning(p) && !readRecord(KIND, p.name));
}
export {
  collectPlanners,
  isPlanning,
  livePlanners,
  plannersReady,
  planningWaiting,
  startPlanner
};
