// packages/meta/src/commands/cost.ts
import { fileURLToPath } from "node:url";
import path4 from "node:path";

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

// packages/meta/src/data/factory/tasks.ts
import fs4 from "node:fs";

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

// packages/meta/src/data/factory/tasks.ts
var str = (v) => v === void 0 || v === null || v === "" ? null : String(v);
var num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
function section(text, heading) {
  const lines = text.split("\n");
  const start = lines.findIndex((l) => l.trim() === `## ${heading}`);
  if (start === -1) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i].startsWith("## ")) {
      end = i;
      break;
    }
  }
  return lines.slice(start + 1, end).join("\n").trim();
}
function toTaskInfo(t) {
  const fm = t.fm;
  return {
    name: t.name,
    title: t.title,
    file: t.file,
    project: t.project ? t.project.name : null,
    status: str(fm.status) ?? "todo",
    repo: str(fm.repo),
    pr: str(fm.pr),
    branch: str(fm.branch),
    reviewVerdict: str(fm.review_verdict),
    reworkRound: num(fm.rework_round),
    conflictRound: num(fm.conflict_round),
    ciRound: num(fm.ci_round),
    review: section(fs4.readFileSync(t.file, "utf8"), "Review")
  };
}
var readTasks = (factory) => listTasks({ control: factory }).map(toTaskInfo);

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

// packages/meta/src/cost/compute.ts
var num2 = (v) => typeof v === "number" && Number.isFinite(v) ? v : 0;
var sum = (xs) => xs.reduce((a, b) => a + b, 0);
var round1 = (n) => Math.round(n * 10) / 10;
function runKind(type) {
  const m = /^(.+)_finished$/.exec(type);
  if (!m) return null;
  return m[1] === "worker" ? "builder" : m[1];
}
function isFailed(kind, e) {
  if (e.timed_out === true || e.limit === true) return true;
  if (kind === "builder") return typeof e.outcome === "string" && e.outcome !== "review" && e.outcome !== "done";
  if (kind === "resolver") return e.resolved === false;
  return false;
}
function extractRuns(events) {
  const sentBack = /* @__PURE__ */ new Map();
  for (const e of events) {
    if (e.type !== "sent_back" || !e.task) continue;
    const l = sentBack.get(e.task) ?? { rework: [], conflict: [] };
    (e.reason === "conflict" ? l.conflict : l.rework).push(e.t);
    sentBack.set(e.task, l);
  }
  const runs = [];
  for (const e of events) {
    const kind = runKind(e.type);
    if (!kind || !e.task) continue;
    const u = e.usage;
    const back = sentBack.get(e.task);
    let category = "first pass";
    if (isFailed(kind, e)) category = "failed";
    else if (kind === "resolver" || back?.conflict.some((t) => t < e.t)) category = "conflict";
    else if (back?.rework.some((t) => t < e.t)) category = "rework";
    runs.push({
      task: e.task,
      kind,
      tokensIn: u ? num2(u.in) + num2(u.cache_read) + num2(u.cache_create) : null,
      tokensOut: u ? num2(u.out) : null,
      wallMs: num2(e.wall_ms),
      model: u?.models?.length ? [...u.models].sort().join(" + ") : "unknown",
      category
    });
  }
  return runs;
}
var tokens = (rs) => sum(rs.map((r) => (r.tokensIn ?? 0) + (r.tokensOut ?? 0)));
var wall = (rs) => sum(rs.map((r) => r.wallMs));
var secs = (ms) => round1(ms / 1e3);
function groupBy(xs, key) {
  const out = /* @__PURE__ */ new Map();
  for (const x of xs) {
    const k = key(x);
    const l = out.get(k);
    if (l) l.push(x);
    else out.set(k, [x]);
  }
  return out;
}
var NO_EVENTS = (reason) => reason ?? "events.jsonl has no agent runs";
function buildCostReport(input) {
  const events = [...input.events].sort((a, b) => a.t - b.t);
  const allRuns = extractRuns(events);
  const planning = allRuns.filter((r) => r.kind === "planner" || r.kind === "scout");
  const runs = allRuns.filter((r) => r.kind !== "planner" && r.kind !== "scout");
  const title = "Cost and efficiency report";
  const notes = ["Tokens and wall time only: the factory records no money, so no cost is computed."];
  if (!allRuns.length) {
    const why = NO_EVENTS(input.eventsReason ?? null);
    const u = (name, unit) => unavailable(name, why, unit);
    return {
      title,
      notes,
      sections: [
        {
          title: "Totals",
          metrics: [u("Input tokens (incl. cache)", "tokens"), u("Output tokens", "tokens"), u("Wall time", "s")]
        },
        { title: "Per merged line and PR", metrics: [u("Tokens per merged line"), u("Tokens per merged PR")] },
        { title: "Rework, conflicts and failed runs", metrics: [u("Share of tokens"), u("Share of wall time")] }
      ]
    };
  }
  const byTask = groupBy(runs, (r) => r.task);
  const taskNames = [
    .../* @__PURE__ */ new Set([...byTask.keys(), ...input.tasks.filter((t) => t.status !== "todo").map((t) => t.name)])
  ].sort();
  const status = new Map(input.tasks.map((t) => [t.name, t.status]));
  const noUsage = taskNames.filter((n) => !(byTask.get(n) ?? []).some((r) => r.tokensIn !== null));
  const withUsage = taskNames.filter((n) => !noUsage.includes(n));
  const taskRows = withUsage.map((n) => {
    const rs = byTask.get(n);
    return [
      n,
      status.get(n) ?? "removed",
      rs.length,
      sum(rs.map((r) => r.tokensIn ?? 0)),
      sum(rs.map((r) => r.tokensOut ?? 0)),
      secs(wall(rs)),
      rs.filter((r) => r.category !== "first pass").length
    ];
  });
  const taskTable = {
    columns: [
      "Task",
      "Status",
      "Runs",
      "Input tokens",
      "Output tokens",
      "Wall time (s)",
      "Runs spent on rework, conflicts or failures"
    ],
    rows: taskRows
  };
  const doneBy = /* @__PURE__ */ new Map();
  for (const e of events) if (e.type === "done" && e.task) doneBy.set(e.task, e);
  const merged = withUsage.filter((n) => doneBy.has(n));
  const mergedNoUsage = [...doneBy.keys()].filter((n) => !withUsage.includes(n)).sort();
  const mergedRuns = merged.flatMap((n) => byTask.get(n));
  const lines = sum(merged.map((n) => num2(doneBy.get(n).added) + num2(doneBy.get(n).removed)));
  const hasLines = merged.some((n) => doneBy.get(n).added !== void 0 || doneBy.get(n).removed !== void 0);
  const noMerged = "no merged task has recorded usage";
  const eff = [
    merged.length ? { name: "Merged PRs", value: merged.length } : unavailable("Merged PRs", noMerged),
    hasLines && lines > 0 ? { name: "Merged lines (added + removed)", value: lines } : unavailable(
      "Merged lines (added + removed)",
      hasLines ? "merged tasks changed no lines" : "no `done` event recorded lines"
    )
  ];
  const ratio = (name, total, n, unit, ok, why) => {
    const v = ok && n > 0 ? round1(total / n) : null;
    return v === null ? unavailable(name, ok ? noMerged : why, unit) : { name, value: v, unit };
  };
  const lineOk = hasLines && lines > 0 && merged.length > 0;
  const lineWhy = merged.length ? "no merged lines recorded" : noMerged;
  eff.push(
    ratio("Tokens per merged line", tokens(mergedRuns), lines, "tokens", lineOk, lineWhy),
    ratio("Wall time per merged line", secs(wall(mergedRuns)), lines, "s", lineOk, lineWhy),
    ratio("Tokens per merged PR", tokens(mergedRuns), merged.length, "tokens", merged.length > 0, noMerged),
    ratio("Wall time per merged PR", secs(wall(mergedRuns)), merged.length, "s", merged.length > 0, noMerged)
  );
  const modelRows = [...groupBy(allRuns, (r) => r.model)].sort(([a], [b]) => a.localeCompare(b)).map(([m, rs]) => [
    m,
    rs.length,
    sum(rs.map((r) => r.tokensIn ?? 0)),
    sum(rs.map((r) => r.tokensOut ?? 0)),
    secs(wall(rs))
  ]);
  const totalTokens = tokens(allRuns);
  const totalWall = wall(allRuns);
  const share = (rs, f, total) => total > 0 ? round1(100 * f(rs) / total) : null;
  const cats = ["rework", "conflict", "failed"];
  const catRuns = (c) => allRuns.filter((r) => r.category === c);
  const shareMetrics = [];
  for (const c of cats) {
    const label = c === "rework" ? "Rework" : c === "conflict" ? "Merge conflicts (resolvers)" : "Failed or retried runs";
    const t = share(catRuns(c), tokens, totalTokens);
    const w = share(catRuns(c), wall, totalWall);
    shareMetrics.push(
      t === null ? unavailable(`${label}: share of tokens`, "no tokens recorded", "%") : { name: `${label}: share of tokens`, value: t, unit: "%" },
      w === null ? unavailable(`${label}: share of wall time`, "no wall time recorded", "%") : { name: `${label}: share of wall time`, value: w, unit: "%" }
    );
  }
  const rowsByCat = ["first pass", ...cats].map((c) => {
    const rs = catRuns(c);
    return [c, rs.length, tokens(rs), secs(wall(rs))];
  });
  const sections = [
    {
      title: "Totals",
      metrics: [
        { name: "Agent runs", value: allRuns.length },
        { name: "Input tokens (incl. cache)", value: sum(allRuns.map((r) => r.tokensIn ?? 0)), unit: "tokens" },
        { name: "Output tokens", value: sum(allRuns.map((r) => r.tokensOut ?? 0)), unit: "tokens" },
        { name: "Wall time", value: secs(totalWall), unit: "s" }
      ],
      notes: planning.length ? [`${planning.length} planner or scout run(s) count in the totals and by model but belong to no task.`] : []
    },
    { title: "Per task", tables: [taskTable] },
    {
      title: "Per merged line and PR",
      metrics: eff,
      notes: mergedNoUsage.length ? [`Merged tasks without usage are left out here: ${mergedNoUsage.join(", ")}.`] : []
    },
    {
      title: "By model",
      tables: [{ columns: ["Model", "Runs", "Input tokens", "Output tokens", "Wall time (s)"], rows: modelRows }]
    },
    {
      title: "By effort",
      metrics: [
        unavailable(
          "Tokens by effort",
          "the effort of a run is not recorded on events (only the configured effort, which can change between runs)"
        )
      ]
    },
    {
      title: "Rework, conflicts and failed runs",
      metrics: shareMetrics,
      tables: [
        { title: "Runs by category", columns: ["Category", "Runs", "Tokens", "Wall time (s)"], rows: rowsByCat }
      ],
      notes: [
        "Each run is counted once: failed (timeout, usage limit, error, unresolved conflict) before conflict (resolvers and builder or reviewer runs after a conflict send-back) before rework (runs after a review send-back)."
      ]
    }
  ];
  if (noUsage.length)
    notes.push(
      `${noUsage.length} task(s) have no recorded usage (they ran before metrics existed) and are not counted as zero cost: ${noUsage.join(", ")}.`
    );
  return { title, notes, sections };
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
    for (const { section: section2, metric } of missing) lines.push(`- ${section2} / ${metric.name}: ${reasonOf(metric)}`);
    lines.push("");
  }
  return lines.join("\n").replace(/\n+$/, "\n");
}

// packages/meta/src/commands/cost.ts
var summary = "Reports what the factory spends to deliver: tokens and wall time per task, line, PR, model and waste.";
var bundleDir = path4.dirname(fileURLToPath(import.meta.url));
try {
  const args = parseArgs(process.argv.slice(2), [], { bundleDir });
  if (args.help) {
    process.stdout.write(helpText("node packages/meta/dist/cost.mjs", summary, []));
  } else {
    const ev = readEvents(args.factory);
    const tasks = readTasks(args.factory).map((t) => ({ name: t.name, status: t.status }));
    const report = buildCostReport({ events: ev.events, tasks, eventsReason: ev.reason });
    process.stdout.write(args.json ? renderJson(report) : renderMarkdown(report));
  }
} catch (e) {
  console.error(e instanceof ArgError ? `${e.message}
` : `cost: ${e.message}
`);
  process.exitCode = 1;
}
