// packages/meta/src/commands/delivery.ts
import path4 from "node:path";
import { fileURLToPath } from "node:url";

// packages/meta/src/data/factory/events.ts
import fs from "node:fs";
import path from "node:path";
var eventsFile = (factory) => path.join(factory, ".dispatcher", "events.jsonl");
var isEvent = (v) => {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const o = v;
  return typeof o.t === "number" && Number.isFinite(o.t) && typeof o.type === "string";
};
function parseEvents(text) {
  const events = [];
  let malformed = 0;
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      const v = JSON.parse(line);
      if (isEvent(v)) events.push(v);
      else malformed++;
    } catch {
      malformed++;
    }
  }
  return { events, malformed };
}
function readEvents(factory) {
  const file = eventsFile(factory);
  let text;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (e) {
    const code = e.code;
    const why = code === "ENOENT" ? "file not found" : `cannot read: ${e.message}`;
    return { events: [], malformed: 0, reason: `${file}: ${why}` };
  }
  return { ...parseEvents(text), reason: null };
}
var byTime = (events) => [...events].sort((a, b) => a.t - b.t);
function groupByTask(events) {
  const out = /* @__PURE__ */ new Map();
  for (const e of byTime(events)) {
    if (typeof e.task !== "string" || !e.task) continue;
    const list = out.get(e.task);
    if (list) list.push(e);
    else out.set(e.task, [e]);
  }
  return out;
}

// packages/meta/src/delivery/compute.ts
var REWORK_REASONS = ["review", "human", "ci"];
var MIN = 6e4;
function isoWeek(ms) {
  const d = new Date(ms);
  const day = (d.getUTCDay() + 6) % 7;
  const thursday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day + 3));
  const year = thursday.getUTCFullYear();
  const jan1 = Date.UTC(year, 0, 1);
  const week = Math.floor((thursday.getTime() - jan1) / 864e5 / 7) + 1;
  return `${year}-W${String(week).padStart(2, "0")}`;
}
function weeksBetween(from, to) {
  const out = [];
  const start = weekStart(from);
  const end = weekStart(to);
  for (let t = start; t <= end; t += 7 * 864e5) out.push(isoWeek(t));
  return out;
}
function weekStart(key) {
  const [y, w] = key.split("-W").map(Number);
  const jan4 = new Date(Date.UTC(y, 0, 4));
  const monday = Date.UTC(y, 0, 4 - (jan4.getUTCDay() + 6) % 7);
  return monday + (w - 1) * 7 * 864e5;
}
function stat(values) {
  if (!values.length) return { count: 0, median: null, mean: null };
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  const median = s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  return { count: s.length, median, mean: s.reduce((a, b) => a + b, 0) / s.length };
}
var when = (e) => {
  const at = Date.parse(e.at);
  return Number.isFinite(at) ? at : e.t;
};
function taskFigures(task, events) {
  const ev = byTime(events);
  const first = (type) => ev.find((e) => e.type === type);
  const rework = { review: 0, human: 0, ci: 0 };
  const sentBack = ev.filter((e) => e.type === "sent_back" && e.reason !== "conflict");
  if (sentBack.length) {
    for (const e of sentBack) {
      const r = e.reason === "human" || e.reason === "ci" ? e.reason : "review";
      rework[r]++;
    }
  } else if (task.reworkRound > 0) {
    const r = task.reworkReason === "human" || task.reworkReason === "ci" ? task.reworkReason : "review";
    rework[r] = task.reworkRound;
  }
  const eligible = first("eligible");
  const started = first("builder_started") ?? first("worker_started");
  const done = first("done");
  return {
    task,
    hasEvents: ev.length > 0,
    rework,
    reworkTotal: rework.review + rework.human + rework.ci,
    ciFailed: task.ciRound > 0 || rework.ci > 0,
    leadMs: eligible && done ? done.t - eligible.t : null,
    queueMs: eligible && started ? started.t - eligible.t : null,
    doneWeek: done ? isoWeek(when(done)) : null
  };
}
var isStarted = (s) => s !== "todo" && s !== "cancelled";
function group(figs) {
  const done = figs.filter((f) => f.task.status === "done");
  return {
    tasks: figs.length,
    done: done.length,
    blocked: figs.filter((f) => f.task.status === "blocked").length,
    cancelled: figs.filter((f) => f.task.status === "cancelled").length,
    firstPass: { done: done.filter((f) => f.reworkTotal === 0).length, of: done.length },
    lead: stat(figs.flatMap((f) => f.leadMs === null ? [] : [f.leadMs])),
    queue: stat(figs.flatMap((f) => f.queueMs === null ? [] : [f.queueMs]))
  };
}
function computeDelivery(input) {
  const byTask = groupByTask(input.events);
  const agent = input.tasks.filter((t) => !t.human);
  const figs = agent.map((t) => taskFigures(t, byTask.get(t.name) ?? []));
  const g = group(figs);
  const started = figs.filter((f) => isStarted(f.task.status));
  const byReason = { review: 0, human: 0, ci: 0 };
  for (const f of started) for (const r of REWORK_REASONS) if (f.rework[r] > 0) byReason[r]++;
  const withPr = figs.filter((f) => f.task.pr !== null);
  const weekFigs = figs.filter((f) => f.doneWeek !== null);
  const keys = weekFigs.map((f) => f.doneWeek).sort();
  const weeks = keys.length ? weeksBetween(keys[0], keys.at(-1)).map((week) => {
    const fs4 = weekFigs.filter((f) => f.doneWeek === week);
    const gw = group(fs4);
    return { week, done: fs4.length || null, lead: gw.lead, queue: gw.queue };
  }) : [];
  const names = [...new Set(figs.map((f) => f.task.project))].sort(
    (a, b) => a === null ? 1 : b === null ? -1 : a.localeCompare(b)
  );
  return {
    agentTasks: agent.length,
    humanTasksLeftOut: input.tasks.length - agent.length,
    hasEvents: input.events.length > 0,
    eventsReason: input.eventsReason ?? null,
    malformed: input.malformed ?? 0,
    statusCounts: { done: g.done, blocked: g.blocked, cancelled: g.cancelled },
    firstPass: g.firstPass,
    rework: {
      started: started.length,
      any: started.filter((f) => f.reworkTotal > 0).length,
      byReason
    },
    ci: { withPr: withPr.length, failed: withPr.filter((f) => f.ciFailed).length },
    lead: g.lead,
    queue: g.queue,
    weeks,
    projects: names.map((project) => ({ project, ...group(figs.filter((f) => f.task.project === project)) }))
  };
}
var toMinutes = (ms) => ms === null ? null : Math.round(ms / MIN * 100) / 100;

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

// packages/core/src/tasks/files.ts
import fs2 from "node:fs";
import path2 from "node:path";

// packages/core/src/tasks/types.ts
var PRIORITIES = ["low", "medium", "high", "critical"];

// packages/core/src/tasks/files.ts
var projectsDir = (ctx) => path2.join(ctx.control, "projects");
var tasksDir = (ctx) => path2.join(ctx.control, "tasks");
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
function listTasks(ctx) {
  const tasks = [];
  for (const p of listProjects(ctx)) {
    const dir = path2.join(p.dir, "tasks");
    for (const f of mdFiles(dir)) tasks.push(readTask(path2.join(dir, f), p));
  }
  const adhoc = tasksDir(ctx);
  for (const f of mdFiles(adhoc)) tasks.push(readTask(path2.join(adhoc, f), null));
  return tasks;
}

// packages/core/src/locations/index.ts
import fs3 from "node:fs";
import path3 from "node:path";
var isFactoryFolder = (d) => fs3.existsSync(path3.join(d, "config.yml")) && fs3.existsSync(path3.join(d, "projects"));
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
  if (fs3.existsSync(sibling)) return path3.resolve(sibling);
  const sample = path3.join(root, "..", "..", "examples", "factory");
  if (fs3.existsSync(sample)) return path3.resolve(sample);
  return root;
}

// packages/meta/src/delivery/load.ts
var num = (v) => Number.isFinite(Number(v)) ? Number(v) : 0;
var str = (v) => v === void 0 || v === null || v === "" ? null : String(v);
function readDeliveryInput(factory) {
  const tasks = listTasks({ control: factory }).map((t) => ({
    name: t.name,
    project: t.project ? t.project.name : null,
    status: str(t.fm.status) ?? "todo",
    human: String(t.fm.assignee ?? "agent").trim().toLowerCase() === "human",
    pr: str(t.fm.pr),
    reworkRound: num(t.fm.rework_round),
    ciRound: num(t.fm.ci_round),
    reworkReason: str(t.fm.rework_reason)
  }));
  const ev = readEvents(factory);
  return { tasks, events: ev.events, malformed: ev.malformed, eventsReason: ev.reason };
}

// packages/meta/src/report/types.ts
function unavailable(name, reason, unit) {
  return unit === void 0 ? { name, value: null, unavailable: reason } : { name, value: null, unit, unavailable: reason };
}
function isUnavailable(m) {
  return m.value === null;
}
function reasonOf(m) {
  return m.unavailable ?? "no reason given";
}
function unavailableMetrics(r) {
  const out = [];
  for (const s of r.sections)
    for (const m of s.metrics ?? []) if (isUnavailable(m)) out.push({ section: s.title, metric: m });
  return out;
}

// packages/meta/src/delivery/report.ts
var pct = (n, of) => Math.round(n / of * 1e3) / 10;
var share = (name, n, of, why) => of === 0 ? unavailable(name, why, "%") : { name, value: pct(n, of), unit: "%" };
function buildReport(d) {
  const noTasks = "no agent tasks in the factory";
  const noEvents = d.eventsReason ?? "events.jsonl has no events";
  const durations = (label, s, ok) => ok && s.count > 0 ? [
    { name: `${label} median`, value: toMinutes(s.median), unit: "min" },
    { name: `${label} mean`, value: toMinutes(s.mean), unit: "min" }
  ] : ["median", "mean"].map(
    (k) => unavailable(
      `${label} ${k}`,
      !ok ? noEvents : `no task has both ${label === "Lead time" ? "eligible and done" : "eligible and builder_started"} events`,
      "min"
    )
  );
  const reworkMetrics = [
    share("Rework rate (any reason)", d.rework.any, d.rework.started, "no agent task has started"),
    ...REWORK_REASONS.map(
      (r) => share(`Rework rate, ${r}`, d.rework.byReason[r], d.rework.started, "no agent task has started")
    )
  ];
  const table = (title, rows, first, cols) => ({
    title,
    columns: [first, ...cols],
    rows
  });
  const groupRow = (label, g) => [
    label,
    g.tasks,
    g.done,
    g.blocked,
    g.cancelled,
    g.firstPass.of ? pct(g.firstPass.done, g.firstPass.of) : null,
    toMinutes(g.lead.median),
    toMinutes(g.lead.mean),
    toMinutes(g.queue.median),
    toMinutes(g.queue.mean)
  ];
  const notes = [
    `Agent tasks only: ${d.humanTasksLeftOut} human task(s) left out.`,
    "Lead time = eligible to done; queue time = eligible to builder start; times in minutes. Rework counts review, human and CI send-backs, not merge conflicts."
  ];
  if (d.malformed) notes.push(`${d.malformed} malformed line(s) in events.jsonl skipped.`);
  return {
    title: "Delivery success report",
    notes,
    sections: [
      {
        title: "Outcome",
        metrics: [
          { name: "Agent tasks", value: d.agentTasks, unit: "tasks" },
          share("Done", d.statusCounts.done, d.agentTasks, noTasks),
          share("Blocked", d.statusCounts.blocked, d.agentTasks, noTasks),
          share("Cancelled", d.statusCounts.cancelled, d.agentTasks, noTasks),
          share("First-pass approval rate", d.firstPass.done, d.firstPass.of, "no done agent task")
        ]
      },
      {
        title: "Rework and CI",
        metrics: [
          ...reworkMetrics,
          d.ci.withPr === 0 ? unavailable("CI-failure rate", "no task has a pull request, so there is no CI information", "%") : { name: "CI-failure rate", value: pct(d.ci.failed, d.ci.withPr), unit: "%" }
        ],
        notes: [
          "Rework rate: tasks with at least one send-back of that reason over agent tasks that started. CI-failure rate: tasks with a red CI round over tasks with a PR."
        ]
      },
      {
        title: "Lead and queue time",
        metrics: [...durations("Lead time", d.lead, d.hasEvents), ...durations("Queue time", d.queue, d.hasEvents)]
      },
      {
        title: "Trend by ISO week",
        tables: d.weeks.length ? [
          table(
            "Tasks done per week (weeks with none are empty)",
            d.weeks.map((w) => [
              w.week,
              w.done,
              toMinutes(w.lead.median),
              toMinutes(w.lead.mean),
              toMinutes(w.queue.median),
              toMinutes(w.queue.mean)
            ]),
            "week",
            ["done", "lead median (min)", "lead mean (min)", "queue median (min)", "queue mean (min)"]
          )
        ] : [],
        notes: d.weeks.length ? [] : ["No done event in events.jsonl, so there is no weekly trend."]
      },
      {
        title: "By project",
        tables: d.projects.length ? [
          table(
            "Per project",
            d.projects.map((p) => groupRow(p.project ?? "(ad hoc)", p)),
            "project",
            [
              "tasks",
              "done",
              "blocked",
              "cancelled",
              "first-pass (%)",
              "lead median (min)",
              "lead mean (min)",
              "queue median (min)",
              "queue mean (min)"
            ]
          )
        ] : [],
        notes: d.projects.length ? [] : [noTasks]
      }
    ]
  };
}

// packages/meta/src/report/args.ts
var ArgError = class extends Error {
};
var common = [
  { name: "json", description: "print the report as JSON", type: "boolean" },
  { name: "help", description: "show this help", type: "boolean" },
  {
    name: "factory",
    description: "factory folder (default: $FACTORY_CONTROL, else the resolved factory folder)",
    type: "string"
  }
];
function parseArgs(argv, specs, o) {
  const all = [...common, ...specs];
  const flags = {};
  for (const s of specs) if (s.default !== void 0) flags[s.name] = s.default;
  const positionals = [];
  let json = false;
  let help = false;
  let factory;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith("--")) {
      positionals.push(arg);
      continue;
    }
    const eq = arg.indexOf("=");
    const name = eq === -1 ? arg.slice(2) : arg.slice(2, eq);
    const spec = all.find((s) => s.name === name);
    if (!spec) throw new ArgError(`unknown flag: --${name}`);
    let value = eq === -1 ? void 0 : arg.slice(eq + 1);
    if (spec.type === "boolean") {
      if (value !== void 0) throw new ArgError(`--${name} takes no value`);
    } else if (value === void 0) {
      value = argv[++i];
      if (value === void 0) throw new ArgError(`--${name} needs a value`);
    }
    let parsed = true;
    if (spec.type === "string") parsed = value;
    if (spec.type === "number") {
      parsed = Number(value);
      if (value.trim() === "" || !Number.isFinite(parsed))
        throw new ArgError(`--${name} needs a number, got "${value}"`);
    }
    if (name === "json") json = true;
    else if (name === "help") help = true;
    else if (name === "factory") factory = parsed;
    else flags[name] = parsed;
  }
  return {
    json,
    help,
    factory: factory ? factory : locateFactory({ bundleDir: o.bundleDir, env: o.env, cwd: o.cwd }),
    flags,
    positionals
  };
}
function helpText(command, summary2, specs) {
  const rows = [...common, ...specs].map((s) => {
    const arg = s.type === "boolean" ? "" : s.type === "number" ? " <n>" : " <value>";
    const def = s.default === void 0 ? "" : ` (default: ${s.default})`;
    return [`  --${s.name}${arg}`, `${s.description}${def}`];
  });
  const width = Math.max(...rows.map(([a]) => a.length));
  return [
    `Usage: ${command} [flags]`,
    "",
    summary2,
    "",
    "Flags:",
    ...rows.map(([a, d]) => `${a.padEnd(width)}  ${d}`),
    ""
  ].join("\n");
}

// packages/meta/src/report/json.ts
function toJsonValue(r) {
  return {
    title: r.title,
    notes: r.notes ?? [],
    sections: r.sections.map((s) => ({
      title: s.title,
      metrics: (s.metrics ?? []).map((m) => ({
        name: m.name,
        value: m.value,
        unit: m.unit ?? null,
        unavailable: isUnavailable(m) ? reasonOf(m) : null
      })),
      tables: (s.tables ?? []).map((t) => ({ title: t.title ?? null, columns: t.columns, rows: t.rows })),
      notes: s.notes ?? []
    }))
  };
}
function renderJson(r) {
  return JSON.stringify(toJsonValue(r), null, 2) + "\n";
}

// packages/meta/src/report/markdown.ts
var cell = (v) => v === null ? "\u2014" : String(v).replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
function metricLine(m) {
  if (isUnavailable(m)) return `- ${m.name}: unavailable (${reasonOf(m)})`;
  return `- ${m.name}: ${m.value}${m.unit ? ` ${m.unit}` : ""}`;
}
function tableLines(t) {
  const out = [];
  if (t.title) out.push(`**${t.title}**`, "");
  out.push(`| ${t.columns.map(cell).join(" | ")} |`, `| ${t.columns.map(() => "---").join(" | ")} |`);
  for (const row of t.rows) out.push(`| ${row.map(cell).join(" | ")} |`);
  return out;
}
function renderMarkdown(r) {
  const lines = [`# ${r.title}`, ""];
  for (const n of r.notes ?? []) lines.push(`> ${n}`);
  if (r.notes?.length) lines.push("");
  for (const s of r.sections) {
    lines.push(`## ${s.title}`, "");
    if (s.metrics?.length) lines.push(...s.metrics.map(metricLine), "");
    for (const t of s.tables ?? []) lines.push(...tableLines(t), "");
    for (const n of s.notes ?? []) lines.push(`> ${n}`);
    if (s.notes?.length) lines.push("");
  }
  const missing = unavailableMetrics(r);
  if (missing.length) {
    lines.push("## Unavailable", "");
    for (const { section, metric } of missing) lines.push(`- ${section} / ${metric.name}: ${reasonOf(metric)}`);
    lines.push("");
  }
  return lines.join("\n").replace(/\n+$/, "\n");
}

// packages/meta/src/commands/delivery.ts
var summary = "Reports how reliably the factory delivers tasks: outcomes, rework, CI failures, lead and queue time.";
try {
  const args = parseArgs(process.argv.slice(2), [], { bundleDir: path4.dirname(fileURLToPath(import.meta.url)) });
  if (args.help) process.stdout.write(helpText("node delivery.mjs", summary, []));
  else {
    const report = buildReport(computeDelivery(readDeliveryInput(args.factory)));
    process.stdout.write(args.json ? renderJson(report) : renderMarkdown(report));
  }
} catch (e) {
  if (!(e instanceof ArgError)) throw e;
  process.stderr.write(`${e.message}
`);
  process.exit(2);
}
