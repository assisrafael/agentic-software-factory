// packages/sf/src/sf-planner.ts
import fs5 from "node:fs";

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

// packages/core/src/tasks/write.ts
import fs from "node:fs";
import path from "node:path";
var seq = 0;
function createTaskFile(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.${seq++}.tmp`);
  try {
    fs.writeFileSync(tmp, content, { mode: 420 });
    fs.linkSync(tmp, file);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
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
var depRefs = (t) => {
  const d = t.fm.depends_on;
  return (Array.isArray(d) ? d : d ? [d] : []).map(String);
};
var resolveDep = (tasks, ref) => tasks.find((x) => x.name === ref) ?? tasks.find((x) => x.name.startsWith(`${ref}-`)) ?? null;

// packages/core/src/tasks/validate.ts
import fs3 from "node:fs";
import path3 from "node:path";
var NAME_PART = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
var FORBIDDEN_SECTION = /^##?\s+(Log|Result|Review)\b/im;
var TASK_NUM = /^[A-Za-z0-9]+-(\d{4})-/;
function slugify(title) {
  const kebab = title.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-");
  let start = 0;
  let end = kebab.length;
  while (start < end && kebab[start] === "-") start++;
  while (end > start && kebab[end - 1] === "-") end--;
  let out = kebab.slice(start, end).slice(0, 48);
  while (out.endsWith("-")) out = out.slice(0, -1);
  return out;
}
function nextTaskNumber(tasksDir2) {
  let max = 0;
  if (fs3.existsSync(tasksDir2))
    for (const f of fs3.readdirSync(tasksDir2)) {
      const m = TASK_NUM.exec(f);
      if (m && f.endsWith(".md")) max = Math.max(max, Number(m[1]));
    }
  return max + 1;
}
var oneLine = (s) => typeof s === "string" && s.trim() !== "" && !/[\r\n]/.test(s);
function section(label, v) {
  if (typeof v !== "string" || !v.trim()) return `${label} is empty`;
  if (FORBIDDEN_SECTION.test(v)) return `${label} must not contain a "## Log", "## Result" or "## Review" section`;
  if (/^#{1,2}\s/m.test(v)) return `${label} must not contain "#" or "##" headings (use "###" or lower)`;
  return null;
}
function reaches(tasks, from, target) {
  const seen = /* @__PURE__ */ new Set();
  const stack = [...from];
  while (stack.length) {
    const ref = stack.pop();
    if (ref === target) return true;
    const t = resolveDep(tasks, ref);
    if (!t || seen.has(t.name)) continue;
    seen.add(t.name);
    stack.push(...depRefs(t));
  }
  return false;
}
function validateNewTask(ctx, project, input, number) {
  const fail = (error) => ({ ok: false, error });
  if (!project.id || !/^[A-Za-z0-9]+$/.test(project.id)) return fail(`project ${project.name} has no valid id`);
  if (!oneLine(input.title)) return fail("title is empty or has several lines");
  if (input.status !== void 0 && input.status !== "todo")
    return fail(`status is always "todo" for a new task (got "${input.status}")`);
  const human = input.assignee !== void 0;
  if (human && input.assignee !== "human") return fail(`assignee can only be "human" (got "${input.assignee}")`);
  if (input.check !== void 0 && !human) return fail("check is only for human tasks (assignee: human)");
  if (input.check !== void 0 && !oneLine(input.check)) return fail("check must be one non-empty line");
  if (input.repo !== void 0) {
    if (human) return fail("a human task has no repo");
    if (path3.isAbsolute(input.repo) || /^[A-Za-z]:[\\/]/.test(input.repo) || /^[~\\]/.test(input.repo))
      return fail(`repo must be a folder name under .repos/ or ".", never a path (got "${input.repo}")`);
    if (input.repo !== "." && !NAME_PART.test(input.repo))
      return fail(`repo must be a folder name under .repos/ or "." (got "${input.repo}")`);
    if (input.repo.includes("..")) return fail(`repo must be a folder name under .repos/ or "." (got "${input.repo}")`);
  }
  for (const t of input.touches ?? [])
    if (!oneLine(t) || /[,[\]]/.test(t))
      return fail(`touches entry "${t}" is empty or has a comma, bracket or newline`);
  for (const [label, v] of [
    ["Goal", input.goal],
    ["Details", input.details],
    ["Acceptance criteria", input.acceptance]
  ]) {
    const bad = section(label, v);
    if (bad) return fail(bad);
  }
  const slug = slugify(input.title);
  if (!slug) return fail("title has no letters or digits to build the file name from");
  const dir = path3.join(project.dir, "tasks");
  const num = number ?? nextTaskNumber(dir);
  if (num > 9999) return fail("the project has no task numbers left");
  const name = `${project.id}-${String(num).padStart(4, "0")}-${slug}`;
  const file = path3.join(dir, `${name}.md`);
  if (path3.dirname(path3.resolve(file)) !== path3.resolve(dir)) return fail("the task file would be outside the project");
  const tasks = listTasks(ctx);
  const own = tasks.filter((t) => t.project?.name === project.name);
  const deps = [];
  for (const ref of input.depends_on ?? []) {
    if (!NAME_PART.test(ref)) return fail(`depends_on entry "${ref}" is not a task name`);
    const hit = resolveDep(own, ref) ?? tasks.find((t) => t.name === ref);
    if (!hit) return fail(`depends_on "${ref}" is not a task of this project nor an existing task by name`);
    if (hit.name === name) return fail(`task depends on itself ("${ref}")`);
    deps.push(ref);
  }
  if (reaches(tasks, deps, name)) return fail(`depends_on would create a cycle through ${name}`);
  const fm = [
    "status: todo",
    ...human ? ["assignee: human"] : [],
    ...input.repo !== void 0 ? [`repo: ${input.repo}`] : [],
    `depends_on: [${deps.join(", ")}]`,
    ...input.touches?.length ? [`touches: [${input.touches.map((t) => t.trim()).join(", ")}]`] : [],
    ...input.check !== void 0 ? [`check: ${input.check.trim()}`] : []
  ];
  const text = `---
${fm.join("\n")}
---

# ${input.title.trim()}

## Goal
${input.goal.trim()}

## Details
${input.details.trim()}

## Acceptance criteria
${input.acceptance.trim()}
`;
  return { ok: true, name, file, text };
}
function addTask(ctx, projectName, input) {
  if (!NAME_PART.test(projectName)) return { ok: false, error: `"${projectName}" is not a project name` };
  const project = listProjects(ctx).find((p) => p.name === projectName);
  if (!project) return { ok: false, error: `no project "${projectName}"` };
  let number;
  for (let attempt = 0; attempt < 5; attempt++) {
    const r2 = validateNewTask(ctx, project, input, number);
    if (!r2.ok) return r2;
    try {
      createTaskFile(r2.file, r2.text);
      return r2;
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
      number = nextTaskNumber(path3.dirname(r2.file));
    }
  }
  return { ok: false, error: "could not find a free task number" };
}

// packages/sf/src/journal.ts
import fs4 from "node:fs";
import path4 from "node:path";
var ROLES = ["builder", "reviewer", "resolver", "planner"];
var isRole = (s) => ROLES.includes(String(s));
var MAX_LINE_BYTES = 4096;
var MAX_TEXT = 2e3;
var MAX_REF = 300;
var SEVERITIES = ["must-fix", "nit", "info"];
var VERDICTS = ["approved", "changes_requested"];
var ENTRY_TYPES = {
  log: { required: ["text"], optional: [] },
  assumption: { required: ["text"], optional: [] },
  finding: { required: ["severity", "text"], optional: ["file", "line"] },
  verdict: { required: ["verdict", "sha"], optional: [] },
  result: { required: ["summary"], optional: ["pr"] },
  blocked: { required: ["reason"], optional: [] }
};
var FIELD_KIND = {
  text: "text",
  summary: "text",
  reason: "text",
  file: "ref",
  pr: "ref",
  sha: "ref",
  line: "line",
  severity: "severity",
  verdict: "verdict"
};
var ENVELOPE = ["type", "ts", "run", "role"];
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
function validateEntry(e) {
  if (!e || typeof e !== "object" || Array.isArray(e)) return "not an object";
  const o = e;
  const spec = typeof o.type === "string" ? ENTRY_TYPES[o.type] : void 0;
  if (!spec) return `unknown entry type ${JSON.stringify(o.type)}`;
  for (const k of ["ts", "run"]) if (typeof o[k] !== "string" || !o[k]) return `missing ${k}`;
  if (!isRole(o.role)) return "missing or unknown role";
  for (const k of Object.keys(o))
    if (!ENVELOPE.includes(k) && !spec.required.includes(k) && !spec.optional.includes(k))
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
function appendEntry(journal, entry) {
  const line = JSON.stringify(entry);
  if (Buffer.byteLength(line) > MAX_LINE_BYTES) throw new Error(`entry is larger than ${MAX_LINE_BYTES} bytes`);
  fs4.mkdirSync(path4.dirname(journal), { recursive: true });
  let prefix = "";
  try {
    const fd = fs4.openSync(journal, "r");
    try {
      const size = fs4.fstatSync(fd).size;
      if (size > 0) {
        const b = Buffer.alloc(1);
        fs4.readSync(fd, b, 0, 1, size - 1);
        if (b[0] !== 10) prefix = "\n";
      }
    } finally {
      fs4.closeSync(fd);
    }
  } catch {
  }
  fs4.appendFileSync(journal, `${prefix}${line}
`, { mode: 420 });
}

// packages/sf/src/agent-cli.ts
var FLAGS = {
  text: "text",
  severity: "severity",
  file: "file",
  line: "line",
  verdict: "verdict",
  sha: "sha",
  summary: "summary",
  pr: "pr",
  reason: "reason"
};
var TEXT_FIELDS = ["text", "summary", "reason"];
var IGNORED = ["task", "project", "role", "run", "journal"];
var usage = (role) => isRole(role) ? ROLE_VERBS[role].map((v) => {
  const s = ENTRY_TYPES[v];
  return `  ${v} ${s.required.map((f) => `--${f} <${f}>`).join(" ")}${s.optional.map((f) => ` [--${f} <${f}>]`).join("")}`;
}).join("\n") : `roles: ${Object.keys(ROLE_VERBS).join(", ")}`;
function runAgentCli(argv, io) {
  const refuse = (msg) => ({ code: 2, out: `refused: ${msg}
` });
  const [roleArg, verb, ...rest] = argv;
  if (!roleArg || !isRole(roleArg)) return refuse(`first argument is a role (${Object.keys(ROLE_VERBS).join("|")})`);
  const role = roleArg;
  if (!verb) return refuse(`give a verb:
${usage(role)}`);
  if (!ROLE_VERBS[role].includes(verb)) return refuse(`a ${role} cannot use "${verb}"; allowed:
${usage(role)}`);
  const { FACTORY_TASK: task, FACTORY_ROLE: envRole, FACTORY_RUN: run, FACTORY_JOURNAL: journal } = io.env;
  if (!task || !run || !journal)
    return refuse("FACTORY_TASK, FACTORY_RUN and FACTORY_JOURNAL are not set; this is not a dispatched agent");
  if (envRole !== role) return refuse(`this agent is a ${envRole ?? "?"}, not a ${role}`);
  const spec = ENTRY_TYPES[verb];
  const fields = {};
  const plain = [];
  const notes = [];
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    const m = a.match(/^--([a-z-]+)(?:=([\s\S]*))?$/);
    if (!m) {
      plain.push(a);
      continue;
    }
    const name = m[1];
    const value = m[2] !== void 0 ? m[2] : rest[++i];
    if (IGNORED.includes(name)) {
      notes.push(`--${name} ignored (the environment decides the task)`);
      continue;
    }
    const field = FLAGS[name];
    if (!field || !(spec.required.includes(field) || spec.optional.includes(field)))
      return refuse(`--${name} is not a flag of ${verb}:
${usage(role)}`);
    if (value === void 0) return refuse(`--${name} needs a value`);
    fields[field] = field === "line" ? Number(value) : value;
  }
  for (const f of TEXT_FIELDS) if (fields[f] === "-") fields[f] = io.stdin().replace(/\s+$/, "");
  const textField = TEXT_FIELDS.find((f) => spec.required.includes(f));
  if (plain.length && textField && fields[textField] === void 0) fields[textField] = plain.join(" ");
  else if (plain.length) return refuse(`unexpected argument "${plain[0]}"`);
  const entry = { type: verb, ts: (io.now?.() ?? /* @__PURE__ */ new Date()).toISOString(), run, role, ...fields };
  const bad = validateEntry(entry);
  if (bad) return refuse(bad);
  try {
    appendEntry(journal, entry);
  } catch (e) {
    return refuse(
      e instanceof Error && /larger than/.test(e.message) ? `entry is larger than ${MAX_LINE_BYTES} bytes` : `cannot write the journal: ${e instanceof Error ? e.message : String(e)}`
    );
  }
  return { code: 0, out: `${[`ok: ${verb} recorded`, ...notes].join("; ")}
` };
}

// packages/sf/src/planner-cli.ts
var VERBS = [...ROLE_REGISTRY.planner.direct, ...ROLE_REGISTRY.planner.journal];
var plannerUsage = `  task add --title <title> [--repo <name|.>] [--depends-on <a,b>] [--touches <a,b>] [--assignee human] [--check <cmd>]
           --goal <text> --details <text> --acceptance <text>   (one text may be "-": read from stdin;
           or --body - with "## Goal", "## Details" and "## Acceptance criteria" sections on stdin)
  log <text>
  assumption <text>`;
var FLAGS2 = ["title", "repo", "depends-on", "touches", "assignee", "check", "goal", "details", "acceptance", "body"];
var IGNORED2 = ["task", "project", "role", "run", "journal", "status-note"];
var list = (v) => v.split(",").map((x) => x.trim()).filter(Boolean);
function parseBody(text) {
  const out = {};
  let key = null;
  for (const line of text.split("\n")) {
    const m = /^## (Goal|Details|Acceptance criteria)\s*$/.exec(line);
    if (m) {
      key = m[1] === "Acceptance criteria" ? "acceptance" : m[1].toLowerCase();
      out[key] = "";
    } else if (key) out[key] += `${line}
`;
    else if (line.trim()) throw new Error(`--body: text before the first section: "${line.trim().slice(0, 40)}"`);
  }
  return out;
}
function runPlannerCli(argv, io) {
  const refuse = (msg) => ({
    code: 2,
    out: `refused: ${msg}
`
  });
  const [a, b, ...more] = argv;
  if (a !== "task") return runAgentCli(["planner", ...argv], io);
  if (b !== "add") return refuse(`a planner can only "task add"; allowed:
${VERBS.join(", ")}
${plannerUsage}`);
  const { FACTORY_TASK: project, FACTORY_ROLE: role, FACTORY_RUN: run, FACTORY_JOURNAL: journal } = io.env;
  const control = io.env.FACTORY_CONTROL;
  if (!project || !run || !journal || !control)
    return refuse(
      "FACTORY_TASK, FACTORY_RUN, FACTORY_JOURNAL and FACTORY_CONTROL are not set; this is not a dispatched planner"
    );
  if (role !== "planner") return refuse(`this agent is a ${role ?? "?"}, not a planner`);
  const v = {};
  const notes = [];
  for (let i = 0; i < more.length; i++) {
    const m = more[i].match(/^--([a-z-]+)(?:=([\s\S]*))?$/);
    if (!m) return refuse(`unexpected argument "${more[i]}"`);
    const name = m[1];
    const value = m[2] !== void 0 ? m[2] : more[++i];
    if (IGNORED2.includes(name)) {
      notes.push(`--${name} ignored (the environment decides the project)`);
      continue;
    }
    if (!FLAGS2.includes(name)) return refuse(`--${name} is not a flag of task add:
${plannerUsage}`);
    if (value === void 0) return refuse(`--${name} needs a value`);
    v[name] = v[name] !== void 0 && (name === "depends-on" || name === "touches") ? `${v[name]},${value}` : value;
  }
  let stdin = null;
  const readStdin = () => stdin ??= io.stdin();
  try {
    if (v.body === "-") {
      for (const [k, t] of Object.entries(parseBody(readStdin()))) if (v[k] === void 0) v[k] = t;
      delete v.body;
    } else if (v.body !== void 0) return refuse('--body only takes "-" (stdin)');
    const dashed = ["goal", "details", "acceptance"].filter((k) => v[k] === "-");
    if (dashed.length > 1)
      return refuse('only one of --goal/--details/--acceptance can be "-"; use --body - for several sections');
    for (const k of dashed) v[k] = readStdin();
  } catch (e) {
    return refuse(e instanceof Error ? e.message : String(e));
  }
  const input = {
    title: v.title ?? "",
    goal: v.goal ?? "",
    details: v.details ?? "",
    acceptance: v.acceptance ?? "",
    ...v.repo !== void 0 ? { repo: v.repo } : {},
    ...v["depends-on"] !== void 0 ? { depends_on: list(v["depends-on"]) } : {},
    ...v.touches !== void 0 ? { touches: list(v.touches) } : {},
    ...v.assignee !== void 0 ? { assignee: v.assignee } : {},
    ...v.check !== void 0 ? { check: v.check } : {}
  };
  let r2;
  try {
    r2 = addTask({ control }, project, input);
  } catch (e) {
    return refuse(`cannot write the task: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (!r2.ok) return refuse(r2.error);
  try {
    appendEntry(journal, {
      type: "log",
      ts: (/* @__PURE__ */ new Date()).toISOString(),
      run,
      role: "planner",
      text: `added task ${r2.name}`
    });
  } catch {
  }
  return { code: 0, out: `${[`ok: added ${r2.name}`, ...notes].join("; ")}
` };
}

// packages/sf/src/sf-planner.ts
var r = runPlannerCli(process.argv.slice(2), {
  env: process.env,
  stdin: () => fs5.readFileSync(0, "utf8")
});
(r.code ? process.stderr : process.stdout).write(r.out);
process.exitCode = r.code;
