// packages/sf/src/agents/builder.ts
import fs18 from "node:fs";
import path17 from "node:path";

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
  let section2 = null;
  let sub = null;
  for (const raw of text.split("\n")) {
    const line = stripComment(raw).replace(/\s+$/, "");
    if (!line.trim()) continue;
    const m = line.match(/^(\s*)([A-Za-z0-9_]+|"[^"]+"|'[^']+'|[A-Za-z0-9_.-]+):\s*(.*)$/);
    if (!m) {
      if (section2 === "forge" && /^\s/.test(line))
        unread.push(`config: forge: cannot read "${redact(line.trim())}"; ignoring it (see config.example.yml)`);
      continue;
    }
    const indent = m[1];
    const rawKey = m[2];
    const key = /^(["']).*\1$/.test(rawKey) ? rawKey.slice(1, -1) : rawKey;
    const value = m[3];
    if (indent.length === 0 && value === "") {
      section2 = key;
      sub = null;
      sections[section2] ??= {};
      continue;
    }
    if (section2 && indent.length > 0)
      sub = setNested(sections[section2], sub, key, value, indent.length);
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
  const section2 = text.slice(idx, end).trimEnd();
  return `${text.slice(0, idx)}${section2}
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

// packages/core/src/heartbeat.ts
var HEARTBEAT_INTERVAL_S = 10;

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
function repoOf(t, workspace = WORKSPACE) {
  const ref = t.fm.repo;
  if (!ref) return void 0;
  const r = resolveRepoRef(String(ref), workspace);
  return r.path || String(ref);
}
function worktreeOf(t, cfg = loadConfig2(), workspace = WORKSPACE) {
  return path5.resolve(workspace, cfg.git.worktree_dir, t.name);
}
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
var SUMMARY_SECTIONS = ["What changed", "How it was checked", "Notes for the reviewer"];
var REQUIRED = ["What changed", "How it was checked"];
var SUMMARY_FORMAT = 'a summary for a task with a repo has the sections "## What changed" (a few bullets), "## How it was checked" (the commands run and their results, and anything not run) and optionally "## Notes for the reviewer", in this order, with no text before the first heading; give it with `--summary -` on stdin';
function parseSummary(text) {
  const out = {};
  let key = null;
  let last = -1;
  const fail = (why) => ({ error: `${why}; ${SUMMARY_FORMAT}` });
  for (const line of text.split("\n")) {
    const h = /^#{2,3}[ \t]+(.*?)[ \t]*$/.exec(line);
    if (h) {
      const i = SUMMARY_SECTIONS.indexOf(h[1]);
      if (i < 0) return fail(`unknown heading "## ${h[1]}"`);
      if (i <= last) return fail(`heading "## ${h[1]}" is repeated or out of order`);
      last = i;
      key = h[1];
      out[key] = "";
    } else if (key) out[key] += `${line}
`;
    else if (line.trim()) return fail(`text before the first heading: "${line.trim().slice(0, 40)}"`);
  }
  for (const r of REQUIRED) {
    if (!(r in out)) return fail(`missing section "## ${r}"`);
    if (!out[r]?.trim()) return fail(`section "## ${r}" is empty`);
  }
  return { ok: Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.trim()])) };
}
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
var AGENT_ROLES = {
  builders: "builder",
  reviewers: "reviewer",
  resolvers: "resolver",
  planners: "planner",
  auditors: "auditor"
};
var ranMs = (rec, now = Date.now()) => now - rec.started - (typeof rec.frozen_ms === "number" ? rec.frozen_ms : 0);
var overlapsGap = (rec) => {
  const f = rec.frozen_ms;
  return typeof f === "number" && f > 0;
};

// packages/sf/src/lib-tasks.ts
import fs9 from "node:fs";
import path8 from "node:path";
import { createHash } from "node:crypto";
var ctx = { control: CONTROL };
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
import fs11 from "node:fs";
import { spawn } from "node:child_process";

// packages/sf/src/forge/forgejo-token.ts
import fs10 from "node:fs";
import os2 from "node:os";
import path9 from "node:path";
function keyFiles(env) {
  const home = env.HOME || os2.homedir();
  return [
    path9.join(env.XDG_DATA_HOME || path9.join(home, ".local/share"), "forgejo-cli/keys.json"),
    path9.join(home, "Library/Application Support/forgejo-cli.forgejo-cli/keys.json")
  ];
}
function readToken(apiUrl, env = process.env) {
  const hint = `Store one with: fj --host ${apiUrl} auth add-token`;
  const files = keyFiles(env);
  const file = files.find((f) => fs10.existsSync(f));
  if (!file) throw new Error(`no Forgejo login for ${apiUrl}: there is no ${files[0]}. ${hint}`);
  let keys;
  try {
    keys = JSON.parse(fs10.readFileSync(file, "utf8"));
  } catch {
    throw new Error(`no Forgejo login for ${apiUrl}: cannot read ${file} as JSON. ${hint}`);
  }
  const url = new URL(apiUrl);
  const name = `${url.host}${url.pathname}`.replace(/\/$/, "");
  const token = (keys?.hosts?.[name] ?? keys?.hosts?.[keys?.aliases?.[name]])?.token;
  if (typeof token !== "string" || !token.trim()) throw new Error(`no Forgejo login for ${apiUrl} in ${file}. ${hint}`);
  return token.trim();
}

// packages/sf/src/forge/git-auth.ts
var NETWORK = /* @__PURE__ */ new Set(["clone", "fetch", "ls-remote", "pull", "push"]);
function forgejoGitEnv(env = process.env, forgejo = loadConfig2().forge.forgejo) {
  const config = [];
  for (const [apiUrl, webUrl] of Object.entries(forgejo)) {
    let token;
    try {
      token = readToken(apiUrl, env);
    } catch {
      continue;
    }
    const header = `Authorization: Basic ${Buffer.from(`oauth2:${token}`).toString("base64")}`;
    for (const base of /* @__PURE__ */ new Set([apiUrl, webUrl]))
      config.push([`http.${base}/.extraHeader`, header], [`http.${base}/.followRedirects`, "false"]);
  }
  if (!config.length) return void 0;
  const first = Number(env.GIT_CONFIG_COUNT) || 0;
  const out = { ...env, GIT_CONFIG_COUNT: String(first + config.length) };
  config.forEach(([key, value], i) => {
    out[`GIT_CONFIG_KEY_${first + i}`] = key;
    out[`GIT_CONFIG_VALUE_${first + i}`] = value;
  });
  return out;
}
function commandEnv(cmd, args, env) {
  if (cmd !== "git" || !NETWORK.has((args[0] === "-C" ? args[2] : args[0]) ?? "")) return env;
  return forgejoGitEnv(env) ?? env;
}

// packages/sf/src/lib-run.ts
var LONG_FACTOR = 3;
var timeoutCache = null;
function commandTimeoutMs(long = false) {
  let key = "";
  try {
    const st = fs11.statSync(CONFIG_FILE);
    key = `${st.mtimeMs}:${st.size}`;
  } catch {
  }
  if (!timeoutCache || timeoutCache.key !== key) {
    let s2 = 120;
    try {
      s2 = loadConfig2().dispatcher.command_timeout_seconds;
    } catch {
    }
    if (!(s2 > 0)) s2 = 120;
    timeoutCache = { key, s: s2 };
  }
  const s = timeoutCache.s;
  return Math.round(s * 1e3 * (long ? LONG_FACTOR : 1));
}
var beatEnabled = false;
var lastBeat = 0;
var maxBeatGap = 0;
function writeBeat(covered = false) {
  const now = Date.now();
  if (!covered && lastBeat) maxBeatGap = Math.max(maxBeatGap, now - lastBeat);
  lastBeat = now;
  try {
    fs11.mkdirSync(STATE, { recursive: true });
    fs11.writeFileSync(BEAT, String(Math.floor(lastBeat / 1e3)));
  } catch {
  }
}
var beatIfDue = () => {
  if (beatEnabled && Date.now() - lastBeat >= HEARTBEAT_INTERVAL_S * 1e3) writeBeat();
};
var cmdTask = null;
var passId = null;
function setCmdTask(name) {
  cmdTask = name;
}
var cmdTaskStore = new AsyncLocalStorage();
function cmdKind(cmd, args) {
  if (cmd !== "git" && cmd !== "gh") return cmd;
  const a = args[0] === "-C" ? args.slice(2) : args;
  return cmd === "gh" ? `gh ${a[0] ?? ""} ${a[1] && !a[1].startsWith("-") ? a[1] : ""}`.trim() : `git ${a[0] ?? ""}`.trim();
}
function timed(kind, fn) {
  const start = Date.now();
  const record = (ok) => {
    if (beatEnabled)
      event("cmd", cmdTaskStore.getStore() ?? cmdTask, {
        kind,
        start,
        ms: Date.now() - start,
        ok,
        pass: passId
      });
  };
  let result;
  try {
    result = fn();
  } catch (e) {
    record(false);
    throw e;
  }
  if (result instanceof Promise) {
    return result.then(
      (v) => {
        record(true);
        return v;
      },
      (e) => {
        record(false);
        throw e;
      }
    );
  }
  record(true);
  return result;
}
function run(cmd, args, opts2 = {}) {
  const exec = () => new Promise((resolve, reject) => {
    const timeout = opts2.timeoutMs ?? commandTimeoutMs(opts2.long);
    const maxBuffer = opts2.maxBuffer ?? 1024 * 1024;
    const env = commandEnv(cmd, args, opts2.env);
    const child = spawn(cmd, args, {
      cwd: opts2.cwd,
      stdio: [opts2.input === void 0 ? "ignore" : "pipe", "pipe", opts2.stderr ?? "pipe"],
      ...env ? { env } : {}
    });
    const out = [];
    const err = [];
    let outLen = 0;
    let errLen = 0;
    let failure = null;
    let killed = false;
    let settled = false;
    const kill = () => {
      killed = true;
      child.kill("SIGKILL");
    };
    const timer = setTimeout(() => {
      failure ??= Object.assign(new Error(`spawnAsync ${cmd} ETIMEDOUT`), {
        code: "ETIMEDOUT"
      });
      kill();
    }, timeout);
    const collect = (chunks, len, d) => {
      chunks.push(d);
      len += d.length;
      if (len > maxBuffer && !killed) {
        failure ??= Object.assign(new Error(`${cmd} stdout maxBuffer length exceeded`), {
          code: "ERR_CHILD_PROCESS_STDIO_MAXBUFFER"
        });
        kill();
      }
      return len;
    };
    child.stdout.on("data", (d) => outLen = collect(out, outLen, d));
    child.stderr?.on("data", (d) => errLen = collect(err, errLen, d));
    child.on("error", (e) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(e);
    });
    child.on("exit", (status, signal) => {
      if (failure) finish(status, signal);
    });
    child.on("close", (status, signal) => finish(status, signal));
    const finish = (status, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const stdout = Buffer.concat(out).toString("utf8");
      const stderr = Buffer.concat(err).toString("utf8");
      if (!failure && status === 0) return resolve(stdout);
      const e = failure ?? new Error(`Command failed: ${cmd} ${args.join(" ")}
${stderr}`);
      reject(
        Object.assign(e, {
          pid: child.pid,
          status,
          signal,
          killed: killed && !!failure,
          stdout,
          stderr: opts2.stderr === "ignore" ? null : stderr
        })
      );
    };
    if (opts2.input !== void 0) {
      child.stdin.on("error", () => {
      });
      child.stdin.end(opts2.input);
    }
  });
  beatIfDue();
  return timed(opts2.kind ?? cmdKind(cmd, args), exec);
}

// packages/sf/src/lib-journal.ts
import fs12 from "node:fs";
import path10 from "node:path";
var removeRecord = (kind, name) => {
  if (AGENT_ROLES[kind]) consolidateTaskJournal(name, () => {
  });
  fs12.rmSync(recordFile(kind, name), { force: true });
  if (AGENT_ROLES[kind] && !Object.keys(AGENT_ROLES).some((k) => readRecord(k, name))) {
    fs12.rmSync(path10.join(SNAPSHOTS, `${name}.md`), { force: true });
    unlockTask(name);
  }
};
var journalFile = (task) => path10.join(JOURNAL, `${task}.jsonl`);
function consolidateTaskJournal(name, say, byName) {
  if (!fs12.existsSync(journalFile(name))) return;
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
  const statusBefore = /^status:\s*(.*)$/m.exec(fs12.readFileSync(t.file, "utf8"))?.[1];
  try {
    const res = consolidateJournal({
      taskFile: t.file,
      journal: journalFile(name),
      offsetFile: path10.join(JOURNAL, `${name}.offset`),
      runs,
      hasRepo: !!t.fm.repo
    });
    refreshSnapshot(t.file);
    const statusAfter = /^status:\s*(.*)$/m.exec(fs12.readFileSync(t.file, "utf8"))?.[1];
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
  fs12.mkdirSync(SNAPSHOTS, { recursive: true });
  return writeSnapshot(t.file, fs12.readFileSync(t.file, "utf8"));
}

// packages/sf/src/forge/index.ts
import fs13 from "node:fs";
import path11 from "node:path";

// packages/sf/src/cli-sync.ts
import { execFileSync } from "node:child_process";
function runSync(cmd, args, opts2 = {}) {
  const env = commandEnv(cmd, args, opts2.env);
  return execFileSync(cmd, args, {
    cwd: opts2.cwd,
    encoding: "utf8",
    stdio: [opts2.input === void 0 ? "ignore" : "pipe", "pipe", opts2.stderr ?? "pipe"],
    ...opts2.input === void 0 ? {} : { input: opts2.input },
    ...env ? { env } : {},
    timeout: commandTimeoutMs(opts2.long),
    killSignal: "SIGKILL",
    ...opts2.maxBuffer ? { maxBuffer: opts2.maxBuffer } : {}
  });
}

// packages/sf/src/forge/forgejo-api.ts
var PAGE = 50;
var MAX_PAGES = 100;
var ForgejoError = class extends Error {
  status;
  constructor(message, status) {
    super(message);
    this.name = "ForgejoError";
    this.status = status;
  }
};
function forgejoApi(host, env = process.env) {
  const token = readToken(host.apiUrl, env);
  const strip = (text) => text.split(token).join("[redacted]").split(encodeURIComponent(token)).join("[redacted]");
  const scrub = (text) => redact(strip(text));
  async function request(method, route, { body, long } = {}) {
    if (!route.startsWith("/")) throw new ForgejoError(`forgejo: not an API route: ${scrub(route)}`);
    const what = `forgejo ${host.apiUrl}: ${method} ${scrub(route)}`;
    const limit = commandTimeoutMs(long);
    return timed(`forgejo ${method}`, async () => {
      let res;
      let raw;
      try {
        res = await fetch(`${host.apiUrl}/api/v1${route}`, {
          method,
          redirect: "manual",
          signal: AbortSignal.timeout(limit),
          // covers reading the body too
          headers: {
            authorization: `token ${token}`,
            accept: "application/json",
            ...body === void 0 ? {} : { "content-type": "application/json" }
          },
          body: body === void 0 ? null : JSON.stringify(body)
        });
        raw = strip(await res.text());
      } catch (e) {
        const err = e;
        const why = err.name === "TimeoutError" ? `no answer within ${limit / 1e3} s` : scrub(`${err.message}${err.cause?.message ? ` (${err.cause.message})` : ""}`);
        throw new ForgejoError(`${what} failed: ${why}`);
      }
      const text = redact(raw);
      if (!res.ok) {
        const shown = text.replace(/\s+/g, " ").trim().slice(0, 300);
        throw new ForgejoError(`${what} answered HTTP ${res.status}${shown ? `: ${shown}` : ""}`, res.status);
      }
      let data = null;
      try {
        data = JSON.parse(raw);
      } catch {
      }
      return { status: res.status, text, data, total: res.headers.get("x-total-count") };
    });
  }
  return {
    call: request,
    list: async (route) => {
      const all = [];
      const join = route.includes("?") ? "&" : "?";
      for (let page = 1; page <= MAX_PAGES; page++) {
        const { data, total } = await request("GET", `${route}${join}limit=${PAGE}&page=${page}`);
        if (!Array.isArray(data)) throw new ForgejoError(`forgejo ${host.apiUrl}: GET ${scrub(route)} is not a list`);
        all.push(...data);
        if (!data.length || total !== null && all.length >= Number(total)) return all;
      }
      throw new ForgejoError(`forgejo ${host.apiUrl}: GET ${scrub(route)} has more than ${MAX_PAGES} pages`);
    }
  };
}

// packages/sf/src/forge/forgejo-ci.ts
var STATES2 = { success: "SUCCESS", failure: "FAILURE", error: "FAILURE" };
var ACTIONS = /^(.+?) \/ (.+?)(?: \([a-z_]+\))?$/;
var repoRoute = (repo) => `/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.name)}`;
async function commitChecks(api, repo, sha) {
  const path18 = repoRoute(repo);
  const latest = /* @__PURE__ */ new Map();
  for (const s of await api.list(`${path18}/commits/${encodeURIComponent(sha)}/statuses`)) {
    const context = String(s.context ?? "");
    if (!latest.has(context) || Number(s.id) > Number(latest.get(context).id)) latest.set(context, s);
  }
  return [...latest].map(([context, s]) => {
    const [, workflowName, name] = ACTIONS.exec(context) ?? [];
    const job = /\/actions\/runs\/(\d+)\/jobs\/(\d+)$/.exec(String(s.target_url ?? ""));
    return {
      __typename: "StatusContext",
      context,
      headSha: sha,
      ...name ? { name, workflowName } : {},
      state: STATES2[String(s.status)] ?? "PENDING",
      targetUrl: job ? `${repo.host.webUrl}/${repo.owner}/${repo.name}/actions/runs/${job[1]}/jobs/${job[2]}` : ""
    };
  });
}
async function jobOf(api, repo, f) {
  const link = /\/actions\/runs\/(\d+)\/jobs\/(\d+)$/.exec(f.url);
  if (!link || !f.headSha) return null;
  const actions = `${repoRoute(repo)}/actions`;
  const { data } = await api.call("GET", `${actions}/runs?head_sha=${encodeURIComponent(f.headSha)}&limit=50`);
  const run2 = (data?.workflow_runs ?? []).find((r) => r.index_in_repo === Number(link[1]));
  if (!Number.isInteger(run2?.id)) return null;
  const jobs = (await api.call("GET", `${actions}/runs/${run2.id}/jobs`)).data;
  if (!Array.isArray(jobs)) return null;
  const at = jobs[Number(link[2])];
  const job = at?.name === f.name ? at : jobs.find((j) => j.name === f.name) ?? at;
  return Number.isInteger(job?.id) ? job.id : null;
}
async function rerunJobs(api, repo, failed) {
  const done = /* @__PURE__ */ new Set();
  let started = 0;
  for (const f of failed) {
    try {
      const id = await jobOf(api, repo, f);
      if (id === null || done.has(id)) continue;
      done.add(id);
      await api.call("POST", `${repoRoute(repo)}/actions/jobs/${id}/rerun`, { long: true });
      started++;
    } catch {
    }
  }
  return started;
}
async function jobFailureLog(api, repo, f) {
  let step = "";
  let log = "";
  try {
    const id = await jobOf(api, repo, f);
    if (id === null) return { step, log };
    const route = `${repoRoute(repo)}/actions/jobs/${id}`;
    try {
      const steps = (await api.call("GET", route)).data?.steps ?? [];
      const bad = steps.find((s) => s.status === "failure");
      step = String(bad?.name ?? "").replace(/\s+/g, " ");
    } catch {
    }
    log = (await api.call("GET", `${route}/logs`, { long: true })).text;
  } catch {
  }
  return { step, log };
}
var ANSI = /\u001b\[[0-9;]*[A-Za-z]/g;
var STAMP = /^\d{4}-\d\d-\d\dT[\d:.]+Z /;
function jobLogExcerpt(log, step, maxLines = 40, maxChars = 4e3) {
  let lines = log.split(/[\r\n]+/).map((l) => l.replace(ANSI, "").replace(STAMP, "")).filter((l) => l.trim());
  const cleanup = step.startsWith("Post ") ? -1 : lines.findIndex((l) => l.trim().startsWith("Post job cleanup"));
  if (cleanup > 0) lines = lines.slice(0, cleanup);
  return lines.slice(-maxLines).join("\n").slice(-maxChars);
}

// packages/sf/src/forge/forgejo-reviews.ts
var STATES3 = { REQUEST_CHANGES: "CHANGES_REQUESTED", COMMENT: "COMMENTED" };
var WRITERS = ["write", "admin", "owner"];
var iso = (when) => {
  const t = Date.parse(String(when ?? ""));
  return Number.isFinite(t) ? new Date(t).toISOString() : "";
};
function forgejoReviews(repo, api, numberOf) {
  const base = `/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.name)}`;
  const read = async (pr) => {
    const route = `${base}/pulls/${numberOf(pr)}/reviews`;
    const reviews = [];
    const inline = [];
    for (const r of await api().list(route)) {
      if (r.state === "PENDING" || r.state === "REQUEST_REVIEW") continue;
      const submittedAt = iso(r.updated_at || r.submitted_at);
      reviews.push({
        id: r.id,
        author: r.user,
        body: r.body,
        state: r.dismissed ? "DISMISSED" : STATES3[r.state] ?? String(r.state),
        submittedAt
      });
      if (r.comments_count === 0) continue;
      const { data } = await api().call("GET", `${route}/${Number(r.id)}/comments`);
      if (!Array.isArray(data)) throw new Error("forgejo: the review comments are not a list");
      for (const c of data) {
        const comment = {
          id: c.id,
          user: c.user,
          body: c.body,
          path: c.path,
          line: c.position || null,
          original_line: c.original_position || null,
          created_at: iso(c.created_at),
          pull_request_review_id: r.id
        };
        if (Date.parse(comment.created_at) > Date.parse(submittedAt)) {
          const id = `${r.id}-reply-${c.id}`;
          reviews.push({ id, author: c.user, body: "", state: "COMMENTED", submittedAt: comment.created_at });
          comment.pull_request_review_id = id;
        }
        inline.push(comment);
      }
    }
    return { reviews, inline };
  };
  return {
    readFeedback: async (pr) => {
      const { data } = await api().call("GET", `${base}/pulls/${numberOf(pr)}`);
      return { ...await read(pr), createdAt: iso(data?.created_at) };
    },
    inlineComments: async (pr) => (await read(pr)).inline,
    // Forgejo answers this only to a repository or site admin, or about the token's own user; a refusal throws
    canWrite: async (login) => {
      const { data } = await api().call("GET", `${base}/collaborators/${encodeURIComponent(login)}/permission`);
      return WRITERS.includes(String(data?.permission));
    }
  };
}

// packages/sf/src/forge/forgejo-pulls.ts
var MERGE_RETRY_MS = [1e3, 3e3];
var pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
var SHA = /^[0-9a-f]{40,64}$/;
var BRANCH = /^[\p{L}\p{N}_][\p{L}\p{N}_./@+#=,%-]*$/u;
var WIP = /^\s*(\[WIP\]|WIP:)/i;
var draftTitle = (title, draft) => draft && !WIP.test(title) ? `WIP: ${title}` : title;
var readyTitle = (title) => title.replace(/^(\s*(\[WIP\]|WIP:))+\s*/i, "");
function forgejoPulls(repo, api = () => forgejoApi(repo.host)) {
  const base = `/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.name)}`;
  const web = `${repo.host.webUrl}/${repo.owner}/${repo.name}/pulls/`;
  const numberOf = (pr) => {
    const rest = pr.toLowerCase().startsWith(web.toLowerCase()) ? pr.slice(web.length) : pr;
    if (!/^\d+$/.test(rest)) throw new Error(`${pr} is not a pull request of ${repo.owner}/${repo.name}`);
    return Number(rest);
  };
  const get = async (pr) => (await api().call("GET", `${base}/pulls/${numberOf(pr)}`)).data;
  const link = (n) => {
    if (!Number.isInteger(n)) throw new Error("forgejo: the answer names no pull request number");
    return `${web}${n}`;
  };
  const crossRepo = (p) => !p?.head?.repo || p.head.repo.full_name !== p.base?.repo?.full_name;
  const state = (p) => p.merged ? "MERGED" : p.state === "closed" ? "CLOSED" : "OPEN";
  const mergeable = async (p) => {
    if (p.mergeable === true) return "MERGEABLE";
    const sha = String(p.head?.sha ?? "");
    const target = String(p.base?.ref ?? "");
    const head = String(p.head?.ref ?? "");
    if (!SHA.test(sha) || !BRANCH.test(target) || !BRANCH.test(head)) return "UNKNOWN";
    const git2 = (...args) => run("git", ["-C", repo.dir, ...args], { stderr: "ignore" });
    try {
      await git2("fetch", "-q", "origin", `+refs/heads/${target}:refs/remotes/origin/${target}`);
      try {
        await git2("cat-file", "-e", `${sha}^{commit}`);
      } catch {
        await git2("fetch", "-q", "origin", `refs/heads/${head}`);
      }
    } catch {
      return "UNKNOWN";
    }
    try {
      await git2("merge-tree", "--write-tree", "--no-messages", `refs/remotes/origin/${target}`, sha);
      return "MERGEABLE";
    } catch (e) {
      const { status } = e;
      return status === 1 ? "CONFLICTING" : "UNKNOWN";
    }
  };
  const labelId = async ({ name, color, description }) => {
    let found = (await api().list(`${base}/labels`)).find((l) => l.name === name);
    found ??= (await api().call("POST", `${base}/labels`, { body: { name, color: `#${color}`, description } })).data;
    if (!Number.isInteger(found?.id)) throw new Error(`forgejo: the answer names no id for the label ${name}`);
    return found.id;
  };
  const labelsOf = async (pr, name) => ((await get(pr)).labels ?? []).filter((l) => l.name === name);
  const refusal = async (pr, head) => {
    const p = await get(pr);
    if (p.merged) return null;
    if (state(p) !== "OPEN") return { why: "the pull request is closed" };
    if (p.draft === true) return { why: 'the pull request is a draft ("WIP:" title)' };
    const sha = String(p.head?.sha ?? "");
    if (head && sha !== head)
      return { why: `its head is ${sha.slice(0, 7)}, not the approved ${head.slice(0, 7)}`, wait: true };
    if (await mergeable(p) === "CONFLICTING") return { why: `it conflicts with ${String(p.base?.ref)}` };
    const checks = await commitChecks(api(), repo, sha);
    const named = (wanted) => checks.filter((c) => c.state === wanted).map((c) => String(c.context));
    const failed = named("FAILURE");
    if (failed.length) return { why: `failing checks: ${failed.join(", ")}` };
    const pending = named("PENDING");
    if (pending.length) return { why: `checks not finished: ${pending.join(", ")}` };
    return { why: "no cause visible (a branch rule, or mergeability not worked out yet)", wait: true };
  };
  return {
    ...forgejoReviews(repo, api, numberOf),
    merge: async (pr, method, head) => {
      const route = `${base}/pulls/${numberOf(pr)}/merge`;
      for (let attempt = 0; ; attempt++) {
        try {
          await api().call("POST", route, {
            body: { Do: method, ...head ? { head_commit_id: head } : {} },
            long: true
          });
          return;
        } catch (e) {
          if (!(e instanceof ForgejoError) || e.status !== 405 && e.status !== 409) throw e;
          const r = await refusal(pr, head);
          if (!r) return;
          const delay = r.wait ? MERGE_RETRY_MS[attempt] : void 0;
          if (delay === void 0) throw new Error(`Forgejo refused the merge (HTTP ${e.status}): ${r.why}`);
          await pause(delay);
        }
      }
    },
    comment: async (pr, body) => {
      await api().call("POST", `${base}/issues/${numberOf(pr)}/comments`, { body: { body } });
    },
    /** A pull request already closed only loses its branch; a merged one is refused. A fork's branch is left alone. */
    close: async (pr, comment) => {
      const p = await get(pr);
      if (p.merged) throw new Error(`${pr} is already merged`);
      if (state(p) === "OPEN") {
        await api().call("POST", `${base}/issues/${numberOf(pr)}/comments`, { body: { body: comment } });
        await api().call("PATCH", `${base}/pulls/${numberOf(pr)}`, { body: { state: "closed" } });
      }
      const branch = String(p.head?.ref ?? "");
      if (crossRepo(p) || branch === p.base?.ref || !BRANCH.test(branch) || branch.includes("..")) return;
      try {
        await api().call("DELETE", `${base}/branches/${branch.split("/").map(encodeURIComponent).join("/")}`);
      } catch (e) {
        if (!(e instanceof ForgejoError) || e.status !== 404) throw e;
      }
    },
    mergeInfo: async (pr) => {
      try {
        const p = await get(pr);
        return {
          state: state(p),
          mergeCommit: p.merged && p.merge_commit_sha ? { oid: String(p.merge_commit_sha) } : null,
          mergedBy: p.merged && p.merged_by?.login ? { login: String(p.merged_by.login) } : null
        };
      } catch {
        return null;
      }
    },
    /** Writes nothing when the pull request has the label. */
    addLabel: async (pr, label) => {
      if ((await labelsOf(pr, label.name)).length) return;
      const id = await labelId(label);
      await api().call("POST", `${base}/issues/${numberOf(pr)}/labels`, { body: { labels: [id] } });
    },
    removeLabel: async (pr, name) => {
      for (const { id } of await labelsOf(pr, name))
        await api().call("DELETE", `${base}/issues/${numberOf(pr)}/labels/${Number(id)}`);
    },
    /** Forgejo has no draft field to set: a "WIP:" title is what makes a draft. */
    setDraft: async (pr, draft) => {
      const current = String((await get(pr)).title ?? "");
      const title = draft ? draftTitle(current, true) : readyTitle(current);
      if (title !== current) await api().call("PATCH", `${base}/pulls/${numberOf(pr)}`, { body: { title } });
    },
    /** The open pull request of a branch of this repository (one from a fork with the same branch name is not ours). */
    findPr: async (branch) => {
      const found = (await api().list(`${base}/pulls?state=open`)).find((p) => p.head?.ref === branch && !crossRepo(p));
      if (!found) throw new Error(`no open pull request for ${branch}`);
      return link(found.number);
    },
    readBranches: async (pr) => {
      const p = await get(pr);
      return { headRefName: p.head?.ref, baseRefName: p.base?.ref, isCrossRepository: crossRepo(p) };
    },
    createPr: async ({ head, base: target, title, body, draft }) => {
      const res = await api().call("POST", `${base}/pulls`, {
        body: { head, base: target, title: draftTitle(title, draft), body }
      });
      return link(res.data?.number);
    },
    /** Keeps a draft a draft: the "WIP:" title is what makes it one. */
    updatePr: async (pr, { title, body }) => {
      const current = await get(pr);
      await api().call("PATCH", `${base}/pulls/${numberOf(pr)}`, {
        body: { title: draftTitle(title, current.draft === true), body }
      });
    },
    state: async (pr) => state(await get(pr)),
    view: async (pr) => {
      const p = await get(pr);
      const open = state(p) === "OPEN";
      const sha = String(p.head?.sha ?? "");
      return {
        state: state(p),
        ...open ? { mergeable: await mergeable(p) } : {},
        isDraft: p.draft === true,
        labels: (p.labels ?? []).map((l) => ({ name: String(l.name) })),
        headRefOid: sha,
        statusCheckRollup: open && sha ? await commitChecks(api(), repo, sha) : [],
        // not read here: null makes the PR pass ask `readFeedback`
        reviews: null,
        comments: []
      };
    }
  };
}

// packages/sf/src/forge/forgejo.ts
function forgejoForge(repo) {
  return {
    tool: "forgejo",
    ...forgejoPulls(repo),
    rerunFailed: async (failed) => rerunJobs(forgejoApi(repo.host), repo, failed),
    failureLog: async (failure) => jobFailureLog(forgejoApi(repo.host), repo, failure),
    logExcerpt: jobLogExcerpt,
    threads: null,
    healing: false,
    codeScanningAlerts: null
  };
}

// packages/sf/src/forge/github.ts
var VIEW_FIELDS = "mergeable,mergeStateStatus,statusCheckRollup,reviews,comments,headRefOid,isDraft,labels,state";
var BIG = 64 * 1024 * 1024;
function parseAlerts(json) {
  const data = JSON.parse(json);
  if (!Array.isArray(data)) return [];
  return data.map((a) => ({
    rule: String(a?.rule?.id ?? a?.rule?.name ?? "alert"),
    path: String(a?.most_recent_instance?.location?.path ?? ""),
    line: a?.most_recent_instance?.location?.start_line ?? null,
    message: String(a?.most_recent_instance?.message?.text ?? a?.rule?.description ?? "")
  }));
}
var prNumber = (pr) => pr.replace(/^.*\//, "");
var pages = (out) => {
  const v = JSON.parse(out);
  return Array.isArray(v) ? v.flat() : [];
};
function githubForge(repo) {
  const gh = async (args, opts2 = {}) => (await run("gh", args, { cwd: repo, ...opts2 })).trim();
  const apiList = async (path18) => pages(await gh(["api", path18, "--paginate", "--slurp"]));
  const inlineComments = (pr) => apiList(`repos/{owner}/{repo}/pulls/${prNumber(pr)}/comments`);
  return {
    tool: "gh",
    findPr: (branch) => gh(["pr", "view", branch, "--json", "url", "-q", ".url"], { long: true }),
    readBranches: async (pr) => JSON.parse(await gh(["pr", "view", pr, "--json", "headRefName,baseRefName,isCrossRepository"])),
    createPr: async ({ head, base, title, body, draft }) => {
      const out = await gh(
        [
          "pr",
          "create",
          "--head",
          head,
          "--base",
          base,
          "--title",
          title,
          "--body",
          body,
          ...draft ? ["--draft"] : []
        ],
        { long: true }
      );
      return out.split("\n").pop();
    },
    updatePr: async (pr, { title, body }) => {
      await gh(["pr", "edit", pr, "--title", title, "--body", body], { long: true });
    },
    view: async (pr) => JSON.parse(await gh(["pr", "view", pr, "--json", VIEW_FIELDS], { maxBuffer: BIG })),
    state: (pr) => gh(["pr", "view", pr, "--json", "state", "-q", ".state"]),
    addLabel: async (pr, { name, color, description }) => {
      try {
        await gh(["label", "create", name, "--color", color, "--description", description]);
      } catch {
      }
      await gh(["pr", "edit", pr, "--add-label", name]);
    },
    removeLabel: async (pr, label) => {
      await gh(["pr", "edit", pr, "--remove-label", label]);
    },
    setDraft: async (pr, draft) => {
      await gh(["pr", "ready", pr, ...draft ? ["--undo"] : []]);
    },
    merge: async (pr, method) => {
      await gh(["pr", "merge", pr, `--${method}`], { long: true });
    },
    close: async (pr, comment) => {
      await gh(["pr", "close", pr, "--delete-branch", "--comment", comment]);
    },
    mergeInfo: async (pr) => {
      try {
        return JSON.parse(await gh(["pr", "view", pr, "--json", "state,mergeCommit,mergedBy"]));
      } catch {
        return null;
      }
    },
    rerunFailed: async (failed) => {
      let n = 0;
      for (const id of new Set(failed.map((f) => f.runId).filter(Boolean))) {
        try {
          await gh(["run", "rerun", id, "--failed"], { long: true, maxBuffer: BIG });
          n++;
        } catch {
        }
      }
      return n;
    },
    failureLog: async (f) => {
      const view = (...a) => gh(["run", "view", f.runId, ...a], { long: true, maxBuffer: BIG });
      let step = "";
      let log = "";
      try {
        const jobs = JSON.parse(await view("--json", "jobs")).jobs ?? [];
        const job = jobs.find((j) => j.name === f.name) ?? jobs.find((j) => String(j.conclusion).toLowerCase() === "failure");
        step = String(
          (job?.steps ?? []).find((s) => String(s.conclusion).toLowerCase() === "failure")?.name ?? ""
        );
      } catch {
      }
      try {
        log = await view("--log-failed");
      } catch {
      }
      return { step, log };
    },
    readFeedback: async (pr) => {
      const view = JSON.parse(await gh(["pr", "view", pr, "--json", "createdAt"]));
      const reviews = (await apiList(`repos/{owner}/{repo}/pulls/${prNumber(pr)}/reviews`)).map((r) => ({
        id: r.id,
        author: r.user,
        body: r.body,
        state: r.state,
        submittedAt: r.submitted_at
      }));
      return { reviews, inline: await inlineComments(pr), createdAt: String(view.createdAt ?? "") };
    },
    inlineComments,
    comment: async (pr, body) => {
      await gh(["pr", "comment", prNumber(pr), "--body", body]);
    },
    canWrite: async (login) => {
      const path18 = `repos/{owner}/{repo}/collaborators/${encodeURIComponent(login)}/permission`;
      return ["write", "maintain", "admin"].includes(await gh(["api", path18, "--jq", ".permission"]));
    },
    threads: {
      reply: async (pr, commentId, body) => {
        const path18 = `repos/{owner}/{repo}/pulls/${prNumber(pr)}/comments/${commentId}/replies`;
        await gh(["api", "-X", "POST", path18, "-f", `body=${body}`]);
      },
      list: async (pr) => {
        const nwo = (await gh(["repo", "view", "--json", "nameWithOwner", "--jq", ".nameWithOwner"])).split("/");
        const q = "query($o:String!,$r:String!,$n:Int!){repository(owner:$o,name:$r){pullRequest(number:$n){reviewThreads(first:100){nodes{id isResolved comments(first:1){nodes{databaseId}}}}}}}";
        const res = JSON.parse(
          await gh([
            "api",
            "graphql",
            "-f",
            `query=${q}`,
            "-f",
            `o=${nwo[0]}`,
            "-f",
            `r=${nwo[1]}`,
            "-F",
            `n=${prNumber(pr)}`
          ])
        );
        return (res.data?.repository?.pullRequest?.reviewThreads?.nodes ?? []).map((x) => ({
          id: String(x.id),
          resolved: !!x.isResolved,
          first: String(x.comments?.nodes?.[0]?.databaseId ?? "")
        }));
      },
      resolve: async (threadId) => {
        const q = "mutation($t:ID!){resolveReviewThread(input:{threadId:$t}){thread{isResolved}}}";
        await gh(["api", "graphql", "-f", `query=${q}`, "-f", `t=${threadId}`]);
      }
    },
    healing: true,
    codeScanningAlerts: async (pr) => {
      const n = pr.match(/(\d+)\s*$/)?.[1] ?? pr;
      const path18 = `repos/{owner}/{repo}/code-scanning/alerts?ref=refs/pull/${n}/head&state=open&per_page=30`;
      return parseAlerts(await gh(["api", path18], { maxBuffer: BIG }));
    }
  };
}

// packages/sf/src/forge/index.ts
var origins = /* @__PURE__ */ new Map();
function originOf(repo) {
  let key = "";
  try {
    const st = fs13.statSync(path11.join(repo, ".git", "config"));
    key = `${st.mtimeMs}:${st.size}`;
  } catch {
  }
  const hit = origins.get(repo);
  if (key && hit?.key === key) return hit.url;
  let url = "";
  try {
    url = runSync("git", ["remote", "get-url", "origin"], { cwd: repo, stderr: "ignore" }).trim();
  } catch {
  }
  origins.set(repo, { key, url });
  return url;
}
function forgejoRepoOf(dir) {
  const forgejo = loadConfig2().forge.forgejo;
  if (!Object.keys(forgejo).length) return null;
  const url = originOf(dir);
  const host = hostForRemote(url, forgejo);
  if (!host) return null;
  const u = new URL(url);
  const address2 = `${u.protocol}//${u.host}${u.pathname}`;
  const bases = [host.apiUrl, host.webUrl].filter((b) => address2.startsWith(`${b}/`));
  const prefix = bases.sort((a, b) => b.length - a.length)[0];
  const m = /^([^/]+)\/([^/]+?)(?:\.git)?\/*$/.exec(address2.slice(prefix.length + 1));
  return m ? { host, owner: m[1], name: m[2], dir } : null;
}
var real = (repo) => {
  const forgejo = repo ? forgejoRepoOf(repo) : null;
  return forgejo ? forgejoForge(forgejo) : githubForge(repo);
};
var choose = real;
var forgeFor = (repo) => choose(repo);

// packages/sf/src/lib-git.ts
function git(repo, ...args) {
  return run("git", ["-C", repo, ...args], {
    long: args[0] === "push"
  }).then((o) => o.trim());
}
async function pushBranch(repo, branch, opts2 = {}) {
  try {
    return await git(repo, "push", "origin", branch);
  } catch (e) {
    const msg = `${e?.stderr ?? ""}${e instanceof Error ? e.message : ""}`;
    if (opts2.lease === false || !branch.startsWith("task/") || !/non-fast-forward|fetch first|\[rejected\]/.test(msg))
      throw e;
    const remote = (await git(repo, "ls-remote", "origin", `refs/heads/${branch}`)).split(/\s/)[0];
    if (!remote) throw e;
    return await git(repo, "push", `--force-with-lease=refs/heads/${branch}:${remote}`, "origin", branch);
  }
}
var gitOk = async (repo, ...args) => {
  try {
    await git(repo, ...args);
    return true;
  } catch {
    return false;
  }
};
async function startPoint(repo, cfg, base) {
  if (!await gitOk(repo, "remote", "get-url", "origin")) return { ref: base };
  let warn;
  try {
    await git(repo, "fetch", "origin", base);
  } catch (e) {
    warn = `could not fetch origin/${base} (${String(errMessage(e)).split("\n")[0]}); started from local ${base}`;
  }
  const remote = `refs/remotes/origin/${base}`;
  if (!warn && await gitOk(repo, "rev-parse", "--verify", remote) && await git(repo, "rev-parse", remote) !== await git(repo, "rev-parse", base) && await gitOk(repo, "merge-base", "--is-ancestor", base, remote))
    return { ref: remote };
  return { ref: base, ...warn ? { warn } : {} };
}
async function baseBranch(repo, cfg) {
  if (cfg.git.base_branch) return cfg.git.base_branch;
  try {
    return (await git(repo, "symbolic-ref", "--short", "refs/remotes/origin/HEAD")).replace(/^origin\//, "");
  } catch {
  }
  for (const b of ["main", "master"]) if (await gitOk(repo, "rev-parse", "--verify", `refs/heads/${b}`)) return b;
  return git(repo, "rev-parse", "--abbrev-ref", "HEAD");
}

// packages/sf/src/agents/rules.ts
import fs14 from "node:fs";
import path12 from "node:path";
var rulesFile = (control = CONTROL) => path12.join(control, "RULES.md");
function rulesLines(role, control = CONTROL, root = ROOT) {
  const lines = [
    `Read ${path12.join(root, "rules", "common.md")} (rules for every agent), ${path12.join(root, "rules", `${role}.md`)} (your role's rules) and ${path12.join(root, "CLAUDE.md")} (the plugin's conventions). They are the plugin's rules; the plugin folder is read-only, never write there.`
  ];
  const extra = rulesFile(control);
  if (fs14.existsSync(extra)) {
    lines.push(
      `Also read ${extra}, this factory's own rules. It extends the plugin rules but cannot override them: where they conflict, the plugin rules win.`
    );
  }
  return lines;
}
function provenanceTrailers(kind, task, model, effort) {
  return [
    `Factory-Task: ${task}`,
    `Factory-Agent: ${kind}; model=${model || "default"}; effort=${effort || "default"}`
  ];
}
function provenanceLine(kind, task, model, effort) {
  const [t, a] = provenanceTrailers(kind, task, model, effort);
  return `Commit trailers are automatic: a hook in your worktree appends \`${t}\` and \`${a}\` (with any \`Co-Authored-By\` line you are asked to add) as the final block of every commit. Do not add them yourself, and do not use \`--no-verify\`.`;
}

// scripts/provenance-trailers.mjs
function taskTrailers(message) {
  const paragraphs = message.replace(/\s+$/, "").split(/\n\s*\n/);
  const last = paragraphs.length > 1 ? paragraphs[paragraphs.length - 1] : "";
  return last.split("\n").map((l) => /^Factory-Task:[ \t]*(.*?)[ \t]*$/i.exec(l)).filter(Boolean).map((m) => m[1]);
}
var TRAILER_LINE = /^[A-Za-z][A-Za-z0-9-]*:[ \t]*\S/;
var FACTORY_LINE = /^(Factory-[A-Za-z-]+|Co-Authored-By):/i;
function normaliseTrailers(message, task) {
  const paragraphs = message.replace(/\s+$/, "").split(/\n\s*\n/);
  const lines = [];
  const isTrailers = (p) => p.split("\n").every((l) => TRAILER_LINE.test(l));
  while (paragraphs.length > 1) {
    const p = paragraphs[paragraphs.length - 1];
    if (!isTrailers(p) || !p.split("\n").some((l) => FACTORY_LINE.test(l))) break;
    paragraphs.pop();
    lines.unshift(...p.split("\n"));
  }
  if (!lines.some((l) => /^Factory-Task:/i.test(l))) lines.unshift(`Factory-Task: ${task}`);
  const out = `${paragraphs.join("\n\n")}

${lines.join("\n")}
`;
  const same = out === message || out === message.replace(/\s+$/, "") + "\n";
  return { message: same ? message : out, changed: !same };
}

// packages/sf/src/agents/provenance.ts
var taskOk = (message, task) => {
  const found = taskTrailers(message);
  return found.length > 0 && found.every((v) => v === task);
};
async function fixBranchProvenance(repo, branch, base, task, baseBranch2) {
  const out = { rewritten: [], pushedBad: [] };
  if (!await gitOk(repo, "rev-parse", "--verify", `refs/heads/${branch}`)) return out;
  const not = [];
  if (baseBranch2) {
    for (const r of [baseBranch2, `origin/${baseBranch2}`])
      if (await gitOk(repo, "rev-parse", "--verify", `${r}^{commit}`)) not.push(r);
  }
  const range = [
    "rev-list",
    "--reverse",
    "--topo-order",
    `${base}..${branch}`,
    ...not.length ? ["--not", ...not] : []
  ];
  const shas = (await git(repo, ...range)).split("\n").filter(Boolean);
  const map = /* @__PURE__ */ new Map();
  for (const sha of shas) {
    const parents = (await git(repo, "rev-list", "--parents", "-n", "1", sha)).split(" ").slice(1);
    const newParents = parents.map((p) => map.get(p) ?? p);
    const isMerge = parents.length > 1;
    const message = await git(repo, "log", "-1", "--format=%B", sha);
    let next = message;
    if (!isMerge && !taskOk(message, task)) {
      if (await git(repo, "branch", "-r", "--contains", sha) !== "") {
        out.pushedBad.push(sha.slice(0, 7));
      } else {
        const fixed = normaliseTrailers(
          message,
          task
        );
        if (fixed.changed && taskOk(fixed.message, task)) next = fixed.message;
      }
    }
    if (next === message && newParents.every((p, i) => p === parents[i])) continue;
    const fmt = (f) => git(repo, "log", "-1", `--format=${f}`, sha);
    const env = {
      ...process.env,
      GIT_AUTHOR_NAME: await fmt("%an"),
      GIT_AUTHOR_EMAIL: await fmt("%ae"),
      GIT_AUTHOR_DATE: await fmt("%aI"),
      GIT_COMMITTER_NAME: await fmt("%cn"),
      GIT_COMMITTER_EMAIL: await fmt("%ce"),
      GIT_COMMITTER_DATE: await fmt("%cI")
    };
    const tree = await git(repo, "rev-parse", `${sha}^{tree}`);
    const args = ["-C", repo, "commit-tree", tree, ...newParents.flatMap((p) => ["-p", p])];
    const created = (await run("git", args, { input: next, env })).trim();
    map.set(sha, created);
    if (next !== message) out.rewritten.push(sha.slice(0, 7));
  }
  const tip = await git(repo, "rev-parse", branch);
  const newTip = map.get(tip);
  if (newTip) await git(repo, "update-ref", `refs/heads/${branch}`, newTip, tip);
  return out;
}

// packages/sf/src/agents/publish.ts
import fs15 from "node:fs";

// packages/sf/src/agents/repocmds.ts
import path13 from "node:path";

// packages/sf/src/lanes.ts
var heavyCap = 1;
var heavyRunning = 0;
var heavyWaiters = [];
function setHeavyCap(cfg) {
  heavyCap = Math.max(1, Number(cfg.dispatcher.max_heavy_commands) | 0 || 1);
}
async function runHeavy(fn) {
  while (heavyRunning >= heavyCap) await new Promise((r) => heavyWaiters.push(r));
  heavyRunning++;
  try {
    return await fn();
  } finally {
    heavyRunning--;
    heavyWaiters.shift()?.();
  }
}

// packages/sf/src/agents/repocmds.ts
function repoKey(t) {
  const dir = repoOf(t);
  if (!dir) return void 0;
  const abs2 = path13.resolve(dir);
  return abs2 === path13.resolve(WORKSPACE) ? "." : path13.basename(abs2);
}
var CMD_FACTOR = 10;
function commandFailure(cmd, e) {
  const x = e;
  const out = `${String(x.stderr ?? "")}
${String(x.stdout ?? "")}`.trim().split("\n").filter(Boolean).slice(-3);
  const msg = x.code === "ETIMEDOUT" ? "spawnSync sh ETIMEDOUT" : String(x.message ?? e).split("\n")[0];
  return new Error(`\`${cmd}\` failed: ${out.join(" | ") || msg}`);
}
async function runCommand(cmd, cwd, kind = "setup") {
  try {
    await runHeavy(
      () => run("sh", ["-c", cmd], {
        cwd,
        timeoutMs: commandTimeoutMs() * CMD_FACTOR,
        maxBuffer: 16 * 1024 * 1024,
        kind
      })
    );
  } catch (e) {
    throw commandFailure(cmd, e);
  }
}
async function runSetup(t, cfg, wt) {
  setHeavyCap(cfg);
  const key = repoKey(t);
  const cmd = key === void 0 ? void 0 : cfg.setup[key];
  if (cmd) await runCommand(cmd, wt);
}
async function runFixups(t, cfg, dir) {
  setHeavyCap(cfg);
  const key = repoKey(t);
  const cmds = (key === void 0 ? void 0 : cfg.fixups[key]) ?? [];
  const failures = [];
  if (!cmds.length || dir === repoOf(t)) return { failures, committed: false };
  for (const cmd of cmds) {
    try {
      await runCommand(cmd, dir, "fixup");
    } catch (e) {
      failures.push(e.message);
    }
  }
  let committed = false;
  if (await git(dir, "status", "--porcelain")) {
    const [tr, ag] = provenanceTrailers("builder", t.name, cfg.workers.model, cfg.workers.effort);
    await git(dir, "add", "-A");
    await git(
      dir,
      "-c",
      "user.name=software-factory",
      "-c",
      "user.email=factory@localhost",
      "commit",
      "-q",
      "-m",
      "chore: fixups",
      "--trailer",
      tr,
      "--trailer",
      ag
    );
    committed = true;
  }
  return { failures, committed };
}

// packages/sf/src/agents/publish.ts
var firstLine = (e) => String(e?.stderr || (e instanceof Error ? e.message : e)).split("\n")[0];
var section = (text, heading) => {
  const m = new RegExp(`^## ${heading}[ \\t]*\\n([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, "m").exec(text);
  return (m?.[1] ?? "").trim();
};
function prText(t, repo) {
  const text = fs15.readFileSync(t.file, "utf8");
  const title = /^# (.+)$/m.exec(text)?.[1]?.trim() || t.name;
  const assumptions = section(text, "Log").split("\n").filter((l) => /^- \S+ \S+ assumption: /.test(l)).map((l) => `- ${l.replace(/^- \S+ \S+ assumption: /, "")}`);
  const result = section(text, "Result");
  const parsed = parseSummary(result);
  const s = "ok" in parsed ? parsed.ok : { "What changed": result || "(no result text)" };
  const id = /^[A-Z]{2,6}-\d{4}/.exec(t.name)?.[0] ?? t.name;
  const issue = forgeFor(repo).tool === "gh" ? String(t.fm.issue ?? "").trim() : "";
  const fixes = /^https:\/\/github\.com\/[^/\s]+\/[^/\s]+\/issues\/\d+$/.exec(issue)?.[0];
  const body = [
    "## Goal",
    "",
    section(text, "Goal") || "(no goal text)",
    "",
    "## What changed",
    "",
    s["What changed"] ?? "",
    "",
    "## How it was checked",
    "",
    s["How it was checked"] || "(not reported)",
    ...s["Notes for the reviewer"] ? ["", "## Notes for the reviewer", "", s["Notes for the reviewer"]] : [],
    ...assumptions.length ? ["", "## Assumptions", "", ...assumptions] : [],
    "",
    "## Task",
    "",
    `${id}: ${title}`,
    ...fixes ? ["", `Fixes ${fixes}`] : []
  ].join("\n");
  return { title, body: redact(body) };
}
async function beforePush(t, cfg, dir, store2 = taskStore) {
  const { failures, committed } = await runFixups(t, cfg, dir);
  if (committed) store2.appendLog(t.file, "dispatcher committed the fixups changes as `chore: fixups`");
  for (const f of failures) store2.appendLogOnce(t.file, `fixup failed (pushing anyway): ${f}`);
}
async function verifyPr(repo, pr, branch, base) {
  let v;
  try {
    v = await forgeFor(repo).readBranches(pr);
  } catch (e) {
    return `could not read PR ${pr}: ${firstLine(e)}`;
  }
  if (v.isCrossRepository) return `PR ${pr} comes from another repository`;
  if (v.headRefName !== branch) return `PR ${pr} is from branch ${String(v.headRefName)}, not ${branch}`;
  if (v.baseRefName !== base) return `PR ${pr} targets ${String(v.baseRefName)}, not ${base}`;
  return null;
}
async function publishTask(t, cfg, store2 = taskStore) {
  const repo = repoOf(t);
  const branch = String(t.fm.branch ?? "");
  if (!repo || !branch || !cfg.git.open_pr) return true;
  const wt = worktreeOf(t, cfg);
  const dir = fs15.existsSync(wt) ? wt : repo;
  let step = "git push";
  try {
    if (!await gitOk(dir, "rev-parse", "--verify", `refs/heads/${branch}`))
      throw new Error(`no local branch ${branch}`);
    await beforePush(t, cfg, dir);
    await pushBranch(dir, branch);
    const base = await baseBranch(repo, cfg);
    const forge = forgeFor(repo);
    const { title, body } = prText(t, repo);
    step = `${forge.tool} pr view`;
    let pr = t.fm.pr ? String(t.fm.pr) : "";
    if (!pr) {
      try {
        pr = await forge.findPr(branch);
      } catch {
      }
    }
    if (pr) {
      const bad = await verifyPr(repo, pr, branch, base);
      if (bad) {
        store2.appendLogOnce(t.file, `dispatcher refused to use ${bad}`);
        return true;
      }
      step = `${forge.tool} pr edit`;
      await forge.updatePr(pr, { title, body });
    } else {
      step = `${forge.tool} pr create`;
      pr = await forge.createPr({ head: branch, base, title, body, draft: cfg.git.draft_pr });
      const bad = await verifyPr(repo, pr, branch, base);
      if (bad) {
        store2.appendLogOnce(t.file, `dispatcher created ${pr} but refused to record it: ${bad}`);
        return true;
      }
    }
    if (Number(t.fm.publish_failures) > 0) store2.setFields(t.file, { publish_failures: 0 });
    if (String(t.fm.pr ?? "") !== pr) {
      store2.setFields(t.file, { pr, updated: ts() });
      store2.appendLog(t.file, `dispatcher pushed ${branch} and recorded the pull request ${pr}`);
    }
    return true;
  } catch (e) {
    const n = (Number(t.fm.publish_failures) || 0) + 1;
    const err = firstLine(e);
    store2.appendLogOnce(t.file, `dispatcher could not publish ${branch}: \`${step}\` failed (will retry): ${err}`);
    if (n >= cfg.recovery.max_retries) {
      const why = `publishing ${branch} failed ${n} times; \`${step}\` keeps failing: ${err}`;
      store2.setFields(t.file, {
        status: "blocked",
        blocked_reason: "publish_failed",
        blocked_detail: blockedDetail(why),
        publish_failures: 0,
        updated: ts()
      });
      store2.appendLog(t.file, why);
      return true;
    }
    store2.setFields(t.file, { publish_failures: n });
    return false;
  }
}

// packages/sf/src/agents/trailerhook.ts
import fs16 from "node:fs";
import path14 from "node:path";
var HOOKS = "sf-hooks";
var ORIG = "orig-hooks-path";
var sq = (s) => `'${s.replace(/'/g, `'\\''`)}'`;
async function installTrailerHook(wt, trailers) {
  const gitDir = path14.resolve(wt, await git(wt, "rev-parse", "--absolute-git-dir"));
  const dir = path14.join(gitDir, HOOKS);
  fs16.mkdirSync(dir, { recursive: true });
  const origFile = path14.join(dir, ORIG);
  let orig;
  if (fs16.existsSync(origFile)) orig = fs16.readFileSync(origFile, "utf8").trim();
  else {
    const configured = await gitOk(wt, "config", "--get", "core.hooksPath") ? await git(wt, "config", "--get", "core.hooksPath") : "";
    orig = path14.resolve(wt, configured || await git(wt, "rev-parse", "--git-path", "hooks"));
    fs16.writeFileSync(origFile, `${orig}
`);
  }
  const write = (name, body) => {
    const f = path14.join(dir, name);
    fs16.writeFileSync(f, `#!/bin/sh
${body}
`);
    fs16.chmodSync(f, 493);
  };
  const delegate = (name) => {
    const o = path14.join(orig, name);
    return fs16.existsSync(o) ? `[ -x ${sq(o)} ] && exec ${sq(o)} "$@"
exit 0` : "exit 0";
  };
  const args = trailers.map((t) => `--trailer ${sq(t)}`).join(" ");
  write(
    "prepare-commit-msg",
    `git interpret-trailers --in-place --if-exists doNothing ${args} "$1" || exit 1
${delegate("prepare-commit-msg")}`
  );
  if (fs16.existsSync(orig)) {
    for (const name of fs16.readdirSync(orig)) {
      if (name === "prepare-commit-msg" || name.endsWith(".sample")) continue;
      if (!fs16.statSync(path14.join(orig, name)).isFile()) continue;
      write(name, delegate(name));
    }
  }
  await git(wt, "config", "extensions.worktreeConfig", "true");
  await git(wt, "config", "--worktree", "core.hooksPath", dir);
}

// packages/sf/src/agents/run.ts
import fs17 from "node:fs";
import path16 from "node:path";
import { spawn as spawn2 } from "node:child_process";
import { randomUUID } from "node:crypto";

// packages/sf/src/selfupdate.ts
var RECORD_FORMAT = 1;
var RESTART_STALE_MS = 2 * 6e4;

// packages/sf/src/agents/guard.ts
import path15 from "node:path";
var CONTROL_PATHS = ["projects", "tasks", "config.yml", ".dispatcher"];
var abs = (p) => `/${path15.resolve(p)}`;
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
    const target = abs(path15.join(control, p));
    rules.push(`Edit(${target})`, `Edit(${target}/**)`);
  }
  rules.push("Bash(node *dispatch.mjs*)", `Bash(node ${path15.resolve(ROOT)}/dist/*)`);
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
  const dir = path16.join(STATE, "bin");
  fs17.mkdirSync(dir, { recursive: true });
  for (const r of ROLE_CLIS) {
    const file = path16.join(dir, `sf-${r}`);
    const body = `#!/bin/sh
exec "${process.execPath}" "${path16.join(ROOT, "dist", `sf-${r}.mjs`)}" "$@"
`;
    let cur = "";
    try {
      cur = fs17.readFileSync(file, "utf8");
    } catch {
    }
    if (cur !== body) fs17.writeFileSync(file, body, { mode: 493 });
    fs17.chmodSync(file, 493);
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
  fs17.mkdirSync(path16.join(STATE, kind), { recursive: true });
  fs17.mkdirSync(LOGS, { recursive: true });
  const logPath = path16.join(LOGS, logName);
  const outPath = logPath.replace(/\.log$/, ".out.json");
  const run2 = randomUUID();
  const transcript = outPath.replace(/\.out\.json$/, `.${run2}.jsonl`);
  fs17.writeFileSync(outPath, "");
  const err = fs17.openSync(logPath, "a");
  const out = fs17.openSync(transcript, "w", 384);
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
    PATH: `${roleBin()}${path16.delimiter}${process.env.PATH ?? ""}`
  } : { ...agentEnv(), ...extraEnv };
  let snapHash = null;
  if (role) {
    try {
      consolidateTaskJournal(name, () => {
      });
      snapHash = snapshotTask(name);
      lockTask(name);
    } catch (e) {
      fs17.closeSync(err);
      fs17.closeSync(out);
      throw e;
    }
  }
  const child = spawn2(cfg.workers.claude_command, args, { cwd, env, detached: true, stdio: ["pipe", out, err] });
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
    fs17.writeFileSync(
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
  const dir = path16.dirname(outPath);
  const base = path16.basename(outPath).replace(/\.out\.json$/, "");
  const re = new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\.${RUN_ID}\\.jsonl$`);
  try {
    return fs17.readdirSync(dir).filter((f) => re.test(f)).map((f) => path16.join(dir, f)).map((f) => [f, fs17.statSync(f).mtimeMs]).sort((a, b) => a[1] - b[1]).map((x) => x[0]);
  } catch {
    return [];
  }
}
function ensureOut(outPath, final = false) {
  try {
    if (fs17.statSync(outPath).size > 0) return;
  } catch {
    if (!transcriptsOf(outPath).length) return;
  }
  const t = transcriptsOf(outPath).pop();
  if (!t) return;
  const st = fs17.statSync(t);
  const lines = fs17.readFileSync(t, "utf8").split("\n");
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
    fs17.writeFileSync(outPath, result + "\n");
    fs17.utimesSync(outPath, st.atime, st.mtime);
  } else if (!final) return;
  const red = lines.map((l) => redact(l)).join("\n");
  fs17.writeFileSync(t, red);
  fs17.utimesSync(t, st.atime, st.mtime);
}
function readUsage(outPath) {
  try {
    ensureOut(outPath);
    const d = JSON.parse(fs17.readFileSync(outPath, "utf8"));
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
    if (rec.out) ended = Math.min(ended, fs17.statSync(rec.out).mtimeMs);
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
    if (!fs17.statSync(outPath).size) return null;
    const dest = outPath.replace(/\.json$/, "") + `.${(/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-")}.failed.json`;
    fs17.copyFileSync(outPath, dest);
    return dest;
  } catch {
    return null;
  }
}
var LIMIT_FILE = path16.join(STATE, "limit");
var TRANSIENT_RE = /overloaded|\b(429|500|502|503|504|529)\b|timed? ?out|ECONN|ETIMEDOUT|EAI_AGAIN|socket hang up|network|temporar|try again|internal server error|unavailable/i;
var LIMIT_RE = /hit your .{0,40}limit|usage limit|rate limit|limit reached/i;
function classifyRun(outPath) {
  let o;
  try {
    ensureOut(outPath);
    const raw = fs17.readFileSync(outPath, "utf8");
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
function readSessionId(outPath) {
  try {
    ensureOut(outPath);
    const d = JSON.parse(fs17.readFileSync(outPath, "utf8"));
    const o = Array.isArray(d) ? d[d.length - 1] : d;
    return typeof o?.session_id === "string" && /^[\w-]+$/.test(o.session_id) ? o.session_id : null;
  } catch {
    return null;
  }
}
function readLimit(outPath) {
  const c = classifyRun(outPath);
  return c.kind === "limit" ? c.message : null;
}
var retryable = (c) => c.kind === "transient" || c.kind === "crash";
var retriesLeft = (cfg, t, field = "retries") => cfg.recovery.enabled && (Number(t.fm[field]) || 0) < cfg.recovery.max_retries;
var backoffMs = (cfg, n) => cfg.recovery.backoff_minutes * 6e4 * Math.max(1, n);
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
    fs17.mkdirSync(STATE, { recursive: true });
    fs17.writeFileSync(LIMIT_FILE, JSON.stringify({ until, message: msg, at: Date.now() }));
  } catch {
  }
  return until;
}
var hhmm = (ms) => new Date(ms).toISOString().slice(11, 16) + " UTC";
var BREAKER_FILE = path16.join(STATE, "breaker.json");
var readBreaker = () => {
  try {
    return JSON.parse(fs17.readFileSync(BREAKER_FILE, "utf8"));
  } catch {
    return { failures: 0 };
  }
};
var writeBreaker = (b) => {
  try {
    fs17.mkdirSync(STATE, { recursive: true });
    fs17.writeFileSync(BREAKER_FILE, JSON.stringify(b));
  } catch {
  }
};
function breakerFailure(cfg, message) {
  if (!cfg.recovery.enabled) return;
  let b = readBreaker();
  if (b.until && Date.now() >= b.until) {
    b = { failures: Math.max(0, cfg.recovery.breaker_failures - 1), message: b.message };
  }
  b.failures = (b.failures || 0) + 1;
  b.message = String(message).slice(0, 160);
  if (b.failures >= cfg.recovery.breaker_failures) b.until = Date.now() + cfg.recovery.breaker_minutes * 6e4;
  writeBreaker(b);
}
function breakerSuccess() {
  const b = readBreaker();
  if (b.failures || b.until) writeBreaker({ failures: 0 });
}

// packages/sf/src/agents/builder.ts
var liveBuilders = () => listRecords("builders").filter((n) => {
  const r = readRecord("builders", n);
  return r && isAlive(r);
}).length;
var readBuilder = (name) => readRecord("builders", name);
var SUMMARY_FORMAT_PROMPT = '"## What changed" (a few bullets), "## How it was checked" (the commands you ran and their results; say plainly what you did not run) and optionally "## Notes for the reviewer" (risks, follow-ups, what to look at first), in this order, no text before the first heading, up to 2000 characters in all. A report after review feedback uses the same format.';
function workerPrompt(task, cfg, wt) {
  const repo = repoOf(task);
  const lines = [
    "You are a builder for the software factory task pool.",
    ...rulesLines("builder"),
    `Read ${CONFIG_FILE} (the settings) first.`,
    `Your task file is ${task.file}. Implement it according to its Goal, Details and acceptance criteria.`,
    "Report with `sf-builder` (on your PATH, bound to this task): `result` when done, `blocked` if you cannot go on, `log`, `assumption` and `decision` along the way (see the rules).",
    ""
  ];
  if (repo) {
    lines.push(
      `The dispatcher already created your git worktree at ${wt} on branch ${String(task.fm.branch)}, based on ${String(task.fm.base_sha)}. Your working directory is that worktree. The main checkout is ${repo}.`,
      cfg.workers.run_tests ? "Run the repository's existing tests and checks before finishing." : "Do not spend time on running tests.",
      provenanceLine("builder", task.name, cfg.workers.model, cfg.workers.effort)
    );
    if (task.resuming) {
      lines.push("", "This task was paused and is resuming (see the rework and resume rules).");
    }
    if (Number(task.fm.rework_round) > 0 || task.fm.rework_reason === "ci") {
      const round = Number(task.fm.rework_round || 0) + Number(task.fm.ci_round || 0);
      const source = task.fm.rework_reason === "ci" || task.fm.rework_reason === "human" ? task.fm.rework_reason : "review";
      lines.push("", `This is rework round ${round}, source: ${String(source)} (see the rework rules).`);
      if (cfg.recovery.sync_base_before_rework) {
        lines.push(
          "The dispatcher merged the base branch into this branch before starting you (when it was not already in)."
        );
      }
    }
  } else {
    lines.push("This task has no repo: the task is done when you report the output.");
  }
  lines.push(
    "",
    cfg.workers.on_ambiguity === "block" ? 'Setting on_ambiguity is block: if anything is unclear, run `sf-builder blocked --reason "<the question>"`.' : "Setting on_ambiguity is assume: if anything is unclear, assume and record it (see the rules)."
  );
  return lines.join("\n");
}
function worktreePlan(workspace, cfg, name) {
  return { branch: `${cfg.git.branch_prefix}${name}`, wt: path17.resolve(workspace, cfg.git.worktree_dir, name) };
}
function builderExitDecision(cls, cfg, t) {
  return retryable(cls) && retriesLeft(cfg, t) ? "retry" : "blocked";
}
function timeoutDecision(rec, cfg, t) {
  return overlapsGap(rec) && retriesLeft(cfg, t) ? "retry" : "blocked";
}
async function startBuilder(task, cfg, store2 = taskStore) {
  const name = task.name;
  const resuming = !!task.fm.resume;
  const fields = {
    status: "doing",
    started: ts(),
    updated: ts(),
    ...resuming ? { resume: "" } : {}
  };
  let cwd = ROOT;
  let wt = null;
  let warn;
  const repo = repoOf(task);
  if (repo) {
    if (!fs18.existsSync(repo) || !await gitOk(repo, "rev-parse", "--git-dir"))
      throw new Error(`repo is not a git repository: ${String(task.fm.repo)}`);
    const base = await baseBranch(repo, cfg);
    const plan = worktreePlan(WORKSPACE, cfg, name);
    const branch = plan.branch;
    wt = plan.wt;
    const branchExists = await gitOk(repo, "rev-parse", "--verify", `refs/heads/${branch}`);
    let from = base;
    if (!fs18.existsSync(wt)) {
      fs18.mkdirSync(path17.dirname(wt), { recursive: true });
      if (branchExists) await git(repo, "worktree", "add", wt, branch);
      else {
        const sp = await startPoint(repo, cfg, base);
        from = sp.ref;
        warn = sp.warn;
        await git(repo, "worktree", "add", "-b", branch, wt, from);
      }
      await installTrailerHook(wt, provenanceTrailers("builder", name, cfg.workers.model, cfg.workers.effort));
      try {
        await runSetup(task, cfg, wt);
      } catch (e) {
        await gitOk(repo, "worktree", "remove", "--force", wt);
        if (!branchExists) await gitOk(repo, "branch", "-D", branch);
        throw new Error(`setup failed: ${e.message}`);
      }
    } else await installTrailerHook(wt, provenanceTrailers("builder", name, cfg.workers.model, cfg.workers.effort));
    fields.branch = branch;
    if (!branchExists || !task.fm.base_sha) fields.base_sha = await git(repo, "rev-parse", from);
    cwd = wt;
    task.fm = { ...task.fm, ...fields };
  }
  task.resuming = resuming;
  store2.setFields(task.file, fields);
  if (warn) store2.appendLog(task.file, `dispatcher: ${warn}`);
  store2.appendLog(task.file, `dispatcher ${resuming ? "resumed" : "started"} builder${wt ? " in <worktree>" : ""}`);
  spawnClaude({
    kind: "builders",
    name,
    cwd,
    cfg,
    model: cfg.workers.model,
    effort: cfg.workers.effort,
    prompt: workerPrompt(task, cfg, wt),
    addDirs: repo ? [ROOT, CONTROL, repo] : [ROOT, CONTROL],
    logName: `${name}.log`,
    ...repo ? { env: { FACTORY_PR_SUMMARY: "1" } } : {},
    onError: (e) => {
      const why = `builder failed to start: ${e.message}`;
      store2.setFields(task.file, {
        status: "blocked",
        blocked_reason: "start_failed",
        blocked_detail: blockedDetail(why),
        updated: ts()
      });
      store2.appendLog(task.file, why);
    }
  });
}
async function checkProvenance(t, cfg, store2 = taskStore) {
  const { branch, base_sha: base } = t.fm;
  const dir = repoOf(t);
  if (!dir || !branch || !base) return true;
  try {
    const r = await fixBranchProvenance(dir, branch, base, t.name, await baseBranch(dir, cfg));
    if (r.rewritten.length)
      store2.appendLog(t.file, `dispatcher fixed the provenance trailers of ${r.rewritten.join(", ")} (message only)`);
    if (r.pushedBad.length) {
      const why = `commits ${r.pushedBad.join(", ")} are already pushed and lack a valid Factory-Task trailer in the last block; the dispatcher does not rewrite published commits, a person must fix them`;
      store2.appendLogOnce(t.file, why);
      if (t.fm.status !== "done" && t.fm.status !== "blocked")
        store2.setFields(t.file, {
          status: "blocked",
          blocked_reason: "needs_human",
          blocked_detail: blockedDetail(why),
          updated: ts()
        });
      return false;
    }
  } catch (e) {
    store2.appendLogOnce(t.file, `provenance check failed: ${String(e.message).split("\n")[0]}`);
  }
  return true;
}
async function collectBuilders(tasks, cfg, say, act, store2 = taskStore) {
  for (const t of tasks) {
    if (t.fm.audit) continue;
    setCmdTask(t.name);
    if (t.fm.status !== "doing") {
      const w0 = readBuilder(t.name);
      if (w0 && !isAlive(w0)) {
        let pending;
        act(() => {
          pending = (async () => {
            if (await checkProvenance(t, cfg) && t.fm.status === "review" && !await publishTask(t, cfg)) return;
            endRun("builders", t.name, w0, { outcome: t.fm.status });
            if (Number(t.fm.retries) > 0 && t.fm.status === "review") store2.setFields(t.file, { retries: 0 });
            if (t.fm.nudged && t.fm.status === "review") store2.setFields(t.file, { nudged: "" });
          })();
        });
        await pending;
      }
      continue;
    }
    const w = readBuilder(t.name);
    if (w) {
      if (isAlive(w)) {
        if (ranMs(w) > cfg.workers.max_task_hours * 36e5) {
          say(`${t.name}: builder exceeded ${cfg.workers.max_task_hours}h, stopping it`);
          act(() => {
            try {
              process.kill(-w.pid, "SIGTERM");
            } catch {
            }
            if (timeoutDecision(w, cfg, t) === "retry") {
              const n = (Number(t.fm.retries) || 0) + 1;
              breakerFailure(cfg, "timeout overlapping a frozen-box gap");
              store2.setFields(t.file, {
                status: "todo",
                retries: n,
                retry_after: Date.now() + backoffMs(cfg, n),
                updated: ts()
              });
              store2.appendLog(
                t.file,
                `builder timed out (${cfg.workers.max_task_hours}h) while the box was frozen; back to todo, retry ${n} of ${cfg.recovery.max_retries}`
              );
              endRun("builders", t.name, w, { outcome: "transient" });
              return;
            }
            const why = `builder stopped after exceeding max_task_hours (${cfg.workers.max_task_hours}h)`;
            store2.setFields(t.file, {
              status: "blocked",
              blocked_reason: "builder_timeout",
              blocked_detail: blockedDetail(why),
              updated: ts()
            });
            store2.appendLog(t.file, why);
            endRun("builders", t.name, w, { outcome: "timeout" });
          });
        }
        continue;
      }
      const limit = w.out ? readLimit(w.out) : null;
      if (limit) {
        say(`${t.name}: builder hit the usage limit -> todo, retried after the reset`);
        act(() => {
          const until = holdForLimit(limit);
          store2.setFields(t.file, { status: "todo", updated: ts() });
          store2.appendLog(
            t.file,
            `builder hit the usage limit (${limit}); back to todo, new agents wait until ${hhmm(until)}`
          );
          endRun("builders", t.name, w, { outcome: "limit" });
        });
        continue;
      }
      const cls = w.out ? classifyRun(w.out) : { kind: "crash", message: "no output" };
      if (builderExitDecision(cls, cfg, t) === "retry") {
        const n = (Number(t.fm.retries) || 0) + 1;
        say(`${t.name}: builder ended on a ${cls.kind} failure -> todo, retry ${n} of ${cfg.recovery.max_retries}`);
        act(() => {
          breakerFailure(cfg, `${cls.kind}: ${cls.message}`);
          store2.setFields(t.file, {
            status: "todo",
            retries: n,
            retry_after: Date.now() + backoffMs(cfg, n),
            updated: ts()
          });
          store2.appendLog(
            t.file,
            `builder ended on a ${cls.kind} failure (${cls.message}); back to todo, retry ${n} of ${cfg.recovery.max_retries}`
          );
          endRun("builders", t.name, w, { outcome: cls.kind });
        });
        continue;
      }
      const session = cls.kind === "ok" && !t.fm.nudged && w.out ? readSessionId(w.out) : null;
      if (session && w.cwd) {
        say(`${t.name}: builder ended without reporting -> resumed once with a nudge`);
        act(() => {
          store2.setFields(t.file, { nudged: true, updated: ts() });
          store2.appendLog(t.file, "builder ended ok without calling `sf-builder result` or `blocked`; resumed it once");
          endRun("builders", t.name, w, { outcome: "no_result_resumed" });
          spawnClaude({
            kind: "builders",
            name: t.name,
            cwd: w.cwd,
            cfg,
            model: cfg.workers.model,
            effort: cfg.workers.effort,
            prompt: "You ended without reporting. Call `sf-builder result --summary -` (summary on stdin, " + (repoOf(t) ? SUMMARY_FORMAT_PROMPT : "free-form") + ') if the work is done, or `sf-builder blocked --reason "<why>"` if progress is impossible. Do nothing else.',
            addDirs: repoOf(t) ? [ROOT, CONTROL, repoOf(t)] : [ROOT, CONTROL],
            logName: `${t.name}.log`,
            ...repoOf(t) ? { env: { FACTORY_PR_SUMMARY: "1" } } : {},
            resumeSession: session,
            onError: (e) => {
              const why = `builder failed to resume: ${e.message}`;
              store2.setFields(t.file, {
                status: "blocked",
                blocked_reason: "start_failed",
                blocked_detail: blockedDetail(why),
                updated: ts()
              });
              store2.appendLog(t.file, why);
            }
          });
        });
        continue;
      }
      say(
        `${t.name}: builder exited without finishing -> blocked (${cls.kind}: ${cls.message || "no message"}; log: ${portablePath(w.log)})`
      );
      act(() => {
        breakerFailure(cfg, `${t.name}: ${cls.kind}: ${cls.message || "no message"}`);
        const why = `builder exited without setting a final status (${cls.kind}: ${cls.message || "no message"}; log: ${portablePath(w.log)})`;
        store2.setFields(t.file, {
          status: "blocked",
          blocked_reason: "builder_failed",
          blocked_detail: blockedDetail(why),
          updated: ts()
        });
        store2.appendLog(t.file, why);
        endRun("builders", t.name, w, { outcome: "no_result" });
      });
    } else {
      const stamp = Date.parse(String(t.fm.updated ?? t.fm.started ?? "").replace(" ", "T"));
      const age = Number.isNaN(stamp) ? Infinity : Date.now() - stamp;
      if (age > cfg.dispatcher.stale_doing_hours * 36e5) {
        say(`${t.name}: stale doing with no builder -> todo`);
        act(() => {
          store2.setFields(t.file, { status: "todo", updated: ts() });
          store2.appendLog(t.file, "no builder found for a stale doing task, back to todo");
        });
      }
    }
  }
}
async function recoverFailures(tasks, cfg, say, act, store2 = taskStore) {
  if (!cfg.recovery.enabled) return;
  const ranAt = (file) => {
    try {
      return fs18.statSync(file).mtimeMs;
    } catch {
      return 0;
    }
  };
  const stamp = (t) => Date.parse(String(t.fm.updated ?? "").replace(" ", "T"));
  const untouched = (t, endedMs) => Number.isNaN(stamp(t)) || stamp(t) <= endedMs + 2 * 6e4;
  const lastLog = (t) => {
    const l = fs18.readFileSync(t.file, "utf8").split("\n").filter((x) => x.startsWith("- "));
    return l[l.length - 1] ?? "";
  };
  for (const t of tasks) {
    setCmdTask(t.name);
    const n = (Number(t.fm.retries) || 0) + 1;
    if (t.fm.status === "blocked") {
      if (readBuilder(t.name)) continue;
      const out = path17.join(LOGS, `${t.name}.out.json`);
      const cls = fs18.existsSync(out) ? classifyRun(out) : { kind: "error", message: "" };
      const startFailure = /dispatcher could not start the task|builder failed to start/.test(lastLog(t));
      if (cls.kind === "limit" && untouched(t, ranAt(out))) {
        say(`${t.name}: was blocked by the usage limit -> todo`);
        act(() => {
          store2.setFields(t.file, { status: "todo", updated: ts() });
          store2.appendLog(t.file, `blocked only by the usage limit (${cls.message}); back to todo automatically`);
        });
      } else if (retryable(cls) && untouched(t, ranAt(out)) || startFailure && Date.now() - stamp(t) > backoffMs(cfg, n)) {
        if (!retriesLeft(cfg, t)) continue;
        const why = startFailure ? "could not start" : `${cls.kind} failure`;
        say(`${t.name}: blocked by a ${why} -> todo, retry ${n} of ${cfg.recovery.max_retries}`);
        act(() => {
          store2.setFields(t.file, {
            status: "todo",
            retries: n,
            retry_after: Date.now() + backoffMs(cfg, n),
            updated: ts()
          });
          store2.appendLog(
            t.file,
            `blocked by a ${why}; back to todo automatically, retry ${n} of ${cfg.recovery.max_retries}`
          );
        });
      }
    } else if (t.fm.status === "review" && t.fm.review_verdict === "failed") {
      if (readRecord("reviewers", t.name)) continue;
      const out = path17.join(LOGS, `${t.name}.review.out.json`);
      const cls = fs18.existsSync(out) ? classifyRun(out) : { kind: "error", message: "" };
      const r = (Number(t.fm.review_retries) || 0) + 1;
      if (!(cls.kind === "limit" || retryable(cls) && retriesLeft(cfg, t, "review_retries")) || !untouched(t, ranAt(out)))
        continue;
      say(`${t.name}: review failed on a ${cls.kind} failure -> reviewed again`);
      act(() => {
        store2.setFields(t.file, {
          review_verdict: "",
          reviewed_sha: "",
          ...cls.kind === "limit" ? {} : { review_retries: r },
          updated: ts()
        });
        store2.appendLog(
          t.file,
          `review failed on a ${cls.kind} failure (${cls.message}); reviewed again automatically`
        );
      });
    }
  }
}
export {
  builderExitDecision,
  checkProvenance,
  collectBuilders,
  liveBuilders,
  readBuilder,
  recoverFailures,
  startBuilder,
  timeoutDecision,
  workerPrompt,
  worktreePlan
};
