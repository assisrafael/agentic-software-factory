// packages/sf/src/metrics.ts
import fs9 from "node:fs";

// packages/core/src/config/defaults.ts
var EFFORTS = ["low", "medium", "high", "xhigh", "max"];
var AGENT_CONFIG_PATHS = [
  ".claude/**",
  ".mcp.json",
  "**/CLAUDE.md",
  "**/CLAUDE.local.md",
  "packages/sf/rules/**"
];
var DEFAULTS = {
  dispatcher: {
    poll_interval_minutes: 1,
    max_parallel_workers: 3,
    stale_doing_hours: 2,
    freeze_gap_minutes: 30,
    paused: false,
    command_timeout_seconds: 120,
    min_free_mb: 256,
    max_pass_failures: 10,
    exit_when_idle: false,
    max_network_calls: 4,
    max_heavy_commands: 1
  },
  git: { branch_prefix: "task/", worktree_dir: ".worktrees", open_pr: true, draft_pr: false, base_branch: null },
  recovery: {
    enabled: true,
    max_retries: 3,
    backoff_minutes: 10,
    breaker_failures: 3,
    breaker_minutes: 30,
    sync_base_before_rework: true,
    ci_heal: { enabled: true, mode: "propose", daily_limit: 3, max_reruns: 2 }
  },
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
      ".oxlintrc.json",
      "**/.gitattributes",
      ...AGENT_CONFIG_PATHS
    ],
    pr_method: "squash"
  },
  forge: { forgejo: {} },
  feedback: { authors: "collaborators" },
  tracker: {
    enabled: false,
    label: "factory",
    authors: "collaborators",
    status_labels: {
      todo: "factory:todo",
      doing: "factory:doing",
      review: "factory:review",
      done: "factory:done",
      blocked: "factory:blocked"
    },
    priority_labels: {
      low: "priority:low",
      medium: "priority:medium",
      high: "priority:high",
      critical: "priority:critical"
    }
  },
  human: {
    check_timeout_seconds: 20,
    check_allow: [
      "gh api",
      "gh repo view",
      "gh run list",
      "git ls-remote",
      "test ",
      "[ ",
      "curl -fsS",
      "dig",
      "nslookup"
    ]
  },
  planner: { model: null, effort: null, max_minutes: 20 },
  resolver: { model: null, effort: null, max_minutes: 20 },
  scheduler: {
    overlap: "serialize",
    scout: true,
    max_parallel_scouts: 2,
    scout_minutes: 5,
    scout_model: null,
    scout_effort: null,
    ignore: ["**/dist/**"],
    soft_paths: ["**/README.md", "**/*.md", "**/test/**"]
  },
  ci: { max_rounds: 3, required_checks: [], start_wait_minutes: 30 },
  quality: { gating_workflows: ["CI"] },
  control_sync: {
    mode: "off",
    interval_minutes: 10,
    paths: ["tasks/", "projects/", "ideas/"],
    author_name: null,
    author_email: null
  },
  setup: {},
  fixups: {},
  budget: { default_max_tokens: null, default_max_usd: null, weekly_usage_guard_pct: null },
  status_line: { disk_warn_mb: 51200, disk_alert_mb: 20480, usage_7d_pct: 70 },
  retention: {
    logs_days: 30,
    events_max_mb: 20,
    tmp_sweep: true,
    tmp_sweep_hours: 2,
    tmp_sweep_patterns: ["sf-*", "core-tasks-*", "journal-*"]
  },
  reviewer: {
    enabled: true,
    max_parallel_reviewers: 2,
    max_rework_rounds: 2,
    max_review_minutes: 30,
    run_checks: "when_no_ci",
    model: null,
    effort: null
  },
  auditor: { model: "opus", effort: "high", max_minutes: 30, max_parallel_auditors: 1 },
  gardener: {
    model: "sonnet",
    effort: "low",
    max_tokens: 2e5,
    max_files: 5,
    max_changed_lines: 150,
    pr_timeout_days: 7,
    tools: {},
    forbidden_paths: {},
    checks: {},
    coverage: {}
  },
  workers: {
    run_tests: true,
    on_ambiguity: "assume",
    max_task_hours: 4,
    max_parallel_builders: null,
    claude_command: "claude",
    model: null,
    effort: null,
    permission_mode: "auto",
    allowed_tools: null
  }
};

// packages/core/src/config/load.ts
import fs from "node:fs";

// packages/core/src/redact.ts
var R = "[redacted]";
var PATTERNS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\bgithub_pat_[A-Za-z0-9_]{10,}/g,
  /\bgh[pousr]_[A-Za-z0-9]{10,}/g,
  /\bsk-ant-[A-Za-z0-9_-]{8,}/g,
  /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g
];
function redact(text, env = process.env) {
  let out = text;
  for (const [name, value] of Object.entries(env)) {
    if (value && value.length >= 8 && /(?:_TOKEN|_SECRET|_KEY)$/.test(name)) out = out.split(value).join(R);
  }
  for (const re of PATTERNS) out = out.replace(re, R);
  out = out.replace(
    /\b(Authorization:?\s*)?\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{6,}/gi,
    (m, a, s) => a || /^Bearer$/i.test(s) ? `${a ?? ""}${s} ${R}` : m
  );
  out = out.replace(/\b([a-z][a-z0-9+.-]*:\/\/)[^\s/@]*@/gi, `$1${R}@`);
  out = out.replace(/([?&;\s](?:access_token|token|auth|key|password)=)[^\s&#"'`]+/gi, `$1${R}`);
  return out;
}

// packages/core/src/config/forge.ts
function address(value) {
  if (typeof value !== "string" || !/^https?:\/\/[^/]/i.test(value)) return null;
  let u;
  try {
    u = new URL(value);
  } catch {
    return null;
  }
  if (u.username || u.password || u.search || u.hash) return null;
  return u.href.replace(/\/+$/, "");
}
function checkForge(cfg, warnings) {
  const forge = cfg.forge;
  for (const k of Object.keys(forge))
    if (k !== "forgejo") {
      warnings.push(`config: unknown key forge.${redact(k)} (expected forgejo); ignoring it`);
      delete forge[k];
    }
  let map = forge.forgejo;
  if (map === null || map === "{}") map = {};
  if (typeof map !== "object" || Array.isArray(map)) {
    warnings.push("config: forge.forgejo must be a map of API address to web address; ignoring it");
    map = {};
  }
  const hosts = {};
  const taken = /* @__PURE__ */ new Set();
  for (const [key, value] of Object.entries(map)) {
    const api = address(key);
    const web = value === null ? api : address(value);
    const ignore = (why) => warnings.push(`config: forge.forgejo entry "${redact(key)}" ${why}; ignoring it`);
    if (!api) ignore("must start with a quoted http(s) address without a user, password or query");
    else if (!web) ignore("has a web address that is not an http(s) address without a user, password or query");
    else if (taken.has(api) || taken.has(web)) ignore("repeats an address of another host");
    else {
      hosts[api] = web;
      taken.add(api).add(web);
    }
  }
  forge.forgejo = hosts;
}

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
  const loaded = Object.assign(cfg, { warnings: readInto(cfg, text) });
  checkForge(loaded, loaded.warnings);
  checkEfforts(loaded);
  checkLimits(loaded);
  checkTimingAndBudget(loaded);
  checkPolicies(loaded);
  checkControlSync(loaded);
  checkCiAndHuman(loaded);
  checkRepoMaps(loaded);
  checkTracker(loaded);
  checkTrackerLabels(loaded);
  checkGardener(loaded);
  return cfg;
}
function readInto(cfg, text) {
  const sections = cfg;
  const unread = [];
  let section = null;
  let sub = null;
  for (const raw of text.split("\n")) {
    const line = stripComment(raw).replace(/\s+$/, "");
    if (!line.trim()) continue;
    const m = line.match(/^(\s*)([A-Za-z0-9_]+|"[^"]+"|'[^']+'|[A-Za-z0-9_.-]+):\s*(.*)$/);
    if (!m) {
      if (section === "forge" && /^\s/.test(line))
        unread.push(`config: forge: cannot read "${redact(line.trim())}"; ignoring it (see config.example.yml)`);
      continue;
    }
    const indent = m[1];
    const rawKey = m[2];
    const key = /^(["']).*\1$/.test(rawKey) ? rawKey.slice(1, -1) : rawKey;
    const value = m[3];
    if (indent.length === 0 && value === "") {
      section = key;
      sub = null;
      sections[section] ??= {};
      continue;
    }
    if (section && indent.length > 0)
      sub = setNested(sections[section], sub, key, value, indent.length);
  }
  return unread;
}
function setNested(sec, sub, key, value, indent) {
  if (value === "") {
    const cur = sec[key];
    if (cur !== null && typeof cur === "object" && !Array.isArray(cur)) return key;
  }
  const subPad = sub && typeof sec[sub] === "object" ? sec[sub] : null;
  if (subPad && indent >= 4) {
    subPad[key] = parseScalar(value);
    return sub;
  }
  sec[key] = parseScalar(value);
  return null;
}
function checkEfforts(cfg) {
  for (const [sec, key] of [
    ["workers", "effort"],
    ["reviewer", "effort"],
    ["planner", "effort"],
    ["gardener", "effort"]
  ]) {
    const target = cfg[sec];
    const v = target[key];
    if (v != null && !EFFORTS.includes(String(v))) {
      cfg.warnings.push(`config: ${sec}.${key} is "${v}", expected one of ${EFFORTS.join(", ")}; ignoring it`);
      target[key] = null;
    }
  }
}
function checkLimits(cfg) {
  {
    const n = cfg.workers.max_parallel_builders;
    if (n != null && (typeof n !== "number" || !Number.isInteger(n) || n < 1)) {
      cfg.warnings.push(
        "config: workers.max_parallel_builders must be a whole number of 1 or more or null; using null"
      );
      cfg.workers.max_parallel_builders = null;
    }
  }
  for (const k of ["max_network_calls", "max_heavy_commands"]) {
    const n = cfg.dispatcher[k];
    if (typeof n !== "number" || !Number.isInteger(n) || n < 1) {
      cfg.warnings.push(`config: dispatcher.${k} must be a whole number of 1 or more; using ${DEFAULTS.dispatcher[k]}`);
      cfg.dispatcher[k] = DEFAULTS.dispatcher[k];
    }
  }
  for (const k of ["disk_warn_mb", "disk_alert_mb", "usage_7d_pct"]) {
    const n = cfg.status_line[k];
    if (typeof n !== "number" || !Number.isFinite(n) || n < 0) {
      cfg.warnings.push(`config: status_line.${k} must be a number of 0 or more; using ${DEFAULTS.status_line[k]}`);
      cfg.status_line[k] = DEFAULTS.status_line[k];
    }
  }
}
function checkTimingAndBudget(cfg) {
  const fg = cfg.dispatcher.freeze_gap_minutes;
  const poll = Number(cfg.dispatcher.poll_interval_minutes);
  if (typeof fg !== "number" || !Number.isFinite(fg) || fg <= 0) {
    cfg.warnings.push(
      `config: dispatcher.freeze_gap_minutes must be a number of minutes above 0; using ${DEFAULTS.dispatcher.freeze_gap_minutes}`
    );
    cfg.dispatcher.freeze_gap_minutes = DEFAULTS.dispatcher.freeze_gap_minutes;
  } else if (Number.isFinite(poll) && fg < poll) {
    cfg.warnings.push(
      `config: dispatcher.freeze_gap_minutes (${fg}) is below dispatcher.poll_interval_minutes (${poll}); using ${DEFAULTS.dispatcher.freeze_gap_minutes}`
    );
    cfg.dispatcher.freeze_gap_minutes = DEFAULTS.dispatcher.freeze_gap_minutes;
  }
  const guard = cfg.budget.weekly_usage_guard_pct;
  if (guard != null && (typeof guard !== "number" || !Number.isFinite(guard) || guard < 1 || guard > 100)) {
    cfg.warnings.push("config: budget.weekly_usage_guard_pct must be a number from 1 to 100 or null; the guard is off");
    cfg.budget.weekly_usage_guard_pct = null;
  }
}
function checkPolicies(cfg) {
  const heal = cfg.recovery.ci_heal;
  if (!["propose", "auto"].includes(String(heal.mode))) {
    cfg.warnings.push(`config: recovery.ci_heal.mode is "${heal.mode}", expected propose or auto; using propose`);
    heal.mode = "propose";
  }
  for (const k of ["daily_limit", "max_reruns"]) {
    const n = heal[k];
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0) {
      cfg.warnings.push(
        `config: recovery.ci_heal.${k} must be a whole number of 0 or more; using ${DEFAULTS.recovery.ci_heal[k]}`
      );
      heal[k] = DEFAULTS.recovery.ci_heal[k];
    }
  }
  const rc = cfg.reviewer.run_checks;
  if (rc === true) cfg.reviewer.run_checks = "when_no_ci";
  else if (rc === false) cfg.reviewer.run_checks = "never";
  else if (!["always", "when_no_ci", "never"].includes(String(rc))) {
    cfg.warnings.push(`config: reviewer.run_checks is "${rc}", expected always, when_no_ci or never; using when_no_ci`);
    cfg.reviewer.run_checks = "when_no_ci";
  }
  const gw = cfg.quality.gating_workflows;
  if (!Array.isArray(gw) || !gw.every((x) => typeof x === "string")) {
    cfg.warnings.push("config: quality.gating_workflows must be a flow list like [CI]; using the default");
    cfg.quality.gating_workflows = [...DEFAULTS.quality.gating_workflows];
  }
}
function checkControlSync(cfg) {
  const cs = cfg.control_sync;
  if (!["off", "commit", "push"].includes(String(cs.mode))) {
    cfg.warnings.push(`config: control_sync.mode is "${cs.mode}", expected off, commit or push; using off`);
    cs.mode = "off";
  }
  const iv = cs.interval_minutes;
  if (typeof iv !== "number" || !Number.isInteger(iv) || iv < 1) {
    cfg.warnings.push(
      `config: control_sync.interval_minutes must be a whole number of 1 or more; using ${DEFAULTS.control_sync.interval_minutes}`
    );
    cs.interval_minutes = DEFAULTS.control_sync.interval_minutes;
  }
  const cp = cs.paths;
  if (!Array.isArray(cp) || !cp.every((x) => typeof x === "string" && x.trim() !== "")) {
    cfg.warnings.push("config: control_sync.paths must be a flow list like [tasks/, projects/]; using the default");
    cs.paths = [...DEFAULTS.control_sync.paths];
  }
  for (const k of ["author_name", "author_email"]) {
    const v = cs[k];
    if (v != null && (typeof v !== "string" || v.trim() === "")) {
      cfg.warnings.push(`config: control_sync.${k} must be a non-empty text or null; using null`);
      cs[k] = null;
    }
  }
}
function checkCiAndHuman(cfg) {
  const rc2 = cfg.ci.required_checks;
  if (!Array.isArray(rc2) || !rc2.every((x) => typeof x === "string")) {
    cfg.warnings.push("config: ci.required_checks must be a flow list like [checks]; using the default (empty)");
    cfg.ci.required_checks = [];
  }
  const sw = Number(cfg.ci.start_wait_minutes);
  if (!Number.isFinite(sw) || sw < 0) {
    cfg.warnings.push("config: ci.start_wait_minutes must be a number of minutes, 0 or more; using 30");
    cfg.ci.start_wait_minutes = DEFAULTS.ci.start_wait_minutes;
  }
  const allow = cfg.human.check_allow;
  if (!Array.isArray(allow) || !allow.every((x) => typeof x === "string")) {
    cfg.warnings.push('config: human.check_allow must be a flow list like [gh api, "test "]; using the defaults');
    cfg.human.check_allow = [...DEFAULTS.human.check_allow];
  }
}
function checkRepoMaps(cfg) {
  for (const [sec, want] of [
    ["setup", "a command string"],
    ["fixups", "a list like [pnpm format, pnpm build]"]
  ]) {
    const map = cfg[sec];
    for (const [repo, v] of Object.entries(map)) {
      const ok = sec === "setup" ? typeof v === "string" && v.trim() !== "" : Array.isArray(v) && v.every((x) => typeof x === "string");
      if (!ok) {
        if (v !== null) cfg.warnings.push(`config: ${sec}.${repo} must be ${want}; ignoring it`);
        delete map[repo];
      }
    }
  }
}
function checkTracker(cfg) {
  const tr = cfg.tracker;
  if (typeof tr.enabled !== "boolean") {
    cfg.warnings.push("config: tracker.enabled must be true or false; using false");
    tr.enabled = false;
  }
  if (typeof tr.label !== "string" || tr.label.trim() === "") {
    cfg.warnings.push(`config: tracker.label must be a non-empty text; using "${DEFAULTS.tracker.label}"`);
    tr.label = DEFAULTS.tracker.label;
  }
  const au = tr.authors;
  if (!(typeof au === "string" && au.trim() !== "") && !(Array.isArray(au) && au.every((x) => typeof x === "string" && x.trim() !== ""))) {
    cfg.warnings.push(
      "config: tracker.authors must be collaborators, any or a flow list of logins; using collaborators"
    );
    tr.authors = "collaborators";
  }
}
function checkTrackerLabels(cfg) {
  const tr = cfg.tracker;
  for (const sec of ["status_labels", "priority_labels"]) {
    const map = tr[sec];
    const def = DEFAULTS.tracker[sec];
    if (map === null || typeof map !== "object" || Array.isArray(map)) {
      cfg.warnings.push(`config: tracker.${sec} must be a map of name to label; using the defaults`);
      tr[sec] = { ...def };
      continue;
    }
    for (const k of Object.keys(map))
      if (!(k in def)) {
        cfg.warnings.push(
          `config: unknown key tracker.${sec}.${k} (expected ${Object.keys(def).join(", ")}); ignoring it`
        );
        delete map[k];
      }
    for (const [k, d] of Object.entries(def)) {
      const v = map[k];
      if (typeof v !== "string" || v.trim() === "") {
        cfg.warnings.push(`config: tracker.${sec}.${k} must be a non-empty label; using "${d}"`);
        map[k] = d;
      }
    }
  }
  for (const k of Object.keys(tr))
    if (!(k in DEFAULTS.tracker)) {
      cfg.warnings.push(`config: unknown key tracker.${k}; ignoring it`);
      delete tr[k];
    }
  {
    const labels = [tr.label, ...Object.values(tr.status_labels), ...Object.values(tr.priority_labels)];
    if (new Set(labels).size !== labels.length)
      cfg.warnings.push(
        "config: tracker labels (label, status_labels, priority_labels) must all differ from each other"
      );
  }
}
function checkGardener(cfg) {
  for (const k of ["max_tokens", "max_files", "max_changed_lines", "pr_timeout_days"]) {
    const n = cfg.gardener[k];
    if (typeof n !== "number" || !Number.isInteger(n) || n < 1) {
      cfg.warnings.push(`config: gardener.${k} must be a whole number of 1 or more; using ${DEFAULTS.gardener[k]}`);
      cfg.gardener[k] = DEFAULTS.gardener[k];
    }
  }
  for (const sec of ["tools", "forbidden_paths", "checks", "coverage"]) {
    const map = cfg.gardener[sec];
    if (map === null || typeof map !== "object" || Array.isArray(map)) {
      cfg.warnings.push(`config: gardener.${sec} must be a map of repo to a list; ignoring it`);
      cfg.gardener[sec] = {};
      continue;
    }
    const m = map;
    for (const [repo, v] of Object.entries(m)) {
      if (!Array.isArray(v) || !v.every((x) => typeof x === "string")) {
        if (v !== null)
          cfg.warnings.push(`config: gardener.${sec}.${repo} must be a flow list like [a, b]; ignoring it`);
        delete m[repo];
      }
    }
  }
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
  const line = `- ${ts()} ${redact(msg)}`;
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
function appendLogOnceText(text, msg) {
  const idx = text.indexOf("\n## Log");
  if (idx !== -1) {
    const next = text.indexOf("\n## ", idx + 1);
    const lines = text.slice(idx, next === -1 ? text.length : next).split("\n").filter((l) => l.startsWith("- "));
    const last = lines[lines.length - 1];
    if (last !== void 0 && last.replace(/^- \d{4}-\d{2}-\d{2} \d{2}:\d{2} /, "- ") === `- ${redact(msg)}`)
      return text;
  }
  return appendLogText(text, msg);
}
function appendHistoryText(text, line) {
  let out = `${text.trimEnd()}
`;
  if (!out.includes("\n## History")) out += "\n## History\n";
  return `${out}- ${ts()} ${redact(line)}
`;
}
function appendReviewText(text, rawEntry) {
  const entry = redact(rawEntry);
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
function createTaskFile(file, content) {
  fs2.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.${seq++}.tmp`);
  try {
    fs2.writeFileSync(tmp, content, { mode: 420 });
    fs2.linkSync(tmp, file);
  } finally {
    fs2.rmSync(tmp, { force: true });
  }
}
function setFields(file, fields) {
  updateTask(file, [{ set: fields }]);
}
function appendLog(file, msg) {
  updateTask(file, [{ log: msg }]);
}
function appendLogOnce(file, msg) {
  updateTask(file, (text) => appendLogOnceText(text, msg));
}

// packages/core/src/tasks/files.ts
import fs3 from "node:fs";
import path2 from "node:path";

// packages/core/src/tasks/types.ts
var PRIORITIES = ["low", "medium", "high", "critical"];
var PROJECT_STATUSES = ["draft", "planning", "active", "paused", "done", "cancelled"];
var TASK_SOURCES = ["project", "adhoc", "gardener"];
var DEFAULT_TASK_SOURCES = ["project", "adhoc"];

// packages/core/src/tasks/files.ts
var projectsDir = (ctx2) => path2.join(ctx2.control, "projects");
var tasksDir = (ctx2) => path2.join(ctx2.control, "tasks");
var gardenerDir = (ctx2) => path2.join(ctx2.control, ".dispatcher", "gardener");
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
function readTask(full, project = null, source = "adhoc", withText = false) {
  const text = fs3.readFileSync(full, "utf8");
  const file = path2.basename(full);
  return {
    name: file.replace(/\.md$/, ""),
    file: full,
    fm: parseFrontmatter(text),
    title: (text.match(/^# (.+)$/m) || [])[1] || file,
    project,
    source: project ? "project" : source,
    ...withText ? { text } : {}
  };
}
function filesBeforePlanner(ctx2, project) {
  try {
    const file = path2.join(ctx2.control, ".dispatcher", "planners", `${project}.json`);
    const { before } = JSON.parse(fs3.readFileSync(file, "utf8"));
    return Array.isArray(before) ? new Set(before.map(String)) : null;
  } catch {
    return null;
  }
}
function listTasks(ctx2, opts2 = {}) {
  const want = new Set(opts2.sources ?? DEFAULT_TASK_SOURCES);
  const tasks = [];
  if (want.has("project"))
    for (const p of listProjects(ctx2)) {
      const dir = path2.join(p.dir, "tasks");
      const files = mdFiles(dir);
      const before = filesBeforePlanner(ctx2, p.name);
      for (const f of files) {
        const task = readTask(path2.join(dir, f), p, "adhoc", opts2.withText);
        tasks.push(before && !before.has(f) ? { ...task, unplanned: true } : task);
      }
    }
  if (want.has("adhoc")) {
    const adhoc = tasksDir(ctx2);
    for (const f of mdFiles(adhoc)) tasks.push(readTask(path2.join(adhoc, f), null, "adhoc", opts2.withText));
  }
  if (want.has("gardener")) {
    const dir = gardenerDir(ctx2);
    for (const f of mdFiles(dir)) tasks.push(readTask(path2.join(dir, f), null, "gardener", opts2.withText));
  }
  return tasks;
}
var resolveDep = (tasks, ref) => tasks.find((x) => x.name === ref) ?? tasks.find((x) => x.name.startsWith(`${ref}-`)) ?? null;
var findTask = (ctx2, ref, opts2 = {}) => resolveDep(listTasks(ctx2, opts2), String(ref).replace(/\.md$/, ""));

// packages/core/src/tasks/store.ts
function fileTaskStore(ctx2) {
  return {
    list: (opts2) => listTasks(ctx2, opts2),
    read: (file, project, source, withText) => readTask(file, project, source, withText),
    find: (ref, opts2) => findTask(ctx2, ref, opts2),
    setFields,
    appendLog,
    appendLogOnce,
    update: updateTask,
    create: createTaskFile
  };
}

// packages/core/src/tasks/fields.ts
var T = ["task"];
var P = ["project"];
var TP = ["task", "project"];
var TASK_STATUSES = ["todo", "doing", "review", "done", "blocked", "cancelled"];
var REVIEW_VERDICTS = ["pending", "approved", "changes_requested", "sent_back", "failed"];
var REWORK_REASONS = ["review", "human", "ci"];
var MERGE_MODES = ["auto", "manual"];
var OVERLAP_MODES = ["serialize", "off"];
var CI_STATES = ["green", "pending", "red"];
var FIELDS = [
  // identity and planning (people and the planner)
  {
    name: "id",
    scope: P,
    type: "string",
    owner: "human",
    writtenBy: "planner, `sf-planner`",
    description: "Project id: 2 to 6 capital letters, unique, fixed."
  },
  {
    name: "status",
    scope: TP,
    type: "enum",
    values: [...TASK_STATUSES, ...PROJECT_STATUSES.filter((s) => !TASK_STATUSES.includes(s))],
    owner: "dispatcher",
    writtenBy: "dispatcher, builder (via journal), people",
    description: "Task: todo, doing, review, done, blocked, cancelled. Project: draft, planning, active, paused, done, cancelled."
  },
  {
    name: "priority",
    scope: P,
    type: "enum",
    values: PRIORITIES,
    owner: "human",
    writtenBy: "person or planner",
    description: "Project priority; critical is picked first."
  },
  {
    name: "repo",
    scope: T,
    type: "string",
    owner: "human",
    writtenBy: "person or planner",
    description: "Repo the task changes: a folder under `.repos/`, a GitHub URL or `.`. Omitted for research or writing tasks."
  },
  {
    name: "repos",
    scope: P,
    type: "list",
    owner: "human",
    writtenBy: "person or planner",
    description: "Repos the project uses; missing ones are cloned when the project is approved."
  },
  {
    name: "depends_on",
    scope: T,
    type: "list",
    owner: "human",
    writtenBy: "person or planner",
    description: "Task names that must be done first."
  },
  {
    name: "touches",
    scope: T,
    type: "list",
    owner: "agent",
    writtenBy: "person, planner or scout",
    description: "Files, directories or globs the task will edit; overlapping tasks run one at a time."
  },
  {
    name: "assignee",
    scope: T,
    type: "enum",
    values: ["agent", "human"],
    owner: "human",
    writtenBy: "person or planner",
    description: "`human` marks a step only a person can do."
  },
  {
    name: "audit",
    scope: T,
    type: "string",
    owner: "human",
    writtenBy: "person or planner",
    description: "Marks the task as an audit and names its lens, one lowercase word such as `security`. Needs a `repo`; never a human task."
  },
  {
    name: "category",
    scope: T,
    type: "string",
    owner: "agent",
    writtenBy: "gardener",
    description: "Gardener records only: the clean-up category the record belongs to."
  },
  {
    name: "dir_hash",
    scope: T,
    type: "string",
    owner: "agent",
    writtenBy: "gardener",
    description: "Gardener records only: hash of the directory the clean-up covers, to tell when it changed."
  },
  {
    name: "issue",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "tracker import",
    description: "URL of the GitHub issue an imported task came from (`https://github.com/<owner>/<repo>/issues/<n>`)."
  },
  {
    name: "project",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "tracker import",
    description: "Name of the project an imported task belongs to (a folder under `projects/`)."
  },
  {
    name: "check",
    scope: T,
    type: "string",
    owner: "human",
    writtenBy: "person or planner",
    description: "Human tasks only: a shell command whose exit 0 completes the task."
  },
  {
    name: "merge",
    scope: TP,
    type: "enum",
    values: MERGE_MODES,
    owner: "human",
    writtenBy: "person",
    description: "Overrides `merge.mode` for the task or project."
  },
  {
    name: "overlap",
    scope: TP,
    type: "enum",
    values: OVERLAP_MODES,
    owner: "human",
    writtenBy: "person",
    description: "Overrides `scheduler.overlap` for the task or project."
  },
  {
    name: "protected_paths",
    scope: TP,
    type: "list",
    owner: "human",
    writtenBy: "person",
    description: "Globs a PR may not change without a human merge, added to `merge.protected_paths`."
  },
  {
    name: "max_tokens",
    scope: P,
    type: "number",
    owner: "human",
    writtenBy: "person",
    description: "Token budget of the project (input plus output); overrides `budget.default_max_tokens`."
  },
  {
    name: "max_usd",
    scope: P,
    type: "number",
    owner: "human",
    writtenBy: "person",
    description: "Dollar budget of the project (`total_cost_usd` of its agent runs); overrides `budget.default_max_usd`."
  },
  {
    name: "change",
    scope: P,
    type: "enum",
    values: ["draft", "planning"],
    owner: "dispatcher",
    writtenBy: "projects, planner",
    description: "A requested change to an active project: `draft` while it is being written, `planning` once approved."
  },
  // task lifecycle (dispatcher)
  {
    name: "branch",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "builder start",
    description: "The task branch."
  },
  {
    name: "base_sha",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "builder start",
    description: "The base branch commit the task branch started from."
  },
  {
    name: "started",
    scope: T,
    type: "timestamp",
    owner: "dispatcher",
    writtenBy: "builder start",
    description: "When the builder last started."
  },
  {
    name: "updated",
    scope: T,
    type: "timestamp",
    owner: "dispatcher",
    writtenBy: "every writer",
    description: "When the dispatcher last changed the task; `stale_doing_hours` counts from it."
  },
  {
    name: "pr",
    scope: T,
    type: "string",
    owner: "agent",
    writtenBy: "builder (`sf-builder result --pr`)",
    description: "URL of the pull request."
  },
  {
    name: "resume",
    scope: T,
    type: "boolean",
    owner: "dispatcher",
    writtenBy: "project resume, builder start",
    description: "The task was running when its project was paused; the builder continues instead of restarting."
  },
  {
    name: "scouted",
    scope: T,
    type: "boolean",
    owner: "dispatcher",
    writtenBy: "scout",
    description: "A scout already guessed `touches` (or failed); it is not scouted again."
  },
  {
    name: "blocked_reason",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "dispatcher, journal",
    description: "Code explaining `status: blocked` (see docs/TAXONOMY.md); cleared when the task leaves `blocked`."
  },
  {
    name: "blocked_detail",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "dispatcher, journal",
    description: "First line of the detail behind `blocked_reason` (redacted, capped), captured when the task is blocked; cleared when it leaves `blocked`."
  },
  {
    name: "done_via",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "finish, journal, human tasks",
    description: "Why the task is `done`: `merged_by_dispatcher`, `merged_by_person`, `delivered`, `check_passed` or `done_by_hand` (see docs/TAXONOMY.md)."
  },
  {
    name: "blocked_dep",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "pass",
    description: "The cancelled dependency that blocked the task."
  },
  // retries (self-healing)
  {
    name: "retries",
    scope: T,
    type: "number",
    owner: "dispatcher",
    writtenBy: "builder",
    description: "Automatic builder retries after a transient failure; reset when the task reaches review."
  },
  {
    name: "publish_failures",
    scope: T,
    type: "number",
    owner: "dispatcher",
    writtenBy: "builder",
    description: "Consecutive passes in which publishing the branch (push, PR create or edit) failed; at `recovery.max_retries` the task blocks as `publish_failed`. Reset to 0 on success."
  },
  {
    name: "nudged",
    scope: T,
    type: "boolean",
    owner: "dispatcher",
    writtenBy: "builder",
    description: "The builder ended ok without reporting `result` or `blocked` and was resumed once with a nudge; a second such exit blocks. Cleared when the task reaches review."
  },
  {
    name: "retry_after",
    scope: T,
    type: "number",
    owner: "dispatcher",
    writtenBy: "builder",
    description: "Epoch milliseconds before which a retry does not start (backoff)."
  },
  {
    name: "review_retries",
    scope: T,
    type: "number",
    owner: "dispatcher",
    writtenBy: "reviewer",
    description: "Automatic re-reviews after a transient reviewer failure."
  },
  // review and rework
  {
    name: "review_verdict",
    scope: T,
    type: "enum",
    values: REVIEW_VERDICTS,
    owner: "agent",
    writtenBy: "reviewer (journal), dispatcher",
    description: "Outcome of the latest review."
  },
  {
    name: "reviewed_sha",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "reviewer, merge",
    description: "The branch tip that was last reviewed."
  },
  {
    name: "rework_round",
    scope: T,
    type: "number",
    owner: "dispatcher",
    writtenBy: "reviewer, feedback",
    description: "Rework rounds sent back by review or human feedback."
  },
  {
    name: "rework_reason",
    scope: T,
    type: "enum",
    values: REWORK_REASONS,
    owner: "dispatcher",
    writtenBy: "reviewer, feedback, merge",
    description: "Why the task went back to the builder."
  },
  {
    name: "feedback_at",
    scope: T,
    type: "timestamp",
    owner: "dispatcher",
    writtenBy: "feedback",
    description: "Time of the latest PR feedback already handled."
  },
  {
    name: "feedback_threads",
    scope: T,
    type: "list",
    owner: "dispatcher",
    writtenBy: "feedback",
    description: "Ids of the PR review threads already sent to the builder."
  },
  {
    name: "feedback_summary",
    scope: T,
    type: "boolean",
    owner: "dispatcher",
    writtenBy: "feedback",
    description: "A summary comment is owed on the PR once the rework is approved (forge without thread replies)."
  },
  // merge and CI
  {
    name: "conflict_round",
    scope: T,
    type: "number",
    owner: "dispatcher",
    writtenBy: "merge",
    description: "Resolver rounds spent on merge conflicts."
  },
  {
    name: "merge_attempts",
    scope: T,
    type: "number",
    owner: "dispatcher",
    writtenBy: "merge",
    description: "Failed merge attempts; `merge.max_attempts` blocks the task."
  },
  {
    name: "human_merge",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "merge",
    description: "Protected files that hold the PR for a human merge."
  },
  {
    name: "human_hold",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "merge",
    description: "Why the approved PR waits for a person (`merge: manual`, `protected path` or both); set once the PR carries the human-merge label."
  },
  {
    name: "ci_state",
    scope: T,
    type: "enum",
    values: CI_STATES,
    owner: "dispatcher",
    writtenBy: "merge",
    description: "State of the PR checks at the last pass."
  },
  {
    name: "ci_round",
    scope: T,
    type: "number",
    owner: "dispatcher",
    writtenBy: "merge",
    description: "Rework rounds caused by red CI; `ci.max_rounds` blocks the task."
  },
  {
    name: "ci_rerun_sha",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "merge",
    description: "The tip whose failed CI jobs were already rerun once."
  },
  {
    name: "ci_rerun_at",
    scope: T,
    type: "number",
    owner: "dispatcher",
    writtenBy: "merge",
    description: "Epoch milliseconds of that rerun."
  },
  {
    name: "ci_heal_reruns",
    scope: T,
    type: "number",
    owner: "dispatcher",
    writtenBy: "merge",
    description: "Free re-runs (infra or flaky verdict) done at this tip; `recovery.ci_heal.max_reruns` caps them."
  },
  {
    name: "rework_sync_tries",
    scope: T,
    type: "number",
    owner: "dispatcher",
    writtenBy: "pass",
    description: "Resolver runs started to merge the base branch before a rework builder (not a round counter)."
  },
  {
    name: "ci_format_free",
    scope: T,
    type: "number",
    owner: "dispatcher",
    writtenBy: "merge",
    description: "Format-only CI rework rounds already given for free (the first one does not count as a CI round)."
  },
  {
    name: "ci_signature",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "ci-heal",
    description: "On a fix task filed for red CI: the failure signature key it fixes (one open fix task per signature)."
  },
  {
    name: "ci_heal_manual",
    scope: T,
    type: "boolean",
    owner: "dispatcher",
    writtenBy: "merge",
    description: "On a fix task whose pull request changes engine or core source: merge mode is manual."
  },
  {
    name: "ci_heal_scan_sha",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "merge",
    description: "On a fix task: the branch tip whose diff was last scanned (scan and path limits)."
  },
  {
    name: "ci_heal_filed_at",
    scope: T,
    type: "number",
    owner: "dispatcher",
    writtenBy: "ci-heal",
    description: "Epoch milliseconds when the fix task was filed; counted against `recovery.ci_heal.daily_limit`."
  },
  {
    name: "ci_heal_fix",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "ci-heal",
    description: "The fix task a blocked task waits on (red CI shared with others); cleared when it is retried."
  },
  {
    name: "ci_heal_key",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "ci-heal",
    description: "The failure signature key behind `ci_heal_fix`."
  },
  {
    name: "ci_heal_retried",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "ci-heal",
    description: "Comma-separated signature keys this task was already retried for after a fix task; each is retried once."
  },
  {
    name: "ci_wait_sha",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "merge",
    description: "The tip whose required CI checks were first seen missing or failed to start (see `ci_wait_at`)."
  },
  {
    name: "ci_wait_at",
    scope: T,
    type: "number",
    owner: "dispatcher",
    writtenBy: "merge",
    description: 'Epoch milliseconds when that wait began; `ci.start_wait_minutes` later the task shows "CI did not run".'
  },
  {
    name: "ci_no_run",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "merge",
    description: "The tip CI did not run on, after the wait; `none` once checks appeared. Shown under NEEDS YOU."
  },
  {
    name: "ci_seen",
    scope: T,
    type: "string",
    owner: "dispatcher",
    writtenBy: "merge",
    description: 'The tip for which "no checks configured" was already noted.'
  }
];
var FIELD_NAMES = new Set(FIELDS.map((f) => f.name));
var EVENT_SPECS = {
  eligible: "A task became eligible to start (first time seen).",
  status: "A task changed status (`from`, `to`).",
  done: "A task finished (`why`, `via`, plus merge stats).",
  sent_back: "A task went back to the builder (`reason`, `round`).",
  ci_verdict: "A task blocked at the CI round limit got a verdict on its red CI (`verdict`, `why`, `signatures`, `base`, `other_prs`, `file_in_diff`, `flipped`); log only.",
  ci_heal_rerun: "A red PR with an infra or flaky verdict had its failed jobs re-run without counting a CI round (`verdict`, `why`, `checks`, `rerun`).",
  ci_heal_fix_filed: "A fix task was filed for a red-CI failure signature shared with the base or other PRs (`signature`, `for`, `mode`).",
  ci_heal_fix_refused: "A fix task's pull request was refused by the diff scan or the path limits (`refusals`).",
  ci_heal_waiting: "A red PR was blocked on the fix task for its failure (`signature`, `fix`) without counting a CI round.",
  ci_heal_retry: "A task waiting on a finished fix task was put back to todo once (`signature`, `fix`).",
  ci_format_round: "A red PR failing only on formatting was sent back with the formatter diff (`free` 1 for the free first round, `round`).",
  review_recovered: "A stuck rejected review (no agent working on it) was sent back for rework (`round`, `limit`, `sha`).",
  builder_started: "A builder started (`round`, `reason`).",
  scout_started: "A scout started.",
  review_started: "A reviewer started (`round`, `sha`).",
  resolver_started: "A conflict resolver started (`files`, `round`).",
  planner_started: "A project planner started.",
  auditor_started: "An auditor started (`lens`).",
  conflict: "The PR conflicts with the base (`round`, `files`).",
  synced: "The base branch was merged into the task branch.",
  journal_applied: "Entries of an agent journal were applied (`entries`).",
  journal_dropped: "Entries of an agent journal were dropped (`entries`, `reasons`).",
  task_edit_reverted: "An agent edit of a task file was reverted (`fields`, `role`).",
  builder_finished: "A builder run ended, with usage.",
  reviewer_finished: "A reviewer run ended, with usage.",
  scout_finished: "A scout run ended, with usage.",
  resolver_finished: "A resolver run ended, with usage.",
  planner_finished: "A planner run ended, with usage.",
  auditor_finished: "An auditor run ended, with usage (`outcome`, `timed_out`).",
  auditor_timeout: "An auditor ran past `auditor.max_minutes` and was stopped (`minutes`).",
  auditor_retry: "An auditor ended on a transient failure and the task was put back for another run (`kind`, `retry`).",
  gardener_started: "A gardener run started (`repo`, `directory`).",
  gardener_finished: "A gardener run ended, with usage (`outcome`: committed, nothing, rejected, failed or blocked; `reason` when blocked).",
  gardener_pr_expired: "A gardener pull request still open after `gardener.pr_timeout_days` was closed and its directory marked as handled (`pr`, `directory`).",
  gardener_recovered: "A gardener run interrupted by a dispatcher restart was cleaned up and started again (`pid`).",
  cmd: "A command the dispatcher ran and waited for (`kind`, `ms`, `ok`, `start`, `pass`; `task` is the task it was for, null when shared). Timing for the wait report.",
  pass: "One scheduling pass ended (`pass`, `start`, `end`, `ms`, `slots_free`, `slots_max`, `max_beat_gap_ms`).",
  worker_finished: "Legacy name of `builder_finished`; still read by metrics."
};
var EVENT_TYPES = Object.keys(EVENT_SPECS);

// packages/core/src/tasks/records.ts
var LOG_RECORD_KINDS = ["assumption", "decision"];
function logBody(markdown) {
  const lines = markdown.split(/\r?\n/);
  const start = lines.findIndex((l) => l.trimEnd() === "## Log");
  if (start === -1) return [];
  const out = [];
  for (const l of lines.slice(start + 1)) {
    if (l.startsWith("## ")) break;
    out.push(l);
  }
  return out;
}
var STAMP = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/;
function parseLogRecord(line) {
  if (!line.startsWith("- ")) return null;
  let rest = line.slice(2);
  let ts2 = "";
  const stamp = rest.slice(0, 16);
  if (STAMP.test(stamp) && rest[16] === " ") {
    ts2 = stamp;
    rest = rest.slice(17);
  }
  for (const kind of LOG_RECORD_KINDS) {
    const prefix = `${kind}:`;
    if (rest.startsWith(prefix)) {
      const text = rest.slice(prefix.length).trim();
      return text === "" ? null : { kind, ts: ts2, text };
    }
  }
  return null;
}
function logRecords(markdown) {
  const out = [];
  for (const l of logBody(markdown)) {
    const r = parseLogRecord(l);
    if (r) out.push(r);
  }
  return out;
}
function recordCounts(records) {
  return {
    assumptions: records.filter((r) => r.kind === "assumption").length,
    decisions: records.filter((r) => r.kind === "decision").length
  };
}

// packages/core/src/tasks/review.ts
var normVerdict = (v) => v.trim().toLowerCase().replace(/[\s-]+/g, "_");
var VERDICT = /^(approved|changes_requested|failed|pending)$/;
function sectionBody(markdown) {
  const m = /^## Review[ \t]*$/m.exec(markdown);
  if (!m) return "";
  const rest = markdown.slice(m.index + m[0].length);
  const end = rest.search(/\n## /);
  return end === -1 ? rest : rest.slice(0, end);
}
function splitLocation(s) {
  const t = s.trim();
  if (t === "" || /[\s`]/.test(t)) return null;
  const colon = t.indexOf(":");
  const file = colon === -1 ? t : t.slice(0, colon);
  const tail = colon === -1 ? "" : t.slice(colon + 1);
  if (file === "" || !(file.includes(".") || file.includes("/"))) return null;
  if (tail !== "") {
    const m = /^~?(\d+)(?:-\d+)?$/.exec(tail);
    if (!m?.[1]) return null;
    return { file, line: Number(m[1]) };
  }
  return file.includes("/") ? { file } : null;
}
var SEVERITY = /^(?:\*\*)?(must[- ]fix|nit|info)(?:\*\*)?(?=[\s:,.\-–—]|$)/i;
function reviewerFinding(first, cont) {
  const m = SEVERITY.exec(first);
  if (!m || !m[1]) return null;
  const severity = m[1].toLowerCase().replace(" ", "-");
  let rest = first.slice(m[0].length);
  rest = rest.replace(/^\s*[:,\-–—]?\s*/, "");
  let file;
  let line;
  const tick = /^`([^`]+)`/.exec(rest);
  if (tick?.[1]) {
    const loc = splitLocation(tick[1]);
    if (loc) {
      file = loc.file;
      line = loc.line;
      rest = rest.slice(tick[0].length).replace(/^\s*[:,\-–—]?\s*/, "");
    }
  }
  const text = [rest, ...cont.map((c) => c.trim())].join(" ").trim();
  return { severity, ...file ? { file } : {}, ...line ? { line } : {}, text };
}
function humanFindings(lines) {
  const out = [];
  let cur = null;
  const flush = () => {
    if (cur) out.push({ ...cur, text: cur.text.trim() });
    cur = null;
  };
  for (const l of lines) {
    const inline = /^\s{2}- (.+?), ([^\s,:]+?)(?::(\d+))?:\s*$/.exec(l);
    if (inline?.[2]) {
      flush();
      cur = { severity: "must-fix", file: inline[2], ...inline[3] ? { line: Number(inline[3]) } : {}, text: "" };
      continue;
    }
    if (/^- .+\(\w+\):\s*$/.test(l)) {
      flush();
      cur = { severity: "must-fix", text: "" };
      continue;
    }
    const q = /^\s*> ?(.*)$/.exec(l);
    if (q && cur) cur.text += `${cur.text ? " " : ""}${q[1]}`;
  }
  flush();
  return out.filter((f) => f.text || f.file);
}
function ciFindings(lines) {
  const out = [];
  for (const l of lines) {
    const m = /^- check: (.+)$/.exec(l);
    if (m?.[1]) out.push({ severity: "must-fix", text: `check: ${m[1].trim()}` });
  }
  return out;
}
function parseHead(line) {
  const prefix = "### Round ";
  if (!line.startsWith(prefix)) return null;
  let end = prefix.length;
  while (end < line.length && line.charCodeAt(end) >= 48 && line.charCodeAt(end) <= 57) end++;
  if (end === prefix.length && line[end] === "?") end++;
  const num = line.slice(prefix.length, end);
  if (!num) return null;
  let rest = line.slice(end);
  let date;
  if (rest.startsWith(" (")) {
    const close = rest.indexOf(")");
    if (close !== -1) {
      date = rest.slice(2, close);
      rest = rest.slice(close + 1);
    }
  }
  const t = rest.trim();
  if (t === "") return [line, num, date, void 0];
  if (!t.startsWith("- ") && t !== "-") return null;
  return [line, num, date, t.slice(1).trim()];
}
function parseReview(markdown) {
  const body = sectionBody(markdown);
  const rounds = [];
  const parts = body.split(/^(?=### )/m).filter((p) => p.startsWith("### "));
  for (const part of parts) {
    const lines = part.split("\n");
    const head = parseHead(lines[0] ?? "");
    if (!head) continue;
    const rest = lines.slice(1);
    let verdict = normVerdict(head[3] ?? "");
    if (!VERDICT.test(verdict)) {
      const v = /\*\*Verdict: ([a-z_ -]+)\*\*/i.exec(part);
      verdict = v?.[1] ? normVerdict(v[1]) : "";
    }
    const src = /^source: (ci|human)\b/m.exec(part)?.[1];
    const source = src ?? "reviewer";
    let findings;
    if (source === "ci") findings = ciFindings(rest);
    else if (source === "human") findings = humanFindings(rest);
    else {
      findings = [];
      for (let i = 0; i < rest.length; i++) {
        const m = /^- (.*)$/.exec(rest[i] ?? "");
        if (!m) continue;
        const cont = [];
        while (i + 1 < rest.length && /^\s+\S/.test(rest[i + 1] ?? "")) cont.push(rest[++i] ?? "");
        const f = reviewerFinding(m[1] ?? "", cont);
        if (f) findings.push(f);
      }
    }
    rounds.push({
      round: head[1] === "?" || !head[1] ? null : Number(head[1]),
      date: head[2] ?? "",
      source,
      verdict,
      findings
    });
  }
  return rounds;
}
function reviewCounts(rounds) {
  let mustFix = 0;
  let nits = 0;
  let withMust = 0;
  for (const r of rounds) {
    const m = r.findings.filter((f) => f.severity === "must-fix").length;
    mustFix += m;
    nits += r.findings.filter((f) => f.severity === "nit").length;
    if (m > 0) withMust++;
  }
  return { rounds: rounds.length, mustFix, nits, roundsWithMustFix: withMust };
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

// packages/sf/src/lib-config.ts
import fs5 from "node:fs";
import path4 from "node:path";
import { fileURLToPath } from "node:url";
var LOC = locate({ bundleDir: path4.dirname(fileURLToPath(import.meta.url)) });
var ROOT = LOC.pluginRoot;
var WORKSPACE = LOC.workspaceRoot ?? path4.dirname(LOC.factory);
var CONTROL = LOC.factory;
var TASKS_DIR = path4.join(CONTROL, "tasks");
var PROJECTS_DIR = path4.join(CONTROL, "projects");
var CONFIG_FILE = path4.join(CONTROL, "config.yml");
var STATE = path4.join(CONTROL, ".dispatcher");
configureTaskWriter({ lockFile: path4.join(STATE, "writer.lock") });
var BUILDERS = path4.join(STATE, "builders");
var LOGS = path4.join(STATE, "logs");
var LOCK = path4.join(STATE, "lock");
var BEAT = path4.join(STATE, "heartbeat");
var EVENTS = path4.join(STATE, "events.jsonl");
var ELIGIBLE = path4.join(STATE, "eligible.json");
var JOURNAL = path4.join(STATE, "journal");
var METRICS_MD = path4.join(STATE, "metrics.md");
var loadConfig2 = () => loadConfig(CONFIG_FILE);
function event(type, task, data2 = {}) {
  try {
    fs5.mkdirSync(STATE, { recursive: true });
    const t = Date.now();
    fs5.appendFileSync(
      EVENTS,
      JSON.stringify({
        t,
        at: new Date(t).toISOString(),
        type,
        task,
        ...data2
      }) + "\n"
    );
  } catch {
  }
}
var errMessage = (e) => e instanceof Error ? e.message : String(e);

// packages/sf/src/journal.ts
var store = fileTaskStore({ control: CONTROL });
var ROLE_VERBS = {
  builder: ["log", "assumption", "decision", "result", "blocked"],
  reviewer: ["log", "finding", "validate", "verdict"],
  resolver: ["log", "blocked"],
  planner: ["log", "assumption", "decision"],
  auditor: ["log", "finding", "assumption", "decision", "result", "blocked"],
  gardener: ["log", "assumption", "decision", "result", "blocked"]
};
var ROLE_REGISTRY = {
  builder: { journal: ROLE_VERBS.builder, direct: [] },
  reviewer: { journal: ROLE_VERBS.reviewer, direct: [] },
  resolver: { journal: ROLE_VERBS.resolver, direct: [] },
  planner: { journal: ROLE_VERBS.planner, direct: ["task add"] },
  auditor: { journal: ROLE_VERBS.auditor, direct: [] },
  gardener: { journal: ROLE_VERBS.gardener, direct: [] }
};

// packages/sf/src/lib-procs.ts
import fs6 from "node:fs";
import path5 from "node:path";
var recordFile = (kind, name) => path5.join(STATE, kind, `${name}.json`);
var readRecord = (kind, name) => {
  try {
    return JSON.parse(fs6.readFileSync(recordFile(kind, name), "utf8"));
  } catch {
    return null;
  }
};
var AGENT_ROLES = {
  builders: "builder",
  reviewers: "reviewer",
  resolvers: "resolver",
  planners: "planner",
  auditors: "auditor"
};

// packages/sf/src/lib-tasks.ts
import fs7 from "node:fs";
import path6 from "node:path";
import { createHash } from "node:crypto";
var ctx = { control: CONTROL };
var listProjects2 = () => listProjects(ctx);
var listTasks2 = (opts2) => listTasks(ctx, opts2);
var findTask2 = (ref, opts2) => findTask(ctx, String(ref), opts2);
var WITH_GARDENER = { sources: TASK_SOURCES };
var SNAPSHOTS = path6.join(STATE, "snapshots");
var snapshotOf = (file) => path6.join(SNAPSHOTS, path6.basename(file));
var hashOf = (text) => createHash("sha256").update(text).digest("hex");
var writeSnapshot = (file, text) => {
  const snap = snapshotOf(file);
  fs7.rmSync(snap, { force: true });
  fs7.writeFileSync(snap, text, { mode: 420 });
  return hashOf(text);
};
var snapshotSay = (line) => console.error(line);
var refreshSnapshot = (file) => {
  if (!fs7.existsSync(snapshotOf(file))) return;
  const name = path6.basename(file, ".md");
  let text;
  try {
    text = fs7.readFileSync(file, "utf8");
  } catch {
    return;
  }
  try {
    const h = hashOf(text);
    for (const kind of Object.keys(AGENT_ROLES)) {
      const r = readRecord(kind, name);
      if (r) fs7.writeFileSync(recordFile(kind, name), JSON.stringify({ ...r, snapHash: h }));
    }
    writeSnapshot(file, text);
  } catch (e) {
    event("task_edit_reverted", name, {
      fields: [],
      role: null,
      error: `snapshot refresh failed: ${errMessage(e)}`
    });
    snapshotSay(`${name}: could not refresh the task snapshot: ${errMessage(e)}`);
  }
};
function setFields2(file, fields) {
  if (fields.status && path6.basename(file) !== "project.md") {
    const before = (fs7.readFileSync(file, "utf8").match(/^status:\s*(.*)$/m) || [])[1];
    if (fields.status !== before)
      event("status", path6.basename(file, ".md"), {
        from: before ?? null,
        to: fields.status
      });
  }
  if (fields.status && fields.status !== "blocked" && (!("blocked_reason" in fields) || !("blocked_detail" in fields))) {
    const text = fs7.readFileSync(file, "utf8");
    if (!("blocked_reason" in fields) && /^blocked_reason:/m.test(text)) fields = { ...fields, blocked_reason: "" };
    if (!("blocked_detail" in fields) && /^blocked_detail:/m.test(text)) fields = { ...fields, blocked_detail: "" };
  }
  setFields(file, fields);
  refreshSnapshot(file);
}
function appendLog2(file, msg) {
  appendLog(file, msg);
  refreshSnapshot(file);
}
function appendLogOnce2(file, msg) {
  appendLogOnce(file, msg);
  refreshSnapshot(file);
}
var updateTask2 = (file, change) => {
  updateTask(file, change);
  refreshSnapshot(file);
};
var createTaskFile2 = createTaskFile;
var fileStore = fileTaskStore(ctx);
var taskStore = {
  ...fileStore,
  list: (opts2) => listTasks2(opts2),
  find: (ref, opts2) => findTask2(ref, opts2),
  setFields: setFields2,
  appendLog: appendLog2,
  appendLogOnce: appendLogOnce2,
  update: updateTask2,
  create: createTaskFile2
};

// packages/sf/src/lib-run.ts
import { AsyncLocalStorage } from "node:async_hooks";
var cmdTaskStore = new AsyncLocalStorage();

// packages/sf/src/forge/github.ts
var BIG = 64 * 1024 * 1024;

// packages/sf/src/prune.ts
import fs8 from "node:fs";
import path7 from "node:path";
import zlib from "node:zlib";
var ARCHIVE = /^events-\d{4}-\d{2}-\d{2}(-\d+)?\.jsonl\.gz$/;
var archives = () => {
  try {
    return fs8.readdirSync(STATE).filter((f) => ARCHIVE.test(f)).sort();
  } catch {
    return [];
  }
};
function pushLines(buf, out, skip) {
  const needles = skip.map((x) => Buffer.from(x));
  let start = 0;
  while (start < buf.length) {
    let end = buf.indexOf(10, start);
    if (end < 0) end = buf.length;
    if (end > start) {
      const line = buf.subarray(start, end);
      if (!needles.some((n) => line.includes(n))) out.push(line.toString("utf8"));
    }
    start = end + 1;
  }
}
function readEventLines(skip = []) {
  const lines = [];
  const skipped = [];
  for (const f of archives()) {
    try {
      const buf = zlib.gunzipSync(fs8.readFileSync(path7.join(STATE, f)));
      const mark = lines.length;
      try {
        pushLines(buf, lines, skip);
      } catch (e) {
        lines.length = mark;
        throw e;
      }
    } catch {
      skipped.push(f);
    }
  }
  try {
    pushLines(fs8.readFileSync(EVENTS), lines, skip);
  } catch {
  }
  return { lines, skipped };
}

// packages/sf/src/human.ts
import path8 from "node:path";
var isHuman = (t) => String(t.fm.assignee ?? "agent").trim().toLowerCase() === "human";
var CHECKS = path8.join(STATE, "human-checks.json");
var CHECK_RESULTS = path8.join(STATE, "human-check-results.json");
var META = new Set(";&|<>(){}$`*?~\\!#");

// packages/sf/src/budget.ts
var budgetTokens = (u) => u ? (u.in || 0) + (u.out || 0) : 0;
var empty = () => ({ tokens: 0, tokensIn: 0, tokensOut: 0, usd: 0, runs: 0 });
var merge = (s, o) => {
  s.tokens += o.tokens;
  s.tokensIn += o.tokensIn;
  s.tokensOut += o.tokensOut;
  s.usd += o.usd;
  s.runs += o.runs;
};
function spendBySubject(lines = readEventLines().lines) {
  const by = /* @__PURE__ */ new Map();
  for (const l of lines) {
    let e;
    try {
      e = JSON.parse(l);
    } catch {
      continue;
    }
    const u = e.usage;
    if (!e.task || !u) continue;
    let s = by.get(e.task);
    if (!s) by.set(e.task, s = empty());
    merge(s, {
      tokens: budgetTokens(u),
      tokensIn: (u.in || 0) + (u.cache_read || 0) + (u.cache_create || 0),
      tokensOut: u.out || 0,
      usd: typeof u.cost_usd === "number" ? u.cost_usd : 0,
      runs: 1
    });
  }
  return by;
}
function projectSpend(lines, tasks = taskStore.list(WITH_GARDENER)) {
  const owner = /* @__PURE__ */ new Map();
  for (const t of tasks) if (t.project) owner.set(t.name, t.project.id);
  for (const p of listProjects2()) owner.set(p.name, p.id);
  const used = /* @__PURE__ */ new Map();
  for (const [subject, s] of spendBySubject(lines)) {
    const id = owner.get(subject);
    if (!id) continue;
    let t = used.get(id);
    if (!t) used.set(id, t = empty());
    merge(t, s);
  }
  return used;
}
var limitOf = (v) => {
  const n = Number(v);
  return v != null && v !== "" && Number.isFinite(n) && n > 0 ? n : null;
};
function projectLimit(p, defaultMax) {
  return limitOf(p.fm.max_tokens ?? defaultMax);
}
function projectUsdLimit(p, defaultMax) {
  return limitOf(p.fm.max_usd ?? defaultMax);
}
var usd = (n) => `$${n.toFixed(2)}`;

// packages/sf/src/metrics.ts
var recordsOf = (file) => {
  try {
    return recordCounts(logRecords(file ? fs9.readFileSync(file, "utf8") : ""));
  } catch {
    return recordCounts([]);
  }
};
var reviewOf = (file) => {
  try {
    return reviewCounts(parseReview(file ? fs9.readFileSync(file, "utf8") : ""));
  } catch {
    return reviewCounts([]);
  }
};
var warnedArchives = /* @__PURE__ */ new Set();
var readEvents = () => {
  const { lines, skipped } = readEventLines();
  const fresh = skipped.filter((f) => !warnedArchives.has(f));
  for (const f of fresh) warnedArchives.add(f);
  if (fresh.length) console.error(`metrics: skipped unreadable event archives: ${fresh.join(", ")}`);
  return lines.map((l) => JSON.parse(l));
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
function compute() {
  const events = readEvents();
  const all_ = taskStore.list(WITH_GARDENER);
  const status = new Map(all_.map((t) => [t.name, String(t.fm.status)]));
  const humans = new Set(all_.filter(isHuman).map((t) => t.name));
  const taskFile = new Map(all_.map((t) => [t.name, t.file]));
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
    const auditors = all("auditor_finished");
    const usage = (list) => list.map((e) => e.usage).filter((u) => !!u);
    const tok = (list) => ({
      usd: sum(usage(list).map((u) => u.cost_usd)),
      in: sum(usage(list).map((u) => u.in + u.cache_read + u.cache_create)),
      out: sum(usage(list).map((u) => u.out)),
      turns: sum(usage(list).map((u) => u.turns))
    });
    const done = first("done");
    const eligible = first("eligible");
    const started = first("builder_started") ?? first("worker_started");
    const sentBack = all("sent_back");
    const review = reviewOf(taskFile.get(name));
    const records = recordsOf(taskFile.get(name));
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
      must_fix: review.mustFix,
      nits: review.nits,
      review_rounds: review.rounds,
      assumptions: records.assumptions,
      decisions: records.decisions,
      rounds_with_must_fix: review.roundsWithMustFix,
      blocked: all("status").filter((e) => e.to === "blocked").length,
      builder: tok(builders),
      reviewer: tok(reviewers),
      auditor: tok(auditors),
      audit_runs: auditors.length,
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
    must_fix: total((r) => r.must_fix),
    nits: total((r) => r.nits),
    review_yield: total((r) => r.review_rounds) > 0 ? total((r) => r.rounds_with_must_fix) / total((r) => r.review_rounds) : null,
    tokens_in: total((r) => r.builder.in + r.reviewer.in + r.auditor.in),
    tokens_out: total((r) => r.builder.out + r.reviewer.out + r.auditor.out),
    turns: total((r) => r.builder.turns + r.reviewer.turns + r.auditor.turns),
    cost_usd: total((r) => r.builder.usd + r.reviewer.usd + r.auditor.usd),
    builder_cost_usd: total((r) => r.builder.usd),
    reviewer_cost_usd: total((r) => r.reviewer.usd),
    auditor_cost_usd: total((r) => r.auditor.usd),
    auditor_tokens_in: total((r) => r.auditor.in),
    auditor_tokens_out: total((r) => r.auditor.out),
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
    "| task | project | status | lead | queue | work | review | b/r runs | rework | conflicts | must-fix | nits | assumptions | decisions | turns | tokens in/out (builder) | tokens in/out (reviewer) | cost | commits | files | +/- |"
  );
  out.push("|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|");
  for (const r of rows) {
    out.push(
      `| ${r.task} | ${r.project} | ${r.status}${r.human ? " (human)" : ""} | ${dur(r.lead_ms)} | ${dur(r.queue_ms)} | ${dur(r.work_ms)} | ${dur(r.review_ms)} | ${r.builder_runs}/${r.review_runs} | ${r.rework} | ${r.conflicts} | ${r.must_fix} | ${r.nits} | ${r.assumptions} | ${r.decisions} | ${r.builder.turns + r.reviewer.turns + r.auditor.turns} | ${kfmt(r.builder.in)}/${kfmt(r.builder.out)} | ${kfmt(r.reviewer.in)}/${kfmt(r.reviewer.out)} | ${usd(r.builder.usd + r.reviewer.usd + r.auditor.usd)} | ${r.commits ?? "-"} | ${r.files ?? "-"} | ${r.added == null ? "-" : `+${r.added}/-${r.removed}`} |`
    );
  }
  const projects = [...new Set(rows.map((r) => r.project))].sort();
  if (projects.length > 1 || projects[0] && projects[0] !== "-") {
    out.push(
      "",
      "## By project",
      "",
      "| project | tasks | done | in progress | todo | blocked | cancelled | work | tokens in/out | cost |",
      "|---|---|---|---|---|---|---|---|---|---|"
    );
    for (const pr of projects) {
      const rs = rows.filter((r) => r.project === pr);
      const n = (st) => rs.filter((r) => r.status === st).length;
      const tin = sum(rs.map((r) => r.builder.in + r.reviewer.in + r.auditor.in));
      const tout = sum(rs.map((r) => r.builder.out + r.reviewer.out + r.auditor.out));
      out.push(
        `| ${pr === "-" ? "(ad hoc)" : pr} | ${rs.length} | ${n("done")} | ${n("doing") + n("review")} | ${n("todo")} | ${n("blocked")} | ${n("cancelled")} | ${dur(sum(rs.map((r) => r.work_ms)))} | ${kfmt(tin)}/${kfmt(tout)} | ${usd(sum(rs.map((r) => r.builder.usd + r.reviewer.usd + r.auditor.usd)))} |`
      );
    }
  }
  const budgeted = budgets.filter((b) => b.used > 0 || b.limit != null);
  if (budgeted.length) {
    out.push(
      "",
      "## Budget by project",
      "",
      "| project | tokens used | budget | share | cost | max cost | cost share |",
      "|---|---|---|---|---|---|---|"
    );
    for (const b of budgeted) {
      const usdUsed = b.usd ?? 0;
      out.push(
        `| ${b.project} | ${kfmt(b.used)} | ${b.limit == null ? "unlimited" : kfmt(b.limit)} | ${b.limit == null ? "-" : `${Math.round(b.used / b.limit * 100)}%`} | ${usd(usdUsed)} | ${b.limitUsd == null ? "unlimited" : usd(b.limitUsd)} | ${b.limitUsd == null ? "-" : `${Math.round(usdUsed / b.limitUsd * 100)}%`} |`
      );
    }
    out.push(
      "",
      "Tokens count input + output of the project's agent runs; cache reads and writes are excluded. Cost is the summed `total_cost_usd` of those runs (cache included)."
    );
  }
  out.push("", "## Summary", "");
  out.push(
    `- First-pass approval (done tasks with no rework): ${s.first_pass_rate == null ? "-" : `${Math.round(s.first_pass_rate * 100)}%`}`
  );
  out.push(`- Average lead time ${dur(s.avg_lead_ms)} \xB7 work ${dur(s.avg_work_ms)} \xB7 review ${dur(s.avg_review_ms)}`);
  out.push(
    `- Review findings: ${s.must_fix} must-fix, ${s.nits} nits \xB7 review yield (rounds with a must-fix): ${s.review_yield == null ? "-" : `${Math.round(s.review_yield * 100)}%`}`
  );
  out.push(`- Rework rounds ${s.rework_rounds}, merge conflicts ${s.conflicts}`);
  out.push(
    `- Tokens: builders ${kfmt(s.builder_tokens_in)} in / ${kfmt(s.builder_tokens_out)} out, reviewers ${kfmt(s.reviewer_tokens_in)} in / ${kfmt(s.reviewer_tokens_out)} out, auditors ${kfmt(s.auditor_tokens_in)} in / ${kfmt(s.auditor_tokens_out)} out (input includes cache reads and writes) \xB7 ${s.turns} turns`
  );
  out.push(
    `- Cost: ${usd(s.cost_usd)} (builders ${usd(s.builder_cost_usd)}, reviewers ${usd(s.reviewer_cost_usd)}, auditors ${usd(s.auditor_cost_usd)}), from the \`total_cost_usd\` of each run`
  );
  out.push(`- Lines changed in done tasks: +${s.lines_added} / -${s.lines_removed}`);
  return out.join("\n") + "\n";
}
function budgetRows(defaultMax, defaultMaxUsd = null) {
  const spend = projectSpend();
  return listProjects2().map((p) => ({
    project: p.id,
    used: spend.get(p.id)?.tokens ?? 0,
    limit: projectLimit(p, defaultMax),
    usd: spend.get(p.id)?.usd ?? 0,
    limitUsd: projectUsdLimit(p, defaultMaxUsd)
  }));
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

// packages/sf/src/metrics-cli.ts
var arg = process.argv[2];
var data = compute();
if (arg === "--json") console.log(JSON.stringify({ summary: data.summary, tasks: data.rows }, null, 2));
else if (arg) process.stdout.write(timeline(arg, data.events));
else
  process.stdout.write(
    render(data, budgetRows(loadConfig2().budget.default_max_tokens, loadConfig2().budget.default_max_usd))
  );
