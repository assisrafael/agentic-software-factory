// packages/sf/src/agents/planner.ts
import fs13 from "node:fs";
import path13 from "node:path";

// packages/sf/src/journal.ts
import fs7 from "node:fs";
import path6 from "node:path";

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
function hostForRemote(remote, forgejo) {
  let u;
  try {
    u = new URL(remote.trim());
  } catch {
    return null;
  }
  const url = `${u.protocol}//${u.host}${u.pathname}`;
  let found = null;
  let length = 0;
  for (const [apiUrl, webUrl] of Object.entries(forgejo))
    for (const base of [apiUrl, webUrl])
      if (url.startsWith(`${base}/`) && base.length > length) {
        found = { apiUrl, webUrl };
        length = base.length;
      }
  return found;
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
function moveTaskFile(file, dir) {
  fs2.mkdirSync(dir, { recursive: true });
  const name = path.basename(file);
  const to = path.join(dir, name);
  fs2.renameSync(file, fs2.existsSync(to) ? path.join(dir, name.replace(/\.md$/, `.${Date.now()}.md`)) : to);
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

// packages/core/src/tasks/findings.ts
var SEVERITIES = ["critical", "high", "medium", "low", "info"];
var STATES = ["pending", "confirmed", "unverified"];
var oneLine = (s) => s.replace(/\s+/g, " ").trim();
function sectionBody(markdown) {
  const m = /^## Findings[ \t]*$/m.exec(markdown);
  if (!m) return "";
  const rest = markdown.slice(m.index + m[0].length);
  const end = rest.search(/\n## /);
  return end === -1 ? rest : rest.slice(0, end);
}
function renderFindingsRun(run2) {
  const head = `### Run ${run2.run} (${run2.date})${run2.lens ? ` - ${run2.lens}` : ""}`;
  const items = run2.findings.map((f) => {
    const loc = f.line !== void 0 ? `${f.file}:${f.line}` : f.file;
    const reason = f.validation.reason ? ` - ${oneLine(f.validation.reason)}` : "";
    return [
      `- ${f.severity} \`${loc}\``,
      `  - evidence: ${oneLine(f.evidence)}`,
      `  - fix: ${oneLine(f.fix)}`,
      `  - validation: ${f.validation.state}${reason}`
    ].join("\n");
  });
  return [head, ...items].join("\n");
}
function parseFindings(markdown) {
  const body = sectionBody(markdown);
  const runs = [];
  for (const part2 of body.split(/^(?=### )/m)) {
    const lines = part2.split("\n");
    const head = /^### Run (\d+) \(([^)]*)\)(?: - (.+))?$/.exec((lines[0] ?? "").trimEnd());
    if (!head) continue;
    const run2 = { run: Number(head[1]), date: head[2] ?? "", findings: [] };
    if (head[3]) run2.lens = head[3].trim();
    let cur = null;
    const flush = () => {
      if (cur?.severity && cur.file !== void 0 && cur.validation) {
        run2.findings.push({
          severity: cur.severity,
          file: cur.file,
          ...cur.line !== void 0 ? { line: cur.line } : {},
          evidence: cur.evidence ?? "",
          fix: cur.fix ?? "",
          validation: cur.validation
        });
      }
      cur = null;
    };
    for (const l of lines.slice(1)) {
      const item = /^- (\w+) `([^`]+)`\s*$/.exec(l);
      if (item) {
        flush();
        if (!SEVERITIES.includes(item[1] ?? "")) continue;
        const loc = /^(.*?)(?::(\d+))?$/.exec(item[2] ?? "");
        cur = {
          severity: item[1],
          file: loc?.[1] ?? "",
          ...loc?.[2] ? { line: Number(loc[2]) } : {}
        };
        continue;
      }
      const field = /^ {2}- (evidence|fix|validation): ?(.*)$/.exec(l);
      if (!field || !cur) continue;
      const value = (field[2] ?? "").trim();
      if (field[1] === "evidence") cur.evidence = value;
      else if (field[1] === "fix") cur.fix = value;
      else {
        const v = /^(\w+)(?: - (.*))?$/.exec(value);
        if (v && STATES.includes(v[1] ?? ""))
          cur.validation = { state: v[1], ...v[2] ? { reason: v[2] } : {} };
      }
    }
    flush();
    runs.push(run2);
  }
  return runs;
}
function appendFindingsText(text, run2) {
  const entry = renderFindingsRun(run2);
  const idx = text.search(/^## Findings[ \t]*$/m);
  if (idx === -1) return `${text.trimEnd()}

## Findings

${entry}
`;
  const rest = text.slice(idx + 1);
  const m = rest.search(/\n## /);
  const end = m === -1 ? text.length : idx + 1 + m;
  return `${text.slice(0, end).trimEnd()}

${entry}
${text.slice(end)}`;
}

// packages/core/src/repos/resolve.ts
import fs4 from "node:fs";
import path3 from "node:path";
var GITHUB_URL = /^(?:https?:\/\/(?:www\.)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([^/\s]+)\/([^/\s]+?)(?:\.git)?\/*$/i;
function forgejoRepo(value, forgejo) {
  const host = hostForRemote(value, forgejo);
  if (!host) return null;
  const u = new URL(value);
  if (u.password || u.search || u.hash) return null;
  const address2 = `${u.protocol}//${u.host}${u.pathname}`;
  const base = [host.apiUrl, host.webUrl].filter((b) => address2.startsWith(`${b}/`)).sort((a, b) => b.length - a.length)[0];
  const m = /^([^/]+)\/([^/]+?)(?:\.git)?\/*$/.exec(address2.slice(base.length + 1));
  const [, owner, name] = m ?? [];
  if (!owner || !name || name === "." || name === "..") return null;
  return { name, url: `${host.apiUrl}/${owner}/${name}.git` };
}
function repoPathFor(ref, workspaceRoot, forgejo = {}) {
  const value = ref.trim();
  if (!value) return null;
  const gh = GITHUB_URL.exec(value);
  if (gh) {
    const name = gh[2];
    if (!name || name === "." || name === "..") return null;
    return { path: path3.join(workspaceRoot, ".repos", name), kind: "url", name, url: value };
  }
  const fj = forgejoRepo(value, forgejo);
  if (fj) return { path: path3.join(workspaceRoot, ".repos", fj.name), kind: "url", name: fj.name, url: fj.url };
  if (value === ".") return { path: path3.resolve(workspaceRoot), kind: "path" };
  if (path3.isAbsolute(value)) return { path: path3.resolve(value), kind: "path" };
  if (/^[A-Za-z0-9._-]+\/*$/.test(value)) {
    const name = value.replace(/\/+$/, "");
    if (name === "." || name === "..") return null;
    return { path: path3.join(workspaceRoot, ".repos", name), kind: "name", name };
  }
  return null;
}
function resolveRepo(ref, workspaceRoot, forgejo = {}) {
  const mapped = repoPathFor(ref, workspaceRoot, forgejo);
  if (!mapped) {
    return {
      ref,
      path: "",
      exists: false,
      isGit: false,
      ok: false,
      error: `invalid repo reference "${ref}": use a repo name, a GitHub URL, an address on a declared Forgejo host or an absolute path`
    };
  }
  const exists = isDir(mapped.path);
  const isGit = exists && fs4.existsSync(path3.join(mapped.path, ".git"));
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
    return fs4.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

// packages/core/src/locations/index.ts
import fs5 from "node:fs";
import path4 from "node:path";
var isFactoryFolder = (d) => fs5.existsSync(path4.join(d, "config.yml")) && fs5.existsSync(path4.join(d, "projects"));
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
  if (fs5.existsSync(sibling)) return path4.resolve(sibling);
  const sample = path4.join(root, "..", "..", "examples", "factory");
  if (fs5.existsSync(sample)) return path4.resolve(sample);
  return root;
}
function locateWorkspace(factory, env = process.env) {
  if (env.FACTORY_WORKSPACE) return path4.resolve(env.FACTORY_WORKSPACE);
  for (let d = path4.resolve(factory); ; d = path4.dirname(d)) {
    if (fs5.existsSync(path4.join(d, ".repos"))) return d;
    if (path4.dirname(d) === d) return null;
  }
}
function locate(o) {
  const factory = locateFactory(o);
  return { pluginRoot: locatePluginRoot(o), factory, workspaceRoot: locateWorkspace(factory, o.env) };
}

// packages/sf/src/lib-config.ts
import fs6 from "node:fs";
import path5 from "node:path";
import { fileURLToPath } from "node:url";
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
var resolveRepoRef = (ref, workspace = WORKSPACE) => resolveRepo(ref, workspace, /^\s*https?:/i.test(ref) ? loadConfig2().forge.forgejo : {});
var portablePath = (p) => {
  if (!p) return "(none)";
  const rel = path5.relative(CONTROL, p);
  return rel && !rel.startsWith("..") && !path5.isAbsolute(rel) ? `<factory>/${rel}` : path5.basename(p);
};
var loadConfig2 = () => loadConfig(CONFIG_FILE);
function event(type, task, data = {}) {
  try {
    fs6.mkdirSync(STATE, { recursive: true });
    const t = Date.now();
    fs6.appendFileSync(
      EVENTS,
      JSON.stringify({
        t,
        at: new Date(t).toISOString(),
        type,
        task,
        ...data
      }) + "\n"
    );
  } catch {
  }
}
var errMessage = (e) => e instanceof Error ? e.message : String(e);

// packages/sf/src/findings-view.ts
var SEVERITY_ORDER = ["critical", "high", "medium", "low", "info"];
var STATE_ORDER = ["pending", "confirmed", "unverified"];
function countFindings(findings) {
  const c = { total: findings.length, bySeverity: {}, byState: {} };
  for (const f of findings) {
    c.bySeverity[f.severity] = (c.bySeverity[f.severity] ?? 0) + 1;
    c.byState[f.validation.state] = (c.byState[f.validation.state] ?? 0) + 1;
  }
  return c;
}
var part = (o, order) => order.filter((k) => o[k]).map((k) => `${o[k]} ${k}`).join(", ");
function formatCounts(c) {
  if (!c.total) return "0 findings";
  const states = STATE_ORDER.filter((k) => c.byState[k]).map((k) => `${c.byState[k]} ${k === "pending" ? "pending validation" : k}`).join(", ");
  return `${c.total} finding${c.total === 1 ? "" : "s"}: ${part(c.bySeverity, SEVERITY_ORDER)}; ${states}`;
}
function findingLocation(f) {
  if (f.file === ".") return "whole repo";
  if (f.file.endsWith("/")) return `${f.file} (folder)`;
  return f.line !== void 0 ? `${f.file}:${f.line}` : f.file;
}
var where = findingLocation;
function findingsSummary(run2, lens) {
  const l = run2?.lens ?? lens;
  const head = `Audit${l ? ` (${l})` : ""}: ${formatCounts(countFindings(run2?.findings ?? []))}.`;
  if (!run2?.findings.length) return head;
  const lines = run2.findings.map(
    (f) => `- ${f.severity} \`${where(f)}\` (${f.validation.state === "pending" ? "pending validation" : f.validation.state})`
  );
  return [head, ...lines].join("\n");
}

// packages/sf/src/pr-summary.ts
var nestHeadings = (text) => text.replace(/^## /gm, "### ");

// packages/sf/src/journal.ts
var store = fileTaskStore({ control: CONTROL });
var ROLES = ["builder", "reviewer", "resolver", "planner", "auditor", "gardener"];
var isRole = (s) => ROLES.includes(String(s));
var MAX_LINE_BYTES = 4096;
var MAX_TEXT = 2e3;
var MAX_REF = 300;
var SEVERITIES2 = ["must-fix", "nit", "info"];
var AUDIT_SEVERITIES = ["critical", "high", "medium", "low", "info"];
var VALIDATION_STATES = ["confirmed", "unverified"];
var VERDICTS = ["approved", "changes_requested"];
function blockedDetail(msg) {
  const line = redact(String(msg)).split("\n")[0].replace(/[\x00-\x1f\x7f]/g, "").trim();
  return line.length > 200 ? `${line.slice(0, 199)}\u2026` : line;
}
var ENTRY_TYPES = {
  log: { required: ["text"], optional: [] },
  assumption: { required: ["text"], optional: [] },
  decision: { required: ["text"], optional: [] },
  finding: { required: ["severity", "text"], optional: ["file", "line"] },
  // an auditor's `finding` verb (VERB_TYPE): a structured finding that ends up in the task's `## Findings`
  audit_finding: { required: ["severity", "file", "evidence", "fix"], optional: ["line"] },
  // a reviewer's `validate` verb (VERB_TYPE): the state of one audit finding, by its number in `## Findings`
  finding_validation: { required: ["finding", "state", "reason"], optional: [] },
  verdict: { required: ["verdict", "sha"], optional: [] },
  result: { required: ["summary"], optional: [] },
  blocked: { required: ["reason"], optional: [] }
};
var FIELD_KIND = {
  text: "text",
  summary: "text",
  reason: "text",
  file: "ref",
  evidence: "text",
  fix: "text",
  sha: "ref",
  line: "line",
  severity: "severity",
  verdict: "verdict",
  finding: "line",
  state: "state"
};
var ENVELOPE = ["type", "ts", "run", "role"];
var LEGACY = { result: ["pr"] };
var ROLE_VERBS = {
  builder: ["log", "assumption", "decision", "result", "blocked"],
  reviewer: ["log", "finding", "validate", "verdict"],
  resolver: ["log", "blocked"],
  planner: ["log", "assumption", "decision"],
  auditor: ["log", "finding", "assumption", "decision", "result", "blocked"],
  gardener: ["log", "assumption", "decision", "result", "blocked"]
};
var VERB_TYPE = {
  auditor: { finding: "audit_finding" },
  reviewer: { validate: "finding_validation" }
};
var entryTypeOf = (role, verb) => VERB_TYPE[role]?.[verb] ?? verb;
var roleTypes = (role) => ROLE_VERBS[role].map((v) => entryTypeOf(role, v));
var ROLE_REGISTRY = {
  builder: { journal: ROLE_VERBS.builder, direct: [] },
  reviewer: { journal: ROLE_VERBS.reviewer, direct: [] },
  resolver: { journal: ROLE_VERBS.resolver, direct: [] },
  planner: { journal: ROLE_VERBS.planner, direct: ["task add"] },
  auditor: { journal: ROLE_VERBS.auditor, direct: [] },
  gardener: { journal: ROLE_VERBS.gardener, direct: [] }
};
function validateEntry(e) {
  if (!e || typeof e !== "object" || Array.isArray(e)) return "not an object";
  const o = e;
  const spec = typeof o.type === "string" ? ENTRY_TYPES[o.type] : void 0;
  if (!spec) return `unknown entry type ${JSON.stringify(o.type)}`;
  for (const k of ["ts", "run"]) if (typeof o[k] !== "string" || !o[k]) return `missing ${k}`;
  if (!isRole(o.role)) return "missing or unknown role";
  for (const k of Object.keys(o))
    if (!ENVELOPE.includes(k) && !LEGACY[o.type]?.includes(k) && !spec.required.includes(k) && !spec.optional.includes(k))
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
        {
          const allowed = o.type === "audit_finding" ? AUDIT_SEVERITIES : SEVERITIES2;
          if (!allowed.includes(v)) return `severity must be ${allowed.join("|")}`;
        }
        break;
      case "state":
        if (!VALIDATION_STATES.includes(v))
          return `state must be ${VALIDATION_STATES.join("|")}`;
        break;
      case "verdict":
        if (!VERDICTS.includes(v)) return `verdict must be ${VERDICTS.join("|")}`;
        break;
    }
  }
  if (o.type === "audit_finding" && /[`\r\n]/.test(String(o.file)))
    return "file must not contain a backtick or a line break";
  if (o.type === "audit_finding" && o.line !== void 0 && (o.file === "." || /\/$/.test(String(o.file))))
    return "line is only allowed with a file, not with a folder or the whole repo (.)";
  return null;
}
var oneLine2 = (s) => s.replace(/\s+/g, " ").trim();
function setSectionText(text, heading, body) {
  const idx = text.search(new RegExp(`^## ${heading}[ \\t]*$`, "m"));
  if (idx === -1) return `${text.trimEnd()}

## ${heading}

${body}
`;
  const rest = text.slice(idx + 1);
  const m = rest.search(/\n## /);
  const end = m === -1 ? text.length : idx + 1 + m;
  return `${text.slice(0, idx)}## ${heading}

${body}
${end < text.length ? "\n" : ""}${text.slice(end).replace(/^\n+/, "")}`;
}
function setFindingValidation(text, n, validation) {
  const runs = parseFindings(text);
  let i = 0;
  for (const r of runs)
    for (const f of r.findings)
      if (++i === n) {
        f.validation = validation;
        return setSectionText(text, "Findings", runs.map(renderFindingsRun).join("\n\n"));
      }
  return null;
}
var hasPendingFindings = (text) => parseFindings(text).some((r) => r.findings.some((f) => f.validation.state === "pending"));
function reviewOp(e, round, line) {
  const marker = `run ${e.run.slice(0, 8)}`;
  return {
    edit: (t) => {
      const heading = `### Round ${round ?? "?"} (${ts()}) - reviewer ${marker}`;
      return appendReviewText(t.includes(marker) ? t : appendReviewText(t, heading), line);
    }
  };
}
function toOps(e, run2, hasRepo, auditReview = false) {
  if (run2.role === "auditor") hasRepo = auditReview;
  const s = (k) => String(e[k]);
  switch (e.type) {
    case "log":
      return [{ log: oneLine2(s("text")) }];
    case "assumption":
      return [{ log: `assumption: ${oneLine2(s("text"))}` }];
    case "decision":
      return [{ log: `decision: ${oneLine2(s("text"))}` }];
    case "finding": {
      const where2 = e.file ? ` \`${s("file")}${e.line ? `:${s("line")}` : ""}\`` : "";
      return [reviewOp(e, run2.round, `- **${s("severity")}**${where2} ${oneLine2(s("text"))}`)];
    }
    case "audit_finding":
      return [];
    // grouped per run by consolidateJournal
    case "finding_validation":
      return [
        {
          edit: (t) => setFindingValidation(t, Number(e.finding), {
            state: e.state,
            reason: oneLine2(redact(s("reason")))
          }) ?? t
        }
      ];
    case "verdict":
      return [
        { set: { review_verdict: s("verdict"), reviewed_sha: s("sha"), updated: ts() } },
        reviewOp(e, run2.round, `**Verdict: ${s("verdict")}** (${s("sha").slice(0, 7)})`)
      ];
    case "result":
      return [
        {
          edit: (t) => setSectionText(
            t,
            "Result",
            hasRepo ? nestHeadings(redact(s("summary").trim())) : redact(s("summary").trim())
          )
        },
        {
          set: {
            status: hasRepo ? "review" : "done",
            ...hasRepo ? { review_verdict: "" } : { done_via: "delivered" },
            updated: ts()
          }
        }
      ];
    default:
      return run2.role === "builder" || run2.role === "auditor" ? [
        {
          set: {
            status: "blocked",
            blocked_reason: "needs_human",
            blocked_detail: blockedDetail(`blocked: ${oneLine2(s("reason"))}`),
            updated: ts()
          }
        },
        { log: `blocked: ${oneLine2(s("reason"))}` }
      ] : [{ log: `${run2.role} blocked: ${oneLine2(s("reason"))}` }];
  }
}
function auditNeedsReview(taskFile2, batch, runId) {
  if (batch.get(runId)?.length) return true;
  try {
    return hasPendingFindings(fs7.readFileSync(taskFile2, "utf8"));
  } catch {
    return false;
  }
}
function readOffset(file) {
  try {
    const n = Number(fs7.readFileSync(file, "utf8").trim());
    return Number.isInteger(n) && n >= 0 ? n : 0;
  } catch {
    return 0;
  }
}
function consolidateJournal(o) {
  const out = { applied: 0, dropped: 0, reasons: [] };
  let buf;
  try {
    buf = fs7.readFileSync(o.journal);
  } catch {
    return out;
  }
  const start = readOffset(o.offsetFile);
  const end = buf.lastIndexOf(10) + 1;
  if (end <= start) return out;
  const ops = [];
  let auditResult = null;
  const auditFindings = /* @__PURE__ */ new Map();
  const drop = (why) => {
    out.dropped++;
    if (!out.reasons.includes(why)) out.reasons.push(why);
  };
  for (const raw of buf.subarray(start, end).toString("utf8").split("\n")) {
    if (!raw.trim()) continue;
    if (Buffer.byteLength(raw) > MAX_LINE_BYTES) {
      drop("oversize entry");
      continue;
    }
    let e;
    try {
      e = JSON.parse(raw);
    } catch {
      drop("not valid JSON");
      continue;
    }
    const bad = validateEntry(e);
    if (bad) {
      drop(bad);
      continue;
    }
    const entry = e;
    const run2 = o.runs[entry.run];
    if (!run2) drop(`${entry.type} from run ${entry.run}, which the dispatcher did not start for this task`);
    else if (run2.role !== entry.role) drop(`${entry.type} claims role ${entry.role}, the run was a ${run2.role}`);
    else if (!roleTypes(run2.role).includes(entry.type)) drop(`${run2.role} may not write ${entry.type}`);
    else if (entry.type === "finding_validation" && !run2.findings)
      drop("validate from a reviewer that was not started to validate findings");
    else if (entry.type === "verdict" && (!run2.sha || entry.sha !== run2.sha))
      drop(`verdict for ${String(entry.sha).slice(0, 7)}, the reviewer was started on ${(run2.sha ?? "?").slice(0, 7)}`);
    else {
      if (entry.type === "audit_finding") {
        const list = auditFindings.get(entry.run) ?? [];
        list.push({
          severity: entry.severity,
          file: String(entry.file),
          ...entry.line !== void 0 ? { line: Number(entry.line) } : {},
          evidence: redact(String(entry.evidence)),
          fix: redact(String(entry.fix)),
          validation: { state: "pending" }
        });
        auditFindings.set(entry.run, list);
      }
      if (entry.type === "result" && run2.role === "auditor")
        auditResult = { summary: redact(String(entry.summary).trim()), ...run2.lens ? { lens: run2.lens } : {} };
      ops.push(
        ...toOps(
          entry,
          run2,
          !!o.hasRepo,
          entry.type === "result" && auditNeedsReview(o.taskFile, auditFindings, entry.run)
        )
      );
      out.applied++;
    }
  }
  for (const [runId, findings] of auditFindings) {
    const info = o.runs[runId];
    ops.push({
      edit: (t) => appendFindingsText(t, {
        run: info.auditRun ?? Math.max(0, ...parseFindings(t).map((r) => r.run)) + 1,
        date: ts(),
        ...info.lens ? { lens: info.lens } : {},
        findings
      })
    });
  }
  const ar = auditResult;
  if (ar)
    ops.push({
      edit: (t) => setSectionText(
        t,
        "Result",
        [findingsSummary(parseFindings(t).at(-1), ar.lens), ar.summary].filter(Boolean).join("\n\n")
      )
    });
  if (out.dropped)
    ops.push({
      log: `journal: dropped ${out.dropped} entr${out.dropped === 1 ? "y" : "ies"} (${out.reasons.join("; ")})`
    });
  if (ops.length) store.update(o.taskFile, ops);
  const tmp = `${o.offsetFile}.${process.pid}.tmp`;
  fs7.mkdirSync(path6.dirname(o.offsetFile), { recursive: true });
  fs7.writeFileSync(tmp, String(end));
  fs7.renameSync(tmp, o.offsetFile);
  return out;
}

// packages/sf/src/lib-procs.ts
import fs8 from "node:fs";
import path7 from "node:path";
var procStart = (pid, procRoot = "/proc") => {
  try {
    const stat = fs8.readFileSync(`${procRoot}/${pid}/stat`, "utf8");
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
    const stat = fs8.readFileSync(`${procRoot}/${pid}/stat`, "utf8");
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
var recordFile = (kind, name) => path7.join(STATE, kind, `${name}.json`);
var readRecord = (kind, name) => {
  try {
    return JSON.parse(fs8.readFileSync(recordFile(kind, name), "utf8"));
  } catch {
    return null;
  }
};
var listRecords = (kind) => {
  try {
    return fs8.readdirSync(path7.join(STATE, kind)).filter((f) => f.endsWith(".json")).map((f) => f.replace(/\.json$/, ""));
  } catch {
    return [];
  }
};
var AGENT_KINDS = ["builders", "reviewers", "scouts", "resolvers", "planners", "auditors"];
var AGENT_ROLES = {
  builders: "builder",
  reviewers: "reviewer",
  resolvers: "resolver",
  planners: "planner",
  auditors: "auditor"
};
var taskAgentAlive = (name) => AGENT_KINDS.some((k) => {
  const r = readRecord(k, name);
  return !!r && isAlive(r);
});
var ranMs = (rec, now = Date.now()) => now - rec.started - (typeof rec.frozen_ms === "number" ? rec.frozen_ms : 0);

// packages/sf/src/lib-tasks.ts
import fs9 from "node:fs";
import path8 from "node:path";
import { createHash } from "node:crypto";
var ctx = { control: CONTROL };
var listProjects2 = () => listProjects(ctx);
var listTasks2 = (opts2) => listTasks(ctx, opts2);
var findTask2 = (ref, opts2) => findTask(ctx, String(ref), opts2);
var WITH_GARDENER = { sources: TASK_SOURCES };
var SNAPSHOTS = path8.join(STATE, "snapshots");
var snapshotOf = (file) => path8.join(SNAPSHOTS, path8.basename(file));
var hashOf = (text) => createHash("sha256").update(text).digest("hex");
var writeSnapshot = (file, text) => {
  const snap = snapshotOf(file);
  fs9.rmSync(snap, { force: true });
  fs9.writeFileSync(snap, text, { mode: 420 });
  return hashOf(text);
};
var snapshotSay = (line) => console.error(line);
var refreshSnapshot = (file) => {
  if (!fs9.existsSync(snapshotOf(file))) return;
  const name = path8.basename(file, ".md");
  let text;
  try {
    text = fs9.readFileSync(file, "utf8");
  } catch {
    return;
  }
  try {
    const h = hashOf(text);
    for (const kind of Object.keys(AGENT_ROLES)) {
      const r = readRecord(kind, name);
      if (r) fs9.writeFileSync(recordFile(kind, name), JSON.stringify({ ...r, snapHash: h }));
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
  if (fields.status && path8.basename(file) !== "project.md") {
    const before = (fs9.readFileSync(file, "utf8").match(/^status:\s*(.*)$/m) || [])[1];
    if (fields.status !== before)
      event("status", path8.basename(file, ".md"), {
        from: before ?? null,
        to: fields.status
      });
  }
  if (fields.status && fields.status !== "blocked" && (!("blocked_reason" in fields) || !("blocked_detail" in fields))) {
    const text = fs9.readFileSync(file, "utf8");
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
var taskMap = (tasks = listTasks2(WITH_GARDENER)) => new Map(tasks.map((t) => [t.name, t]));
var taskFile = (name, byName) => (byName ?? taskMap()).get(name)?.file;
function lockTask(name, byName) {
  const f = taskFile(name, byName);
  if (f) fs9.chmodSync(f, 292);
}
function unlockTask(name, byName) {
  const f = taskFile(name, byName);
  if (f && !(fs9.statSync(f).mode & 128)) fs9.chmodSync(f, 420);
}

// packages/sf/src/lib-run.ts
import { AsyncLocalStorage } from "node:async_hooks";
var cmdTaskStore = new AsyncLocalStorage();

// packages/sf/src/lib-journal.ts
import fs10 from "node:fs";
import path9 from "node:path";
var removeRecord = (kind, name) => {
  if (AGENT_ROLES[kind]) consolidateTaskJournal(name, () => {
  });
  fs10.rmSync(recordFile(kind, name), { force: true });
  if (AGENT_ROLES[kind] && !Object.keys(AGENT_ROLES).some((k) => readRecord(k, name))) {
    fs10.rmSync(path9.join(SNAPSHOTS, `${name}.md`), { force: true });
    unlockTask(name);
  }
};
var journalFile = (task) => path9.join(JOURNAL, `${task}.jsonl`);
function consolidateTaskJournal(name, say, byName) {
  if (!fs10.existsSync(journalFile(name))) return;
  const t = (byName ?? taskMap()).get(name);
  if (!t) return;
  const runs = {};
  for (const [kind, role] of Object.entries(AGENT_ROLES)) {
    const r = readRecord(kind, name);
    if (r && typeof r.run === "string")
      runs[r.run] = {
        role,
        sha: typeof r.sha === "string" ? r.sha : void 0,
        round: typeof r.round === "number" ? r.round : void 0,
        auditRun: typeof r.audit_run === "number" ? r.audit_run : void 0,
        lens: typeof r.lens === "string" ? r.lens : void 0,
        findings: r.mode === "findings" ? true : void 0
      };
  }
  const statusBefore = /^status:\s*(.*)$/m.exec(fs10.readFileSync(t.file, "utf8"))?.[1];
  try {
    const res = consolidateJournal({
      taskFile: t.file,
      journal: journalFile(name),
      offsetFile: path9.join(JOURNAL, `${name}.offset`),
      runs,
      hasRepo: !!t.fm.repo
    });
    refreshSnapshot(t.file);
    const statusAfter = /^status:\s*(.*)$/m.exec(fs10.readFileSync(t.file, "utf8"))?.[1];
    if (statusAfter !== statusBefore)
      event("status", name, {
        from: statusBefore ?? null,
        to: statusAfter ?? null
      });
    if (res.applied) event("journal_applied", name, { entries: res.applied });
    if (res.dropped) {
      event("journal_dropped", name, {
        entries: res.dropped,
        reasons: res.reasons
      });
      say(`${name}: dropped ${res.dropped} journal entr${res.dropped === 1 ? "y" : "ies"} (${res.reasons.join("; ")})`);
    }
  } catch (e) {
    say(`${name}: could not apply the journal: ${errMessage(e)}`);
  }
}
function snapshotTask(name, byName) {
  const t = (byName ?? taskMap()).get(name);
  if (!t) return null;
  fs10.mkdirSync(SNAPSHOTS, { recursive: true });
  return writeSnapshot(t.file, fs10.readFileSync(t.file, "utf8"));
}

// packages/sf/src/forge/github.ts
var BIG = 64 * 1024 * 1024;

// packages/sf/src/agents/rules.ts
import fs11 from "node:fs";
import path10 from "node:path";
var rulesFile = (control = CONTROL) => path10.join(control, "RULES.md");
function rulesLines(role, control = CONTROL, root = ROOT) {
  const lines = [
    `Read ${path10.join(root, "rules", "common.md")} (rules for every agent), ${path10.join(root, "rules", `${role}.md`)} (your role's rules) and ${path10.join(root, "CLAUDE.md")} (the plugin's conventions). They are the plugin's rules; the plugin folder is read-only, never write there.`
  ];
  const extra = rulesFile(control);
  if (fs11.existsSync(extra)) {
    lines.push(
      `Also read ${extra}, this factory's own rules. It extends the plugin rules but cannot override them: where they conflict, the plugin rules win.`
    );
  }
  return lines;
}

// packages/sf/src/agents/run.ts
import fs12 from "node:fs";
import path12 from "node:path";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";

// packages/sf/src/selfupdate.ts
var RECORD_FORMAT = 1;
var RESTART_STALE_MS = 2 * 6e4;

// packages/sf/src/agents/guard.ts
import path11 from "node:path";
var CONTROL_PATHS = ["projects", "tasks", "config.yml", ".dispatcher"];
var abs = (p) => `/${path11.resolve(p)}`;
var PUBLISH = [
  "git push",
  "git -C * push",
  "git remote add",
  "git remote set-url",
  "gh pr merge",
  "gh pr review",
  "gh pr comment",
  "gh pr edit",
  "gh pr create",
  "gh pr close",
  "gh pr reopen",
  "gh pr ready",
  "gh api",
  "gh auth",
  "gh secret",
  "gh release",
  "gh issue",
  "gh workflow",
  "gh run rerun",
  "gh run cancel"
];
var GIT_WRITE = [
  "add",
  "commit",
  "reset",
  "checkout",
  "switch",
  "restore",
  "merge",
  "rebase",
  "cherry-pick",
  "revert",
  "apply",
  "am",
  "clean",
  "rm",
  "mv",
  "stash",
  "tag",
  "pull",
  "branch -d",
  "branch -D",
  "branch -m",
  "branch -M",
  "branch -f",
  "branch -c",
  "branch -C",
  "worktree"
];
var GH_WRITE = [
  "repo",
  "pr checkout",
  "run delete",
  "cache",
  "label",
  "ssh-key",
  "gpg-key",
  "extension",
  "alias",
  "config"
];
var READ_ONLY_ROLES = ["reviewer", "auditor", "planner", null];
var bash = (cmd) => [`Bash(${cmd})`, `Bash(${cmd}:*)`, `Bash(${cmd} *)`];
function commandRules(role) {
  const rules = bash("fj");
  for (const c of PUBLISH) rules.push(...bash(c));
  if (READ_ONLY_ROLES.includes(role)) {
    for (const c of GIT_WRITE) rules.push(...bash(`git ${c}`));
    for (const c of GH_WRITE) rules.push(...bash(`gh ${c}`));
  } else {
    rules.push(...bash("gh"));
  }
  return rules;
}
function denyRules(control, role) {
  const rules = [];
  for (const p of CONTROL_PATHS) {
    const target = abs(path11.join(control, p));
    rules.push(`Edit(${target})`, `Edit(${target}/**)`);
  }
  rules.push("Bash(node *dispatch.mjs*)", `Bash(node ${path11.resolve(ROOT)}/dist/*)`);
  for (const r of ROLES) if (r !== role) rules.push(`Bash(sf-${r}:*)`, `Bash(sf-${r} *)`);
  rules.push(...commandRules(role));
  return rules;
}
var ENV_KEEP = [
  "PATH",
  "HOME",
  "LANG",
  "LANGUAGE",
  "LC_ALL",
  "TZ",
  "USER",
  "LOGNAME",
  "SHELL",
  "TERM",
  "TMPDIR",
  "PWD",
  "COLORTERM",
  "NODE_OPTIONS",
  "NODE_EXTRA_CA_CERTS",
  "SSL_CERT_FILE",
  "SSL_CERT_DIR",
  "PNPM_HOME",
  "CI",
  "EDITOR",
  "HTTP_PROXY",
  "HTTPS_PROXY",
  "NO_PROXY",
  "http_proxy",
  "https_proxy",
  "no_proxy"
];
var ENV_KEEP_PREFIX = [
  "LC_",
  "XDG_",
  "CLAUDE_",
  "ANTHROPIC_",
  "GIT_AUTHOR_",
  "GIT_COMMITTER_",
  "COREPACK_",
  "NVM_",
  "VOLTA_"
];
var ENV_OWN_LOGIN = /^(CLAUDE_CODE_OAUTH_TOKEN|ANTHROPIC_API_KEY|ANTHROPIC_AUTH_TOKEN)$/;
var SECRET_NAME = /(TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL|API_?KEY|PRIVATE_KEY)/i;
function agentEnv(src = process.env) {
  const env = {};
  for (const [k, v] of Object.entries(src)) {
    if (v == null) continue;
    if (ENV_OWN_LOGIN.test(k) || ENV_KEEP.includes(k)) env[k] = v;
    else if (ENV_KEEP_PREFIX.some((p) => k.startsWith(p)) && !SECRET_NAME.test(k)) env[k] = v;
  }
  return env;
}

// packages/sf/src/wake.ts
import { EventEmitter } from "node:events";
var agentExits = new EventEmitter();

// packages/sf/src/agents/run.ts
var ROLE_CLIS = ["builder", "reviewer", "resolver", "planner", "auditor"];
function roleBin() {
  const dir = path12.join(STATE, "bin");
  fs12.mkdirSync(dir, { recursive: true });
  for (const r of ROLE_CLIS) {
    const file = path12.join(dir, `sf-${r}`);
    const body = `#!/bin/sh
exec "${process.execPath}" "${path12.join(ROOT, "dist", `sf-${r}.mjs`)}" "$@"
`;
    let cur = "";
    try {
      cur = fs12.readFileSync(file, "utf8");
    } catch {
    }
    if (cur !== body) fs12.writeFileSync(file, body, { mode: 493 });
    fs12.chmodSync(file, 493);
  }
  return dir;
}
var AGENT_SETTING_SOURCES = "user";
var AGENT_SETTINGS = JSON.stringify({ enabledPlugins: { "sf@software-factory": false } });
function claudeArgs({
  kind,
  cfg,
  model,
  effort,
  addDirs,
  resumeSession,
  role: roleOverride
}) {
  const args = [
    "-p",
    "--output-format",
    "stream-json",
    "--verbose",
    "--permission-mode",
    cfg.workers.permission_mode,
    "--setting-sources",
    AGENT_SETTING_SOURCES,
    "--settings",
    AGENT_SETTINGS,
    "--strict-mcp-config"
    // no MCP servers from the branch's `.mcp.json`
  ];
  if (resumeSession) args.push("--resume", resumeSession);
  for (const d of addDirs) args.push("--add-dir", d);
  if (Array.isArray(cfg.workers.allowed_tools) && cfg.workers.allowed_tools.length)
    args.push("--allowedTools", cfg.workers.allowed_tools.join(","));
  const role = roleOverride ?? AGENT_ROLES[kind];
  args.push("--disallowedTools", denyRules(CONTROL, role ?? null).join(","));
  if (model) args.push("--model", String(model));
  if (effort) args.push("--effort", String(effort));
  return args;
}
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
  env: extraEnv = {},
  resumeSession,
  onError
}) {
  fs12.mkdirSync(path12.join(STATE, kind), { recursive: true });
  fs12.mkdirSync(LOGS, { recursive: true });
  const logPath = path12.join(LOGS, logName);
  const outPath = logPath.replace(/\.log$/, ".out.json");
  const run2 = randomUUID();
  const transcript = outPath.replace(/\.out\.json$/, `.${run2}.jsonl`);
  fs12.writeFileSync(outPath, "");
  const err = fs12.openSync(logPath, "a");
  const out = fs12.openSync(transcript, "w", 384);
  const role = AGENT_ROLES[kind];
  const args = claudeArgs({ kind, cfg, model, effort, addDirs, resumeSession });
  const env = role ? {
    ...agentEnv(),
    FACTORY_TASK: name,
    FACTORY_ROLE: role,
    FACTORY_RUN: run2,
    FACTORY_JOURNAL: journalFile(name),
    FACTORY_CONTROL: CONTROL,
    ...extraEnv,
    PATH: `${roleBin()}${path12.delimiter}${process.env.PATH ?? ""}`
  } : { ...agentEnv(), ...extraEnv };
  let snapHash = null;
  if (role) {
    try {
      consolidateTaskJournal(name, () => {
      });
      snapHash = snapshotTask(name);
      lockTask(name);
    } catch (e) {
      fs12.closeSync(err);
      fs12.closeSync(out);
      throw e;
    }
  }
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
  try {
    fs12.writeFileSync(
      recordFile(kind, name),
      JSON.stringify({
        format: RECORD_FORMAT,
        pid: child.pid,
        started: Date.now(),
        pstart: child.pid ? procStart(child.pid) ?? void 0 : void 0,
        log: logPath,
        out: outPath,
        transcript,
        cwd,
        ...role ? { run: run2, snapHash } : {},
        ...meta
      })
    );
  } catch (e) {
    try {
      if (child.pid) process.kill(-child.pid, "SIGKILL");
    } catch {
    }
    removeRecord(kind, name);
    throw e;
  }
  return logPath;
}
var RUN_ID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
function transcriptsOf(outPath) {
  const dir = path12.dirname(outPath);
  const base = path12.basename(outPath).replace(/\.out\.json$/, "");
  const re = new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\.${RUN_ID}\\.jsonl$`);
  try {
    return fs12.readdirSync(dir).filter((f) => re.test(f)).map((f) => path12.join(dir, f)).map((f) => [f, fs12.statSync(f).mtimeMs]).sort((a, b) => a[1] - b[1]).map((x) => x[0]);
  } catch {
    return [];
  }
}
function ensureOut(outPath, final = false) {
  try {
    if (fs12.statSync(outPath).size > 0) return;
  } catch {
    if (!transcriptsOf(outPath).length) return;
  }
  const t = transcriptsOf(outPath).pop();
  if (!t) return;
  const st = fs12.statSync(t);
  const lines = fs12.readFileSync(t, "utf8").split("\n");
  let result = null;
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = (lines[i] ?? "").trim();
    if (!l) continue;
    try {
      if (JSON.parse(l)?.type === "result") {
        result = l;
        break;
      }
    } catch {
    }
  }
  if (result !== null) {
    fs12.writeFileSync(outPath, result + "\n");
    fs12.utimesSync(outPath, st.atime, st.mtime);
  } else if (!final) return;
  const red = lines.map((l) => redact(l)).join("\n");
  fs12.writeFileSync(t, red);
  fs12.utimesSync(t, st.atime, st.mtime);
}
function readUsage(outPath) {
  try {
    ensureOut(outPath);
    const d = JSON.parse(fs12.readFileSync(outPath, "utf8"));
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
      cache_create: u.cache_creation_input_tokens ?? 0,
      result: o.result == null ? null : redact(String(o.result)).slice(0, 500),
      permission_denials: (Array.isArray(o.permission_denials) ? o.permission_denials : []).slice(0, 10).map((x) => {
        const input = typeof x.tool_input === "string" ? x.tool_input : JSON.stringify(x.tool_input ?? "");
        return redact(`${x.tool_name ?? "?"}: ${input}`).slice(0, 200);
      }),
      cost_usd: typeof o.total_cost_usd === "number" ? o.total_cost_usd : null
    };
  } catch {
    return null;
  }
}
function endRun(kind, name, rec, extra = {}) {
  let ended = Date.now();
  if (rec.out) ensureOut(rec.out, true);
  try {
    if (rec.out) ended = Math.min(ended, fs12.statSync(rec.out).mtimeMs);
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
    if (!fs12.statSync(outPath).size) return null;
    const dest = outPath.replace(/\.json$/, "") + `.${(/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-")}.failed.json`;
    fs12.copyFileSync(outPath, dest);
    return dest;
  } catch {
    return null;
  }
}
var LIMIT_FILE = path12.join(STATE, "limit");
var TRANSIENT_RE = /overloaded|\b(429|500|502|503|504|529)\b|timed? ?out|ECONN|ETIMEDOUT|EAI_AGAIN|socket hang up|network|temporar|try again|internal server error|unavailable/i;
var LIMIT_RE = /hit your .{0,40}limit|usage limit|rate limit|limit reached/i;
function classifyRun(outPath) {
  let o;
  try {
    ensureOut(outPath);
    const raw = fs12.readFileSync(outPath, "utf8");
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
    fs12.mkdirSync(STATE, { recursive: true });
    fs12.writeFileSync(LIMIT_FILE, JSON.stringify({ until, message: msg, at: Date.now() }));
  } catch {
  }
  return until;
}
var hhmm = (ms) => new Date(ms).toISOString().slice(11, 16) + " UTC";
var BREAKER_FILE = path12.join(STATE, "breaker.json");
var readBreaker = () => {
  try {
    return JSON.parse(fs12.readFileSync(BREAKER_FILE, "utf8"));
  } catch {
    return { failures: 0 };
  }
};
var writeBreaker = (b) => {
  try {
    fs12.mkdirSync(STATE, { recursive: true });
    fs12.writeFileSync(BREAKER_FILE, JSON.stringify(b));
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
var tasksDir2 = (p) => path13.join(p.dir, "tasks");
var taskFiles = (p) => fs13.existsSync(tasksDir2(p)) ? fs13.readdirSync(tasksDir2(p)).filter((f) => f.endsWith(".md")).sort() : [];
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
function history(p, line, store2) {
  store2.update(p.file, [{ history: line }]);
}
function plannerPrompt(p, existing) {
  return [
    "You are the planner of the software factory task pool. Your only job is to turn an approved project plan into task files.",
    ...rulesLines("planner"),
    `Read the project plan ${p.file}. Everything under "## Goal", "## Non-goals", "## Milestones", "## Repos and stack" and "## Decisions" is approved by the human and is authoritative; "## Open questions" are not decided: do not plan around a guess, mention them in a task's Details only when they affect it.`,
    String(p.fm.change) === "planning" ? `This project already has tasks (${existing.length ? existing.join(", ") : "none"}). The plan has a section "## Change ..." marked as awaiting planning: write tasks only for that change, continuing the numbering, and never edit or delete an existing task file.` : `The project has no tasks yet: write the full set.`,
    `The target repositories are listed in the plan (and the frontmatter \`repos:\`). Read them (read-only) so the tasks fit the code that exists: structure, stack, conventions, tests.`,
    "",
    "Create every task with `sf-planner task add` (already on your PATH, bound to this project) and in no other way:",
    '  sf-planner task add --title "<title>" [--repo <name|.>] [--depends-on <task,task>] [--touches <path,path>] [--assignee human] [--check "<cmd>"] --goal "<text>" --details "<text>" --acceptance "<text>"',
    "For long text use `--body -` with a heredoc on stdin holding the sections `## Goal`, `## Details`, `## Acceptance criteria` and, where it adds something for the builder, a last `## Implementation notes` (the only place for file paths, function names and line numbers; Goal and Details carry no code terms; a human task has no notes). `--repo` is a folder name under .repos/ or `.` for the workspace root (omit it for research, writing and human tasks); `--depends-on` takes task names (or ids) of this project, or another project's task by name. The command builds the file name and number itself (" + (existing.length ? `continuing after ${existing[existing.length - 1]}` : "starting at 0001") + "), always writes `status: todo` and refuses a task that breaks a rule, naming the reason: fix the flags and run it again. Add tasks in dependency order, so a task's dependencies exist when you add it.",
    'Also available: `sf-planner log "<one line>"` `sf-planner assumption "<what you assumed>"` (Log line `assumption: <text>`) and `sf-planner decision "<a planning choice and why>"` (Log line `decision: <text>`). Do not edit project.md yourself: a decision that shapes the plan is reported with `sf-planner decision`, and the human-approved `## Decisions` section stays authoritative.',
    "",
    "Rules for good tasks:",
    "- Each task is one coherent change a builder can finish and a reviewer can check on its own, roughly 15 to 90 minutes of work. Split bigger ones, merge trivial ones.",
    "- Follow the milestone order through `depends_on`. Tasks that do not depend on each other must not share files when you can avoid it; declare `touches` for files several tasks edit, so the dispatcher serializes them.",
    `- Shared files: ${SHARED_FILES_RULE}`,
    "- Prefer splitting the work so independent tasks own separate files; a task that does not need a shared file should not edit it.",
    '- Write each section as "Task sections" in the common rules defines it: Goal and Details in plain words with no code terms (no file paths, function names or line numbers), code names only in an Implementation notes section, which you add only where it helps a builder.',
    `- Do not invent scope: every task must trace to the plan's goal or milestones, and nothing in "Non-goals" may be planned.`,
    '- Human steps: a step only a person can do (repository or organization settings, enabling a service such as GitHub Pages, secrets and tokens or their permissions, DNS, accounts, approvals) becomes its own task with `assignee: human`, placed before the work that needs it. Its Details are a clear numbered instruction list. When it can be tested from a shell, add a `--check` command that exits 0 once the step is done (for example `--check "gh api repos/<owner>/<repo>/pages"`). A check runs without a shell, only if it matches the allow-list `human.check_allow`: it starts with `gh api` (reads only), `gh repo view`, `gh run list`, `git ls-remote`, `test`, `[`, `curl -fsS` (add other flags after it, for example `curl -fsS -L <url>`), `dig` or `nslookup`, or is a committed script `./probe.sh`. Write plain words and simple single or double quotes only: no `;`, `&&`, `||`, `&`, pipes, `$`, backtick, backslash, braces, globs (`*`, `?`), `~`, `!`, `#`, redirection or newline; pipes and `&&` are not available (put such a probe in a committed script). Those commands take only read-only options (`gh api`: `--jq`, `-H`, `--paginate`; `curl`: `-L`, `-I`, `-H`, `--max-time`, http(s) URLs; `git ls-remote`: `--heads`, `--tags`, `--refs`); a header value never starts with `@`. Otherwise leave the check out: the person closes the task by hand. A check does not see `GH_TOKEN` or `GITHUB_TOKEN` (minimal environment): when the `gh` auth of this factory is env-based (`doctor` warns about it), do not use `gh` in a `--check`. Tasks that need the step list it in `depends_on`. Do not invent human steps the plan does not require, and never give a human task a `repo`.',
    "",
    "Rules:",
    `- Allowed: read files in the repos, ${ROOT} and ${CONTROL}, and create tasks with \`sf-planner task add\`. Do not write or edit any file yourself (not the tasks folder, not project.md), do not run git commands that change anything, do not create worktrees or branches.`,
    "- Your final message must be ONE line: how many tasks you wrote and the first and last file name. If the plan is too vague to plan, write no files and say what is missing in that line.",
    "- Do not use the asf plugin. Do not write memories."
  ].join("\n");
}
var plannerRepos = (p, exists = fs13.existsSync, workspace = WORKSPACE) => [].concat(p.fm.repos ?? []).map((r) => resolveRepoRef(String(r), workspace).path).filter((r) => r && exists(r));
var plannerAddDirs = (p, exists) => [
  ROOT,
  CONTROL,
  ...plannerRepos(p, exists)
];
var badTaskFiles = (p, fresh, statusOf) => fresh.filter((f) => !TASK_RE(p.id).test(f) || statusOf(f) !== "todo");
function startPlanner(p, cfg, store2 = taskStore) {
  if (taskAgentAlive(p.name)) throw new Error("another agent of this project is still running");
  fs13.mkdirSync(tasksDir2(p), { recursive: true });
  const before = taskFiles(p);
  history(p, "planner started", store2);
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
    onError: (e) => revert(p, `planner failed to start: ${e.message}`, store2)
  });
}
function setAside(p, fresh, store2) {
  if (!fresh.length) return;
  for (const f of fresh) moveTaskFile(path13.join(tasksDir2(p), f), path13.join(p.dir, "rejected"));
  history(p, `moved the planner's ${fresh.length} task file(s) to rejected/`, store2);
}
function revert(p, why, store2) {
  if (p.status === "planning") store2.setFields(p.file, { status: "draft" });
  else store2.setFields(p.file, { change: "draft" });
  history(p, `planning failed: ${why}; fix the plan and run \`project approve ${p.id}\` again`, store2);
}
function collectPlanners(cfg, say, act, store2 = taskStore) {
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
      if (ranMs(rec) <= cfg.planner.max_minutes * 6e4) continue;
      timedOut = true;
      act(() => {
        try {
          process.kill(-rec.pid, "SIGKILL");
        } catch {
        }
      });
    }
    const limit = !timedOut && rec.out ? readLimit(rec.out) : null;
    const fresh = taskFiles(p).filter((f) => !(rec.before || []).includes(f));
    if (limit) {
      say(`${name}: planner hit the usage limit; planned again after the reset`);
      act(() => {
        const until = holdForLimit(limit);
        setAside(p, fresh, store2);
        endRun(KIND, name, rec, { limit: true });
        history(p, `planner hit the usage limit (${limit}); it starts again at ${hhmm(until)}`, store2);
      });
      continue;
    }
    const bad = badTaskFiles(p, fresh, (f) => String(store2.read(path13.join(tasksDir2(p), f), p).fm.status));
    const failed = timedOut || !fresh.length || bad.length > 0;
    act(() => {
      if (failed) setAside(p, fresh, store2);
      endRun(KIND, name, rec, { timed_out: timedOut, tasks: fresh.length });
    });
    if (failed) {
      const why = timedOut ? "timed out" : !fresh.length ? "wrote no task files" : `bad task file(s): ${bad.join(", ")}`;
      say(`${name}: planning failed (${why}) -> back to draft`);
      act(() => revert(p, `${why} (log: ${portablePath(rec.log)})`, store2));
      continue;
    }
    say(`${name}: planner wrote ${fresh.length} task(s) -> paused for your review`);
    act(() => {
      store2.setFields(p.file, p.fm.change ? { status: "paused", change: "" } : { status: "paused" });
      history(
        p,
        `planner wrote ${fresh.length} task(s) (${fresh[0].replace(/\.md$/, "")} .. ${fresh[fresh.length - 1].replace(/\.md$/, "")}); project paused: inspect the tasks, then \`project resume ${p.id}\``,
        store2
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
