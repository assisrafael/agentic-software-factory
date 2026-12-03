// packages/sf/src/sf-resolver.ts
import fs2 from "node:fs";

// packages/sf/src/journal.ts
import fs from "node:fs";
import path from "node:path";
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
  fs.mkdirSync(path.dirname(journal), { recursive: true });
  let prefix = "";
  try {
    const fd = fs.openSync(journal, "r");
    try {
      const size = fs.fstatSync(fd).size;
      if (size > 0) {
        const b = Buffer.alloc(1);
        fs.readSync(fd, b, 0, 1, size - 1);
        if (b[0] !== 10) prefix = "\n";
      }
    } finally {
      fs.closeSync(fd);
    }
  } catch {
  }
  fs.appendFileSync(journal, `${prefix}${line}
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

// packages/sf/src/sf-resolver.ts
var r = runAgentCli(["resolver", ...process.argv.slice(2)], {
  env: process.env,
  stdin: () => fs2.readFileSync(0, "utf8")
});
(r.code ? process.stderr : process.stdout).write(r.out);
process.exitCode = r.code;
