#!/usr/bin/env node
var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __esm = (fn, res, err) => function __init() {
  if (err) throw err[0];
  try {
    return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
  } catch (e) {
    throw err = [e], e;
  }
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// packages/core/src/config/defaults.ts
var EFFORTS, AGENT_CONFIG_PATHS, DEFAULTS;
var init_defaults = __esm({
  "packages/core/src/config/defaults.ts"() {
    "use strict";
    EFFORTS = ["low", "medium", "high", "xhigh", "max"];
    AGENT_CONFIG_PATHS = [
      ".claude/**",
      ".mcp.json",
      "**/CLAUDE.md",
      "**/CLAUDE.local.md",
      "packages/sf/rules/**"
    ];
    DEFAULTS = {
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
  }
});

// packages/core/src/redact.ts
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
function cleanName(name, max) {
  const s = name.replace(
    /[\u0000-\u001f\u007f]/g,
    (c) => c === "\n" ? "\\n" : c === "\r" ? "\\r" : c === "	" ? "\\t" : `\\x${c.charCodeAt(0).toString(16).padStart(2, "0")}`
  ).replace(/`/g, "\\'");
  return s.length > max ? `${s.slice(0, max)}\u2026` : s;
}
function logNames(list4, maxNames = 5, maxLen = 120) {
  const shown = list4.slice(0, maxNames).map((n) => cleanName(n, maxLen));
  const more = list4.length - shown.length;
  return shown.join(", ") + (more > 0 ? ` +${more} more` : "");
}
var R, PATTERNS;
var init_redact = __esm({
  "packages/core/src/redact.ts"() {
    "use strict";
    R = "[redacted]";
    PATTERNS = [
      /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
      /\bgithub_pat_[A-Za-z0-9_]{10,}/g,
      /\bgh[pousr]_[A-Za-z0-9]{10,}/g,
      /\bsk-ant-[A-Za-z0-9_-]{8,}/g,
      /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g
    ];
  }
});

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
  for (const k3 of Object.keys(forge))
    if (k3 !== "forgejo") {
      warnings.push(`config: unknown key forge.${redact(k3)} (expected forgejo); ignoring it`);
      delete forge[k3];
    }
  let map = forge.forgejo;
  if (map === null || map === "{}") map = {};
  if (typeof map !== "object" || Array.isArray(map)) {
    warnings.push("config: forge.forgejo must be a map of API address to web address; ignoring it");
    map = {};
  }
  const hosts = {};
  const taken = /* @__PURE__ */ new Set();
  for (const [key2, value] of Object.entries(map)) {
    const api = address(key2);
    const web = value === null ? api : address(value);
    const ignore = (why) => warnings.push(`config: forge.forgejo entry "${redact(key2)}" ${why}; ignoring it`);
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
var init_forge = __esm({
  "packages/core/src/config/forge.ts"() {
    "use strict";
    init_redact();
  }
});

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
var init_parse = __esm({
  "packages/core/src/config/parse.ts"() {
    "use strict";
  }
});

// packages/core/src/config/load.ts
import fs from "node:fs";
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
  const sections2 = cfg;
  const unread = [];
  let section3 = null;
  let sub = null;
  for (const raw of text.split("\n")) {
    const line2 = stripComment(raw).replace(/\s+$/, "");
    if (!line2.trim()) continue;
    const m = line2.match(/^(\s*)([A-Za-z0-9_]+|"[^"]+"|'[^']+'|[A-Za-z0-9_.-]+):\s*(.*)$/);
    if (!m) {
      if (section3 === "forge" && /^\s/.test(line2))
        unread.push(`config: forge: cannot read "${redact(line2.trim())}"; ignoring it (see config.example.yml)`);
      continue;
    }
    const indent = m[1];
    const rawKey = m[2];
    const key2 = /^(["']).*\1$/.test(rawKey) ? rawKey.slice(1, -1) : rawKey;
    const value = m[3];
    if (indent.length === 0 && value === "") {
      section3 = key2;
      sub = null;
      sections2[section3] ??= {};
      continue;
    }
    if (section3 && indent.length > 0)
      sub = setNested(sections2[section3], sub, key2, value, indent.length);
  }
  return unread;
}
function setNested(sec, sub, key2, value, indent) {
  if (value === "") {
    const cur = sec[key2];
    if (cur !== null && typeof cur === "object" && !Array.isArray(cur)) return key2;
  }
  const subPad = sub && typeof sec[sub] === "object" ? sec[sub] : null;
  if (subPad && indent >= 4) {
    subPad[key2] = parseScalar(value);
    return sub;
  }
  sec[key2] = parseScalar(value);
  return null;
}
function checkEfforts(cfg) {
  for (const [sec, key2] of [
    ["workers", "effort"],
    ["reviewer", "effort"],
    ["planner", "effort"],
    ["gardener", "effort"]
  ]) {
    const target = cfg[sec];
    const v = target[key2];
    if (v != null && !EFFORTS.includes(String(v))) {
      cfg.warnings.push(`config: ${sec}.${key2} is "${v}", expected one of ${EFFORTS.join(", ")}; ignoring it`);
      target[key2] = null;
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
  for (const k3 of ["max_network_calls", "max_heavy_commands"]) {
    const n = cfg.dispatcher[k3];
    if (typeof n !== "number" || !Number.isInteger(n) || n < 1) {
      cfg.warnings.push(`config: dispatcher.${k3} must be a whole number of 1 or more; using ${DEFAULTS.dispatcher[k3]}`);
      cfg.dispatcher[k3] = DEFAULTS.dispatcher[k3];
    }
  }
  for (const k3 of ["disk_warn_mb", "disk_alert_mb", "usage_7d_pct"]) {
    const n = cfg.status_line[k3];
    if (typeof n !== "number" || !Number.isFinite(n) || n < 0) {
      cfg.warnings.push(`config: status_line.${k3} must be a number of 0 or more; using ${DEFAULTS.status_line[k3]}`);
      cfg.status_line[k3] = DEFAULTS.status_line[k3];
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
  for (const k3 of ["daily_limit", "max_reruns"]) {
    const n = heal[k3];
    if (typeof n !== "number" || !Number.isInteger(n) || n < 0) {
      cfg.warnings.push(
        `config: recovery.ci_heal.${k3} must be a whole number of 0 or more; using ${DEFAULTS.recovery.ci_heal[k3]}`
      );
      heal[k3] = DEFAULTS.recovery.ci_heal[k3];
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
  for (const k3 of ["author_name", "author_email"]) {
    const v = cs[k3];
    if (v != null && (typeof v !== "string" || v.trim() === "")) {
      cfg.warnings.push(`config: control_sync.${k3} must be a non-empty text or null; using null`);
      cs[k3] = null;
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
    for (const k3 of Object.keys(map))
      if (!(k3 in def)) {
        cfg.warnings.push(
          `config: unknown key tracker.${sec}.${k3} (expected ${Object.keys(def).join(", ")}); ignoring it`
        );
        delete map[k3];
      }
    for (const [k3, d] of Object.entries(def)) {
      const v = map[k3];
      if (typeof v !== "string" || v.trim() === "") {
        cfg.warnings.push(`config: tracker.${sec}.${k3} must be a non-empty label; using "${d}"`);
        map[k3] = d;
      }
    }
  }
  for (const k3 of Object.keys(tr))
    if (!(k3 in DEFAULTS.tracker)) {
      cfg.warnings.push(`config: unknown key tracker.${k3}; ignoring it`);
      delete tr[k3];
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
  for (const k3 of ["max_tokens", "max_files", "max_changed_lines", "pr_timeout_days"]) {
    const n = cfg.gardener[k3];
    if (typeof n !== "number" || !Number.isInteger(n) || n < 1) {
      cfg.warnings.push(`config: gardener.${k3} must be a whole number of 1 or more; using ${DEFAULTS.gardener[k3]}`);
      cfg.gardener[k3] = DEFAULTS.gardener[k3];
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
var init_load = __esm({
  "packages/core/src/config/load.ts"() {
    "use strict";
    init_defaults();
    init_redact();
    init_forge();
    init_parse();
  }
});

// packages/core/src/config/index.ts
var init_config = __esm({
  "packages/core/src/config/index.ts"() {
    "use strict";
    init_defaults();
    init_load();
    init_parse();
    init_forge();
  }
});

// packages/core/src/tasks/frontmatter.ts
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
function setFieldsText(text, fields) {
  const m = text.match(FM);
  if (!m) throw new Error("no frontmatter");
  let block = m[1];
  for (const [k3, v] of Object.entries(fields)) {
    if (v === null || v === void 0) continue;
    const re = new RegExp(`^${k3}:.*$`, "m");
    block = re.test(block) ? block.replace(re, () => `${k3}: ${fmtValue(v)}`) : `${block}
${k3}: ${fmtValue(v)}`;
  }
  return `---
${block}
---${text.slice(m[0].length)}`;
}
function ts(d = /* @__PURE__ */ new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function appendLogText(text, msg2) {
  const line2 = `- ${ts()} ${redact(msg2)}`;
  const idx = text.indexOf("\n## Log");
  if (idx === -1) return `${text.trimEnd()}

## Log

${line2}
`;
  const next = text.indexOf("\n## ", idx + 1);
  const end = next === -1 ? text.length : next;
  const section3 = text.slice(idx, end).trimEnd();
  return `${text.slice(0, idx)}${section3}
${line2}
${text.slice(end)}`;
}
function appendLogOnceText(text, msg2) {
  const idx = text.indexOf("\n## Log");
  if (idx !== -1) {
    const next = text.indexOf("\n## ", idx + 1);
    const lines = text.slice(idx, next === -1 ? text.length : next).split("\n").filter((l) => l.startsWith("- "));
    const last = lines[lines.length - 1];
    if (last !== void 0 && last.replace(/^- \d{4}-\d{2}-\d{2} \d{2}:\d{2} /, "- ") === `- ${redact(msg2)}`)
      return text;
  }
  return appendLogText(text, msg2);
}
function appendHistoryText(text, line2) {
  let out = `${text.trimEnd()}
`;
  if (!out.includes("\n## History")) out += "\n## History\n";
  return `${out}- ${ts()} ${redact(line2)}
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
var FM, fmtValue;
var init_frontmatter = __esm({
  "packages/core/src/tasks/frontmatter.ts"() {
    "use strict";
    init_parse();
    init_redact();
    FM = /^---\n([\s\S]*?)\n---/;
    fmtValue = (v) => Array.isArray(v) ? `[${v.join(", ")}]` : String(v);
  }
});

// packages/core/src/tasks/write.ts
import fs2 from "node:fs";
import os from "node:os";
import path from "node:path";
function configureTaskWriter(o) {
  if (o.lockFile !== void 0) opts.lockFile = o.lockFile;
  if (o.timeoutMs !== void 0) opts.timeoutMs = o.timeoutMs;
  if (o.staleMs !== void 0) opts.staleMs = o.staleMs;
}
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
function appendLog(file, msg2) {
  updateTask(file, [{ log: msg2 }]);
}
function appendLogOnce(file, msg2) {
  updateTask(file, (text) => appendLogOnceText(text, msg2));
}
var opts, sleepMs, stale, seq, apply, sig;
var init_write = __esm({
  "packages/core/src/tasks/write.ts"() {
    "use strict";
    init_frontmatter();
    opts = { lockFile: null, timeoutMs: 5e3, staleMs: 3e4 };
    sleepMs = (ms2) => void Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms2);
    stale = (h, lock) => {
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
    seq = 0;
    apply = (text, change) => {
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
    sig = (st) => `${st.mtimeMs}:${st.size}`;
  }
});

// packages/core/src/tasks/types.ts
var PRIORITIES, PROJECT_STATUSES, TASK_SOURCES, DEFAULT_TASK_SOURCES;
var init_types = __esm({
  "packages/core/src/tasks/types.ts"() {
    "use strict";
    PRIORITIES = ["low", "medium", "high", "critical"];
    PROJECT_STATUSES = ["draft", "planning", "active", "paused", "done", "cancelled"];
    TASK_SOURCES = ["project", "adhoc", "gardener"];
    DEFAULT_TASK_SOURCES = ["project", "adhoc"];
  }
});

// packages/core/src/tasks/files.ts
import fs3 from "node:fs";
import path2 from "node:path";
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
function priorityOf(t) {
  const i = PRIORITIES.indexOf(
    t.project ? t.project.priority : String(t.fm.priority ?? "medium")
  );
  return i === -1 ? PRIORITIES.indexOf("medium") : i;
}
var projectsDir, tasksDir, gardenerDir, mdFiles, depRefs, resolveDep, findTask;
var init_files = __esm({
  "packages/core/src/tasks/files.ts"() {
    "use strict";
    init_frontmatter();
    init_types();
    projectsDir = (ctx2) => path2.join(ctx2.control, "projects");
    tasksDir = (ctx2) => path2.join(ctx2.control, "tasks");
    gardenerDir = (ctx2) => path2.join(ctx2.control, ".dispatcher", "gardener");
    mdFiles = (dir) => fs3.existsSync(dir) ? fs3.readdirSync(dir).filter((x) => x.endsWith(".md")).sort() : [];
    depRefs = (t) => {
      const d = t.fm.depends_on;
      return (Array.isArray(d) ? d : d ? [d] : []).map(String);
    };
    resolveDep = (tasks, ref) => tasks.find((x) => x.name === ref) ?? tasks.find((x) => x.name.startsWith(`${ref}-`)) ?? null;
    findTask = (ctx2, ref, opts2 = {}) => resolveDep(listTasks(ctx2, opts2), String(ref).replace(/\.md$/, ""));
  }
});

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
var init_store = __esm({
  "packages/core/src/tasks/store.ts"() {
    "use strict";
    init_files();
    init_write();
  }
});

// packages/core/src/tasks/fields.ts
var T, P, TP, TASK_STATUSES, REVIEW_VERDICTS, REWORK_REASONS, MERGE_MODES, OVERLAP_MODES, CI_STATES, FIELDS, FIELD_NAMES, fieldSpec, EVENT_SPECS, EVENT_TYPES;
var init_fields = __esm({
  "packages/core/src/tasks/fields.ts"() {
    "use strict";
    init_types();
    T = ["task"];
    P = ["project"];
    TP = ["task", "project"];
    TASK_STATUSES = ["todo", "doing", "review", "done", "blocked", "cancelled"];
    REVIEW_VERDICTS = ["pending", "approved", "changes_requested", "sent_back", "failed"];
    REWORK_REASONS = ["review", "human", "ci"];
    MERGE_MODES = ["auto", "manual"];
    OVERLAP_MODES = ["serialize", "off"];
    CI_STATES = ["green", "pending", "red"];
    FIELDS = [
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
    FIELD_NAMES = new Set(FIELDS.map((f) => f.name));
    fieldSpec = (name) => FIELDS.find((f) => f.name === name);
    EVENT_SPECS = {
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
    EVENT_TYPES = Object.keys(EVENT_SPECS);
  }
});

// packages/core/src/tasks/phase.ts
function taskPhase(task, ctx2) {
  const fm = task.fm;
  const ag = ctx2.agents ?? {};
  switch (fm.status) {
    case "done":
      return { phase: "done" };
    case "cancelled":
      return { phase: "cancelled" };
    case "blocked":
      return { phase: "blocked", blocked_reason: fm.blocked_reason ? String(fm.blocked_reason) : void 0 };
    case "doing":
      return { phase: "building" };
    case "review": {
      if (ag.resolver) return { phase: "resolving", resolverRunning: true };
      const approved = fm.review_verdict === "approved";
      const seen = ctx2.pr;
      if (approved && seen && seen.state === "CONFLICTING" && seen.sha === fm.reviewed_sha && (ctx2.now ?? Date.now()) - seen.at < PR_STATE_MAX_AGE_MS)
        return { phase: "resolving", resolverRunning: false };
      if (approved) return { phase: "approved_waiting_merge" };
      if (fm.review_verdict === "sent_back" || fm.review_verdict === "changes_requested")
        return { phase: "rework_queued", reason: "review" };
      if (fm.review_verdict === "pending") return { phase: "reviewing" };
      if (fm.pr && (fm.ci_state === "pending" || fm.ci_state === "red")) return { phase: "awaiting_ci" };
      return { phase: "awaiting_review" };
    }
    case "todo":
    default: {
      if (ctx2.unmetDeps.length) return { phase: "waiting_deps", deps: ctx2.unmetDeps };
      if (ctx2.human) return { phase: "human_step" };
      if (Number(fm.rework_round) > 0 || Number(fm.ci_round) > 0 || fm.rework_reason)
        return { phase: "rework_queued", reason: fm.rework_reason ? String(fm.rework_reason) : "review" };
      if (ctx2.heldBy) return { phase: "held", by: ctx2.heldBy };
      return { phase: "eligible" };
    }
  }
}
var PR_STATE_MAX_AGE_MS;
var init_phase = __esm({
  "packages/core/src/tasks/phase.ts"() {
    "use strict";
    PR_STATE_MAX_AGE_MS = 6e5;
  }
});

// packages/core/src/tasks/records.ts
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
function parseLogRecord(line2) {
  if (!line2.startsWith("- ")) return null;
  let rest = line2.slice(2);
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
var LOG_RECORD_KINDS, STAMP;
var init_records = __esm({
  "packages/core/src/tasks/records.ts"() {
    "use strict";
    LOG_RECORD_KINDS = ["assumption", "decision"];
    STAMP = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/;
  }
});

// packages/core/src/tasks/review.ts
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
function reviewerFinding(first, cont) {
  const m = SEVERITY.exec(first);
  if (!m || !m[1]) return null;
  const severity = m[1].toLowerCase().replace(" ", "-");
  let rest = first.slice(m[0].length);
  rest = rest.replace(/^\s*[:,\-–—]?\s*/, "");
  let file;
  let line2;
  const tick = /^`([^`]+)`/.exec(rest);
  if (tick?.[1]) {
    const loc = splitLocation(tick[1]);
    if (loc) {
      file = loc.file;
      line2 = loc.line;
      rest = rest.slice(tick[0].length).replace(/^\s*[:,\-–—]?\s*/, "");
    }
  }
  const text = [rest, ...cont.map((c) => c.trim())].join(" ").trim();
  return { severity, ...file ? { file } : {}, ...line2 ? { line: line2 } : {}, text };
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
function parseHead(line2) {
  const prefix = "### Round ";
  if (!line2.startsWith(prefix)) return null;
  let end = prefix.length;
  while (end < line2.length && line2.charCodeAt(end) >= 48 && line2.charCodeAt(end) <= 57) end++;
  if (end === prefix.length && line2[end] === "?") end++;
  const num3 = line2.slice(prefix.length, end);
  if (!num3) return null;
  let rest = line2.slice(end);
  let date;
  if (rest.startsWith(" (")) {
    const close = rest.indexOf(")");
    if (close !== -1) {
      date = rest.slice(2, close);
      rest = rest.slice(close + 1);
    }
  }
  const t = rest.trim();
  if (t === "") return [line2, num3, date, void 0];
  if (!t.startsWith("- ") && t !== "-") return null;
  return [line2, num3, date, t.slice(1).trim()];
}
function parseReview(markdown) {
  const body = sectionBody(markdown);
  const rounds = [];
  const parts = body.split(/^(?=### )/m).filter((p) => p.startsWith("### "));
  for (const part2 of parts) {
    const lines = part2.split("\n");
    const head = parseHead(lines[0] ?? "");
    if (!head) continue;
    const rest = lines.slice(1);
    let verdict = normVerdict(head[3] ?? "");
    if (!VERDICT.test(verdict)) {
      const v = /\*\*Verdict: ([a-z_ -]+)\*\*/i.exec(part2);
      verdict = v?.[1] ? normVerdict(v[1]) : "";
    }
    const src = /^source: (ci|human)\b/m.exec(part2)?.[1];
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
var normVerdict, VERDICT, SEVERITY;
var init_review = __esm({
  "packages/core/src/tasks/review.ts"() {
    "use strict";
    normVerdict = (v) => v.trim().toLowerCase().replace(/[\s-]+/g, "_");
    VERDICT = /^(approved|changes_requested|failed|pending)$/;
    SEVERITY = /^(?:\*\*)?(must[- ]fix|nit|info)(?:\*\*)?(?=[\s:,.\-–—]|$)/i;
  }
});

// packages/core/src/tasks/validate.ts
import fs4 from "node:fs";
import path3 from "node:path";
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
  if (fs4.existsSync(tasksDir2))
    for (const f of fs4.readdirSync(tasksDir2)) {
      const m = TASK_NUM.exec(f);
      if (m && f.endsWith(".md")) max = Math.max(max, Number(m[1]));
    }
  return max + 1;
}
function section(label, v) {
  if (typeof v !== "string" || !v.trim()) return `${label} is empty`;
  if (FORBIDDEN_SECTION.test(v))
    return `${label} must not contain a "## Log", "## Result", "## Review" or "## Findings" section`;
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
function validateNewTask(ctx2, project, input, number) {
  const fail = (error) => ({ ok: false, error });
  if (!project.id || !/^[A-Za-z0-9]+$/.test(project.id)) return fail(`project ${project.name} has no valid id`);
  if (!oneLine(input.title)) return fail("title is empty or has several lines");
  if (input.status !== void 0 && input.status !== "todo")
    return fail(`status is always "todo" for a new task (got "${input.status}")`);
  const human = input.assignee !== void 0;
  if (human && input.assignee !== "human") return fail(`assignee can only be "human" (got "${input.assignee}")`);
  if (input.check !== void 0 && !human) return fail("check is only for human tasks (assignee: human)");
  if (input.check !== void 0 && !oneLine(input.check)) return fail("check must be one non-empty line");
  if (input.audit !== void 0) {
    if (!LENS.test(input.audit))
      return fail(`audit lens must be one simple lowercase word such as "security" (got "${input.audit}")`);
    if (human) return fail("an audit task cannot be a human task");
    if (input.repo === void 0) return fail("an audit task needs a repo");
  }
  if (input.repo !== void 0) {
    if (human) return fail("a human task has no repo");
    if (path3.isAbsolute(input.repo) || /^[A-Za-z]:[\\/]/.test(input.repo) || /^[~\\]/.test(input.repo))
      return fail(`repo must be a folder name under .repos/ or ".", never a path (got "${input.repo}")`);
    if (input.repo !== "." && !NAME_PART.test(input.repo))
      return fail(`repo must be a folder name under .repos/ or "." (got "${input.repo}")`);
    if (input.repo.includes("..")) return fail(`repo must be a folder name under .repos/ or "." (got "${input.repo}")`);
  }
  if (input.overlap !== void 0 && !["serialize", "off"].includes(input.overlap))
    return fail(`overlap is "serialize" or "off" (got "${input.overlap}")`);
  if (input.merge !== void 0 && !["auto", "manual"].includes(input.merge))
    return fail(`merge is "auto" or "manual" (got "${input.merge}")`);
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
  if (input.notes !== void 0 && input.notes.trim() !== "") {
    if (human) return fail("a human task has no Implementation notes (its Details are the steps)");
    const bad = section("Implementation notes", input.notes);
    if (bad) return fail(bad);
  }
  const slug = slugify(input.title);
  if (!slug) return fail("title has no letters or digits to build the file name from");
  const dir = path3.join(project.dir, "tasks");
  const num3 = number ?? nextTaskNumber(dir);
  if (num3 > 9999) return fail("the project has no task numbers left");
  const name = `${project.id}-${String(num3).padStart(4, "0")}-${slug}`;
  const file = path3.join(dir, `${name}.md`);
  if (path3.dirname(path3.resolve(file)) !== path3.resolve(dir)) return fail("the task file would be outside the project");
  const tasks = fileTaskStore(ctx2).list();
  const own = tasks.filter((t) => t.project?.name === project.name);
  const deps = [];
  for (const ref of input.depends_on ?? []) {
    if (!NAME_PART.test(ref)) return fail(`depends_on entry "${ref}" is not a task name`);
    const hit = resolveDep(own, ref) ?? tasks.find((t) => t.name === ref) ?? (/^T\d{5,}$/.test(ref) ? resolveDep(
      tasks.filter((t) => !t.project),
      ref
    ) : null);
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
    ...input.audit !== void 0 ? [`audit: ${input.audit}`] : [],
    ...input.touches?.length ? [`touches: [${input.touches.map((t) => t.trim()).join(", ")}]`] : [],
    ...input.overlap !== void 0 ? [`overlap: ${input.overlap}`] : [],
    ...input.merge !== void 0 ? [`merge: ${input.merge}`] : [],
    ...input.check !== void 0 ? [`check: ${input.check.trim()}`] : []
  ];
  const notes = input.notes?.trim() ? `
## Implementation notes
${input.notes.trim()}
` : "";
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
${notes}`;
  return { ok: true, name, file, text };
}
function addTask(ctx2, projectName, input) {
  if (!NAME_PART.test(projectName)) return { ok: false, error: `"${projectName}" is not a project name` };
  const project = listProjects(ctx2).find((p) => p.name === projectName);
  if (!project) return { ok: false, error: `no project "${projectName}"` };
  let number;
  for (let attempt = 0; attempt < 5; attempt++) {
    const r = validateNewTask(ctx2, project, input, number);
    if (!r.ok) return r;
    try {
      fileTaskStore(ctx2).create(r.file, r.text);
      return r;
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
      number = nextTaskNumber(path3.dirname(r.file));
    }
  }
  return { ok: false, error: "could not find a free task number" };
}
var NAME_PART, FORBIDDEN_SECTION, LENS, TASK_NUM, oneLine;
var init_validate = __esm({
  "packages/core/src/tasks/validate.ts"() {
    "use strict";
    init_store();
    init_files();
    NAME_PART = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
    FORBIDDEN_SECTION = /^##?\s+(Log|Result|Review|Findings)\b/im;
    LENS = /^[a-z][a-z0-9]{0,31}$/;
    TASK_NUM = /^[A-Za-z0-9]+-(\d{4})-/;
    oneLine = (s) => typeof s === "string" && s.trim() !== "" && !/[\r\n]/.test(s);
  }
});

// packages/core/src/tasks/findings.ts
function sectionBody2(markdown) {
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
    const reason = f.validation.reason ? ` - ${oneLine2(f.validation.reason)}` : "";
    return [
      `- ${f.severity} \`${loc}\``,
      `  - evidence: ${oneLine2(f.evidence)}`,
      `  - fix: ${oneLine2(f.fix)}`,
      `  - validation: ${f.validation.state}${reason}`
    ].join("\n");
  });
  return [head, ...items].join("\n");
}
function parseFindings(markdown) {
  const body = sectionBody2(markdown);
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
var SEVERITIES, STATES, oneLine2;
var init_findings = __esm({
  "packages/core/src/tasks/findings.ts"() {
    "use strict";
    SEVERITIES = ["critical", "high", "medium", "low", "info"];
    STATES = ["pending", "confirmed", "unverified"];
    oneLine2 = (s) => s.replace(/\s+/g, " ").trim();
  }
});

// packages/core/src/tasks/index.ts
var init_tasks = __esm({
  "packages/core/src/tasks/index.ts"() {
    "use strict";
    init_frontmatter();
    init_write();
    init_store();
    init_files();
    init_fields();
    init_phase();
    init_records();
    init_review();
    init_types();
    init_validate();
    init_findings();
  }
});

// packages/core/src/repos/resolve.ts
import fs5 from "node:fs";
import path4 from "node:path";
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
    return { path: path4.join(workspaceRoot, ".repos", name), kind: "url", name, url: value };
  }
  const fj = forgejoRepo(value, forgejo);
  if (fj) return { path: path4.join(workspaceRoot, ".repos", fj.name), kind: "url", name: fj.name, url: fj.url };
  if (value === ".") return { path: path4.resolve(workspaceRoot), kind: "path" };
  if (path4.isAbsolute(value)) return { path: path4.resolve(value), kind: "path" };
  if (/^[A-Za-z0-9._-]+\/*$/.test(value)) {
    const name = value.replace(/\/+$/, "");
    if (name === "." || name === "..") return null;
    return { path: path4.join(workspaceRoot, ".repos", name), kind: "name", name };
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
  const isGit = exists && fs5.existsSync(path4.join(mapped.path, ".git"));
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
    return fs5.statSync(p).isDirectory();
  } catch {
    return false;
  }
}
var GITHUB_URL;
var init_resolve = __esm({
  "packages/core/src/repos/resolve.ts"() {
    "use strict";
    init_forge();
    GITHUB_URL = /^(?:https?:\/\/(?:www\.)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([^/\s]+)\/([^/\s]+?)(?:\.git)?\/*$/i;
  }
});

// packages/core/src/repos/clone.ts
import fs6 from "node:fs";
import path5 from "node:path";
import { execFileSync } from "node:child_process";
function cloneRepo(ref, workspace, opts2 = {}) {
  const mapped = repoPathFor(ref, workspace, opts2.forgejo);
  if (!mapped) {
    const shown = ref.replace(/\/\/[^/\s]*@/, "//");
    const hint = /^https?:\/\//i.test(ref.trim()) ? ` (for a Forgejo repository, declare its host under forge.forgejo in ${opts2.configFile ?? "config.yml"})` : "";
    throw new Error(`invalid repo reference "${shown}": use a GitHub URL or a repo name${hint}`);
  }
  if (fs6.existsSync(mapped.path)) return { ref, path: mapped.path, cloned: false };
  if (!mapped.url) throw new Error(`cannot clone "${ref}": it is not a GitHub URL and ${mapped.path} does not exist`);
  fs6.mkdirSync(path5.dirname(mapped.path), { recursive: true });
  try {
    execFileSync("git", ["clone", "--", mapped.url, mapped.path], {
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...opts2.env ?? process.env, GIT_TERMINAL_PROMPT: "0" }
    });
  } catch (e) {
    fs6.rmSync(mapped.path, { recursive: true, force: true });
    const err = e.stderr?.toString().trim();
    throw new Error(`git clone ${mapped.url} failed: ${err || e.message}`);
  }
  return { ref, path: mapped.path, cloned: true };
}
function cloneMissingRepos(refs, workspace, opts2 = {}) {
  const out = [];
  for (const r of refs) {
    const ref = String(r);
    if (repoPathFor(ref, workspace, opts2.forgejo)?.kind !== "url") continue;
    out.push(cloneRepo(ref, workspace, opts2));
  }
  return out;
}
var init_clone = __esm({
  "packages/core/src/repos/clone.ts"() {
    "use strict";
    init_resolve();
  }
});

// packages/core/src/repos/index.ts
var init_repos = __esm({
  "packages/core/src/repos/index.ts"() {
    "use strict";
    init_resolve();
    init_clone();
  }
});

// packages/core/src/locations/index.ts
import fs7 from "node:fs";
import path6 from "node:path";
function locatePluginRoot(o) {
  const env = o.env ?? process.env;
  return env.CLAUDE_PLUGIN_ROOT ? path6.resolve(env.CLAUDE_PLUGIN_ROOT) : path6.resolve(o.bundleDir, "..");
}
function locateFactory(o) {
  const env = o.env ?? process.env;
  const cwd = o.cwd ?? process.cwd();
  const root = locatePluginRoot(o);
  if (env.FACTORY_CONTROL) return path6.resolve(env.FACTORY_CONTROL);
  if (isFactoryFolder(cwd)) return cwd;
  const sibling = path6.join(root, "..", "factory-control");
  if (fs7.existsSync(sibling)) return path6.resolve(sibling);
  const sample = path6.join(root, "..", "..", "examples", "factory");
  if (fs7.existsSync(sample)) return path6.resolve(sample);
  return root;
}
function locateWorkspace(factory, env = process.env) {
  if (env.FACTORY_WORKSPACE) return path6.resolve(env.FACTORY_WORKSPACE);
  for (let d = path6.resolve(factory); ; d = path6.dirname(d)) {
    if (fs7.existsSync(path6.join(d, ".repos"))) return d;
    if (path6.dirname(d) === d) return null;
  }
}
function locate(o) {
  const factory = locateFactory(o);
  return { pluginRoot: locatePluginRoot(o), factory, workspaceRoot: locateWorkspace(factory, o.env) };
}
var isFactoryFolder;
var init_locations = __esm({
  "packages/core/src/locations/index.ts"() {
    "use strict";
    isFactoryFolder = (d) => fs7.existsSync(path6.join(d, "config.yml")) && fs7.existsSync(path6.join(d, "projects"));
  }
});

// packages/core/src/format/index.ts
import fs8 from "node:fs";
import path7 from "node:path";
function readFormatVersion(factory) {
  try {
    const n = Number(fs8.readFileSync(path7.join(factory, FORMAT_FILE), "utf8").trim());
    return Number.isInteger(n) && n >= 0 ? n : 0;
  } catch {
    return 0;
  }
}
function formatProblem(factory, supported = FORMAT_VERSION) {
  const found = readFormatVersion(factory);
  if (found === supported) return null;
  return found < supported ? `factory format version ${found} is not supported (this plugin supports version ${supported}): run /sf:factory:migrate` : `factory format version ${found} is newer than this plugin supports (version ${supported}): update the plugin`;
}
var FORMAT_VERSION, FORMAT_FILE;
var init_format = __esm({
  "packages/core/src/format/index.ts"() {
    "use strict";
    FORMAT_VERSION = 1;
    FORMAT_FILE = ".factory-version";
  }
});

// packages/core/src/migrate.ts
var init_migrate = __esm({
  "packages/core/src/migrate.ts"() {
    "use strict";
    init_defaults();
    init_parse();
    init_format();
  }
});

// packages/core/src/graph/index.ts
function buildGraph(ctx2, opts2 = {}) {
  const nodes = /* @__PURE__ */ new Map();
  const edges = [];
  const node = (type, key2, label, extra = {}) => {
    const id = `${type}:${key2}`;
    if (!nodes.has(id)) nodes.set(id, { id, type, label, ...extra });
    return id;
  };
  const edge = (from, to, type, extra = {}) => {
    edges.push({ from, to, type, ...extra });
  };
  const projects = listProjects(ctx2);
  const tasks = fileTaskStore(ctx2).list();
  for (const p of projects)
    node("project", p.name, p.title, { projectId: p.id, status: p.status, priority: p.priority });
  const taskIds = /* @__PURE__ */ new Map();
  for (const t of tasks) taskIds.set(t.name, node("task", t.name, t.title, { status: str(t.fm.status) }));
  for (const t of tasks) {
    const id = taskIds.get(t.name);
    const fm = t.fm;
    const n = nodes.get(id);
    if (t.project) edge(id, `project:${t.project.name}`, "member_of");
    if (fm.assignee) n.assignee = str(fm.assignee);
    const repo = str(fm.repo);
    if (repo) edge(id, node("repo", repo, repo), "in_repo");
    const branch = str(fm.branch);
    if (branch) edge(id, node("branch", `${repo}:${branch}`, branch, { repo }), "on_branch");
    const worktree = str(fm.worktree);
    if (worktree) edge(id, node("worktree", worktree, worktree), "in_worktree");
    const pr = str(fm.pr);
    if (pr) edge(id, node("pr", pr, pr), "has_pr");
    for (const [field, type] of [
      ["base_sha", "based_on"],
      ["reviewed_sha", "reviewed_at"]
    ]) {
      const sha = str(fm[field]);
      if (sha) edge(id, node("commit", sha, sha.slice(0, 7), { repo }), type);
    }
    for (const f of list(fm.touches)) edge(id, node("file", `${repo}:${f}`, f, { repo }), "touches");
    for (const ref of depRefs(t)) {
      const target = resolveDep(tasks, ref);
      if (target) edge(id, taskIds.get(target.name), "depends_on");
      else edge(id, `task:${ref}`, "depends_on", { dangling: true });
    }
    const bd = str(fm.blocked_dep);
    if (bd) {
      const target = resolveDep(tasks, bd);
      if (target) edge(id, taskIds.get(target.name), "blocked_by");
      else edge(id, `task:${bd}`, "blocked_by", { dangling: true });
    }
    if (opts2.phaseOf) {
      const ph = opts2.phaseOf(t);
      n.phase = ph.phase;
      if (ph.by) {
        const target = resolveDep(tasks, ph.by);
        if (target) edge(id, taskIds.get(target.name), "held_by", { computed: true });
        else edge(id, `task:${ph.by}`, "held_by", { computed: true, dangling: true });
      }
      for (const d of ph.deps ?? []) {
        const target = resolveDep(tasks, d);
        if (target) edge(id, taskIds.get(target.name), "waiting_on", { computed: true });
        else edge(id, `task:${d}`, "waiting_on", { computed: true, dangling: true });
      }
    }
  }
  return { nodes: [...nodes.values()], edges, computedAt: (opts2.now ?? /* @__PURE__ */ new Date()).toISOString() };
}
var str, list;
var init_graph = __esm({
  "packages/core/src/graph/index.ts"() {
    "use strict";
    init_files();
    init_store();
    str = (v) => v === void 0 || v === null ? "" : String(v);
    list = (v) => (Array.isArray(v) ? v : v ? [v] : []).map((s) => String(s).trim()).filter(Boolean);
  }
});

// packages/core/src/heartbeat.ts
var HEARTBEAT_FRESH_S, HEARTBEAT_INTERVAL_S;
var init_heartbeat = __esm({
  "packages/core/src/heartbeat.ts"() {
    "use strict";
    HEARTBEAT_FRESH_S = 90;
    HEARTBEAT_INTERVAL_S = 10;
  }
});

// packages/core/src/eta/history.ts
function weightedMedian(items) {
  const xs = items.filter((i) => Number.isFinite(i.value) && i.weight > 0).sort((a, b) => a.value - b.value);
  if (!xs.length) return null;
  const total = xs.reduce((s, i) => s + i.weight, 0);
  const half = total / 2;
  let acc = 0;
  for (let i = 0; i < xs.length; i++) {
    const cur = xs[i];
    const next = xs[i + 1];
    acc += cur.weight;
    if (next && Math.abs(acc - half) < total * 1e-12) return (cur.value + next.value) / 2;
    if (acc > half) return cur.value;
  }
  return xs[xs.length - 1].value;
}
function historyMedians(tasks, opts2 = {}) {
  const now = opts2.now ?? Date.now();
  const halfLife = (opts2.halfLifeDays ?? 14) * DAY_MS;
  const builder = [];
  const review = [];
  const rounds = [];
  const usd3 = [];
  let taskCount = 0;
  let agentTaskCount = 0;
  for (const t of tasks ?? []) {
    const at = typeof t.finishedAt === "number" ? t.finishedAt : Date.parse(t.finishedAt);
    if (!Number.isFinite(at)) continue;
    taskCount++;
    const weight = Math.pow(0.5, Math.max(0, now - at) / halfLife);
    if (typeof t.usd === "number") usd3.push({ value: t.usd, weight });
    if (t.assignee === "human") continue;
    agentTaskCount++;
    const b = sum(t.builderRunsMs);
    if (b != null) builder.push({ value: b, weight });
    const r = sum(t.reviewRunsMs);
    if (r != null) review.push({ value: r, weight });
    if (typeof t.rounds === "number") rounds.push({ value: t.rounds, weight });
  }
  return {
    builderMs: weightedMedian(builder),
    reviewMs: weightedMedian(review),
    rounds: weightedMedian(rounds),
    usd: weightedMedian(usd3),
    taskCount,
    agentTaskCount
  };
}
var DAY_MS, sum;
var init_history = __esm({
  "packages/core/src/eta/history.ts"() {
    "use strict";
    DAY_MS = 864e5;
    sum = (a) => a && a.length ? a.reduce((s, n) => s + n, 0) : null;
  }
});

// packages/core/src/eta/types.ts
var init_types2 = __esm({
  "packages/core/src/eta/types.ts"() {
    "use strict";
  }
});

// packages/core/src/eta/simulate.ts
function entriesOverlap(a, b) {
  if (!isGlob(a) && !isGlob(b)) {
    const x2 = a.replace(/\/$/, "");
    const y2 = b.replace(/\/$/, "");
    return x2 === y2 || x2.startsWith(`${y2}/`) || y2.startsWith(`${x2}/`);
  }
  const x = stem(a);
  const y = stem(b);
  return x.startsWith(y) || y.startsWith(x);
}
function simulateScenario(tasks, timing, limits) {
  const maxWorkers = Math.max(1, Math.floor(limits.maxWorkers));
  const maxReviewers = Math.max(1, Math.floor(limits.maxReviewers));
  const serialize = limits.overlap !== "off";
  const rounds = Math.max(0, Math.round(timing.rounds));
  const states = /* @__PURE__ */ new Map();
  for (const t of tasks) {
    const share = t.inProgress ? Math.min(1, Math.max(0, t.inProgress.remaining)) : 1;
    const stages = [];
    for (let i = 0; i <= rounds; i++) {
      stages.push({ kind: "build", ms: Math.max(0, timing.builderMs) * share });
      stages.push({ kind: "review", ms: Math.max(0, timing.reviewMs) * share });
    }
    states.set(t.name, {
      t,
      stages,
      next: 0,
      running: false,
      active: !!t.inProgress,
      doneAt: null,
      startAt: t.inProgress ? 0 : null
    });
  }
  const order = [...states.values()];
  const running = [];
  let now = 0;
  const depsDone = (s) => (s.t.dependsOn ?? []).every((d) => !states.has(d) || states.get(d).doneAt !== null);
  const count = (k3) => running.filter((r) => r.s.stages[r.s.next].kind === k3).length;
  const begin = (s) => {
    const st = s.stages[s.next];
    s.running = true;
    running.push({ s, end: now + st.ms });
  };
  const schedule = () => {
    for (const pass of ["review", "build", "new"]) {
      for (const s of order) {
        if (running.length >= maxWorkers) return;
        if (s.running || s.doneAt !== null) continue;
        if (pass === "new") {
          if (s.active || !depsDone(s)) continue;
          if (serialize && order.some((o) => o.active && o.doneAt === null && footprintsOverlap(s.t, o.t))) continue;
          s.active = true;
          s.startAt = now;
          begin(s);
        } else if (s.active) {
          const kind = s.stages[s.next].kind;
          if (kind !== pass) continue;
          if (kind === "review" && count("review") >= maxReviewers) continue;
          begin(s);
        }
      }
    }
  };
  const finishedBy = /* @__PURE__ */ new Map();
  for (; ; ) {
    schedule();
    if (!running.length) break;
    const end = Math.min(...running.map((r) => r.end));
    now = end;
    for (let i = running.length - 1; i >= 0; i--) {
      const r = running[i];
      if (r.end > end) continue;
      running.splice(i, 1);
      r.s.running = false;
      r.s.next++;
      if (r.s.next >= r.s.stages.length) {
        r.s.doneAt = now;
        let via = null;
        let at = -1;
        for (const d of r.s.t.dependsOn ?? []) {
          const ds = states.get(d);
          if (ds && ds.doneAt !== null && ds.doneAt >= at) {
            at = ds.doneAt;
            via = d;
          }
        }
        finishedBy.set(r.s.t.name, via);
      }
    }
  }
  const out = { finishMs: 0, byProject: {}, criticalPath: [], tasks: {}, unscheduled: [] };
  let last = null;
  for (const s of order) {
    if (s.doneAt === null) {
      out.unscheduled.push(s.t.name);
      continue;
    }
    out.tasks[s.t.name] = { startMs: s.startAt ?? 0, finishMs: s.doneAt };
    const p = s.t.project ?? "";
    out.byProject[p] = Math.max(out.byProject[p] ?? 0, s.doneAt);
    if (!last || s.doneAt > last.doneAt) last = s;
  }
  if (last) {
    out.finishMs = last.doneAt;
    const path34 = [];
    for (let n = last.t.name; n && !path34.includes(n); n = finishedBy.get(n) ?? null) path34.unshift(n);
    out.criticalPath = path34;
  }
  return out;
}
function simulate(tasks, timings, limits) {
  return {
    optimistic: simulateScenario(tasks, timings.optimistic, limits),
    pessimistic: simulateScenario(tasks, timings.pessimistic, limits)
  };
}
function weightedQuantile(items, q) {
  const xs = items.filter((i) => Number.isFinite(i.value) && i.weight > 0).sort((a, b) => a.value - b.value);
  if (!xs.length) return null;
  const target = xs.reduce((s, i) => s + i.weight, 0) * q;
  let acc = 0;
  for (const x of xs) {
    acc += x.weight;
    if (acc >= target - 1e-12) return x.value;
  }
  return xs[xs.length - 1].value;
}
function timingSpread(tasks, opts2 = {}) {
  const now = opts2.now ?? Date.now();
  const halfLife = (opts2.halfLifeDays ?? 14) * 864e5;
  const sum2 = (a) => a && a.length ? a.reduce((s, n2) => s + n2, 0) : null;
  const b = [];
  const r = [];
  const n = [];
  for (const t of tasks ?? []) {
    if (t.assignee === "human") continue;
    const at2 = typeof t.finishedAt === "number" ? t.finishedAt : Date.parse(t.finishedAt);
    if (!Number.isFinite(at2)) continue;
    const weight = Math.pow(0.5, Math.max(0, now - at2) / halfLife);
    const bs = sum2(t.builderRunsMs);
    if (bs != null) b.push({ value: bs, weight });
    const rs = sum2(t.reviewRunsMs);
    if (rs != null) r.push({ value: rs, weight });
    if (typeof t.rounds === "number") n.push({ value: t.rounds, weight });
  }
  const lo = opts2.low ?? 0.25;
  const hi = opts2.high ?? 0.75;
  const at = (xs, q) => weightedQuantile(xs, q);
  const mk = (q) => {
    const bm = at(b, q);
    const rm = at(r, q);
    const rd = at(n, q);
    return bm == null || rm == null ? null : { builderMs: bm, reviewMs: rm, rounds: rd ?? 0 };
  };
  const optimistic = mk(lo);
  const pessimistic = mk(hi);
  return optimistic && pessimistic ? { optimistic, pessimistic } : null;
}
var stem, isGlob, clean, footprintsOverlap;
var init_simulate = __esm({
  "packages/core/src/eta/simulate.ts"() {
    "use strict";
    stem = (p) => p.split("*")[0] ?? "";
    isGlob = (p) => p.includes("*");
    clean = (p) => p.trim().replace(/^\.\//, "");
    footprintsOverlap = (a, b) => {
      if ((a.repo ?? "") !== (b.repo ?? "")) return false;
      const as = (a.touches ?? []).map(clean).filter(Boolean);
      const bs = (b.touches ?? []).map(clean).filter(Boolean);
      return as.some((x) => bs.some((y) => entriesOverlap(x, y)));
    };
  }
});

// packages/core/src/eta/estimate.ts
function estimateEta(input) {
  const now = input.now ?? Date.now();
  const medians = historyMedians(input.finished, { now, halfLifeDays: input.halfLifeDays });
  const paused = new Set(input.projects.filter((p) => p.paused).map((p) => p.id));
  const waits = [];
  const sim = [];
  for (const id of paused) waits.push({ kind: "paused-project", project: id, waitsFor: `project ${id} to be resumed` });
  for (const t of input.tasks) {
    if (t.project && paused.has(t.project)) continue;
    if (t.human) {
      waits.push({ kind: "human-task", project: t.project, task: t.name, waitsFor: "a person to do the task" });
    } else if (t.hold) {
      waits.push({ kind: "hold", project: t.project, task: t.name, waitsFor: t.hold });
    } else {
      sim.push(t);
      if (t.manualMerge)
        waits.push({ kind: "manual-merge", project: t.project, task: t.name, waitsFor: "a person to merge the PR" });
    }
  }
  for (const u of input.usageLimitWaits ?? []) {
    const until = ms(u.until);
    waits.push({
      kind: "usage-limit",
      project: u.project,
      waitsFor: until === null ? u.reason : `${u.reason} (until ${new Date(until).toISOString()})`
    });
  }
  const spread = medians.taskCount >= MIN_FINISHED ? timingSpread(input.finished, { now, halfLifeDays: input.halfLifeDays }) : null;
  const known = new Set(input.tasks.map((t) => t.project ?? ""));
  const projectIds = [.../* @__PURE__ */ new Set([...input.projects.map((p) => p.id), ...known])].filter((id) => id !== "");
  const assumptions = [];
  const base = (project, tasks) => ({
    project,
    timeMs: null,
    usd: null,
    stoppedByBudget: false,
    budgetUsd: null,
    tasks,
    waits: waits.filter((w) => w.project === project)
  });
  if (!spread) {
    assumptions.push(
      medians.taskCount < MIN_FINISHED ? `Only ${medians.taskCount} finished task(s): at least ${MIN_FINISHED} are needed before the estimate gives numbers.` : "No finished agent task has builder and review durations to learn from."
    );
    return {
      status: "no-data",
      confidence: "none",
      finishedTasks: medians.taskCount,
      timeMs: null,
      usd: null,
      criticalPath: null,
      projects: projectIds.map((id) => base(id, sim.filter((t) => t.project === id).length)),
      waits,
      unscheduled: [],
      assumptions
    };
  }
  const result = simulate(sim, spread, input.limits);
  const usdItems = input.finished.filter((t) => typeof t.usd === "number").map((t) => {
    const at = typeof t.finishedAt === "number" ? t.finishedAt : Date.parse(t.finishedAt);
    return {
      value: t.usd,
      weight: Math.pow(0.5, Math.max(0, now - at) / ((input.halfLifeDays ?? 14) * 864e5))
    };
  }).filter((i) => Number.isFinite(i.weight));
  const perTask = { optimistic: weightedQuantile(usdItems, 0.25), pessimistic: weightedQuantile(usdItems, 0.75) };
  const haveUsd = perTask.optimistic !== null && perTask.pessimistic !== null;
  const share = (t) => t.inProgress ? Math.min(1, Math.max(0, t.inProgress.remaining)) : 1;
  const cost = (tasks) => haveUsd ? {
    optimistic: tasks.reduce((s, t) => s + share(t) * perTask.optimistic, 0),
    pessimistic: tasks.reduce((s, t) => s + share(t) * perTask.pessimistic, 0)
  } : null;
  const projects = projectIds.map((id) => {
    const mine = sim.filter((t) => t.project === id);
    const meta = input.projects.find((p) => p.id === id);
    const usd3 = cost(mine);
    const budgetUsd = meta?.maxUsd ?? input.defaultMaxUsd ?? null;
    const spent = meta?.spentUsd ?? 0;
    return {
      ...base(id, mine.length),
      timeMs: { optimistic: result.optimistic.byProject[id] ?? 0, pessimistic: result.pessimistic.byProject[id] ?? 0 },
      usd: usd3,
      budgetUsd,
      stoppedByBudget: usd3 !== null && budgetUsd !== null && spent + usd3.pessimistic > budgetUsd
    };
  });
  const total = cost(sim);
  const confidence = medians.taskCount >= MEDIUM_FINISHED ? "medium" : "low";
  assumptions.push(
    `Based on ${medians.taskCount} finished task(s), recent ones weighing more; the range runs from the lower to the upper quartile of builder time, review time, rework rounds and cost per task.`,
    `Confidence is low below ${MEDIUM_FINISHED} finished tasks.`,
    `Up to ${input.limits.maxWorkers} agents and ${input.limits.maxReviewers} reviewers run at once; overlapping task footprints run one after another unless the scheduler allows overlap.`,
    "Waits on people (human tasks, paused projects, manual merges, holds, usage limits) are listed apart and add no time to the range.",
    "Human tasks, paused projects and held tasks are left out of the simulation; a dependency on one of them counts as met.",
    haveUsd ? "Cost is the per-task cost of finished tasks times the pending tasks; a project is flagged when its spend so far plus the upper cost would exceed its budget." : "No finished task has a cost, so no cost range is given."
  );
  return {
    status: "estimate",
    confidence,
    finishedTasks: medians.taskCount,
    timeMs: { optimistic: result.optimistic.finishMs, pessimistic: result.pessimistic.finishMs },
    usd: total,
    criticalPath: { optimistic: result.optimistic.criticalPath, pessimistic: result.pessimistic.criticalPath },
    projects,
    waits,
    unscheduled: result.pessimistic.unscheduled,
    assumptions
  };
}
var MIN_FINISHED, MEDIUM_FINISHED, ms;
var init_estimate = __esm({
  "packages/core/src/eta/estimate.ts"() {
    "use strict";
    init_history();
    init_simulate();
    MIN_FINISHED = 3;
    MEDIUM_FINISHED = 10;
    ms = (v) => {
      if (v === void 0) return null;
      const n = typeof v === "number" ? v : Date.parse(v);
      return Number.isFinite(n) ? n : null;
    };
  }
});

// packages/core/src/eta/index.ts
var init_eta = __esm({
  "packages/core/src/eta/index.ts"() {
    "use strict";
    init_history();
    init_types2();
    init_simulate();
    init_estimate();
  }
});

// packages/core/src/index.ts
var init_src = __esm({
  "packages/core/src/index.ts"() {
    "use strict";
    init_config();
    init_tasks();
    init_repos();
    init_locations();
    init_format();
    init_migrate();
    init_redact();
    init_graph();
    init_heartbeat();
    init_eta();
  }
});

// packages/sf/src/lib-config.ts
import fs10 from "node:fs";
import path9 from "node:path";
import { fileURLToPath as fileURLToPath2 } from "node:url";
function repoOf(t, workspace = WORKSPACE) {
  const ref = t.fm.repo;
  if (!ref) return void 0;
  const r = resolveRepoRef(String(ref), workspace);
  return r.path || String(ref);
}
function worktreeOf(t, cfg = loadConfig2(), workspace = WORKSPACE) {
  return path9.resolve(workspace, cfg.git.worktree_dir, t.name);
}
function event(type, task, data = {}) {
  try {
    fs10.mkdirSync(STATE, { recursive: true });
    const t = Date.now();
    fs10.appendFileSync(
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
var LOC, ROOT, WORKSPACE, CONTROL, TASKS_DIR, PROJECTS_DIR, CONFIG_FILE, STATE, BUILDERS, LOGS, LOCK, BEAT, EVENTS, ELIGIBLE, JOURNAL, METRICS_MD, resolveRepoRef, mergeModeOf, loadConfig2, errMessage, errStderr;
var init_lib_config = __esm({
  "packages/sf/src/lib-config.ts"() {
    "use strict";
    init_src();
    init_src();
    LOC = locate({ bundleDir: path9.dirname(fileURLToPath2(import.meta.url)) });
    ROOT = LOC.pluginRoot;
    WORKSPACE = LOC.workspaceRoot ?? path9.dirname(LOC.factory);
    CONTROL = LOC.factory;
    TASKS_DIR = path9.join(CONTROL, "tasks");
    PROJECTS_DIR = path9.join(CONTROL, "projects");
    CONFIG_FILE = path9.join(CONTROL, "config.yml");
    STATE = path9.join(CONTROL, ".dispatcher");
    configureTaskWriter({ lockFile: path9.join(STATE, "writer.lock") });
    BUILDERS = path9.join(STATE, "builders");
    LOGS = path9.join(STATE, "logs");
    LOCK = path9.join(STATE, "lock");
    BEAT = path9.join(STATE, "heartbeat");
    EVENTS = path9.join(STATE, "events.jsonl");
    ELIGIBLE = path9.join(STATE, "eligible.json");
    JOURNAL = path9.join(STATE, "journal");
    METRICS_MD = path9.join(STATE, "metrics.md");
    resolveRepoRef = (ref, workspace = WORKSPACE) => resolveRepo(ref, workspace, /^\s*https?:/i.test(ref) ? loadConfig2().forge.forgejo : {});
    mergeModeOf = (t, cfg) => (
      // a fix task whose pull request changes engine or core source is merged by a person (`ci_heal_manual`, set by the gate)
      t.fm.ci_heal_manual ? "manual" : String(t.fm.merge ?? t.project?.fm.merge ?? cfg.merge.mode)
    );
    loadConfig2 = () => loadConfig(CONFIG_FILE);
    errMessage = (e) => e instanceof Error ? e.message : String(e);
    errStderr = (e) => String(e?.stderr ?? "");
  }
});

// packages/sf/src/findings-view.ts
import fs11 from "node:fs";
function countFindings(findings) {
  const c = { total: findings.length, bySeverity: {}, byState: {} };
  for (const f of findings) {
    c.bySeverity[f.severity] = (c.bySeverity[f.severity] ?? 0) + 1;
    c.byState[f.validation.state] = (c.byState[f.validation.state] ?? 0) + 1;
  }
  return c;
}
function formatCounts(c) {
  if (!c.total) return "0 findings";
  const states = STATE_ORDER.filter((k3) => c.byState[k3]).map((k3) => `${c.byState[k3]} ${k3 === "pending" ? "pending validation" : k3}`).join(", ");
  return `${c.total} finding${c.total === 1 ? "" : "s"}: ${part(c.bySeverity, SEVERITY_ORDER)}; ${states}`;
}
function findingsOfText(text) {
  const runs = parseFindings(text);
  if (!runs.length) return null;
  const lens = [...runs].reverse().find((r) => r.lens)?.lens ?? null;
  return { lens, runs, counts: countFindings(runs.flatMap((r) => r.findings)) };
}
function findingsOfFile(file) {
  try {
    return findingsOfText(fs11.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}
function auditNote(file, lens, text) {
  const f = text !== void 0 ? findingsOfText(text) : findingsOfFile(file);
  const l = f?.lens ?? lens;
  if (!f) return `audit ${l}`;
  const pending = f.counts.byState.pending ?? 0;
  return `audit ${l}: ${f.counts.total} finding${f.counts.total === 1 ? "" : "s"}${pending ? ` (${pending} pending)` : ""}`;
}
function findingLocation(f) {
  if (f.file === ".") return "whole repo";
  if (f.file.endsWith("/")) return `${f.file} (folder)`;
  return f.line !== void 0 ? `${f.file}:${f.line}` : f.file;
}
function formatFinding(f, indent = "  ") {
  const v = f.validation;
  return [
    `${indent}- ${f.severity} ${where(f)}`,
    `${indent}  evidence: ${f.evidence}`,
    `${indent}  fix: ${f.fix}`,
    `${indent}  validation: ${v.state === "pending" ? "pending (not yet validated)" : v.state}${v.reason ? ` - ${v.reason}` : ""}`
  ];
}
function findingsSummary(run2, lens) {
  const l = run2?.lens ?? lens;
  const head = `Audit${l ? ` (${l})` : ""}: ${formatCounts(countFindings(run2?.findings ?? []))}.`;
  if (!run2?.findings.length) return head;
  const lines = run2.findings.map(
    (f) => `- ${f.severity} \`${where(f)}\` (${f.validation.state === "pending" ? "pending validation" : f.validation.state})`
  );
  return [head, ...lines].join("\n");
}
var SEVERITY_ORDER, STATE_ORDER, part, where;
var init_findings_view = __esm({
  "packages/sf/src/findings-view.ts"() {
    "use strict";
    init_src();
    SEVERITY_ORDER = ["critical", "high", "medium", "low", "info"];
    STATE_ORDER = ["pending", "confirmed", "unverified"];
    part = (o, order) => order.filter((k3) => o[k3]).map((k3) => `${o[k3]} ${k3}`).join(", ");
    where = findingLocation;
  }
});

// packages/sf/src/pr-summary.ts
var nestHeadings;
var init_pr_summary = __esm({
  "packages/sf/src/pr-summary.ts"() {
    "use strict";
    nestHeadings = (text) => text.replace(/^## /gm, "### ");
  }
});

// packages/sf/src/journal.ts
import fs12 from "node:fs";
import path10 from "node:path";
function blockedDetail(msg2) {
  const line2 = redact(String(msg2)).split("\n")[0].replace(/[\x00-\x1f\x7f]/g, "").trim();
  return line2.length > 200 ? `${line2.slice(0, 199)}\u2026` : line2;
}
function validateEntry(e) {
  if (!e || typeof e !== "object" || Array.isArray(e)) return "not an object";
  const o = e;
  const spec = typeof o.type === "string" ? ENTRY_TYPES[o.type] : void 0;
  if (!spec) return `unknown entry type ${JSON.stringify(o.type)}`;
  for (const k3 of ["ts", "run"]) if (typeof o[k3] !== "string" || !o[k3]) return `missing ${k3}`;
  if (!isRole(o.role)) return "missing or unknown role";
  for (const k3 of Object.keys(o))
    if (!ENVELOPE.includes(k3) && !LEGACY[o.type]?.includes(k3) && !spec.required.includes(k3) && !spec.optional.includes(k3))
      return `unknown field ${k3} for ${o.type}`;
  for (const k3 of spec.required) if (o[k3] === void 0 || o[k3] === "") return `${o.type} needs ${k3}`;
  for (const k3 of [...spec.required, ...spec.optional]) {
    const v = o[k3];
    if (v === void 0) continue;
    switch (FIELD_KIND[k3]) {
      case "text":
        if (typeof v !== "string" || v.length > MAX_TEXT) return `${k3} is not text of at most ${MAX_TEXT} characters`;
        break;
      case "ref":
        if (typeof v !== "string" || v.length > MAX_REF) return `${k3} is not text of at most ${MAX_REF} characters`;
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
function reviewOp(e, round, line2) {
  const marker = `run ${e.run.slice(0, 8)}`;
  return {
    edit: (t) => {
      const heading = `### Round ${round ?? "?"} (${ts()}) - reviewer ${marker}`;
      return appendReviewText(t.includes(marker) ? t : appendReviewText(t, heading), line2);
    }
  };
}
function toOps(e, run2, hasRepo, auditReview = false) {
  if (run2.role === "auditor") hasRepo = auditReview;
  const s = (k3) => String(e[k3]);
  switch (e.type) {
    case "log":
      return [{ log: oneLine3(s("text")) }];
    case "assumption":
      return [{ log: `assumption: ${oneLine3(s("text"))}` }];
    case "decision":
      return [{ log: `decision: ${oneLine3(s("text"))}` }];
    case "finding": {
      const where2 = e.file ? ` \`${s("file")}${e.line ? `:${s("line")}` : ""}\`` : "";
      return [reviewOp(e, run2.round, `- **${s("severity")}**${where2} ${oneLine3(s("text"))}`)];
    }
    case "audit_finding":
      return [];
    // grouped per run by consolidateJournal
    case "finding_validation":
      return [
        {
          edit: (t) => setFindingValidation(t, Number(e.finding), {
            state: e.state,
            reason: oneLine3(redact(s("reason")))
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
            blocked_detail: blockedDetail(`blocked: ${oneLine3(s("reason"))}`),
            updated: ts()
          }
        },
        { log: `blocked: ${oneLine3(s("reason"))}` }
      ] : [{ log: `${run2.role} blocked: ${oneLine3(s("reason"))}` }];
  }
}
function auditNeedsReview(taskFile2, batch, runId) {
  if (batch.get(runId)?.length) return true;
  try {
    return hasPendingFindings(fs12.readFileSync(taskFile2, "utf8"));
  } catch {
    return false;
  }
}
function readOffset(file) {
  try {
    const n = Number(fs12.readFileSync(file, "utf8").trim());
    return Number.isInteger(n) && n >= 0 ? n : 0;
  } catch {
    return 0;
  }
}
function consolidateJournal(o) {
  const out = { applied: 0, dropped: 0, reasons: [] };
  let buf;
  try {
    buf = fs12.readFileSync(o.journal);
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
        const list4 = auditFindings.get(entry.run) ?? [];
        list4.push({
          severity: entry.severity,
          file: String(entry.file),
          ...entry.line !== void 0 ? { line: Number(entry.line) } : {},
          evidence: redact(String(entry.evidence)),
          fix: redact(String(entry.fix)),
          validation: { state: "pending" }
        });
        auditFindings.set(entry.run, list4);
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
  fs12.mkdirSync(path10.dirname(o.offsetFile), { recursive: true });
  fs12.writeFileSync(tmp, String(end));
  fs12.renameSync(tmp, o.offsetFile);
  return out;
}
var store, ROLES, isRole, MAX_LINE_BYTES, MAX_TEXT, MAX_REF, SEVERITIES2, AUDIT_SEVERITIES, VALIDATION_STATES, VERDICTS, ENTRY_TYPES, FIELD_KIND, ENVELOPE, LEGACY, ROLE_VERBS, VERB_TYPE, entryTypeOf, roleTypes, ROLE_REGISTRY, oneLine3, hasPendingFindings;
var init_journal = __esm({
  "packages/sf/src/journal.ts"() {
    "use strict";
    init_src();
    init_lib_config();
    init_findings_view();
    init_pr_summary();
    store = fileTaskStore({ control: CONTROL });
    ROLES = ["builder", "reviewer", "resolver", "planner", "auditor", "gardener"];
    isRole = (s) => ROLES.includes(String(s));
    MAX_LINE_BYTES = 4096;
    MAX_TEXT = 2e3;
    MAX_REF = 300;
    SEVERITIES2 = ["must-fix", "nit", "info"];
    AUDIT_SEVERITIES = ["critical", "high", "medium", "low", "info"];
    VALIDATION_STATES = ["confirmed", "unverified"];
    VERDICTS = ["approved", "changes_requested"];
    ENTRY_TYPES = {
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
    FIELD_KIND = {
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
    ENVELOPE = ["type", "ts", "run", "role"];
    LEGACY = { result: ["pr"] };
    ROLE_VERBS = {
      builder: ["log", "assumption", "decision", "result", "blocked"],
      reviewer: ["log", "finding", "validate", "verdict"],
      resolver: ["log", "blocked"],
      planner: ["log", "assumption", "decision"],
      auditor: ["log", "finding", "assumption", "decision", "result", "blocked"],
      gardener: ["log", "assumption", "decision", "result", "blocked"]
    };
    VERB_TYPE = {
      auditor: { finding: "audit_finding" },
      reviewer: { validate: "finding_validation" }
    };
    entryTypeOf = (role, verb) => VERB_TYPE[role]?.[verb] ?? verb;
    roleTypes = (role) => ROLE_VERBS[role].map((v) => entryTypeOf(role, v));
    ROLE_REGISTRY = {
      builder: { journal: ROLE_VERBS.builder, direct: [] },
      reviewer: { journal: ROLE_VERBS.reviewer, direct: [] },
      resolver: { journal: ROLE_VERBS.resolver, direct: [] },
      planner: { journal: ROLE_VERBS.planner, direct: ["task add"] },
      auditor: { journal: ROLE_VERBS.auditor, direct: [] },
      gardener: { journal: ROLE_VERBS.gardener, direct: [] }
    };
    oneLine3 = (s) => s.replace(/\s+/g, " ").trim();
    hasPendingFindings = (text) => parseFindings(text).some((r) => r.findings.some((f) => f.validation.state === "pending"));
  }
});

// packages/sf/src/lib-procs.ts
import fs13 from "node:fs";
import path11 from "node:path";
var procStart, isAlive, recordFile, readRecord, listRecords, AGENT_KINDS, liveAgentCounts, AGENT_ROLES, taskAgentAlive;
var init_lib_procs = __esm({
  "packages/sf/src/lib-procs.ts"() {
    "use strict";
    init_lib_config();
    procStart = (pid, procRoot = "/proc") => {
      try {
        const stat2 = fs13.readFileSync(`${procRoot}/${pid}/stat`, "utf8");
        const n = Number(stat2.slice(stat2.lastIndexOf(")") + 2).split(" ")[19]);
        return Number.isFinite(n) ? n : null;
      } catch {
        return null;
      }
    };
    isAlive = (who, procRoot = "/proc") => {
      const pid = typeof who === "number" ? who : who.pid;
      try {
        process.kill(pid, 0);
      } catch {
        return false;
      }
      try {
        const stat2 = fs13.readFileSync(`${procRoot}/${pid}/stat`, "utf8");
        if (stat2[stat2.lastIndexOf(")") + 2] === "Z") return false;
        if (typeof who !== "number" && typeof who.pstart === "number") {
          const now = procStart(pid, procRoot);
          if (now !== null && now !== who.pstart) return false;
        }
        return true;
      } catch {
        return true;
      }
    };
    recordFile = (kind, name) => path11.join(STATE, kind, `${name}.json`);
    readRecord = (kind, name) => {
      try {
        return JSON.parse(fs13.readFileSync(recordFile(kind, name), "utf8"));
      } catch {
        return null;
      }
    };
    listRecords = (kind) => {
      try {
        return fs13.readdirSync(path11.join(STATE, kind)).filter((f) => f.endsWith(".json")).map((f) => f.replace(/\.json$/, ""));
      } catch {
        return [];
      }
    };
    AGENT_KINDS = ["builders", "reviewers", "scouts", "resolvers", "planners", "auditors"];
    liveAgentCounts = () => Object.fromEntries(
      AGENT_KINDS.map((k3) => [
        k3,
        listRecords(k3).filter((name) => {
          const r = readRecord(k3, name);
          return r && isAlive(r);
        }).length
      ])
    );
    AGENT_ROLES = {
      builders: "builder",
      reviewers: "reviewer",
      resolvers: "resolver",
      planners: "planner",
      auditors: "auditor"
    };
    taskAgentAlive = (name) => AGENT_KINDS.some((k3) => {
      const r = readRecord(k3, name);
      return !!r && isAlive(r);
    });
  }
});

// packages/sf/src/lib-tasks.ts
import fs14 from "node:fs";
import path12 from "node:path";
import { createHash } from "node:crypto";
function setFields2(file, fields) {
  if (fields.status && path12.basename(file) !== "project.md") {
    const before = (fs14.readFileSync(file, "utf8").match(/^status:\s*(.*)$/m) || [])[1];
    if (fields.status !== before)
      event("status", path12.basename(file, ".md"), {
        from: before ?? null,
        to: fields.status
      });
  }
  if (fields.status && fields.status !== "blocked" && (!("blocked_reason" in fields) || !("blocked_detail" in fields))) {
    const text = fs14.readFileSync(file, "utf8");
    if (!("blocked_reason" in fields) && /^blocked_reason:/m.test(text)) fields = { ...fields, blocked_reason: "" };
    if (!("blocked_detail" in fields) && /^blocked_detail:/m.test(text)) fields = { ...fields, blocked_detail: "" };
  }
  setFields(file, fields);
  refreshSnapshot(file);
}
function appendLog2(file, msg2) {
  appendLog(file, msg2);
  refreshSnapshot(file);
}
function appendLogOnce2(file, msg2) {
  appendLogOnce(file, msg2);
  refreshSnapshot(file);
}
function lockTask(name, byName) {
  const f = taskFile(name, byName);
  if (f) fs14.chmodSync(f, 292);
}
function unlockTask(name, byName) {
  const f = taskFile(name, byName);
  if (f && !(fs14.statSync(f).mode & 128)) fs14.chmodSync(f, 420);
}
var ctx, listProjects2, listTasks2, listTasksWithText, findTask2, WITH_GARDENER, SNAPSHOTS, snapshotOf, hashOf, writeSnapshot, snapshotSay, refreshSnapshot, updateTask2, createTaskFile2, fileStore, taskStore, taskMap, taskFile;
var init_lib_tasks = __esm({
  "packages/sf/src/lib-tasks.ts"() {
    "use strict";
    init_src();
    init_src();
    init_lib_config();
    init_lib_procs();
    init_src();
    ctx = { control: CONTROL };
    listProjects2 = () => listProjects(ctx);
    listTasks2 = (opts2) => listTasks(ctx, opts2);
    listTasksWithText = (opts2) => listTasks(ctx, { ...opts2, withText: true });
    findTask2 = (ref, opts2) => findTask(ctx, String(ref), opts2);
    WITH_GARDENER = { sources: TASK_SOURCES };
    SNAPSHOTS = path12.join(STATE, "snapshots");
    snapshotOf = (file) => path12.join(SNAPSHOTS, path12.basename(file));
    hashOf = (text) => createHash("sha256").update(text).digest("hex");
    writeSnapshot = (file, text) => {
      const snap = snapshotOf(file);
      fs14.rmSync(snap, { force: true });
      fs14.writeFileSync(snap, text, { mode: 420 });
      return hashOf(text);
    };
    snapshotSay = (line2) => console.error(line2);
    refreshSnapshot = (file) => {
      if (!fs14.existsSync(snapshotOf(file))) return;
      const name = path12.basename(file, ".md");
      let text;
      try {
        text = fs14.readFileSync(file, "utf8");
      } catch {
        return;
      }
      try {
        const h = hashOf(text);
        for (const kind of Object.keys(AGENT_ROLES)) {
          const r = readRecord(kind, name);
          if (r) fs14.writeFileSync(recordFile(kind, name), JSON.stringify({ ...r, snapHash: h }));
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
    updateTask2 = (file, change) => {
      updateTask(file, change);
      refreshSnapshot(file);
    };
    createTaskFile2 = createTaskFile;
    fileStore = fileTaskStore(ctx);
    taskStore = {
      ...fileStore,
      list: (opts2) => listTasks2(opts2),
      find: (ref, opts2) => findTask2(ref, opts2),
      setFields: setFields2,
      appendLog: appendLog2,
      appendLogOnce: appendLogOnce2,
      update: updateTask2,
      create: createTaskFile2
    };
    taskMap = (tasks = listTasks2(WITH_GARDENER)) => new Map(tasks.map((t) => [t.name, t]));
    taskFile = (name, byName) => (byName ?? taskMap()).get(name)?.file;
  }
});

// packages/sf/src/forge/forgejo-token.ts
import fs15 from "node:fs";
import os3 from "node:os";
import path13 from "node:path";
function keyFiles(env) {
  const home = env.HOME || os3.homedir();
  return [
    path13.join(env.XDG_DATA_HOME || path13.join(home, ".local/share"), "forgejo-cli/keys.json"),
    path13.join(home, "Library/Application Support/forgejo-cli.forgejo-cli/keys.json")
  ];
}
function readToken(apiUrl, env = process.env) {
  const hint = `Store one with: fj --host ${apiUrl} auth add-token`;
  const files = keyFiles(env);
  const file = files.find((f) => fs15.existsSync(f));
  if (!file) throw new Error(`no Forgejo login for ${apiUrl}: there is no ${files[0]}. ${hint}`);
  let keys;
  try {
    keys = JSON.parse(fs15.readFileSync(file, "utf8"));
  } catch {
    throw new Error(`no Forgejo login for ${apiUrl}: cannot read ${file} as JSON. ${hint}`);
  }
  const url = new URL(apiUrl);
  const name = `${url.host}${url.pathname}`.replace(/\/$/, "");
  const token = (keys?.hosts?.[name] ?? keys?.hosts?.[keys?.aliases?.[name]])?.token;
  if (typeof token !== "string" || !token.trim()) throw new Error(`no Forgejo login for ${apiUrl} in ${file}. ${hint}`);
  return token.trim();
}
var init_forgejo_token = __esm({
  "packages/sf/src/forge/forgejo-token.ts"() {
    "use strict";
  }
});

// packages/sf/src/forge/git-auth.ts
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
  config.forEach(([key2, value], i) => {
    out[`GIT_CONFIG_KEY_${first + i}`] = key2;
    out[`GIT_CONFIG_VALUE_${first + i}`] = value;
  });
  return out;
}
function commandEnv(cmd, args2, env) {
  if (cmd !== "git" || !NETWORK.has((args2[0] === "-C" ? args2[2] : args2[0]) ?? "")) return env;
  return forgejoGitEnv(env) ?? env;
}
var NETWORK;
var init_git_auth = __esm({
  "packages/sf/src/forge/git-auth.ts"() {
    "use strict";
    init_lib_config();
    init_forgejo_token();
    NETWORK = /* @__PURE__ */ new Set(["clone", "fetch", "ls-remote", "pull", "push"]);
  }
});

// packages/sf/src/lib-run.ts
import { AsyncLocalStorage } from "node:async_hooks";
import fs16 from "node:fs";
import { spawn } from "node:child_process";
function commandTimeoutMs(long = false) {
  let key2 = "";
  try {
    const st = fs16.statSync(CONFIG_FILE);
    key2 = `${st.mtimeMs}:${st.size}`;
  } catch {
  }
  if (!timeoutCache || timeoutCache.key !== key2) {
    let s2 = 120;
    try {
      s2 = loadConfig2().dispatcher.command_timeout_seconds;
    } catch {
    }
    if (!(s2 > 0)) s2 = 120;
    timeoutCache = { key: key2, s: s2 };
  }
  const s = timeoutCache.s;
  return Math.round(s * 1e3 * (long ? LONG_FACTOR : 1));
}
function writeBeat(covered = false) {
  const now = Date.now();
  if (!covered && lastBeat) maxBeatGap = Math.max(maxBeatGap, now - lastBeat);
  lastBeat = now;
  try {
    fs16.mkdirSync(STATE, { recursive: true });
    fs16.writeFileSync(BEAT, String(Math.floor(lastBeat / 1e3)));
  } catch {
  }
}
function cmdKind(cmd, args2) {
  if (cmd !== "git" && cmd !== "gh") return cmd;
  const a = args2[0] === "-C" ? args2.slice(2) : args2;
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
function run(cmd, args2, opts2 = {}) {
  const exec = () => new Promise((resolve, reject) => {
    const timeout = opts2.timeoutMs ?? commandTimeoutMs(opts2.long);
    const maxBuffer = opts2.maxBuffer ?? 1024 * 1024;
    const env = commandEnv(cmd, args2, opts2.env);
    const child = spawn(cmd, args2, {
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
      if (failure) finish2(status, signal);
    });
    child.on("close", (status, signal) => finish2(status, signal));
    const finish2 = (status, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const stdout = Buffer.concat(out).toString("utf8");
      const stderr = Buffer.concat(err).toString("utf8");
      if (!failure && status === 0) return resolve(stdout);
      const e = failure ?? new Error(`Command failed: ${cmd} ${args2.join(" ")}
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
  return timed(opts2.kind ?? cmdKind(cmd, args2), exec);
}
var LONG_FACTOR, timeoutCache, beatEnabled, lastBeat, maxBeatGap, beatIfDue, cmdTask, passId, cmdTaskStore;
var init_lib_run = __esm({
  "packages/sf/src/lib-run.ts"() {
    "use strict";
    init_src();
    init_lib_config();
    init_git_auth();
    LONG_FACTOR = 3;
    timeoutCache = null;
    beatEnabled = false;
    lastBeat = 0;
    maxBeatGap = 0;
    beatIfDue = () => {
      if (beatEnabled && Date.now() - lastBeat >= HEARTBEAT_INTERVAL_S * 1e3) writeBeat();
    };
    cmdTask = null;
    passId = null;
    cmdTaskStore = new AsyncLocalStorage();
  }
});

// packages/sf/src/lib-journal.ts
import fs17 from "node:fs";
import path14 from "node:path";
function consolidateTaskJournal(name, say, byName) {
  if (!fs17.existsSync(journalFile(name))) return;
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
  const statusBefore = /^status:\s*(.*)$/m.exec(fs17.readFileSync(t.file, "utf8"))?.[1];
  try {
    const res = consolidateJournal({
      taskFile: t.file,
      journal: journalFile(name),
      offsetFile: path14.join(JOURNAL, `${name}.offset`),
      runs,
      hasRepo: !!t.fm.repo
    });
    refreshSnapshot(t.file);
    const statusAfter = /^status:\s*(.*)$/m.exec(fs17.readFileSync(t.file, "utf8"))?.[1];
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
  fs17.mkdirSync(SNAPSHOTS, { recursive: true });
  return writeSnapshot(t.file, fs17.readFileSync(t.file, "utf8"));
}
var removeRecord, journalFile;
var init_lib_journal = __esm({
  "packages/sf/src/lib-journal.ts"() {
    "use strict";
    init_journal();
    init_lib_config();
    init_lib_procs();
    init_lib_tasks();
    removeRecord = (kind, name) => {
      if (AGENT_ROLES[kind]) consolidateTaskJournal(name, () => {
      });
      fs17.rmSync(recordFile(kind, name), { force: true });
      if (AGENT_ROLES[kind] && !Object.keys(AGENT_ROLES).some((k3) => readRecord(k3, name))) {
        fs17.rmSync(path14.join(SNAPSHOTS, `${name}.md`), { force: true });
        unlockTask(name);
      }
    };
    journalFile = (task) => path14.join(JOURNAL, `${task}.jsonl`);
  }
});

// packages/sf/src/cli-sync.ts
import { execFileSync as execFileSync2 } from "node:child_process";
function runSync(cmd, args2, opts2 = {}) {
  const env = commandEnv(cmd, args2, opts2.env);
  return execFileSync2(cmd, args2, {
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
function gitSync(repo, ...args2) {
  return runSync("git", ["-C", repo, ...args2], { long: args2[0] === "push" }).trim();
}
function baseBranchSync(repo, cfg) {
  if (cfg.git.base_branch) return cfg.git.base_branch;
  try {
    return gitSync(repo, "symbolic-ref", "--short", "refs/remotes/origin/HEAD").replace(/^origin\//, "");
  } catch {
  }
  for (const b of ["main", "master"]) if (gitOkSync(repo, "rev-parse", "--verify", `refs/heads/${b}`)) return b;
  return gitSync(repo, "rev-parse", "--abbrev-ref", "HEAD");
}
var gitOkSync;
var init_cli_sync = __esm({
  "packages/sf/src/cli-sync.ts"() {
    "use strict";
    init_lib();
    init_git_auth();
    gitOkSync = (repo, ...args2) => {
      try {
        gitSync(repo, ...args2);
        return true;
      } catch {
        return false;
      }
    };
  }
});

// packages/sf/src/forge/forgejo-api.ts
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
var PAGE, MAX_PAGES, ForgejoError;
var init_forgejo_api = __esm({
  "packages/sf/src/forge/forgejo-api.ts"() {
    "use strict";
    init_src();
    init_lib_config();
    init_lib_run();
    init_forgejo_token();
    PAGE = 50;
    MAX_PAGES = 100;
    ForgejoError = class extends Error {
      status;
      constructor(message, status) {
        super(message);
        this.name = "ForgejoError";
        this.status = status;
      }
    };
  }
});

// packages/sf/src/forge/forgejo-ci.ts
async function commitChecks(api, repo, sha) {
  const path34 = repoRoute(repo);
  const latest = /* @__PURE__ */ new Map();
  for (const s of await api.list(`${path34}/commits/${encodeURIComponent(sha)}/statuses`)) {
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
function jobLogExcerpt(log, step, maxLines = 40, maxChars = 4e3) {
  let lines = log.split(/[\r\n]+/).map((l) => l.replace(ANSI, "").replace(STAMP2, "")).filter((l) => l.trim());
  const cleanup = step.startsWith("Post ") ? -1 : lines.findIndex((l) => l.trim().startsWith("Post job cleanup"));
  if (cleanup > 0) lines = lines.slice(0, cleanup);
  return lines.slice(-maxLines).join("\n").slice(-maxChars);
}
var STATES2, ACTIONS, repoRoute, ANSI, STAMP2;
var init_forgejo_ci = __esm({
  "packages/sf/src/forge/forgejo-ci.ts"() {
    "use strict";
    STATES2 = { success: "SUCCESS", failure: "FAILURE", error: "FAILURE" };
    ACTIONS = /^(.+?) \/ (.+?)(?: \([a-z_]+\))?$/;
    repoRoute = (repo) => `/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.name)}`;
    ANSI = /\u001b\[[0-9;]*[A-Za-z]/g;
    STAMP2 = /^\d{4}-\d\d-\d\dT[\d:.]+Z /;
  }
});

// packages/sf/src/forge/forgejo-reviews.ts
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
var STATES3, WRITERS, iso;
var init_forgejo_reviews = __esm({
  "packages/sf/src/forge/forgejo-reviews.ts"() {
    "use strict";
    STATES3 = { REQUEST_CHANGES: "CHANGES_REQUESTED", COMMENT: "COMMENTED" };
    WRITERS = ["write", "admin", "owner"];
    iso = (when) => {
      const t = Date.parse(String(when ?? ""));
      return Number.isFinite(t) ? new Date(t).toISOString() : "";
    };
  }
});

// packages/sf/src/forge/forgejo-pulls.ts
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
    const git2 = (...args2) => run("git", ["-C", repo.dir, ...args2], { stderr: "ignore" });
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
var MERGE_RETRY_MS, pause, SHA, BRANCH, WIP, draftTitle, readyTitle;
var init_forgejo_pulls = __esm({
  "packages/sf/src/forge/forgejo-pulls.ts"() {
    "use strict";
    init_lib_run();
    init_forgejo_api();
    init_forgejo_ci();
    init_forgejo_reviews();
    MERGE_RETRY_MS = [1e3, 3e3];
    pause = (ms2) => new Promise((resolve) => setTimeout(resolve, ms2));
    SHA = /^[0-9a-f]{40,64}$/;
    BRANCH = /^[\p{L}\p{N}_][\p{L}\p{N}_./@+#=,%-]*$/u;
    WIP = /^\s*(\[WIP\]|WIP:)/i;
    draftTitle = (title, draft) => draft && !WIP.test(title) ? `WIP: ${title}` : title;
    readyTitle = (title) => title.replace(/^(\s*(\[WIP\]|WIP:))+\s*/i, "");
  }
});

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
var init_forgejo = __esm({
  "packages/sf/src/forge/forgejo.ts"() {
    "use strict";
    init_forgejo_api();
    init_forgejo_ci();
    init_forgejo_pulls();
  }
});

// packages/sf/src/forge/github.ts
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
function githubForge(repo) {
  const gh = async (args2, opts2 = {}) => (await run("gh", args2, { cwd: repo, ...opts2 })).trim();
  const apiList = async (path34) => pages(await gh(["api", path34, "--paginate", "--slurp"]));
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
      const path34 = `repos/{owner}/{repo}/collaborators/${encodeURIComponent(login)}/permission`;
      return ["write", "maintain", "admin"].includes(await gh(["api", path34, "--jq", ".permission"]));
    },
    threads: {
      reply: async (pr, commentId, body) => {
        const path34 = `repos/{owner}/{repo}/pulls/${prNumber(pr)}/comments/${commentId}/replies`;
        await gh(["api", "-X", "POST", path34, "-f", `body=${body}`]);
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
      const path34 = `repos/{owner}/{repo}/code-scanning/alerts?ref=refs/pull/${n}/head&state=open&per_page=30`;
      return parseAlerts(await gh(["api", path34], { maxBuffer: BIG }));
    }
  };
}
var VIEW_FIELDS, BIG, prNumber, pages;
var init_github = __esm({
  "packages/sf/src/forge/github.ts"() {
    "use strict";
    init_lib_run();
    VIEW_FIELDS = "mergeable,mergeStateStatus,statusCheckRollup,reviews,comments,headRefOid,isDraft,labels,state";
    BIG = 64 * 1024 * 1024;
    prNumber = (pr) => pr.replace(/^.*\//, "");
    pages = (out) => {
      const v = JSON.parse(out);
      return Array.isArray(v) ? v.flat() : [];
    };
  }
});

// packages/sf/src/forge/index.ts
import fs18 from "node:fs";
import path15 from "node:path";
function originOf(repo) {
  let key2 = "";
  try {
    const st = fs18.statSync(path15.join(repo, ".git", "config"));
    key2 = `${st.mtimeMs}:${st.size}`;
  } catch {
  }
  const hit = origins.get(repo);
  if (key2 && hit?.key === key2) return hit.url;
  let url = "";
  try {
    url = runSync("git", ["remote", "get-url", "origin"], { cwd: repo, stderr: "ignore" }).trim();
  } catch {
  }
  origins.set(repo, { key: key2, url });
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
var origins, real, choose, forgeFor, forgeName;
var init_forge2 = __esm({
  "packages/sf/src/forge/index.ts"() {
    "use strict";
    init_src();
    init_cli_sync();
    init_lib_config();
    init_forgejo();
    init_github();
    origins = /* @__PURE__ */ new Map();
    real = (repo) => {
      const forgejo = repo ? forgejoRepoOf(repo) : null;
      return forgejo ? forgejoForge(forgejo) : githubForge(repo);
    };
    choose = real;
    forgeFor = (repo) => choose(repo);
    forgeName = (repo) => forgeFor(repo).tool === "gh" ? "GitHub" : "Forgejo";
  }
});

// packages/sf/src/lib-git.ts
function git(repo, ...args2) {
  return run("git", ["-C", repo, ...args2], {
    long: args2[0] === "push"
  }).then((o) => o.trim());
}
async function pushBranch(repo, branch, opts2 = {}) {
  try {
    return await git(repo, "push", "origin", branch);
  } catch (e) {
    const msg2 = `${e?.stderr ?? ""}${e instanceof Error ? e.message : ""}`;
    if (opts2.lease === false || !branch.startsWith("task/") || !/non-fast-forward|fetch first|\[rejected\]/.test(msg2))
      throw e;
    const remote = (await git(repo, "ls-remote", "origin", `refs/heads/${branch}`)).split(/\s/)[0];
    if (!remote) throw e;
    return await git(repo, "push", `--force-with-lease=refs/heads/${branch}:${remote}`, "origin", branch);
  }
}
async function setApprovedLabel(repo, pr, label, on = true) {
  if (!label || !pr) return "";
  const forge = forgeFor(repo);
  try {
    if (on)
      await forge.addLabel(String(pr), {
        name: label,
        color: "0E8A16",
        description: "Approved by the factory reviewer"
      });
    else await forge.removeLabel(String(pr), label);
    return "";
  } catch (e) {
    return String(errStderr(e) || errMessage(e)).split("\n")[0];
  }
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
var gitOk;
var init_lib_git = __esm({
  "packages/sf/src/lib-git.ts"() {
    "use strict";
    init_src();
    init_lib_config();
    init_lib_run();
    init_lib_tasks();
    init_lib_journal();
    init_forge2();
    gitOk = async (repo, ...args2) => {
      try {
        await git(repo, ...args2);
        return true;
      } catch {
        return false;
      }
    };
  }
});

// packages/sf/src/lib-waiting.ts
var init_lib_waiting = __esm({
  "packages/sf/src/lib-waiting.ts"() {
    "use strict";
  }
});

// packages/sf/src/lib.ts
var init_lib = __esm({
  "packages/sf/src/lib.ts"() {
    "use strict";
    init_journal();
    init_lib_config();
    init_lib_procs();
    init_lib_tasks();
    init_lib_run();
    init_lib_journal();
    init_lib_git();
    init_lib_waiting();
  }
});

// packages/sf/src/overlap.ts
import fs19 from "node:fs";
import path16 from "node:path";
function entriesOverlap2(a, b) {
  if (!isGlob2(a) && !isGlob2(b)) {
    const x2 = a.replace(/\/$/, "");
    const y2 = b.replace(/\/$/, "");
    return x2 === y2 || x2.startsWith(`${y2}/`) || y2.startsWith(`${x2}/`);
  }
  const x = stem2(a);
  const y = stem2(b);
  return x.startsWith(y) || y.startsWith(x);
}
function driveSync(g) {
  let step = g.next();
  while (!step.done) {
    const op = step.value;
    try {
      const v = op.k === "base" ? baseBranchSync(op.repo, op.cfg) : op.k === "ok" ? gitOkSync(op.repo, ...op.args) : gitSync(op.repo, ...op.args);
      step = g.next(v);
    } catch (e) {
      step = g.throw(e);
    }
  }
  return step.value;
}
function* changedFiles(t, cfg, added) {
  const { branch } = t.fm;
  const repo = repoOf(t);
  const worktree = worktreeOf(t, cfg);
  const out = /* @__PURE__ */ new Set();
  if (!repo || !branch || !fs19.existsSync(repo) || !(yield* ask(okOp(repo, "rev-parse", "--verify", `refs/heads/${branch}`))))
    return out;
  try {
    const mb = yield* ask(gitOp(repo, "merge-base", yield* ask(baseOp(repo, cfg)), branch));
    for (const f of (yield* ask(gitOp(repo, "diff", "--name-only", mb, branch))).split("\n")) if (f) out.add(f);
    if (added) {
      for (const f of (yield* ask(gitOp(repo, "diff", "--name-only", "--diff-filter=A", mb, branch))).split(
        "\n"
      ))
        if (f) added.add(f);
    }
    if (worktree && fs19.existsSync(worktree)) {
      for (const l of (yield* ask(gitOp(worktree, "status", "--porcelain"))).split("\n"))
        if (l.length > 3) {
          const f = l.slice(3).replace(/^.* -> /, "");
          out.add(f);
          if (added && (l.startsWith("??") || l[0] === "A")) added.add(f);
        }
    }
  } catch {
  }
  return out;
}
function globRe(g) {
  let re = "";
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === "*") {
      if (g[i + 1] === "*") {
        i++;
        if (g[i + 1] === "/") {
          i++;
          re += "(?:.*/)?";
        } else re += ".*";
      } else re += "[^/]*";
    } else if (c === "?") re += "[^/]";
    else re += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`);
}
function* markedGenerated(t, paths) {
  const out = /* @__PURE__ */ new Set();
  const repo = repoOf(t);
  const wt = repo ? worktreeOf(t) : void 0;
  const dir = wt && fs19.existsSync(wt) ? wt : repo;
  if (!paths.length || !dir || !fs19.existsSync(dir)) return out;
  try {
    const parts = (yield* ask(gitOp(dir, "check-attr", "-z", "linguist-generated", "--", ...paths))).split(
      "\0"
    );
    for (let i = 0; i + 2 < parts.length; i += 3)
      if (!["unspecified", "unset", "false"].includes(parts[i + 2])) out.add(parts[i]);
  } catch {
  }
  return out;
}
function dropSoft(cfg, entries) {
  const res = (cfg.scheduler.soft_paths ?? []).map(globRe);
  return entries.filter((e) => !res.some((r) => r.test(e) || r.test(e.endsWith("/") ? e : `${e}/`)));
}
function* dropGeneratedIo(t, cfg, entries) {
  const res = (cfg.scheduler.ignore ?? []).map(globRe);
  const byConfig = (e) => res.some((r) => r.test(e) || r.test(e.endsWith("/") ? e : `${e}/`));
  const rest = entries.filter((e) => !byConfig(e));
  const probe = (e) => e.endsWith("/") ? `${e}x` : e;
  const marked = yield* markedGenerated(t, rest.filter((e) => !isGlob2(e)).map(probe));
  return rest.filter((e) => isGlob2(e) || !marked.has(probe(e)));
}
function* footprintIo(t, cfg, added) {
  const all = [.../* @__PURE__ */ new Set([...asList(t.fm.touches), ...yield* changedFiles(t, cfg, added)])];
  return dropSoft(cfg, yield* dropGeneratedIo(t, cfg, all));
}
function* inflightIo(tasks, cfg) {
  const out = [];
  for (const t of tasks) {
    if (!((t.fm.status === "doing" || t.fm.status === "review") && t.fm.repo && !t.fm.audit && overlapMode(t, cfg) !== "off"))
      continue;
    const added = /* @__PURE__ */ new Set();
    const files = yield* footprintIo(t, cfg, added);
    out.push({
      name: t.name,
      repo: repoOf(t),
      files,
      status: String(t.fm.status),
      ...added.size ? { added: [...added] } : {}
    });
  }
  return out;
}
function overlapWith(mine, o) {
  const added = new Set(o.added ?? []);
  for (const a of mine)
    for (const b of o.files) {
      if (a.endsWith("/") && added.has(b)) continue;
      if (entriesOverlap2(a, b)) return a === b ? a : `${a} ~ ${b}`;
    }
  return null;
}
function* blockedByIo(t, inflight, cfg, alongside) {
  if (overlapMode(t, cfg) === "off" || !t.fm.repo || !gated(t)) return null;
  const mine = yield* footprintIo(t, cfg);
  if (!mine.length) return null;
  for (const o of inflight) {
    if (o.repo !== repoOf(t) || o.name === t.name) continue;
    const on = overlapWith(mine, o);
    if (!on) continue;
    if (o.status === "review" && isCritical(t)) {
      alongside?.push({ by: o.name, on });
      continue;
    }
    return { by: o.name, on };
  }
  return null;
}
function readFootprints() {
  try {
    const j = JSON.parse(fs19.readFileSync(FOOTPRINTS_FILE, "utf8"));
    return Array.isArray(j.inflight) ? j.inflight : [];
  } catch {
    return [];
  }
}
var overlapMode, asList, stem2, isGlob2, gitOp, okOp, baseOp, ask, gated, inflightFootprintsSync, isCritical, blockedBySync, FOOTPRINTS_FILE;
var init_overlap = __esm({
  "packages/sf/src/overlap.ts"() {
    "use strict";
    init_lib();
    init_cli_sync();
    init_lib();
    init_src();
    overlapMode = (t, cfg) => String(t.fm.overlap ?? t.project?.fm.overlap ?? cfg.scheduler.overlap) === "off" ? "off" : "serialize";
    asList = (v) => (Array.isArray(v) ? v : v ? [v] : []).map((s) => String(s).trim().replace(/^\.\//, "")).filter(Boolean);
    stem2 = (p) => p.split("*")[0] ?? "";
    isGlob2 = (p) => p.includes("*");
    gitOp = (repo, ...args2) => ({
      k: "git",
      repo,
      args: args2
    });
    okOp = (repo, ...args2) => ({ k: "ok", repo, args: args2 });
    baseOp = (repo, cfg) => ({ k: "base", repo, cfg });
    ask = function* (op) {
      return yield op;
    };
    gated = (t) => !t.fm.branch;
    inflightFootprintsSync = (tasks, cfg) => driveSync(inflightIo(tasks, cfg));
    isCritical = (t) => priorityOf(t) === PRIORITIES.indexOf("critical");
    blockedBySync = (t, inflight, cfg) => driveSync(blockedByIo(t, inflight, cfg));
    FOOTPRINTS_FILE = path16.join(STATE, "footprints.json");
  }
});

// packages/sf/src/human.ts
import path17 from "node:path";
function doneHumanTask(ref) {
  const t = taskStore.find(String(ref));
  if (!t) throw new Error(`no task "${ref}"`);
  if (!isHuman(t)) throw new Error(`${t.name} is not a human task (assignee: human); only those are closed by hand`);
  if (["done", "cancelled"].includes(String(t.fm.status))) throw new Error(`${t.name} is already ${t.fm.status}`);
  event("done", t.name, { why: "done by the human", via: "done_by_hand" });
  taskStore.setFields(t.file, { status: "done", done_via: "done_by_hand", updated: ts() });
  taskStore.appendLog(t.file, "done by the human");
  return `${t.name} done`;
}
var isHuman, CHECKS, CHECK_RESULTS, NOT_ALLOWED, META;
var init_human = __esm({
  "packages/sf/src/human.ts"() {
    "use strict";
    init_lib();
    isHuman = (t) => String(t.fm.assignee ?? "agent").trim().toLowerCase() === "human";
    CHECKS = path17.join(STATE, "human-checks.json");
    CHECK_RESULTS = path17.join(STATE, "human-check-results.json");
    NOT_ALLOWED = "check not allowed: close it with /sf:task:done";
    META = new Set(";&|<>(){}$`*?~\\!#");
  }
});

// packages/sf/src/phase.ts
import fs20 from "node:fs";
import path18 from "node:path";
function readPrStates() {
  try {
    return JSON.parse(fs20.readFileSync(path18.join(STATE, "pr-state.json"), "utf8"));
  } catch {
    return {};
  }
}
function phaseOf(t, o) {
  const unmetDeps = depRefs(t).filter((d) => resolveDep(o.tasks, d)?.fm.status !== "done");
  const inflight = o.inflight ?? inflightFootprintsSync(o.tasks, o.cfg);
  const ctx2 = {
    unmetDeps: unmetDeps.map((d) => String(d)),
    human: isHuman(t),
    heldBy: t.fm.status === "todo" && !unmetDeps.length ? o.holds ? o.holds.get(t.name) ?? null : blockedBySync(t, inflight, o.cfg)?.by ?? null : null,
    agents: {
      builder: live("builders", t.name),
      reviewer: live("reviewers", t.name),
      resolver: live("resolvers", t.name)
    },
    pr: (o.prStates ?? readPrStates())[t.name] ?? null,
    now: o.now
  };
  return taskPhase(t, ctx2);
}
function phaseLabel(p) {
  switch (p.phase) {
    case "waiting_deps":
      return `waits ${(p.deps ?? []).join(",")}`;
    case "held":
      return `held \xB7 overlaps ${p.by}`;
    case "eligible":
      return "ready";
    case "building":
      return "building";
    case "awaiting_ci":
      return "awaiting CI";
    case "awaiting_review":
      return "awaiting review";
    case "reviewing":
      return "reviewing";
    case "approved_waiting_merge":
      return "approved";
    case "resolving":
      return p.resolverRunning ? "conflicts \xB7 resolver running" : "conflicts with the base";
    case "rework_queued":
      return `${p.reason === "human" ? "feedback \xB7 " : p.reason === "ci" ? "CI \xB7 " : ""}rework queued`;
    case "human_step":
      return "your turn";
    case "blocked":
      return p.blocked_reason ? `blocked [${p.blocked_reason}]` : "blocked";
    case "done":
      return "done";
    case "cancelled":
      return "cancelled";
  }
}
var live;
var init_phase2 = __esm({
  "packages/sf/src/phase.ts"() {
    "use strict";
    init_src();
    init_lib();
    init_human();
    init_overlap();
    live = (kind, name) => {
      const r = readRecord(kind, name);
      return !!r && isAlive(r);
    };
  }
});

// packages/sf/src/graph.ts
import fs21 from "node:fs";
import path19 from "node:path";
function currentGraph(cfg) {
  const tasks = taskStore.list();
  const prStates = readPrStates();
  const inflight = inflightFootprintsSync(tasks, cfg);
  return buildGraph({ control: CONTROL }, { phaseOf: (t) => phaseOf(t, { tasks, cfg, prStates, inflight }) });
}
function readGraphFile() {
  try {
    return fs21.readFileSync(GRAPH_FILE, "utf8");
  } catch {
    return null;
  }
}
var GRAPH_FILE;
var init_graph2 = __esm({
  "packages/sf/src/graph.ts"() {
    "use strict";
    init_src();
    init_src();
    init_lib();
    init_overlap();
    init_phase2();
    GRAPH_FILE = path19.join(STATE, "graph.json");
  }
});

// packages/sf/src/history.ts
import fs22 from "node:fs";
function describe(e) {
  const why = [e.reason, e.error, e.why].find((x) => typeof x === "string" && x !== "");
  const files = Array.isArray(e.files) ? ` (${e.files.length} file${e.files.length === 1 ? "" : "s"})` : "";
  switch (e.type) {
    case "status":
      return `status ${e.from ?? "-"} -> ${e.to ?? "-"}`;
    case "done":
      return `done${e.via ? ` via ${e.via}` : ""}${e.why ? `: ${e.why}` : ""}`;
    case "sent_back":
      return `sent back (${e.reason}, round ${e.round})`;
    case "conflict":
      return `conflict with the base, round ${e.round}${files}`;
    case "synced":
      return "base merged into the task branch";
    case "auditor_started":
      return `auditor started${e.lens ? ` (${e.lens})` : ""}`;
    case "auditor_timeout":
      return `auditor stopped after ${e.minutes} min`;
    case "auditor_retry":
      return `auditor retried after a ${e.kind} failure (retry ${e.retry})`;
    case "review_started":
      return `review started (round ${e.round})`;
    case "builder_started":
      return `builder started (round ${e.round}${e.reason ? `, ${e.reason}` : ""})`;
    case "resolver_started":
      return `resolver started (round ${e.round})${files}`;
    case "eligible":
      return "eligible to start";
    case "builder_finished":
    case "worker_finished":
    case "reviewer_finished":
    case "scout_finished":
    case "resolver_finished":
    case "auditor_finished":
    case "planner_finished": {
      const role = e.type.replace(/_finished$/, "").replace("worker", "builder");
      const u = e.usage ?? null;
      const secs2 = typeof e.wall_ms === "number" ? `${Math.round(e.wall_ms / 1e3)}s` : "?";
      if (!u) return `${role} run ended after ${secs2}`;
      const models = u.models?.length ? u.models.join(",") : "unknown model";
      const extra = [
        u.is_error ? `ERROR${u.subtype ? ` (${u.subtype})` : ""}` : "",
        u.permission_denials?.length ? `${u.permission_denials.length} permission denial(s)` : "",
        typeof u.cost_usd === "number" ? `$${u.cost_usd.toFixed(2)}` : "",
        u.result ? `result: ${u.result.replace(/\s+/g, " ").slice(0, 120)}` : ""
      ].filter(Boolean);
      return `${role} run ended after ${secs2}: ${models}, ${k(u.in ?? 0)} in / ${k(u.out ?? 0)} out tokens${extra.length ? `; ${extra.join("; ")}` : ""}`;
    }
    case "cmd":
      return `${e.kind ?? "command"} failed after ${Math.round(Number(e.ms ?? 0) / 1e3)} s${why ? `: ${why}` : ""}`;
    default:
      return e.type.replace(/_/g, " ");
  }
}
function eventsOf(name, file = EVENTS) {
  let lines = [];
  try {
    lines = fs22.readFileSync(file, "utf8").split("\n").filter(Boolean);
  } catch {
    return [];
  }
  const out = [];
  for (const l of lines) {
    try {
      const e = JSON.parse(l);
      if (e && e.task === name && typeof e.t === "number") out.push(e);
    } catch {
    }
  }
  return out;
}
function logOf(text) {
  const idx = text.indexOf("\n## Log");
  if (idx === -1) return [];
  const next = text.indexOf("\n## ", idx + 1);
  const out = [];
  for (const l of text.slice(idx, next === -1 ? text.length : next).split("\n")) {
    const m = l.match(/^- (\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}) (.*)$/);
    if (m) {
      const [, y, mo, d, h, mi, text2] = m.map((x, i) => i && i < 6 ? Number(x) : x);
      out.push({ at: new Date(y, mo - 1, d, h, mi).getTime(), source: "log", text: text2 });
    }
  }
  return out;
}
function historyOf(name, taskText, eventsFile = EVENTS) {
  const items = [
    ...eventsOf(name, eventsFile).filter(inTimeline).map((e) => ({
      at: e.t,
      source: "event",
      text: describe(e),
      ...MINOR_EVENTS.has(e.type) ? { minor: true } : {}
    })),
    ...logOf(taskText)
  ];
  const key2 = (i) => i.source === "log" ? i.at : Math.floor(i.at / 6e4) * 6e4;
  return items.map((it, n) => ({ it, n })).sort(
    (a, b) => key2(a.it) - key2(b.it) || (a.it.source === b.it.source ? a.n - b.n : a.it.source === "event" ? -1 : 1)
  ).map((x) => x.it);
}
var k, inTimeline, MINOR_EVENTS;
var init_history2 = __esm({
  "packages/sf/src/history.ts"() {
    "use strict";
    init_lib();
    k = (n) => n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(n);
    inTimeline = (e) => e.type === "cmd" ? e.ok === false : e.type !== "pass";
    MINOR_EVENTS = /* @__PURE__ */ new Set([
      "eligible",
      "journal_applied",
      "journal_dropped",
      "task_edit_reverted",
      "cmd",
      "pass",
      "scout_started",
      "scout_finished",
      "planner_started",
      "planner_finished"
    ]);
  }
});

// packages/sf/src/view-format.ts
import fs23 from "node:fs";
import path20 from "node:path";
function readUsage(now = Date.now()) {
  try {
    const u = JSON.parse(fs23.readFileSync(USAGE, "utf8"));
    if (typeof u.at !== "number" || now - u.at > USAGE_FRESH_MS || !Array.isArray(u.limits)) return [];
    return u.limits.filter((l) => l && typeof l.percentUsed === "number");
  } catch {
    return [];
  }
}
function saveUsage(raw) {
  try {
    const limits = JSON.parse(raw ?? "[]");
    if (!Array.isArray(limits) || limits.length === 0) fs23.rmSync(USAGE, { force: true });
    else fs23.writeFileSync(USAGE, JSON.stringify({ at: Date.now(), limits }));
    return "ok";
  } catch (e) {
    return clean2(e.message);
  }
}
function recordsOf(file, text) {
  try {
    return logRecords(text ?? fs23.readFileSync(file, "utf8")).map((r) => ({ ...r, text: clean2(r.text) }));
  } catch {
    return [];
  }
}
function timelineOf(name, file) {
  try {
    return historyOf(name, fs23.readFileSync(file, "utf8")).slice(-100).map((i) => ({
      at: i.at,
      source: i.source,
      // the dispatcher's placeholder for the worktree becomes the real folder name
      text: clean2(i.text).replaceAll("<worktree>", name).slice(0, 300),
      ...i.minor ? { minor: true } : {}
    }));
  } catch {
    return [];
  }
}
var USAGE, USAGE_FRESH_MS, LOG, clean2, short, KIND, agentsLine, age, kf, fit, readText, readTail;
var init_view_format = __esm({
  "packages/sf/src/view-format.ts"() {
    "use strict";
    init_src();
    init_lib();
    init_history2();
    USAGE = path20.join(STATE, "usage.json");
    USAGE_FRESH_MS = 2 * 3600 * 1e3;
    LOG = path20.join(STATE, "dispatcher.log");
    clean2 = (s) => String(s ?? "").replace(/[\x00-\x1f\x7f]/g, "");
    short = (n) => (/^\d+/.exec(n) || [n])[0];
    KIND = {
      builders: "builder",
      reviewers: "reviewer",
      scouts: "scout",
      resolvers: "resolver",
      planners: "planner",
      auditors: "auditor"
    };
    agentsLine = (v) => {
      const a = v.agents ?? { total: 0 };
      const parts = Object.entries(KIND).filter(([k3]) => (a[k3] ?? 0) > 0).map(([k3, w]) => `${a[k3]} ${w}${(a[k3] ?? 0) > 1 ? "s" : ""}`);
      return [`agents ${a.total}/${v.maxAgents}`, ...parts].join(" \xB7 ");
    };
    age = (s) => s < 60 ? `${Math.floor(s)}s` : s < 3600 ? `${Math.floor(s / 60)}m` : `${Math.floor(s / 3600)}h${String(Math.floor(s % 3600 / 60)).padStart(2, "0")}m`;
    kf = (n) => n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : `${n}`;
    fit = (t, w) => t.length > w ? `${t.slice(0, Math.max(1, w - 1))}\u2026` : t;
    readText = (f) => {
      try {
        return fs23.readFileSync(f, "utf8");
      } catch {
        return "";
      }
    };
    readTail = (f, bytes = 64 * 1024) => {
      let fd;
      try {
        fd = fs23.openSync(f, "r");
        const size = fs23.fstatSync(fd).size;
        const start = Math.max(0, size - bytes);
        const buf = Buffer.alloc(size - start);
        fs23.readSync(fd, buf, 0, buf.length, start);
        const text = buf.toString("utf8");
        return start > 0 ? text.slice(text.indexOf("\n") + 1) : text;
      } catch {
        return "";
      } finally {
        if (fd !== void 0) fs23.closeSync(fd);
      }
    };
  }
});

// packages/sf/src/mem.ts
import fs24 from "node:fs";
import os4 from "node:os";
function boxMemMb(root = "/sys/fs/cgroup", meminfo = "/proc/meminfo") {
  const mb = (n) => Math.round(n / 1048576);
  const lim = num(`${root}/memory.max`) ?? num(`${root}/memory/memory.limit_in_bytes`);
  let cur = num(`${root}/memory.current`);
  if (cur !== null) cur -= stat(`${root}/memory.stat`, "inactive_file") ?? 0;
  else {
    cur = num(`${root}/memory/memory.usage_in_bytes`);
    if (cur !== null) cur -= stat(`${root}/memory/memory.stat`, "total_inactive_file") ?? 0;
  }
  try {
    const mi = fs24.readFileSync(meminfo, "utf8");
    const total = mi.match(/^MemTotal:\s+(\d+)\s+kB/m);
    const avail = mi.match(/^MemAvailable:\s+(\d+)\s+kB/m);
    const hostTotal = total ? Number(total[1]) * 1024 : null;
    if (lim !== null && cur !== null && (hostTotal === null || lim < hostTotal))
      return { used: mb(Math.max(0, cur)), total: mb(lim) };
    if (hostTotal !== null && avail)
      return {
        used: mb(hostTotal - Number(avail[1]) * 1024),
        total: mb(hostTotal)
      };
  } catch {
  }
  return null;
}
function boxCpus(cpus = os4.cpus().length, file = "/sys/fs/cgroup/cpu.max") {
  try {
    const [q, p] = fs24.readFileSync(file, "utf8").trim().split(/\s+/);
    if (q && q !== "max" && Number(p) > 0) return Math.max(1, Math.round(Number(q) / Number(p) * 10) / 10);
  } catch {
  }
  return cpus;
}
function diskFreeMb(dir, statfs = fs24.statfsSync) {
  try {
    const s = statfs(dir);
    const mb = Math.floor(Number(s.bavail) * Number(s.bsize) / 1048576);
    return Number.isFinite(mb) && mb >= 0 ? mb : null;
  } catch {
    return null;
  }
}
function parseDfMb(out) {
  const col2 = out.trim().split("\n").slice(1).join(" ").trim().split(/\s+/)[3] ?? "";
  return /^\d+$/.test(col2) ? Math.floor(Number(col2) / 1024) : null;
}
async function diskFreeMbDf(dir, runner = run, statfs) {
  try {
    const mb = parseDfMb(await runner("df", ["-Pk", dir]));
    if (mb !== null) return mb;
  } catch {
  }
  return diskFreeMb(dir, statfs);
}
function cachedDiskFreeMb(dir) {
  const c = dfCache.get(dir);
  if (!c || Date.now() - c.at >= DF_TTL_MS) void refreshDiskFree(dir);
  return dfCache.get(dir)?.mb ?? diskFreeMb(dir);
}
async function refreshDiskFree(dir = CONTROL, runner) {
  const c = dfCache.get(dir) ?? { mb: null, at: 0, busy: false };
  dfCache.set(dir, c);
  if (c.busy) return;
  c.busy = true;
  try {
    c.mb = await diskFreeMbDf(dir, runner);
    c.at = Date.now();
  } catch {
  } finally {
    c.busy = false;
  }
}
function readBox(minFreeMb, dir = CONTROL) {
  const m = boxMemMb();
  if (!m) return null;
  return {
    memUsedMb: m.used,
    memTotalMb: m.total,
    // os.loadavg() is the host's load: no per-container load exists, so with a cpu.max quota the ratio is approximate.
    load: Math.round((os4.loadavg()[0] ?? 0) * 10) / 10,
    cpus: boxCpus(),
    minFreeMb,
    diskFreeMb: cachedDiskFreeMb(dir)
  };
}
var num, stat, dfCache, DF_TTL_MS;
var init_mem = __esm({
  "packages/sf/src/mem.ts"() {
    "use strict";
    init_lib_config();
    init_lib_run();
    num = (f) => {
      try {
        const s = fs24.readFileSync(f, "utf8").trim();
        return /^\d+$/.test(s) ? Number(s) : null;
      } catch {
        return null;
      }
    };
    stat = (f, key2) => {
      try {
        const m = fs24.readFileSync(f, "utf8").match(new RegExp(`^${key2}\\s+(\\d+)`, "m"));
        return m ? Number(m[1]) : null;
      } catch {
        return null;
      }
    };
    dfCache = /* @__PURE__ */ new Map();
    DF_TTL_MS = 3e4;
  }
});

// packages/sf/src/ideas.ts
import fs25 from "node:fs";
import path21 from "node:path";
function ideaFiles(root) {
  const dir = ideasDir(root);
  if (!fs25.existsSync(dir)) return [];
  return fs25.readdirSync(dir).filter((f) => FILE_RE.test(f)).sort();
}
function parseList(v) {
  return v.replace(/\s+#.*$/, "").trim().replace(/^\[|\]$/g, "").split(",").map((x) => x.trim().replace(/^["']|["']$/g, "")).filter(Boolean);
}
function parseIdea(file, text) {
  const m = FILE_RE.exec(file);
  const fm = {};
  let body = text;
  const f = FM_RE.exec(text);
  if (f) {
    body = text.slice(f[0].length);
    for (const line2 of f[1].split(/\r?\n/)) {
      const kv = /^([a-z_]+):\s*(.*)$/.exec(line2);
      if (kv) fm[kv[1]] = kv[2];
    }
  }
  const rawStatus = (fm.status ?? "open").replace(/\s+#.*$/, "").trim();
  const status = IDEA_STATUSES.includes(rawStatus) ? rawStatus : "open";
  let title = "";
  const sections2 = {};
  let cur = null;
  for (const line2 of body.split(/\r?\n/)) {
    const t = /^# (.+)$/.exec(line2);
    const s = /^## (.+?)\s*$/.exec(line2);
    if (t && !title && cur === null) title = t[1].trim();
    else if (s) {
      cur = s[1];
      sections2[cur] = "";
    } else if (cur !== null) sections2[cur] += `${line2}
`;
  }
  for (const k3 of Object.keys(sections2)) sections2[k3] = sections2[k3].trim();
  return {
    id: m[1],
    slug: m[2] ?? "",
    file,
    title,
    status,
    promoted_to: fm.promoted_to !== void 0 ? parseList(fm.promoted_to) : [],
    sections: sections2
  };
}
function listIdeas(root) {
  return ideaFiles(root).map((f) => parseIdea(f, fs25.readFileSync(path21.join(ideasDir(root), f), "utf8")));
}
function ideaCounts(root) {
  const all = listIdeas(root);
  return {
    open: all.filter((i) => i.status === "open" || i.status === "discussing").length,
    parked: all.filter((i) => i.status === "parked").length
  };
}
var IDEA_STATUSES, FILE_RE, FM_RE, ideasDir;
var init_ideas = __esm({
  "packages/sf/src/ideas.ts"() {
    "use strict";
    IDEA_STATUSES = ["open", "discussing", "parked", "promoted", "dropped"];
    FILE_RE = /^(I\d{5})(?:-(.+))?\.md$/;
    FM_RE = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;
    ideasDir = (root) => path21.join(root, "ideas");
  }
});

// packages/sf/src/prune.ts
var prune_exports = {};
__export(prune_exports, {
  VIEW_SKIP: () => VIEW_SKIP,
  gc: () => gc,
  linesSince: () => linesSince,
  prune: () => prune,
  pruneIfDue: () => pruneIfDue,
  readEventLines: () => readEventLines,
  sweepTmp: () => sweepTmp
});
import fs26 from "node:fs";
import path22 from "node:path";
import os5 from "node:os";
import zlib from "node:zlib";
function pushLines(buf, out, skip) {
  const needles = skip.map((x) => Buffer.from(x));
  let start = 0;
  while (start < buf.length) {
    let end = buf.indexOf(10, start);
    if (end < 0) end = buf.length;
    if (end > start) {
      const line2 = buf.subarray(start, end);
      if (!needles.some((n) => line2.includes(n))) out.push(line2.toString("utf8"));
    }
    start = end + 1;
  }
}
function readEventLines(skip = []) {
  const lines = [];
  const skipped = [];
  for (const f of archives()) {
    try {
      const buf = zlib.gunzipSync(fs26.readFileSync(path22.join(STATE, f)));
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
    pushLines(fs26.readFileSync(EVENTS), lines, skip);
  } catch {
  }
  return { lines, skipped };
}
function linesSince(lines, sinceMs) {
  return lines.filter((l) => Number(T_OF.exec(l)?.[1] ?? NaN) >= sinceMs);
}
function prune(cfg, { dryRun = false, now = Date.now() } = {}) {
  const out = [];
  const days = Number(cfg.retention.logs_days);
  const maxMb = Number(cfg.retention.events_max_mb);
  const finished = taskStore.list(WITH_GARDENER).filter((t) => t.fm.status === "done" || t.fm.status === "cancelled").map((t) => t.name);
  let files = [];
  try {
    files = fs26.readdirSync(LOGS);
  } catch {
  }
  if (Number.isFinite(days) && days >= 0) {
    for (const f of files) {
      if (!finished.some((n) => f.startsWith(`${n}.`))) continue;
      const p = path22.join(LOGS, f);
      try {
        const st = fs26.statSync(p);
        if (!st.isFile() || now - st.mtimeMs < days * DAY_MS2) continue;
        if (!dryRun) fs26.rmSync(p, { force: true });
        out.push(`${dryRun ? "would remove" : "removed"} log ${f}`);
      } catch {
      }
    }
  }
  const capMb = Number(cfg.retention.logs_max_mb ?? 500);
  if (Number.isFinite(capMb) && capMb > 0) {
    const gone = new Set(out.map((l) => l.split(" log ")[1]));
    const ts2 = files.filter((f) => f.endsWith(".jsonl") && finished.some((n) => f.startsWith(`${n}.`)) && !gone.has(f)).map((f) => {
      try {
        const st = fs26.statSync(path22.join(LOGS, f));
        return { f, size: st.size, mtime: st.mtimeMs };
      } catch {
        return null;
      }
    }).filter((x) => !!x).sort((a, b) => a.mtime - b.mtime);
    let total = ts2.reduce((a, x) => a + x.size, 0);
    for (const x of ts2) {
      if (total <= capMb * 1048576) break;
      if (!dryRun) fs26.rmSync(path22.join(LOGS, x.f), { force: true });
      total -= x.size;
      out.push(`${dryRun ? "would remove" : "removed"} log ${x.f} (transcripts over ${capMb} MB)`);
    }
  }
  if (Number.isFinite(maxMb) && maxMb > 0) {
    let size = 0;
    try {
      size = fs26.statSync(EVENTS).size;
    } catch {
    }
    if (size > maxMb * 1024 * 1024) {
      let name = `events-${ymd(now)}.jsonl.gz`;
      for (let n = 2; fs26.existsSync(path22.join(STATE, name)); n++) name = `events-${ymd(now)}-${n}.jsonl.gz`;
      out.push(`${dryRun ? "would archive" : "archived"} events.jsonl (${(size / 1048576).toFixed(1)} MB) to ${name}`);
      if (!dryRun) {
        const tmp = `${EVENTS}.rotating`;
        fs26.renameSync(EVENTS, tmp);
        const part2 = path22.join(STATE, `${name}.part`);
        fs26.writeFileSync(part2, zlib.gzipSync(fs26.readFileSync(tmp)));
        fs26.renameSync(part2, path22.join(STATE, name));
        fs26.rmSync(tmp, { force: true });
      }
    }
  }
  return out;
}
function pruneIfDue(cfg, now = Date.now()) {
  let last = 0;
  try {
    last = fs26.statSync(STAMP3()).mtimeMs;
  } catch {
  }
  if (now - last < DAY_MS2) return [];
  const out = [...prune(cfg, { now }), ...gc(cfg, { now }), ...sweepTmp(cfg, { now })];
  fs26.mkdirSync(STATE, { recursive: true });
  fs26.writeFileSync(STAMP3(), String(now));
  fs26.utimesSync(STAMP3(), new Date(now), new Date(now));
  return out.map((l) => `prune: ${l}`);
}
function gc(cfg, { dryRun = false, now = Date.now() } = {}) {
  const out = [];
  const say = (verb, what) => out.push(`${dryRun ? `would ${verb}` : PAST[verb] ?? verb} ${what}`);
  const tasks = taskStore.list(WITH_GARDENER);
  const isFinished = (s) => s === "done" || s === "cancelled";
  const finished = tasks.filter((t) => isFinished(t.fm.status));
  const live3 = new Set(tasks.filter((t) => !isFinished(t.fm.status)).map((t) => t.name));
  const gone = new Set(finished.map((t) => t.name));
  const prefix = cfg.git.branch_prefix || "task/";
  const repos = /* @__PURE__ */ new Map();
  for (const t of finished) {
    let repo;
    try {
      repo = repoOf(t);
    } catch {
    }
    if (repo && fs26.existsSync(repo)) repos.set(repo, [...repos.get(repo) ?? [], t.name]);
  }
  for (const [repo, names2] of repos) {
    const removedWts = /* @__PURE__ */ new Set();
    try {
      for (const t of finished.filter((x) => names2.includes(x.name))) {
        const wt = worktreeOf(t, cfg);
        if (!fs26.existsSync(wt)) continue;
        try {
          if (dryRun) {
            if (gitSync(wt, "status", "--porcelain")) throw new Error("dirty");
          } else gitSync(repo, "worktree", "remove", wt);
          removedWts.add(fs26.realpathSync(wt));
          say("remove", `worktree ${wt}`);
        } catch {
          out.push(`kept worktree ${wt} (not clean)`);
        }
      }
      const stale2 = gitSync(repo, "worktree", "list", "--porcelain").split("\n").filter((l) => l.startsWith("prunable")).length;
      if (stale2) {
        if (!dryRun) gitSync(repo, "worktree", "prune");
        say("prune", `${stale2} stale worktree entr${stale2 === 1 ? "y" : "ies"} of ${repo}`);
      }
      const base = baseBranchSync(repo, cfg);
      const checkedOut = [];
      let cur = "";
      for (const l of gitSync(repo, "worktree", "list", "--porcelain").split("\n")) {
        if (l.startsWith("worktree ")) cur = l.slice(9);
        else if (l.startsWith("branch ") && !(dryRun && removedWts.has(cur))) checkedOut.push(l.slice(18));
      }
      const ancestors = new Set(gitSync(repo, "branch", "--merged", base, "--format=%(refname:short)").split("\n"));
      const branches = gitSync(repo, "branch", "--list", `${prefix}*`, "--format=%(refname:short)").split("\n").filter((b) => b && b !== base);
      for (const b of branches) {
        const name = b.slice(prefix.length);
        if (live3.has(name) || checkedOut.includes(b)) continue;
        const t = finished.find((x) => x.name === name);
        const landed = ancestors.has(b) || t?.fm.status === "done" && String(t.fm.done_via ?? "").startsWith("merged");
        if (!landed) continue;
        if (!dryRun) {
          try {
            gitSync(repo, "branch", "-D", b);
          } catch {
            continue;
          }
        }
        say("delete", `merged branch ${b}`);
      }
    } catch {
    }
  }
  const sweep = (dir, match) => {
    let files = [];
    try {
      files = fs26.readdirSync(dir);
    } catch {
      return;
    }
    for (const f of files) {
      const n = match(f);
      if (!n || !gone.has(n) || live3.has(n)) continue;
      if (!dryRun) fs26.rmSync(path22.join(dir, f), { force: true });
      say("remove", `${path22.relative(STATE, path22.join(dir, f))}`);
    }
  };
  sweep(JOURNAL, (f) => /^(.+)\.(jsonl|offset)$/.exec(f)?.[1] ?? null);
  sweep(SNAPSHOTS, (f) => /^(.+)\.md$/.exec(f)?.[1] ?? null);
  for (const f of ["human-checks.json", "human-check-results.json"]) {
    const file = path22.join(STATE, f);
    try {
      const data = JSON.parse(fs26.readFileSync(file, "utf8"));
      const drop = Object.keys(data).filter((k3) => gone.has(k3));
      if (!drop.length) continue;
      for (const k3 of drop) delete data[k3];
      if (!dryRun) fs26.writeFileSync(file, JSON.stringify(data));
      say("drop", `${drop.length} finished-task entr${drop.length === 1 ? "y" : "ies"} from ${f}`);
    } catch {
    }
  }
  const maxMb = Number(cfg.retention.events_max_mb);
  for (const f of ["dispatcher.log", "sidebar.log"]) rotateLog(path22.join(STATE, f), maxMb, dryRun, now, out);
  return out;
}
function newestMtime(p) {
  let st;
  try {
    st = fs26.lstatSync(p);
  } catch {
    return 0;
  }
  let newest = st.mtimeMs;
  if (!st.isDirectory()) return newest;
  let names2 = [];
  try {
    names2 = fs26.readdirSync(p);
  } catch {
    return Number.POSITIVE_INFINITY;
  }
  for (const n of names2) newest = Math.max(newest, newestMtime(path22.join(p, n)));
  return newest;
}
function heldPaths() {
  const held = [];
  let pids = [];
  try {
    pids = fs26.readdirSync("/proc").filter((f) => /^\d+$/.test(f));
  } catch {
    return held;
  }
  for (const pid of pids) {
    for (const l of ["cwd", "root"]) {
      try {
        held.push(fs26.readlinkSync(`/proc/${pid}/${l}`));
      } catch {
      }
    }
    try {
      for (const fd of fs26.readdirSync(`/proc/${pid}/fd`)) {
        try {
          held.push(fs26.readlinkSync(`/proc/${pid}/fd/${fd}`));
        } catch {
        }
      }
    } catch {
    }
  }
  return held;
}
function sweepTmp(cfg, { dryRun = false, now = Date.now(), dir = os5.tmpdir() } = {}) {
  const r = cfg.retention;
  if (!r.tmp_sweep) return [];
  const hours = Number(r.tmp_sweep_hours);
  if (!Number.isFinite(hours) || hours < 0) return [];
  const pats = r.tmp_sweep_patterns.filter((g) => !g.startsWith("claude-")).map(globRe2);
  let names2 = [];
  try {
    names2 = fs26.readdirSync(dir);
  } catch {
    return [];
  }
  const uid = process.getuid?.();
  const cands = [];
  for (const n of names2) {
    if (!pats.some((re) => re.test(n))) continue;
    const p = path22.join(dir, n);
    try {
      const st = fs26.lstatSync(p);
      if (st.isSymbolicLink() || uid !== void 0 && st.uid !== uid) continue;
      if (now - newestMtime(p) <= hours * 36e5) continue;
      cands.push(p);
    } catch {
    }
  }
  if (!cands.length) return [];
  const held = heldPaths();
  const removed = [];
  for (const p of cands) {
    if (held.some((h) => h === p || h.startsWith(`${p}/`))) continue;
    if (!dryRun) {
      try {
        fs26.rmSync(p, { recursive: true, force: true });
      } catch {
        continue;
      }
    }
    removed.push(p);
  }
  if (!removed.length) return [];
  return [
    ...removed.map((p) => `${dryRun ? "would remove" : "removed"} stale temp entry ${p}`),
    `${dryRun ? "would remove" : "removed"} ${removed.length} stale temp entr${removed.length === 1 ? "y" : "ies"} from ${dir}`
  ];
}
var DAY_MS2, STAMP3, ARCHIVE, archives, VIEW_SKIP, T_OF, ymd, PAST, rotateLog, globRe2;
var init_prune = __esm({
  "packages/sf/src/prune.ts"() {
    "use strict";
    init_lib();
    init_cli_sync();
    DAY_MS2 = 864e5;
    STAMP3 = () => path22.join(STATE, "prune.stamp");
    ARCHIVE = /^events-\d{4}-\d{2}-\d{2}(-\d+)?\.jsonl\.gz$/;
    archives = () => {
      try {
        return fs26.readdirSync(STATE).filter((f) => ARCHIVE.test(f)).sort();
      } catch {
        return [];
      }
    };
    VIEW_SKIP = ['"type":"cmd"', '"type":"pass"'];
    T_OF = /"t":(\d+)/;
    ymd = (ms2) => new Date(ms2).toISOString().slice(0, 10);
    PAST = {
      remove: "removed",
      delete: "deleted",
      prune: "pruned",
      drop: "dropped"
    };
    rotateLog = (file, maxMb, dryRun, now, out) => {
      let size = 0;
      try {
        size = fs26.statSync(file).size;
      } catch {
        return;
      }
      if (!(maxMb > 0) || size <= maxMb * 1024 * 1024) return;
      const base = path22.basename(file, ".log");
      let name = `${base}-${ymd(now)}.log.gz`;
      for (let n = 2; fs26.existsSync(path22.join(STATE, name)); n++) name = `${base}-${ymd(now)}-${n}.log.gz`;
      out.push(
        `${dryRun ? "would rotate" : "rotated"} ${path22.basename(file)} (${(size / 1048576).toFixed(1)} MB) to ${name}`
      );
      if (dryRun) return;
      fs26.writeFileSync(path22.join(STATE, name), zlib.gzipSync(fs26.readFileSync(file)));
      fs26.truncateSync(file, 0);
    };
    globRe2 = (g) => new RegExp(`^${g.replace(/[.+^${}()|[\]\\?]/g, "\\$&").replace(/\*/g, ".*")}$`);
  }
});

// packages/sf/src/budget.ts
var budget_exports = {};
__export(budget_exports, {
  budgetTokens: () => budgetTokens,
  gardenerSpend: () => gardenerSpend,
  projectLimit: () => projectLimit,
  projectSpend: () => projectSpend,
  projectTokens: () => projectTokens,
  projectUsdLimit: () => projectUsdLimit,
  spendByDay: () => spendByDay,
  spendBySubject: () => spendBySubject,
  usd: () => usd
});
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
function spendByDay(lines = readEventLines().lines, tasks = taskStore.list(WITH_GARDENER)) {
  const owner = /* @__PURE__ */ new Map();
  for (const t of tasks) if (t.project) owner.set(t.name, t.project.id);
  for (const p of listProjects2()) owner.set(p.name, p.id);
  const out = /* @__PURE__ */ new Map();
  for (const l of lines) {
    let e;
    try {
      e = JSON.parse(l);
    } catch {
      continue;
    }
    const d = e.usage?.cost_usd;
    if (!e.task || typeof d !== "number" || typeof e.t !== "number" || !Number.isFinite(e.t)) continue;
    const day = new Date(e.t).toISOString().slice(0, 10);
    const id = owner.get(e.task) ?? "";
    let m = out.get(id);
    if (!m) out.set(id, m = /* @__PURE__ */ new Map());
    m.set(day, (m.get(day) ?? 0) + d);
  }
  return out;
}
function projectTokens() {
  return new Map([...projectSpend()].map(([id, s]) => [id, s.tokens]));
}
function projectLimit(p, defaultMax) {
  return limitOf(p.fm.max_tokens ?? defaultMax);
}
function projectUsdLimit(p, defaultMax) {
  return limitOf(p.fm.max_usd ?? defaultMax);
}
function gardenerSpend(lines = readEventLines().lines) {
  const total = empty();
  for (const l of lines) {
    let e;
    try {
      e = JSON.parse(l);
    } catch {
      continue;
    }
    if (e.type !== "gardener_finished" || !e.task) continue;
    const s = spendBySubject([l]).get(e.task);
    if (s) merge(total, s);
  }
  return total;
}
var budgetTokens, empty, merge, limitOf, usd;
var init_budget = __esm({
  "packages/sf/src/budget.ts"() {
    "use strict";
    init_lib();
    init_prune();
    budgetTokens = (u) => u ? (u.in || 0) + (u.out || 0) : 0;
    empty = () => ({ tokens: 0, tokensIn: 0, tokensOut: 0, usd: 0, runs: 0 });
    merge = (s, o) => {
      s.tokens += o.tokens;
      s.tokensIn += o.tokensIn;
      s.tokensOut += o.tokensOut;
      s.usd += o.usd;
      s.runs += o.runs;
    };
    limitOf = (v) => {
      const n = Number(v);
      return v != null && v !== "" && Number.isFinite(n) && n > 0 ? n : null;
    };
    usd = (n) => `$${n.toFixed(2)}`;
  }
});

// packages/sf/src/merge-util.ts
async function rawChanged(repo, range) {
  const parts = (await git(repo, "diff", "--name-status", "-z", "--no-renames", range)).split("\0");
  const out = /* @__PURE__ */ new Set();
  for (let i = 0; i < parts.length; i++) {
    const status = parts[i];
    if (!status) continue;
    const n = /^[RC]/.test(status) ? 2 : 1;
    for (const f of parts.slice(i + 1, i + 1 + n)) if (f) out.add(f);
    i += n;
  }
  return [...out];
}
async function protectedHits(t, cfg, repo, branch, base) {
  const globs = [
    ...cfg.merge.protected_paths ?? [],
    ...asGlobs(t.project?.fm.protected_paths),
    ...asGlobs(t.fm.protected_paths)
  ];
  if (!globs.length) return [];
  const res = globs.map(globRe);
  const changed = await rawChanged(repo, `${base}...${branch}`);
  return changed.filter((f) => res.some((r) => r.test(f)));
}
var num2, names, live2, asGlobs;
var init_merge_util = __esm({
  "packages/sf/src/merge-util.ts"() {
    "use strict";
    init_overlap();
    init_lib();
    num2 = (v) => Number(v) || 0;
    names = (out) => out.split("\n").filter(Boolean);
    live2 = (kind, name) => {
      const r = readRecord(kind, name);
      return !!r && isAlive(r);
    };
    asGlobs = (v) => (Array.isArray(v) ? v : v ? [v] : []).map((s) => String(s).trim().replace(/^\.\//, "")).filter(Boolean);
  }
});

// packages/sf/src/agents/rules.ts
import fs27 from "node:fs";
import path23 from "node:path";
function rulesLines(role, control = CONTROL, root = ROOT) {
  const lines = [
    `Read ${path23.join(root, "rules", "common.md")} (rules for every agent), ${path23.join(root, "rules", `${role}.md`)} (your role's rules) and ${path23.join(root, "CLAUDE.md")} (the plugin's conventions). They are the plugin's rules; the plugin folder is read-only, never write there.`
  ];
  const extra = rulesFile(control);
  if (fs27.existsSync(extra)) {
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
var rulesFile;
var init_rules = __esm({
  "packages/sf/src/agents/rules.ts"() {
    "use strict";
    init_lib();
    rulesFile = (control = CONTROL) => path23.join(control, "RULES.md");
  }
});

// packages/sf/src/agents/trailerhook.ts
import fs28 from "node:fs";
import path24 from "node:path";
async function installTrailerHook(wt, trailers) {
  const gitDir = path24.resolve(wt, await git(wt, "rev-parse", "--absolute-git-dir"));
  const dir = path24.join(gitDir, HOOKS);
  fs28.mkdirSync(dir, { recursive: true });
  const origFile = path24.join(dir, ORIG);
  let orig;
  if (fs28.existsSync(origFile)) orig = fs28.readFileSync(origFile, "utf8").trim();
  else {
    const configured = await gitOk(wt, "config", "--get", "core.hooksPath") ? await git(wt, "config", "--get", "core.hooksPath") : "";
    orig = path24.resolve(wt, configured || await git(wt, "rev-parse", "--git-path", "hooks"));
    fs28.writeFileSync(origFile, `${orig}
`);
  }
  const write = (name, body) => {
    const f = path24.join(dir, name);
    fs28.writeFileSync(f, `#!/bin/sh
${body}
`);
    fs28.chmodSync(f, 493);
  };
  const delegate = (name) => {
    const o = path24.join(orig, name);
    return fs28.existsSync(o) ? `[ -x ${sq(o)} ] && exec ${sq(o)} "$@"
exit 0` : "exit 0";
  };
  const args2 = trailers.map((t) => `--trailer ${sq(t)}`).join(" ");
  write(
    "prepare-commit-msg",
    `git interpret-trailers --in-place --if-exists doNothing ${args2} "$1" || exit 1
${delegate("prepare-commit-msg")}`
  );
  if (fs28.existsSync(orig)) {
    for (const name of fs28.readdirSync(orig)) {
      if (name === "prepare-commit-msg" || name.endsWith(".sample")) continue;
      if (!fs28.statSync(path24.join(orig, name)).isFile()) continue;
      write(name, delegate(name));
    }
  }
  await git(wt, "config", "extensions.worktreeConfig", "true");
  await git(wt, "config", "--worktree", "core.hooksPath", dir);
}
var HOOKS, ORIG, sq;
var init_trailerhook = __esm({
  "packages/sf/src/agents/trailerhook.ts"() {
    "use strict";
    init_lib();
    HOOKS = "sf-hooks";
    ORIG = "orig-hooks-path";
    sq = (s) => `'${s.replace(/'/g, `'\\''`)}'`;
  }
});

// scripts/provenance-trailers.mjs
var init_provenance_trailers = __esm({
  "scripts/provenance-trailers.mjs"() {
  }
});

// packages/sf/src/agents/provenance.ts
var init_provenance = __esm({
  "packages/sf/src/agents/provenance.ts"() {
    "use strict";
    init_lib();
    init_provenance_trailers();
  }
});

// packages/sf/src/lanes.ts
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
var heavyCap, heavyRunning, heavyWaiters;
var init_lanes = __esm({
  "packages/sf/src/lanes.ts"() {
    "use strict";
    heavyCap = 1;
    heavyRunning = 0;
    heavyWaiters = [];
  }
});

// packages/sf/src/agents/repocmds.ts
var init_repocmds = __esm({
  "packages/sf/src/agents/repocmds.ts"() {
    "use strict";
    init_lib();
    init_lanes();
    init_rules();
  }
});

// packages/sf/src/agents/publish.ts
var init_publish = __esm({
  "packages/sf/src/agents/publish.ts"() {
    "use strict";
    init_src();
    init_lib();
    init_pr_summary();
    init_repocmds();
    init_forge2();
  }
});

// packages/sf/src/selfupdate.ts
import fs29 from "node:fs";
function readRestartMark(file) {
  try {
    const m = JSON.parse(fs29.readFileSync(file, "utf8"));
    return m && typeof m.at === "string" ? m : null;
  } catch {
    return fs29.existsSync(file) ? { from: { version: "?", hash: "", recordFormat: 1 }, to: { version: "?", hash: "", recordFormat: 1 }, at: "" } : null;
  }
}
function logTail(logFile, n = 5) {
  try {
    return fs29.readFileSync(logFile, "utf8").split("\n").filter((l) => l.trim()).slice(-n);
  } catch {
    return [];
  }
}
function restartFailure(file, logFile, live3, now = Date.now()) {
  if (live3) return null;
  const m = readRestartMark(file);
  if (!m) return null;
  const at = Date.parse(m.at);
  if (Number.isFinite(at) && now - at < RESTART_STALE_MS) return null;
  const ver = m.from.version === m.to.version ? m.to.version : `${m.from.version} -> ${m.to.version}`;
  const tail = logTail(logFile).map((l) => l.replace(/[\x00-\x1f\x7f]/g, ""));
  return [
    `self-update restart failed (${ver}): no dispatcher running after the restart; fix the code, then /sf:dispatcher:start`,
    ...tail
  ];
}
var RECORD_FORMAT, RESTART_STALE_MS;
var init_selfupdate = __esm({
  "packages/sf/src/selfupdate.ts"() {
    "use strict";
    init_lib();
    RECORD_FORMAT = 1;
    RESTART_STALE_MS = 2 * 6e4;
  }
});

// packages/sf/src/agents/guard.ts
import path25 from "node:path";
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
    const target = abs(path25.join(control, p));
    rules.push(`Edit(${target})`, `Edit(${target}/**)`);
  }
  rules.push("Bash(node *dispatch.mjs*)", `Bash(node ${path25.resolve(ROOT)}/dist/*)`);
  for (const r of ROLES) if (r !== role) rules.push(`Bash(sf-${r}:*)`, `Bash(sf-${r} *)`);
  rules.push(...commandRules(role));
  return rules;
}
function agentEnv(src = process.env) {
  const env = {};
  for (const [k3, v] of Object.entries(src)) {
    if (v == null) continue;
    if (ENV_OWN_LOGIN.test(k3) || ENV_KEEP.includes(k3)) env[k3] = v;
    else if (ENV_KEEP_PREFIX.some((p) => k3.startsWith(p)) && !SECRET_NAME.test(k3)) env[k3] = v;
  }
  return env;
}
var CONTROL_PATHS, abs, PUBLISH, GIT_WRITE, GH_WRITE, READ_ONLY_ROLES, bash, ENV_KEEP, ENV_KEEP_PREFIX, ENV_OWN_LOGIN, SECRET_NAME;
var init_guard = __esm({
  "packages/sf/src/agents/guard.ts"() {
    "use strict";
    init_journal();
    init_lib();
    CONTROL_PATHS = ["projects", "tasks", "config.yml", ".dispatcher"];
    abs = (p) => `/${path25.resolve(p)}`;
    PUBLISH = [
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
    GIT_WRITE = [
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
    GH_WRITE = [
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
    READ_ONLY_ROLES = ["reviewer", "auditor", "planner", null];
    bash = (cmd) => [`Bash(${cmd})`, `Bash(${cmd}:*)`, `Bash(${cmd} *)`];
    ENV_KEEP = [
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
    ENV_KEEP_PREFIX = [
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
    ENV_OWN_LOGIN = /^(CLAUDE_CODE_OAUTH_TOKEN|ANTHROPIC_API_KEY|ANTHROPIC_AUTH_TOKEN)$/;
    SECRET_NAME = /(TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL|API_?KEY|PRIVATE_KEY)/i;
  }
});

// packages/sf/src/wake.ts
import { EventEmitter } from "node:events";
var agentExits;
var init_wake = __esm({
  "packages/sf/src/wake.ts"() {
    "use strict";
    agentExits = new EventEmitter();
  }
});

// packages/sf/src/agents/run.ts
import fs30 from "node:fs";
import path26 from "node:path";
import { spawn as spawn2 } from "node:child_process";
import { randomUUID } from "node:crypto";
function roleBin() {
  const dir = path26.join(STATE, "bin");
  fs30.mkdirSync(dir, { recursive: true });
  for (const r of ROLE_CLIS) {
    const file = path26.join(dir, `sf-${r}`);
    const body = `#!/bin/sh
exec "${process.execPath}" "${path26.join(ROOT, "dist", `sf-${r}.mjs`)}" "$@"
`;
    let cur = "";
    try {
      cur = fs30.readFileSync(file, "utf8");
    } catch {
    }
    if (cur !== body) fs30.writeFileSync(file, body, { mode: 493 });
    fs30.chmodSync(file, 493);
  }
  return dir;
}
function claudeArgs({
  kind,
  cfg,
  model,
  effort,
  addDirs,
  resumeSession,
  role: roleOverride
}) {
  const args2 = [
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
  if (resumeSession) args2.push("--resume", resumeSession);
  for (const d of addDirs) args2.push("--add-dir", d);
  if (Array.isArray(cfg.workers.allowed_tools) && cfg.workers.allowed_tools.length)
    args2.push("--allowedTools", cfg.workers.allowed_tools.join(","));
  const role = roleOverride ?? AGENT_ROLES[kind];
  args2.push("--disallowedTools", denyRules(CONTROL, role ?? null).join(","));
  if (model) args2.push("--model", String(model));
  if (effort) args2.push("--effort", String(effort));
  return args2;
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
  fs30.mkdirSync(path26.join(STATE, kind), { recursive: true });
  fs30.mkdirSync(LOGS, { recursive: true });
  const logPath = path26.join(LOGS, logName);
  const outPath = logPath.replace(/\.log$/, ".out.json");
  const run2 = randomUUID();
  const transcript = outPath.replace(/\.out\.json$/, `.${run2}.jsonl`);
  fs30.writeFileSync(outPath, "");
  const err = fs30.openSync(logPath, "a");
  const out = fs30.openSync(transcript, "w", 384);
  const role = AGENT_ROLES[kind];
  const args2 = claudeArgs({ kind, cfg, model, effort, addDirs, resumeSession });
  const env = role ? {
    ...agentEnv(),
    FACTORY_TASK: name,
    FACTORY_ROLE: role,
    FACTORY_RUN: run2,
    FACTORY_JOURNAL: journalFile(name),
    FACTORY_CONTROL: CONTROL,
    ...extraEnv,
    PATH: `${roleBin()}${path26.delimiter}${process.env.PATH ?? ""}`
  } : { ...agentEnv(), ...extraEnv };
  let snapHash = null;
  if (role) {
    try {
      consolidateTaskJournal(name, () => {
      });
      snapHash = snapshotTask(name);
      lockTask(name);
    } catch (e) {
      fs30.closeSync(err);
      fs30.closeSync(out);
      throw e;
    }
  }
  const child = spawn2(cfg.workers.claude_command, args2, { cwd, env, detached: true, stdio: ["pipe", out, err] });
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
    fs30.writeFileSync(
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
function transcriptsOf(outPath) {
  const dir = path26.dirname(outPath);
  const base = path26.basename(outPath).replace(/\.out\.json$/, "");
  const re = new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\.${RUN_ID}\\.jsonl$`);
  try {
    return fs30.readdirSync(dir).filter((f) => re.test(f)).map((f) => path26.join(dir, f)).map((f) => [f, fs30.statSync(f).mtimeMs]).sort((a, b) => a[1] - b[1]).map((x) => x[0]);
  } catch {
    return [];
  }
}
function ensureOut(outPath, final = false) {
  try {
    if (fs30.statSync(outPath).size > 0) return;
  } catch {
    if (!transcriptsOf(outPath).length) return;
  }
  const t = transcriptsOf(outPath).pop();
  if (!t) return;
  const st = fs30.statSync(t);
  const lines = fs30.readFileSync(t, "utf8").split("\n");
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
    fs30.writeFileSync(outPath, result + "\n");
    fs30.utimesSync(outPath, st.atime, st.mtime);
  } else if (!final) return;
  const red = lines.map((l) => redact(l)).join("\n");
  fs30.writeFileSync(t, red);
  fs30.utimesSync(t, st.atime, st.mtime);
}
function readUsage2(outPath) {
  try {
    ensureOut(outPath);
    const d = JSON.parse(fs30.readFileSync(outPath, "utf8"));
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
    if (rec.out) ended = Math.min(ended, fs30.statSync(rec.out).mtimeMs);
  } catch {
  }
  if (rec.out && classifyRun(rec.out).kind === "ok") breakerSuccess();
  else if (rec.out) keepFailedOutput(rec.out);
  event(`${kind.replace(/s$/, "")}_finished`, name, {
    wall_ms: Math.max(0, Math.round(ended - rec.started)),
    ...rec.out ? { usage: readUsage2(rec.out) } : {},
    ...extra
  });
  removeRecord(kind, name);
}
function keepFailedOutput(outPath) {
  try {
    if (!fs30.statSync(outPath).size) return null;
    const dest = outPath.replace(/\.json$/, "") + `.${(/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-")}.failed.json`;
    fs30.copyFileSync(outPath, dest);
    return dest;
  } catch {
    return null;
  }
}
function classifyRun(outPath) {
  let o;
  try {
    ensureOut(outPath);
    const raw = fs30.readFileSync(outPath, "utf8");
    if (!raw.trim()) return { kind: "crash", message: "no output" };
    const d = JSON.parse(raw);
    o = Array.isArray(d) ? d[d.length - 1] : d;
  } catch {
    return { kind: "crash", message: "no readable output" };
  }
  const msg2 = String(o.result ?? "").replace(/[\x00-\x1f\x7f]/g, " ").slice(0, 200);
  if (!o.is_error) return { kind: "ok", message: msg2 };
  if (LIMIT_RE.test(msg2)) return { kind: "limit", message: msg2 };
  if (o.terminal_reason === "api_error" || TRANSIENT_RE.test(msg2))
    return { kind: "transient", message: msg2 || String(o.terminal_reason) };
  return { kind: "error", message: msg2 };
}
function limitHold() {
  try {
    const h = JSON.parse(fs30.readFileSync(LIMIT_FILE, "utf8"));
    if (Date.now() < h.until) return h;
  } catch {
  }
  return null;
}
function breakerSuccess() {
  const b = readBreaker();
  if (b.failures || b.until) writeBreaker({ failures: 0 });
}
function breakerHold(_cfg) {
  const b = readBreaker();
  return b.until && Date.now() < b.until ? b : null;
}
function activeHold(cfg) {
  const l = limitHold();
  if (l) return { ...l, why: "usage limit" };
  const b = breakerHold(cfg);
  return b ? { ...b, why: "circuit breaker open after repeated failures" } : null;
}
var ROLE_CLIS, AGENT_SETTING_SOURCES, AGENT_SETTINGS, RUN_ID, LIMIT_FILE, TRANSIENT_RE, LIMIT_RE, hhmm, BREAKER_FILE, readBreaker, writeBreaker;
var init_run = __esm({
  "packages/sf/src/agents/run.ts"() {
    "use strict";
    init_lib();
    init_selfupdate();
    init_guard();
    init_wake();
    init_src();
    ROLE_CLIS = ["builder", "reviewer", "resolver", "planner", "auditor"];
    AGENT_SETTING_SOURCES = "user";
    AGENT_SETTINGS = JSON.stringify({ enabledPlugins: { "sf@software-factory": false } });
    RUN_ID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
    LIMIT_FILE = path26.join(STATE, "limit");
    TRANSIENT_RE = /overloaded|\b(429|500|502|503|504|529)\b|timed? ?out|ECONN|ETIMEDOUT|EAI_AGAIN|socket hang up|network|temporar|try again|internal server error|unavailable/i;
    LIMIT_RE = /hit your .{0,40}limit|usage limit|rate limit|limit reached/i;
    hhmm = (ms2) => new Date(ms2).toISOString().slice(11, 16) + " UTC";
    BREAKER_FILE = path26.join(STATE, "breaker.json");
    readBreaker = () => {
      try {
        return JSON.parse(fs30.readFileSync(BREAKER_FILE, "utf8"));
      } catch {
        return { failures: 0 };
      }
    };
    writeBreaker = (b) => {
      try {
        fs30.mkdirSync(STATE, { recursive: true });
        fs30.writeFileSync(BREAKER_FILE, JSON.stringify(b));
      } catch {
      }
    };
  }
});

// packages/sf/src/agents/builder.ts
var init_builder = __esm({
  "packages/sf/src/agents/builder.ts"() {
    "use strict";
    init_lib();
    init_rules();
    init_provenance();
    init_publish();
    init_repocmds();
    init_trailerhook();
    init_lib_procs();
    init_run();
  }
});

// packages/sf/src/agents/resolver.ts
import path27 from "node:path";
async function incoming(repo, base, branch) {
  try {
    const mb = await git(repo, "merge-base", base, branch);
    const log = await git(repo, "log", "--format=%h %an: %s", "--max-count=40", `${mb}..${base}`);
    return { mb, log: log || "(none)" };
  } catch {
    return { mb: "?", log: "(unavailable)" };
  }
}
function resolverPrompt(task, cfg, base, files, tip, inc) {
  const { branch } = task.fm;
  const worktree = worktreeOf(task, cfg);
  return [
    "You are a merge conflict resolver for the software factory task pool. You do one thing: finish a merge that has conflicts, so that both sides keep their intent.",
    ...rulesLines("resolver"),
    "",
    "Situation:",
    `- Your working directory is the git worktree ${worktree} on branch ${branch} (its tip before the merge: ${tip}).`,
    `- The dispatcher already ran \`git merge ${base}\` there. It stopped with conflicts and the merge is in progress (MERGE_HEAD is set). Do not start the merge again.`,
    `- Conflicted files: ${files.join(", ") || "(run `git diff --name-only --diff-filter=U`)"}.`,
    `- "Ours" is this task's work. Read its intent in the task file ${task.file} (Goal, Details, acceptance criteria).`,
    `- "Theirs" is what landed on \`${base}\` since this branch started (merge base ${inc.mb.slice(0, 7)}). Other people and other tasks wrote it, and it is authoritative: it is already part of the product. Commits:`,
    ...inc.log.split("\n").map((l) => `    ${l}`),
    `  To understand a conflicted file's other side use \`git log -p ${inc.mb.slice(0, 7)}..${base} -- <file>\`. Tasks of this pool that landed there have their Goal and Details in ${path27.join(ROOT, "tasks")}/*.md.`,
    "",
    "How to resolve:",
    "1. For each conflicted file, understand what each side was trying to do, then write the version that does both. Never resolve by simply taking one side unless the other side's change is truly obsolete or identical in effect.",
    "2. Do not remove, revert or rewrite what the other side added, and do not drop this task's behavior. If both sides changed the same lines for different reasons, combine them.",
    `   Exception, generated files: a conflicted file is generated when ${cfg.scheduler.ignore?.length ? `it matches one of these globs: ${cfg.scheduler.ignore.join(", ")}, or when ` : ""}git reports \`linguist-generated\` for it (\`git check-attr linguist-generated -- <file>\`). Do not merge such a file by hand: take either side (\`git checkout --ours -- <file>\`), then regenerate it with the repository's own documented command (its README or CLAUDE.md says how; the factory knows no build command) and \`git add\` the result. If there is no documented command, or it fails, run \`git merge --abort\` and stop, as for any conflict you cannot resolve.`,
    "3. Beyond the conflict markers, change only what is needed to make the combined code consistent (for example a call site that the other side renamed). No refactors, no unrelated cleanup, no formatting churn.",
    cfg.workers.run_tests ? "4. Run the repository's tests, typecheck and lint (see package.json scripts and the README) and fix integration problems the merge caused. If a failure also happens on the base branch without your change, say so and leave it." : "4. Do not run the repository's tests; check by reading that the combined code is consistent.",
    "5. Finish the merge: `git add` the resolved files and run `git commit --no-edit` (the trailers are added automatically).",
    provenanceLine(
      "resolver",
      task.name,
      cfg.resolver.model ?? cfg.workers.model,
      cfg.resolver.effort ?? cfg.workers.effort
    ),
    "",
    "Rules:",
    `- Allowed: read and edit files in ${worktree}, run read-only git commands, \`git add\`, \`git commit\`, and the repository's own test, typecheck and lint commands.`,
    `- Not allowed: \`git push\`, \`git rebase\`, \`git reset --hard\`, \`git checkout\` or \`git switch\` to another branch, merging any other branch, editing files outside ${worktree} except the task file, or touching the main checkout of ${repoOf(task)}.`,
    '- The task file is not yours to edit (a direct edit is reverted). Report with `sf-resolver` (on your PATH, bound to this task): one `sf-resolver log "<how you resolved the conflicts: which files, which choices>"` when done.',
    `- If you cannot resolve a conflict with confidence (for example the two sides contradict each other), run \`git merge --abort\`, run \`sf-resolver blocked --reason "<the contradiction>"\`, and stop. A human will decide.`,
    "- Do not use the asf plugin. Do not write memories."
  ].join("\n");
}
async function prepareResolver(task, cfg) {
  if (taskAgentAlive(task.name)) throw new Error("another agent of this task is still running");
  const { branch } = task.fm;
  const repo = repoOf(task);
  const worktree = worktreeOf(task, cfg);
  const base = await baseBranch(repo, cfg);
  const tip = await git(repo, "rev-parse", branch);
  const inc = await incoming(repo, base, branch);
  await installTrailerHook(
    worktree,
    provenanceTrailers(
      "resolver",
      task.name,
      cfg.resolver.model ?? cfg.workers.model,
      cfg.resolver.effort ?? cfg.workers.effort
    )
  );
  return { repo, worktree, base, tip, inc };
}
async function startResolver(task, cfg, files, store2 = taskStore) {
  const { worktree, base, tip, inc } = await prepareResolver(task, cfg);
  const repo = repoOf(task);
  event("resolver_started", task.name, { files, round: Number(task.fm.conflict_round) || 0 });
  spawnClaude({
    kind: KIND2,
    name: task.name,
    cwd: worktree,
    cfg,
    model: cfg.resolver.model ?? cfg.workers.model,
    effort: cfg.resolver.effort ?? cfg.workers.effort,
    prompt: resolverPrompt(task, cfg, base, files, tip, inc),
    addDirs: [ROOT, CONTROL, repo],
    logName: `${task.name}.resolve.log`,
    meta: { tip },
    onError: (e) => {
      void abortMerge(worktree).then(() => store2.appendLog(task.file, `resolver failed to start: ${e.message}`));
    }
  });
}
async function abortMerge(worktree) {
  try {
    await git(worktree, "merge", "--abort");
  } catch {
  }
}
var KIND2;
var init_resolver = __esm({
  "packages/sf/src/agents/resolver.ts"() {
    "use strict";
    init_lib();
    init_rules();
    init_trailerhook();
    init_builder();
    init_lib_procs();
    init_run();
    KIND2 = "resolvers";
  }
});

// packages/sf/src/merge-conflicts.ts
import fs31 from "node:fs";
async function resolveNow(ref, cfg) {
  const tasks = taskStore.list(WITH_GARDENER);
  const t = tasks.find((x) => x.name === ref) ?? tasks.find((x) => x.name.startsWith(`${ref}-`));
  if (!t) throw new Error(`no task "${ref}"`);
  const { branch, pr } = t.fm;
  const repo = repoOf(t);
  const worktree = repo ? worktreeOf(t, cfg) : "";
  if (t.fm.status !== "review") throw new Error(`${t.name} is ${t.fm.status}; only a task in review can be resolved`);
  if (!repo || !branch || !worktree || !fs31.existsSync(worktree))
    throw new Error(`${t.name} has no worktree to merge in`);
  if (live2("resolvers", t.name)) throw new Error(`${t.name} already has a resolver running`);
  if (live2("reviewers", t.name)) throw new Error(`${t.name} is being reviewed; wait for the review to finish`);
  if (await gitOk(worktree, "rev-parse", "-q", "--verify", "MERGE_HEAD"))
    throw new Error(`${t.name} has a merge in progress in <worktree>; finish or abort it first`);
  if (await git(worktree, "status", "--porcelain", "--untracked-files=no"))
    throw new Error(`<worktree> has uncommitted changes; commit or discard them first`);
  const base = await baseBranch(repo, cfg);
  try {
    await git(worktree, "fetch", "origin", base);
  } catch {
  }
  const target = await gitOk(worktree, "rev-parse", "--verify", `refs/remotes/origin/${base}`) ? `origin/${base}` : base;
  const before = await git(worktree, "rev-parse", "HEAD");
  try {
    await heavyGit(cfg, worktree, "merge", "--no-edit", target);
  } catch {
    const files = names(await git(worktree, "diff", "--name-only", "--diff-filter=U"));
    if (!files.length) {
      await abortMerge(worktree);
      throw new Error(`merging ${target} failed without conflicts; see git in <worktree>`);
    }
    const n = num2(t.fm.conflict_round) + 1;
    taskStore.setFields(t.file, { conflict_round: n, updated: ts() });
    taskStore.appendLog(
      t.file,
      `resolve requested by hand: merging ${target} conflicted in ${logNames(files)}; started a resolver (round ${n})`
    );
    event("conflict", t.name, { round: n, files, manual: true });
    try {
      await startResolver(t, cfg, files);
    } catch (e) {
      await abortMerge(worktree);
      throw e;
    }
    return `${t.name}: conflicts in ${logNames(files)}; resolver started (output: .dispatcher/logs/${t.name}.resolve.out.json). The running dispatcher collects it, pushes the branch and queues a new review.`;
  }
  const after = await git(worktree, "rev-parse", "HEAD");
  if (after === before) return `${t.name}: already up to date with ${target}; nothing to resolve`;
  taskStore.appendLog(
    t.file,
    `resolve requested by hand: merged ${target} cleanly into the branch (${after.slice(0, 7)}); the new tip gets a new review`
  );
  let pushed = "not pushed (no PR)";
  if (pr) {
    await pushBranch(worktree, branch);
    const err = await setApprovedLabel(repo, pr, cfg.merge.pr_label, false);
    if (err) taskStore.appendLogOnce(t.file, `could not remove the ${cfg.merge.pr_label} label from PR ${pr}: ${err}`);
    pushed = `pushed to PR ${pr}`;
    taskStore.appendLog(
      t.file,
      `pushed ${branch}; the ${cfg.merge.pr_label} label is off until the new tip is approved`
    );
  }
  return `${t.name}: merged ${target} cleanly (${after.slice(0, 7)}), ${pushed}; the new tip gets a new review`;
}
function heavyGit(cfg, dir, ...args2) {
  setHeavyCap(cfg);
  return runHeavy(() => git(dir, ...args2));
}
var init_merge_conflicts = __esm({
  "packages/sf/src/merge-conflicts.ts"() {
    "use strict";
    init_resolver();
    init_src();
    init_overlap();
    init_lanes();
    init_lib();
    init_merge_util();
  }
});

// packages/sf/src/queue.ts
var QUEUE_FILE;
var init_queue = __esm({
  "packages/sf/src/queue.ts"() {
    "use strict";
    init_lib();
    init_merge();
    QUEUE_FILE = `${STATE}/merge-queue.json`;
  }
});

// packages/sf/src/merge-land.ts
var init_merge_land = __esm({
  "packages/sf/src/merge-land.ts"() {
    "use strict";
    init_src();
    init_overlap();
    init_queue();
    init_lib();
    init_forge2();
    init_resolver();
    init_merge_conflicts();
    init_merge_util();
  }
});

// packages/sf/src/ci.ts
var init_ci = __esm({
  "packages/sf/src/ci.ts"() {
    "use strict";
    init_src();
    init_lib();
    init_forge2();
    init_github();
  }
});

// packages/sf/src/task-add.ts
import fs32 from "node:fs";
import path28 from "node:path";
function parseDraft(text) {
  const out = {};
  let body = text;
  const fm = /^---\n([\s\S]*?)\n---\n?/.exec(text);
  if (fm) {
    body = text.slice(fm[0].length);
    for (const line2 of fm[1].split("\n")) {
      const m = /^([a-z_]+):\s*(.*)$/.exec(line2.trim());
      if (!m) continue;
      const key3 = m[1].replace(/_/g, "-");
      if (!DRAFT_KEYS.includes(key3)) throw new Error(`the draft has an unknown frontmatter key "${m[1]}"`);
      out[key3] = m[2].replace(/\s+#.*$/, "");
    }
  }
  let key2 = null;
  for (const line2 of body.split("\n")) {
    const t = /^# (.+)$/.exec(line2);
    const s = /^## (Goal|Details|Acceptance criteria|Implementation notes)\s*$/.exec(line2);
    if (t && key2 === null) out.title = t[1].trim();
    else if (s) {
      key2 = SECTION_KEYS[s[1]];
      out[key2] = "";
    } else if (key2) out[key2] += `${line2}
`;
  }
  return out;
}
function taskAdd(args2, control, readStdin) {
  const v = {};
  let adhoc = false;
  for (let i = 0; i < args2.length; i++) {
    const m = /^--([a-z-]+)(?:=([\s\S]*))?$/.exec(args2[i]);
    if (!m) throw new Error(`unexpected argument "${args2[i]}"
${taskAddUsage}`);
    const name = m[1];
    if (name === "adhoc") {
      adhoc = true;
      continue;
    }
    if (!FLAGS.includes(name)) throw new Error(`--${name} is not a flag of task add
${taskAddUsage}`);
    const value = m[2] !== void 0 ? m[2] : args2[++i];
    if (value === void 0) throw new Error(`--${name} needs a value`);
    v[name] = v[name] !== void 0 && (name === "depends-on" || name === "touches") ? `${v[name]},${value}` : value;
  }
  if (adhoc === (v.project !== void 0))
    throw new Error(`give exactly one of --project and --adhoc
${taskAddUsage}`);
  if (v.priority !== void 0 && !adhoc) throw new Error("--priority is only for an ad hoc task");
  if (v.file !== void 0) {
    const text2 = v.file === "-" ? readStdin() : fs32.readFileSync(v.file, "utf8");
    for (const [k3, t] of Object.entries(parseDraft(text2))) if (v[k3] === void 0) v[k3] = t;
    if (v.priority !== void 0 && !adhoc) throw new Error('the draft key "priority" is only for an ad hoc task');
  }
  const input = {
    title: v.title ?? "",
    goal: v.goal ?? "",
    details: v.details ?? "",
    acceptance: v.acceptance ?? "",
    ...v.notes !== void 0 ? { notes: v.notes } : {},
    ...v.repo !== void 0 ? { repo: v.repo } : {},
    ...v["depends-on"] !== void 0 ? { depends_on: list2(v["depends-on"]) } : {},
    ...v.touches !== void 0 ? { touches: list2(v.touches) } : {},
    ...v.assignee !== void 0 ? { assignee: v.assignee } : {},
    ...v.check !== void 0 ? { check: v.check } : {},
    ...v.audit !== void 0 ? { audit: v.audit } : {},
    ...v.overlap !== void 0 ? { overlap: v.overlap } : {},
    ...v.merge !== void 0 ? { merge: v.merge } : {}
  };
  const ctx2 = { control };
  if (!adhoc) {
    const ref = v.project;
    const p = listProjects(ctx2).find((x) => x.name === ref || x.id === ref);
    if (!p) throw new Error(`no project "${ref}"`);
    const r2 = addTask(ctx2, p.name, input);
    if (!r2.ok) throw new Error(r2.error);
    return `added ${r2.name}: ${r2.file}`;
  }
  if (v.priority !== void 0 && !["low", "medium", "high", "critical"].includes(v.priority))
    throw new Error("priority is one of low, medium, high, critical");
  const dir = path28.join(control, "tasks");
  const title = slugify(input.title);
  if (!title) throw new Error("title has no letters or digits to build the file name from");
  let max = 0;
  if (fs32.existsSync(dir))
    for (const f of fs32.readdirSync(dir)) {
      const n = /^T(\d{5,})-.*\.md$/.exec(f);
      if (n) max = Math.max(max, Number(n[1]));
    }
  if (max + 1 > 99999) throw new Error("no ad hoc task numbers left");
  const slug = `T${String(max + 1).padStart(5, "0")}-${title}`;
  const stand = {
    name: "",
    dir: control,
    file: "",
    fm: {},
    id: "ADHOC",
    status: "active",
    priority: "medium",
    title: ""
  };
  const r = validateNewTask(ctx2, stand, input, 1);
  if (!r.ok) throw new Error(r.error);
  if (fileTaskStore(ctx2).list().some((t) => t.name === slug))
    throw new Error(`a task named ${slug} exists already`);
  const text = r.text.replace(/^(---\nstatus: todo\n)/, `$1${v.priority ? `priority: ${v.priority}
` : ""}`);
  const file = path28.join(dir, `${slug}.md`);
  try {
    fileTaskStore(ctx2).create(file, text);
  } catch (e) {
    if (e.code === "EEXIST") throw new Error(`a task named ${slug} exists already`);
    throw e;
  }
  return `added ${slug}: ${file}`;
}
var taskAddUsage, FLAGS, list2, SECTION_KEYS, DRAFT_KEYS;
var init_task_add = __esm({
  "packages/sf/src/task-add.ts"() {
    "use strict";
    init_src();
    taskAddUsage = `usage: dispatch.mjs task add (--project <name|ID> | --adhoc) [--priority low|medium|high|critical (ad hoc)]
  (--file <draft.md|-> | --title <t> --goal <text> --details <text> --acceptance <text>)
  [--repo <name|.>] [--depends-on a,b] [--touches a,b] [--assignee human] [--check <cmd>] [--audit <lens>]
  [--overlap serialize|off] [--merge auto|manual]
  A draft file is "# Title" plus "## Goal", "## Details", "## Acceptance criteria" sections, an optional "## Implementation notes" section and an optional
  frontmatter (repo, depends_on, touches, assignee, check, audit, overlap, merge, priority (ad hoc); any other key is refused); flags override it.`;
    FLAGS = [
      "project",
      "file",
      "priority",
      "title",
      "repo",
      "depends-on",
      "touches",
      "assignee",
      "check",
      "audit",
      "overlap",
      "merge",
      "goal",
      "details",
      "acceptance",
      "notes"
    ];
    list2 = (v) => v.replace(/^\[|\]$/g, "").split(",").map((x) => x.trim()).filter(Boolean);
    SECTION_KEYS = {
      Goal: "goal",
      Details: "details",
      "Acceptance criteria": "acceptance",
      "Implementation notes": "notes"
    };
    DRAFT_KEYS = [
      "status",
      "repo",
      "depends-on",
      "touches",
      "assignee",
      "check",
      "audit",
      "overlap",
      "merge",
      "priority"
    ];
  }
});

// packages/sf/src/feedback.ts
var init_feedback = __esm({
  "packages/sf/src/feedback.ts"() {
    "use strict";
    init_ci();
    init_forge2();
    init_lib();
  }
});

// packages/sf/src/ci-heal.ts
var init_ci_heal = __esm({
  "packages/sf/src/ci-heal.ts"() {
    "use strict";
    init_lib();
    init_task_add();
    init_feedback();
    init_ci();
  }
});

// packages/sf/src/merge-ci.ts
var RERUN_WAIT_MS;
var init_merge_ci = __esm({
  "packages/sf/src/merge-ci.ts"() {
    "use strict";
    init_ci();
    init_ci_heal();
    init_forge2();
    init_run();
    init_feedback();
    init_lib();
    init_merge_util();
    RERUN_WAIT_MS = 2 * 60 * 1e3;
  }
});

// packages/sf/src/fanout.ts
var init_fanout = __esm({
  "packages/sf/src/fanout.ts"() {
    "use strict";
    init_lanes();
    init_lib();
  }
});

// packages/sf/src/merge-signals.ts
var PR_STATE_FILE;
var init_merge_signals = __esm({
  "packages/sf/src/merge-signals.ts"() {
    "use strict";
    init_ci();
    init_fanout();
    init_feedback();
    init_forge2();
    init_lib();
    init_merge_land();
    init_merge_ci();
    init_merge_util();
    PR_STATE_FILE = `${STATE}/pr-state.json`;
  }
});

// packages/sf/src/merge-queue.ts
import fs33 from "node:fs";
function loadReleases() {
  try {
    return JSON.parse(fs33.readFileSync(RELEASE_FILE, "utf8")) ?? {};
  } catch {
    return {};
  }
}
function saveReleases(all) {
  fs33.mkdirSync(STATE, { recursive: true });
  fs33.writeFileSync(`${RELEASE_FILE}.tmp`, JSON.stringify(all));
  fs33.renameSync(`${RELEASE_FILE}.tmp`, RELEASE_FILE);
}
async function releaseTask(ref, cfg) {
  const t = taskStore.list(WITH_GARDENER).find((x) => x.name === ref);
  if (!t) throw new Error(`no task "${ref}"`);
  const { branch, pr } = t.fm;
  const repo = repoOf(t);
  if (t.fm.status !== "review") throw new Error(`${t.name} is ${t.fm.status}, not review`);
  if (!pr || !branch || !repo) throw new Error(`${t.name} has no PR to merge`);
  const liveKinds = ["builders", "reviewers", "resolvers"].filter((k3) => live2(k3, t.name));
  if (liveKinds.length) throw new Error(`${t.name} has a live agent (${liveKinds.join(", ")}); stop it first`);
  if (t.fm.review_verdict !== "approved") throw new Error(`${t.name} is not approved by the reviewer`);
  if (!fs33.existsSync(repo) || !await gitOk(repo, "rev-parse", "--verify", `refs/heads/${branch}`))
    throw new Error(`${t.name} has no local branch ${branch}`);
  if (t.fm.reviewed_sha !== await git(repo, "rev-parse", branch))
    throw new Error(`${t.name} is not approved at its current tip`);
  const manual = mergeModeOf(t, cfg) !== "auto";
  const hits = manual ? [] : await protectedHits(t, cfg, repo, branch, await baseBranch(repo, cfg));
  if (!manual && !hits.length) throw new Error(`${t.name} is not held: the dispatcher merges it by itself`);
  if (isReleased(t.name)) return `${t.name}: already released; the dispatcher lands it on its next pass`;
  saveReleases({ ...loadReleases(), [t.name]: { at: ts() } });
  taskStore.appendLog(
    t.file,
    `merge released by a person (${manual ? "merge: manual" : `protected path(s) ${logNames(hits)}`}); the dispatcher lands it on its next pass`
  );
  return `${t.name}: released; the dispatcher lands PR ${pr} on its next pass`;
}
var RELEASE_FILE, isReleased;
var init_merge_queue = __esm({
  "packages/sf/src/merge-queue.ts"() {
    "use strict";
    init_forge2();
    init_src();
    init_queue();
    init_lib();
    init_merge_ci();
    init_merge_conflicts();
    init_merge_land();
    init_merge_signals();
    init_merge_util();
    RELEASE_FILE = `${STATE}/merge-release.json`;
    isReleased = (task) => task in loadReleases();
  }
});

// packages/sf/src/merge.ts
var init_merge = __esm({
  "packages/sf/src/merge.ts"() {
    "use strict";
    init_merge_util();
    init_merge_conflicts();
    init_merge_land();
    init_merge_ci();
    init_merge_signals();
    init_merge_queue();
  }
});

// packages/sf/src/passerror.ts
import fs34 from "node:fs";
import path29 from "node:path";
function readPassError(file = ERROR_FILE) {
  try {
    const e = JSON.parse(fs34.readFileSync(file, "utf8"));
    return typeof e?.count === "number" ? e : null;
  } catch {
    return null;
  }
}
var ERROR_FILE, passErrorLine;
var init_passerror = __esm({
  "packages/sf/src/passerror.ts"() {
    "use strict";
    init_lib();
    ERROR_FILE = path29.join(STATE, "error.json");
    passErrorLine = (e) => `dispatcher pass failed ${e.count} time${e.count === 1 ? "" : "s"} in a row (last ${e.at}): ${e.message}`;
  }
});

// packages/sf/src/control-sync.ts
import fs35 from "node:fs";
import path30 from "node:path";
function readControlSync(dir) {
  try {
    const v = JSON.parse(fs35.readFileSync(controlSyncFile(dir), "utf8"));
    return v && typeof v.last_attempt === "string" ? v : null;
  } catch {
    return null;
  }
}
function controlSyncLine(s) {
  const when = s.last_ok ? `last synced ${s.last_ok.slice(0, 16).replace("T", " ")}` : "never synced yet";
  if (s.problem) return { text: `factory folder not synced (${when}): ${s.problem}`, needsYou: true };
  return { text: `factory folder ${when}`, needsYou: false };
}
var controlSyncFile;
var init_control_sync = __esm({
  "packages/sf/src/control-sync.ts"() {
    "use strict";
    init_lib_run();
    controlSyncFile = (dir) => path30.join(dir, ".dispatcher", "control-sync.json");
  }
});

// packages/sf/src/view-notify.ts
function reviewAlert(task, verdict) {
  const id = shortId(task);
  if (verdict === "approved") return `\u2713 ${id} approved`;
  if (verdict === "changes_requested") return `\u270E ${id} changes requested`;
  if (verdict === "failed") return `\u2717 ${id} review failed`;
  return `${id} review finished`;
}
function ciHealLine(e) {
  const task = shortId(String(e.task));
  const sig2 = e.signature ? ` (${clean2(String(e.signature))})` : "";
  switch (e.type) {
    case "ci_verdict":
      return `CI verdict ${clean2(String(e.verdict))} for ${task}: ${clean2(String(e.why ?? ""))}`;
    case "ci_heal_rerun":
      return `CI re-ran failed jobs of ${task} for free (${clean2(String(e.verdict))}, re-run ${Number(e.rerun) || 1})`;
    case "ci_heal_fix_filed":
      return `CI fix task filed for ${clean2(String(e.for ?? task))}${sig2}, mode ${clean2(String(e.mode))}: ${task}`;
    case "ci_heal_waiting":
      return `${task} waits on CI fix task ${clean2(String(e.fix))}${sig2}`;
    case "ci_heal_retry":
      return `${task} retried once after CI fix task ${clean2(String(e.fix))} was done${sig2}`;
    case "ci_format_round":
      return `CI is red on ${task} only for formatting: sent back with the formatter diff, ${Number(e.free) ? "free round" : "counted round"} ${Number(e.round) || 1}`;
    case "review_recovered":
      return `${task} sent back for rework round ${Number(e.round) || 1}${Number(e.limit) ? ` of ${Number(e.limit)}` : ""}: its last review requested changes${e.sha ? ` on ${clean2(String(e.sha))}` : ""} and no agent was working on it`;
    default:
      return null;
  }
}
function ciHealAlerts(events, rows, now) {
  const latest = /* @__PURE__ */ new Map();
  for (const e of events) {
    if (!CI_HEAL_EVENTS.includes(String(e.type)) || now - e.t > ALERT_TTL_MS) continue;
    const text = ciHealLine(e);
    const task = String(e.type === "ci_heal_fix_filed" && e.for ? e.for : e.task);
    if (!text || movedOn(rows.find((r) => r.name === task)?.status)) continue;
    latest.set(task, { task, text, at: e.t });
  }
  return [...latest.values()].sort((a, b) => a.at - b.at);
}
function parseEvents(text) {
  const out = [];
  for (const l of typeof text === "string" ? text.split("\n") : text) {
    if (!l) continue;
    try {
      const e = JSON.parse(l);
      if (e && typeof e === "object" && typeof e.task === "string" && typeof e.t === "number") out.push(e);
    } catch {
    }
  }
  return out;
}
function createNotifier() {
  const seen = /* @__PURE__ */ new Set();
  let primed = false;
  let prevYours = /* @__PURE__ */ new Set();
  const turns = /* @__PURE__ */ new Map();
  return {
    next(rows, events) {
      const found = [];
      for (const e of events) {
        const task = String(e.task);
        if (e.type === "status" && e.to === "blocked")
          found.push({
            key: `blocked:${task}:${e.t}`,
            kind: "blocked",
            task,
            message: `${task} is blocked`,
            alert: `${task} is blocked`,
            alertKey: `blocked:${task}`,
            at: e.t
          });
        else if (e.type === "reviewer_finished")
          found.push({
            key: `review:${task}:${e.t}`,
            kind: "review",
            task,
            message: `review finished: ${task}`,
            alert: reviewAlert(task, rows.find((r) => r.name === task)?.verdict ?? ""),
            alertKey: `review:${task}`,
            at: e.t
          });
        else if (e.type === "auditor_finished")
          found.push({
            key: `audit:${task}:${e.t}`,
            kind: "audit",
            task,
            message: `audit finished: ${task}`,
            alert: `${shortId(task)} audit finished`,
            alertKey: `audit:${task}`,
            at: e.t
          });
      }
      const yours = new Set(rows.filter((r) => r.assignee === "human" && r.stage === "you").map((r) => r.name));
      for (const name of yours)
        if (!prevYours.has(name)) {
          const n = (turns.get(name) ?? 0) + 1;
          turns.set(name, n);
          found.push({
            key: `human:${name}:${n}`,
            kind: "human",
            task: name,
            message: `${name} needs you`,
            alert: `${name} needs you`,
            alertKey: `human:${name}`,
            at: Date.now()
          });
        }
      prevYours = yours;
      const out = [];
      for (const n of found) {
        if (!seen.has(n.key)) {
          seen.add(n.key);
          out.push(n);
        }
      }
      const first = !primed;
      primed = true;
      return first ? [] : out;
    }
  };
}
var shortId, ALERT_TTL_MS, movedOn, CI_HEAL_EVENTS;
var init_view_notify = __esm({
  "packages/sf/src/view-notify.ts"() {
    "use strict";
    init_view_format();
    shortId = (name) => /^[A-Za-z][A-Za-z0-9]*-\d+/.exec(name)?.[0] ?? name;
    ALERT_TTL_MS = 36e5;
    movedOn = (status) => status === "done" || status === "cancelled" || status === "merged";
    CI_HEAL_EVENTS = [
      "ci_verdict",
      "ci_heal_rerun",
      "ci_heal_fix_filed",
      "ci_heal_waiting",
      "ci_heal_retry",
      "ci_format_round",
      "review_recovered"
    ];
  }
});

// packages/sf/src/view-gardener.ts
function openGardenerPrs(tasks) {
  return tasks.filter((t) => t.source === "gardener" && t.fm.status === "review" && String(t.fm.pr ?? "").trim() !== "").map((t) => ({ task: t.name, pr: String(t.fm.pr).trim() }));
}
var init_view_gardener = __esm({
  "packages/sf/src/view-gardener.ts"() {
    "use strict";
  }
});

// packages/sf/src/view-weekly.ts
function weeklySummary(events, owner, now, count = 12) {
  const last = weekStart(now);
  const starts = Array.from({ length: count }, (_, i) => last - (count - 1 - i) * 7 * DAY);
  const idx = (t) => starts.indexOf(weekStart(t));
  const weeks = starts.map((s) => ({
    week: new Date(s).toISOString().slice(0, 10),
    done: 0,
    merged: 0,
    usd: 0,
    firstPass: 0,
    firstPassRate: 0
  }));
  const reworked = new Set(events.filter((e) => e.type === "sent_back" && e.reason !== "conflict").map((e) => e.task));
  const perProject = /* @__PURE__ */ new Map();
  const dayMap = /* @__PURE__ */ new Map();
  const perProjectDay = /* @__PURE__ */ new Map();
  let first = Infinity;
  for (const e of events) {
    const t = e.t;
    const i = idx(t);
    if (i < 0) continue;
    first = Math.min(first, i);
    const w = weeks[i];
    const dk = new Date(t).toISOString().slice(0, 10);
    const d = e.usage?.cost_usd;
    const hasCost = typeof d === "number" && Number.isFinite(d);
    let ds = dayMap.get(dk);
    if (!ds && (e.type === "done" || hasCost)) dayMap.set(dk, ds = { day: dk, done: 0, usd: 0 });
    if (e.type === "done") {
      w.done++;
      if (ds) ds.done++;
      if (e.via === "merged_by_dispatcher" || e.via === "merged_by_person") w.merged++;
      if (!reworked.has(e.task)) w.firstPass++;
    }
    if (typeof d === "number" && Number.isFinite(d)) {
      w.usd += d;
      if (ds) ds.usd += d;
      const id = owner.get(String(e.task)) ?? "";
      let a = perProject.get(id);
      if (!a) perProject.set(id, a = starts.map(() => 0));
      a[i] = (a[i] ?? 0) + d;
      let m = perProjectDay.get(id);
      if (!m) perProjectDay.set(id, m = /* @__PURE__ */ new Map());
      m.set(dk, (m.get(dk) ?? 0) + d);
    }
  }
  for (const w of weeks) w.firstPassRate = w.done ? w.firstPass / w.done : 0;
  const from = Number.isFinite(first) ? first : weeks.length;
  const days = [...dayMap.values()].sort((a, b) => a.day.localeCompare(b.day)).slice(-14);
  const sorted = (m) => [...m].sort(([a], [b]) => a.localeCompare(b));
  return {
    weeks: weeks.slice(from),
    costPerProject: sorted(perProject).map(([project, usd3]) => ({ project, usd: usd3.slice(from) })),
    days,
    costPerProjectDay: sorted(perProjectDay).map(([project, m]) => ({
      project,
      usd: days.map((d) => m.get(d.day) ?? 0)
    }))
  };
}
var DAY, weekStart, windowStart;
var init_view_weekly = __esm({
  "packages/sf/src/view-weekly.ts"() {
    "use strict";
    DAY = 864e5;
    weekStart = (t) => {
      const d = Math.floor(t / DAY) * DAY;
      return d - (new Date(d).getUTCDay() + 6) % 7 * DAY;
    };
    windowStart = (now, count = 12) => weekStart(now) - (count - 1) * 7 * DAY;
  }
});

// packages/sf/src/eta-input.ts
function finishedFromEvents(lines, tasks) {
  const byTask = /* @__PURE__ */ new Map();
  for (const l of lines) {
    let e;
    try {
      e = JSON.parse(l);
    } catch {
      continue;
    }
    if (!e || typeof e !== "object" || !e.task || typeof e.type !== "string") continue;
    let a = byTask.get(e.task);
    if (!a) byTask.set(e.task, a = []);
    a.push(e);
  }
  const file = new Map(tasks.map((t) => [t.name, t]));
  const ms2 = (e) => typeof e.wall_ms === "number" && e.wall_ms >= 0 ? [e.wall_ms] : [];
  const out = [];
  for (const [name, ev] of byTask) {
    const done = ev.filter((e) => e.type === "done").at(-1);
    if (!done || typeof done.t !== "number") continue;
    const t = file.get(name);
    out.push({
      name,
      assignee: t && isHuman(t) ? "human" : void 0,
      project: t?.project?.id,
      builderRunsMs: ev.filter((e) => e.type === "worker_finished" || e.type === "builder_finished").flatMap(ms2),
      reviewRunsMs: ev.filter((e) => e.type === "reviewer_finished").flatMap(ms2),
      rounds: ev.filter((e) => e.type === "sent_back" && e.reason !== "conflict").length,
      usd: ev.reduce((s, e) => s + (typeof e.usage?.cost_usd === "number" ? e.usage.cost_usd : 0), 0),
      finishedAt: done.t
    });
  }
  return out;
}
function gatherEstimateInput(cfg = loadConfig2(), now = Date.now(), lines = readEventLines().lines, all = taskStore.list()) {
  const projects = listProjects2();
  const spent = /* @__PURE__ */ new Map();
  const finished = finishedFromEvents(lines, all);
  for (const f of finished) if (f.project) spent.set(f.project, (spent.get(f.project) ?? 0) + (f.usd ?? 0));
  const pending = all.filter((t) => PENDING.has(String(t.fm.status)));
  const tasks = pending.map((t) => {
    const status = String(t.fm.status);
    const dependsOn = depRefs(t).map((r) => resolveDep(all, r)?.name ?? r);
    const et = {
      name: t.name,
      project: t.project?.id,
      dependsOn,
      touches: list3(t.fm.touches),
      repo: t.fm.repo ? String(t.fm.repo) : void 0
    };
    if (status in REMAINING) et.inProgress = { remaining: REMAINING[status] };
    if (isHuman(t)) et.human = true;
    else if (status === "blocked") et.hold = `blocked: ${String(t.fm.blocked_reason ?? "needs a person")}`;
    else if (mergeModeOf(t, cfg) === "manual") et.manualMerge = true;
    return et;
  });
  const estProjects = projects.map((p) => ({
    id: p.id,
    paused: p.fm.status === "paused",
    maxUsd: typeof p.fm.max_usd === "number" ? p.fm.max_usd : null,
    spentUsd: spent.get(p.id) ?? 0
  }));
  const hold = activeHold(cfg);
  return {
    tasks,
    projects: estProjects,
    finished,
    limits: {
      maxWorkers: Math.min(cfg.dispatcher.max_parallel_workers, cfg.workers.max_parallel_builders ?? Infinity),
      maxReviewers: cfg.reviewer.max_parallel_reviewers,
      overlap: cfg.scheduler.overlap
    },
    defaultMaxUsd: cfg.budget.default_max_usd ?? null,
    usageLimitWaits: hold ? [{ reason: hold.why, until: hold.until }] : [],
    now
  };
}
var REMAINING, PENDING, list3;
var init_eta_input = __esm({
  "packages/sf/src/eta-input.ts"() {
    "use strict";
    init_lib();
    init_prune();
    init_human();
    init_run();
    REMAINING = { doing: 0.5, review: 0.2 };
    PENDING = /* @__PURE__ */ new Set(["todo", "doing", "review", "blocked"]);
    list3 = (v) => Array.isArray(v) ? v.map(String) : v ? [String(v)] : [];
  }
});

// packages/sf/src/view-estimate.ts
function summarizeEstimate(e, statuses) {
  const noData = e.status === "no-data";
  const projects = {};
  for (const p of e.projects) {
    const st = statuses.get(p.project) ?? "active";
    const idle = st !== "active";
    const cut = noData || idle;
    projects[p.project] = {
      noData,
      timeSeconds: cut ? null : secs(p.timeMs),
      usd: cut ? null : p.usd,
      stoppedByBudget: !cut && p.stoppedByBudget,
      needsPeople: p.waits.length > 0,
      waits: p.waits.length
    };
  }
  return {
    all: {
      noData,
      timeSeconds: secs(e.timeMs),
      usd: noData ? null : e.usd,
      stoppedByBudget: !noData && e.projects.some((p) => p.stoppedByBudget && (statuses.get(p.project) ?? "active") === "active"),
      needsPeople: e.waits.length > 0,
      waits: e.waits.length
    },
    projects
  };
}
function viewEstimate(statuses, now, compute = () => estimateEta(gatherEstimateInput(void 0, now, lines, tasks)), lines, tasks) {
  try {
    return summarizeEstimate(compute(), statuses);
  } catch {
    return null;
  }
}
var secs;
var init_view_estimate = __esm({
  "packages/sf/src/view-estimate.ts"() {
    "use strict";
    init_src();
    init_eta_input();
    secs = (r) => r ? {
      optimistic: Math.round(r.optimistic / 1e3),
      pessimistic: Math.round(r.pessimistic / 1e3)
    } : null;
  }
});

// packages/sf/src/view-build.ts
import fs36 from "node:fs";
import path31 from "node:path";
function sectionText(file, heading) {
  const lines = readText(file).split("\n");
  const out = [];
  let inside = false;
  for (const l of lines) {
    if (/^## /.test(l)) {
      if (inside) break;
      inside = l.slice(3).trim() === heading;
    } else if (inside) out.push(l);
  }
  return out.join("\n").trim();
}
function metricsByTask() {
  const by = /* @__PURE__ */ new Map();
  const total = { work: 0, turns: 0, in: 0, out: 0, usd: 0 };
  for (const l of readText(path31.join(STATE, "metrics.tsv")).split("\n")) {
    const f = l.split("	");
    if (f.length < 7) continue;
    const m = {
      work: Number(f[2]) + Number(f[3]),
      turns: Number(f[4]),
      in: Number(f[5]),
      out: Number(f[6]),
      usd: Number(f[12]) || 0
    };
    by.set(clean2(f[0]), m);
    total.work += m.work;
    total.turns += m.turns;
    total.in += m.in;
    total.out += m.out;
    total.usd += m.usd;
  }
  return { by, total };
}
function reviewOf(text) {
  const rounds = (() => {
    try {
      return parseReview(text);
    } catch {
      return [];
    }
  })();
  const c = reviewCounts(rounds);
  return { mustFix: c.mustFix, nits: c.nits, rounds };
}
function planningFor(name, now) {
  const r = readRecord("planners", name);
  return r && r.started && isAlive(r) ? age(Math.floor((now - r.started) / 1e3)) : "";
}
function heldReason(t, cfg) {
  const hold = clean2(String(t.fm.human_hold ?? ""));
  if (hold) return hold;
  if (t.fm.human_merge) return "protected path";
  return mergeMode(t, cfg) !== "auto" ? "merge: manual" : "";
}
function describe2(t, p, now, mtime, cfg) {
  const fm = t.fm;
  const a = age((now - mtime) / 1e3);
  const started = (kind) => {
    const r = readRecord(kind, t.name);
    return r && r.started ? Math.floor((now - r.started) / 1e3) : null;
  };
  switch (p.phase) {
    case "building": {
      const run2 = started("builders") ?? started("workers");
      const s = run2 != null ? `working ${age(run2)}` : "starting";
      return fm.rework_round ? `rework ${fm.rework_round} \xB7 ${s}` : s;
    }
    case "reviewing": {
      const run2 = started("reviewers");
      return run2 != null ? `reviewing ${age(run2)}` : "reviewing";
    }
    case "approved_waiting_merge": {
      const why = heldReason(t, cfg);
      return why ? `approved \xB7 held for you \xB7 ${why} \xB7 ${a}` : `approved \xB7 merging \xB7 ${a}`;
    }
    case "rework_queued":
      return fm.status === "review" ? `rework queued \xB7 ${a}` : p.reason === "ci" ? phaseLabel(p) : `${p.reason === "human" ? "\u270E feedback \xB7 " : ""}rework ${fm.rework_round} queued`;
    case "awaiting_ci":
      return `awaiting CI \xB7 ${a}`;
    case "awaiting_review":
      return fm.review_verdict === "failed" ? `review failed \xB7 ${a}` : `awaiting review \xB7 ${a}`;
    case "resolving":
      return `\u26A0 ${phaseLabel(p)}`;
    case "done":
      return null;
    default:
      return phaseLabel(p);
  }
}
function buildView(now = Date.now()) {
  const cfg = loadConfig2();
  const beat = Number(readText(BEAT).trim());
  const heartbeatAge = Number.isFinite(beat) && beat > 0 ? Math.floor(now / 1e3 - beat) : -1;
  const running = heartbeatAge >= 0 && heartbeatAge <= HEARTBEAT_FRESH_S;
  const paused = cfg.dispatcher.paused === true;
  const { by, total } = metricsByTask();
  const agentCounts = liveAgentCounts();
  const tasks = listTasksWithText();
  const prStates = readPrStates();
  const inflight = readFootprints();
  const logOf2 = (t) => {
    let sec = "";
    let last = "";
    for (const line2 of (t.text ?? "").split("\n")) {
      if (line2.startsWith("## ")) sec = line2;
      else if (sec === "## Log" && line2.startsWith("- ")) last = line2;
    }
    return clean2(last.replace(/^- [0-9-]+ [0-9:]+ /, ""));
  };
  let checkResults = {};
  try {
    checkResults = JSON.parse(readText(CHECK_RESULTS));
  } catch {
  }
  const humanLines = [];
  const RANK = {
    doing: 1,
    review: 2,
    blocked: 3,
    todo: 4,
    done: 6,
    cancelled: 7
  };
  const rows = tasks.map((t) => {
    const st = String(t.fm.status ?? "");
    const unmet = depRefs(t).filter((d) => resolveDep(tasks, d)?.fm.status !== "done").map(short).join(",");
    let mtime = 0;
    try {
      mtime = fs36.statSync(t.file).mtimeMs;
    } catch {
    }
    const m = by.get(t.name);
    const last = logOf2(t);
    const ph = phaseOf(t, { tasks, cfg, prStates, inflight, now });
    let info = describe2(t, ph, now, mtime, cfg);
    if (ph.phase === "blocked")
      info = `! ${t.fm.blocked_reason ? `[${clean2(String(t.fm.blocked_reason))}] ` : ""}${t.fm.blocked_detail ? clean2(String(t.fm.blocked_detail)) : last}`;
    else if (st === "todo" && t.project && t.project.status === "paused") info = "project paused";
    else if (ph.phase === "done") info = m && m.work > 0 ? `took ${age(m.work / 1e3)}` : "";
    else if (info == null) info = st;
    const overlap = overlapMode(t, cfg);
    if (overlap === "off" && (t.fm.overlap != null || t.project?.fm.overlap != null) && st !== "done" && st !== "cancelled")
      info = info ? `${info} \xB7 overlap off` : "overlap off";
    const conflict = ph.phase === "resolving" ? ph.resolverRunning ? "resolving" : "conflicts" : "";
    if (t.fm.audit)
      info = info ? `${info} \xB7 ${auditNote(t.file, String(t.fm.audit), t.text ?? "")}` : auditNote(t.file, String(t.fm.audit), t.text ?? "");
    const yours = ph.phase === "human_step";
    if (yours) {
      const id = (/^[A-Za-z]+-\d+/.exec(t.name) || [t.name])[0];
      const failing = t.fm.check && t.name in checkResults ? checkResults[t.name] : void 0;
      humanLines.push({
        name: t.name,
        text: clean2(
          `${id} needs you: ${t.title || t.name} \xB7 /sf:task:done ${id}${t.fm.check ? ` \xB7 check: ${String(t.fm.check)}` : ""}${failing === NOT_ALLOWED ? ` \xB7 ${failing}` : failing != null ? ` \xB7 check failing${failing ? `: ${failing}` : ""}` : ""}`
        )
      });
      info = t.project && t.project.status === "paused" ? "project paused" : "your turn";
    }
    return {
      name: clean2(t.name),
      project: t.project ? clean2(t.project.id) : "",
      status: st,
      phase: ph.phase,
      stage: yours ? "you" : st,
      assignee: isHuman(t) ? "human" : "agent",
      rank: yours ? 0 : st === "todo" && unmet ? 5 : RANK[st] ?? 9,
      conflict,
      humanMerge: clean2(String(t.fm.human_merge ?? "")),
      verdict: clean2(t.fm.review_verdict ?? ""),
      merge: clean2(mergeMode(t, cfg)),
      overlap,
      unmet,
      last: st === "blocked" && t.fm.blocked_detail ? clean2(String(t.fm.blocked_detail)) : last,
      blockedReason: st === "blocked" ? clean2(String(t.fm.blocked_reason ?? "")) : "",
      info: clean2(info),
      stats: m && m.turns > 0 ? `${m.turns}t ${usd(m.usd)}` : "",
      workSeconds: m ? m.work / 1e3 : 0,
      review: reviewOf(t.text ?? ""),
      records: recordsOf(t.file, t.text ?? "")
    };
  }).sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));
  const eventLines = readEventLines(VIEW_SKIP).lines;
  const events = parseEvents(linesSince(eventLines, windowStart(typeof now === "number" ? now : Date.now())));
  const logText = readTail(LOG);
  const logLinesAll = logText.split("\n");
  const logTail2 = logLinesAll.filter((l) => l.trim()).slice(-20).map(clean2);
  const attention = [];
  const attentionItems = [];
  const addAttention = (text, action, target = "", kind = target ? "task" : "", front = false) => {
    const pr = kind === "task" ? clean2(String(tasks.find((t) => t.name === target)?.fm.pr ?? "")) : "";
    const id = kind === "task" ? (/^[A-Za-z]+-\d+/.exec(target) || [target])[0] : target;
    const prNumber2 = /\/pulls?\/(\d+)/.exec(pr)?.[1] ?? "";
    const lead = [target, id, ...kind === "project" ? [listProjects2().find((p) => p.id === target)?.name ?? ""] : []].filter(Boolean).sort((a, b) => b.length - a.length).find((l) => text.startsWith(l));
    const title = lead ? text.slice(lead.length).replace(/^[\s:,]+/, "") : text;
    const item = { text, action, kind, target, pr, id, prNumber: prNumber2 ? `#${prNumber2}` : "", title };
    if (front) {
      attention.unshift(text);
      attentionItems.unshift(item);
    } else {
      attention.push(text);
      attentionItems.push(item);
    }
  };
  for (const h of humanLines) addAttention(h.text, "do", h.name);
  const notes = [];
  for (const r of rows) {
    if (r.status === "blocked")
      addAttention(`${r.name} blocked${r.blockedReason ? ` (${r.blockedReason})` : ""}: ${r.last}`, "unblock", r.name);
    if (r.status !== "review") continue;
    const noRun = String(tasks.find((t) => t.name === r.name)?.fm.ci_no_run ?? "");
    if (noRun && noRun !== "none")
      addAttention(`${r.name}: CI did not run on ${clean2(noRun.slice(0, 7))}`, "review", r.name);
    if (r.verdict === "approved" && r.humanMerge)
      addAttention(
        `${r.name} approved, ${r.merge !== "auto" ? "merge: manual and " : ""}touches protected paths (${r.humanMerge}): merge it by hand`,
        "merge",
        r.name
      );
    else if (r.verdict === "approved" && r.merge !== "auto")
      addAttention(`${r.name} approved, held for you: merge it by hand`, "merge", r.name);
    else if (/not pushed, needs a person: run `task push /.test(r.last))
      addAttention(
        `${r.name}: PR head was not written by the factory; ${r.last.replace(/^.*needs a person: /, "")}`,
        "review",
        r.name
      );
    else if (r.verdict === "failed")
      addAttention(`${r.name}: review failed, read its ## Review and Log`, "review", r.name);
    else if (r.verdict === "approved") {
      const mine = logLinesAll.filter((l) => l.includes(`${r.name}:`)).slice(-4).map(clean2);
      let streak = 0;
      for (const l of mine) streak = l.includes("waiting to merge") ? streak + 1 : 0;
      const why = (mine[mine.length - 1] || "").split("waiting to merge: ")[1] ?? "";
      if (streak >= 2) addAttention(`${r.name} approved, still cannot merge: ${why}`, "merge", r.name);
      else if (streak === 1) notes.push(`${r.name} approved, merge waiting (retries next pass): ${why}`);
    }
  }
  for (const a of ciHealAlerts(events, rows, typeof now === "number" ? now : Date.now()))
    addAttention(a.text, "review", a.task);
  const active = rows.filter(
    (r) => r.status === "doing" || r.status === "review" || r.status === "todo" && !r.unmet
  ).length;
  const hold = activeHold(cfg);
  if (hold) addAttention(`${hold.why}: no new agents until ${hhmm(hold.until ?? 0)}`, "dispatcher");
  const passError = readPassError();
  if (passError) addAttention(passErrorLine(passError), "dispatcher", "", "", true);
  const sync = readControlSync(CONTROL);
  if (sync) {
    const l = controlSyncLine(sync);
    if (l.needsYou) addAttention(clean2(l.text), "dispatcher");
    else notes.push(l.text);
  }
  const restartFailed = restartFailure(path31.join(STATE, "restart.json"), LOG, running, now);
  if (restartFailed) addAttention(clean2(restartFailed.join(" | ")), "dispatcher", "", "", true);
  if (paused) addAttention("dispatcher is paused (dispatcher.paused in config.yml)", "dispatcher");
  else if (!running && active > 0) addAttention("dispatcher is not running, work is waiting", "dispatcher");
  const openProjects = new Set(
    listProjects2().filter((p) => ["active", "paused", "draft", "planning"].includes(p.status)).map((p) => p.id)
  );
  const openRows = rows.filter((r) => !r.project || openProjects.has(r.project));
  const n = (s) => openRows.filter((r) => r.status === s).length;
  const tally = (rs) => {
    const c = (s) => rs.filter((r) => r.status === s).length;
    return {
      total: rs.length - c("cancelled"),
      doing: c("doing"),
      review: c("review"),
      blocked: c("blocked"),
      todo: c("todo"),
      done: c("done"),
      cancelled: c("cancelled")
    };
  };
  const byDay = spendByDay(eventLines, tasks);
  const days = (id) => [...byDay.get(id) ?? []].sort(([a], [b]) => a.localeCompare(b)).map(([day, dollars]) => ({ day, usd: dollars }));
  const tokenSpend = projectSpend(eventLines, tasks);
  const costOf = (id, maxUsd, maxTokens = null) => {
    const perDay = days(id);
    const spend = perDay.reduce((a, d) => a + d.usd, 0);
    return {
      usd: spend,
      maxUsd,
      tokens: tokenSpend.get(id)?.tokens ?? 0,
      maxTokens,
      remaining: maxUsd == null ? null : Math.max(0, maxUsd - spend),
      share: maxUsd == null ? null : spend / maxUsd,
      perDay
    };
  };
  const projects = listProjects2().map((p) => ({
    cost: costOf(
      p.id,
      projectUsdLimit(p, cfg.budget.default_max_usd),
      projectLimit(p, cfg.budget.default_max_tokens)
    ),
    id: clean2(p.id),
    name: clean2(p.name),
    status: clean2(p.status),
    priority: p.priority,
    planning: planningFor(p.name, now),
    counts: tally(rows.filter((r) => r.project === p.id)),
    workSeconds: rows.filter((r) => r.project === p.id).reduce((a, r) => a + r.workSeconds, 0),
    goal: sectionText(p.file, "Goal"),
    milestones: sectionText(p.file, "Milestones")
  })).sort(
    (a, b) => PRIORITIES.indexOf(b.priority) - PRIORITIES.indexOf(a.priority) || a.name.localeCompare(b.name)
  );
  const ready = projects.filter((p) => p.status === "active" && p.counts.total > 0 && p.counts.done === p.counts.total);
  const spent = projectSpend(eventLines, tasks);
  for (const p of listProjects2()) {
    const usdLimit = projectUsdLimit(p, cfg.budget.default_max_usd);
    const dollars = spent.get(p.id)?.usd ?? 0;
    if (p.status === "paused" && usdLimit != null && dollars >= usdLimit)
      addAttention(
        `${clean2(p.name)} paused: dollar budget reached (${usd(dollars)} of ${usd(usdLimit)}); raise max_usd in its project.md, then /sf:project:resume ${clean2(p.id)}`,
        "resume",
        p.id,
        "project"
      );
    const limit = projectLimit(p, cfg.budget.default_max_tokens);
    const n2 = spent.get(p.id)?.tokens ?? 0;
    if (p.status === "paused" && limit != null && n2 >= limit)
      addAttention(
        `${clean2(p.name)} paused: token budget reached (${n2} of ${limit}); raise max_tokens in its project.md, then /sf:project:resume ${clean2(p.id)}`,
        "resume",
        p.id,
        "project"
      );
  }
  if (ready.length === 1) {
    const p = ready[0];
    addAttention(`${p.name} complete: close it with /sf:project:done ${p.id}`, "close", p.id, "project");
  } else if (ready.length > 1)
    addAttention(`${ready.length} projects ready to close: ${ready.map((p) => p.id).join(", ")}`, "close");
  const adhoc = rows.filter((r) => !r.project);
  if (adhoc.length)
    projects.push({
      cost: costOf("", null),
      id: "",
      name: "ad hoc",
      status: "active",
      priority: "",
      planning: "",
      counts: tally(adhoc),
      workSeconds: adhoc.reduce((a, r) => a + r.workSeconds, 0),
      goal: "",
      milestones: ""
    });
  const reviewing = rows.filter((r) => r.status === "review" && r.verdict === "pending").length;
  const heldPrs = rows.filter((r) => r.status === "review" && r.verdict === "approved" && (r.humanMerge || r.merge !== "auto")).map((r) => {
    const t = tasks.find((x) => x.name === r.name);
    const fm = t?.fm ?? {};
    return {
      task: r.name,
      project: r.project,
      pr: clean2(String(fm.pr ?? "")),
      ci: clean2(String(fm.ci_state ?? "")),
      verdict: r.verdict,
      why: clean2(String(fm.human_hold ?? "")) || (r.humanMerge ? "protected path" : "merge: manual"),
      paths: r.humanMerge,
      queued: isReleased(r.name)
    };
  });
  const usageHold = limitHold();
  const estimate = viewEstimate(
    new Map(listProjects2().map((p) => [p.id, p.status])),
    typeof now === "number" ? now : Date.now(),
    void 0,
    eventLines,
    tasks
  );
  return {
    at: now,
    usageLimits: readUsage(now),
    usageHold: usageHold ? hhmm(usageHold.until) : "",
    box: readBox(cfg.dispatcher.min_free_mb ?? 0),
    statusLine: {
      diskWarnMb: cfg.status_line.disk_warn_mb,
      diskAlertMb: cfg.status_line.disk_alert_mb,
      usage7dPct: cfg.status_line.usage_7d_pct
    },
    running,
    paused,
    heartbeatAge,
    maxAgents: String(cfg.dispatcher.max_parallel_workers ?? "?"),
    builders: rows.filter((r) => r.status === "doing").length,
    reviewers: reviewing,
    agents: {
      ...agentCounts,
      total: Object.values(agentCounts).reduce((a, b) => a + b, 0)
    },
    counts: {
      total: openRows.length - n("cancelled"),
      cancelled: n("cancelled"),
      doing: n("doing"),
      review: n("review"),
      blocked: n("blocked"),
      todo: n("todo"),
      done: n("done")
    },
    ideas: ideaCounts(CONTROL),
    projects: estimate ? projects.map((p) => ({
      ...p,
      estimate: estimate.projects[p.id] ?? null
    })) : projects,
    estimate,
    rows,
    heldPrs,
    gardenerPrs: openGardenerPrs(tasks).map((g) => ({ task: g.task, pr: clean2(g.pr) })),
    weekly: weeklySummary(
      events,
      new Map([
        ...tasks.filter((t) => t.project).map((t) => [t.name, t.project.id]),
        ...listProjects2().map((p) => [p.name, p.id])
      ]),
      typeof now === "number" ? now : Date.now()
    ),
    attention,
    attentionItems,
    notes,
    logTail: logTail2,
    totals: total.turns > 0 ? `total ${total.turns}t \xB7 ${usd(total.usd)} \xB7 ${Math.floor(total.work / 6e4)}m work` : ""
  };
}
var mergeMode;
var init_view_build = __esm({
  "packages/sf/src/view-build.ts"() {
    "use strict";
    init_src();
    init_lib();
    init_lib_tasks();
    init_ideas();
    init_overlap();
    init_phase2();
    init_budget();
    init_prune();
    init_merge();
    init_run();
    init_passerror();
    init_control_sync();
    init_selfupdate();
    init_human();
    init_view_format();
    init_view_notify();
    init_view_gardener();
    init_findings_view();
    init_mem();
    init_view_weekly();
    init_view_estimate();
    mergeMode = (t, cfg) => String(t.fm.merge ?? t.project?.fm.merge ?? cfg.merge.mode);
  }
});

// packages/sf/src/taskshow.ts
import fs37 from "node:fs";
import path32 from "node:path";
function eventsOf2(name, file) {
  const out = [];
  let lines = [];
  try {
    lines = fs37.readFileSync(file, "utf8").split("\n").filter(Boolean);
  } catch {
    return out;
  }
  for (const l of lines) {
    try {
      const e = JSON.parse(l);
      if (e && e.task === name && typeof e.t === "number") out.push(e);
    } catch {
    }
  }
  return out;
}
function lastRunOf(name, eventsFile = EVENTS) {
  const fin = eventsOf2(name, eventsFile).filter((e2) => e2.type.endsWith("_finished"));
  const e = fin[fin.length - 1];
  if (!e) return null;
  const u = e.usage ?? {};
  return {
    role: e.type.replace(/_finished$/, "").replace("worker", "builder"),
    at: e.t,
    result: u.result ?? null,
    is_error: typeof u.is_error === "boolean" ? u.is_error : null,
    subtype: u.subtype ?? null,
    permission_denials: u.permission_denials ?? [],
    cost_usd: typeof u.cost_usd === "number" ? u.cost_usd : null
  };
}
function blockedLogLine(text) {
  const idx = text.indexOf("\n## Log");
  if (idx === -1) return null;
  const lines = text.slice(idx).split("\n").filter((l) => /^- \d{4}-\d{2}-\d{2} /.test(l) && /block/i.test(l));
  return lines.length ? lines[lines.length - 1].slice(2) : null;
}
function showTask(ref) {
  const t = taskStore.find(String(ref), WITH_GARDENER);
  if (!t) throw new Error(`no task "${ref}"`);
  const cfg = loadConfig2();
  const fm = t.fm;
  const n = (k3) => Number(fm[k3]) || 0;
  const text = fs37.readFileSync(t.file, "utf8");
  const prUrl = fm.pr ? String(fm.pr) : null;
  const prStates = readPrStates();
  const ps = prStates[t.name];
  const prState = ps == null ? null : typeof ps === "string" ? ps : String(ps.state ?? "") || null;
  const live3 = [];
  for (const k3 of AGENT_KINDS) {
    const r = readRecord(k3, t.name);
    if (r && isAlive(r)) live3.push({ kind: k3.replace(/s$/, ""), pid: r.pid ?? null });
  }
  const wt = worktreeOf(t, cfg);
  const exists = fs37.existsSync(wt);
  let dirty = null;
  if (exists) {
    try {
      dirty = runSync("git", ["-C", wt, "status", "--porcelain"], { stderr: "ignore" }).split("\n").filter(Boolean).length;
    } catch {
    }
  }
  const status = String(fm.status ?? "");
  const fnd = findingsOfText(text);
  return {
    task: t.name,
    status,
    phase: phaseLabel(phaseOf(t, { tasks: taskStore.list(WITH_GARDENER), cfg, prStates })),
    blocked_reason: status === "blocked" && fm.blocked_reason ? redact(String(fm.blocked_reason)) : null,
    blocked_log: status === "blocked" ? redact(fm.blocked_detail ? String(fm.blocked_detail) : blockedLogLine(text) ?? "") || null : null,
    rounds: {
      rework: n("rework_round"),
      ci: n("ci_round"),
      conflict: n("conflict_round"),
      merge_attempts: n("merge_attempts"),
      retries: n("retries")
    },
    pr: prUrl ? { url: prUrl, state: prState } : null,
    ci_state: fm.ci_state ? String(fm.ci_state) : null,
    live_agents: live3,
    worktree: { path: wt, exists, dirty },
    last_run: lastRunOf(t.name),
    ...fnd ? { audit: { lens: fnd.lens, counts: formatCounts(fnd.counts), runs: redactRuns(fnd.runs) } } : {}
  };
}
function finalMessage(file) {
  try {
    ensureOut(file);
    const d = JSON.parse(fs37.readFileSync(file, "utf8"));
    const o = Array.isArray(d) ? d[d.length - 1] : d;
    return {
      result: o?.result == null ? null : redact(String(o.result)),
      is_error: typeof o?.is_error === "boolean" ? o.is_error : null
    };
  } catch {
    return { result: null, is_error: null };
  }
}
function logsOf(name, opts2 = {}, dir = LOGS) {
  if (opts2.kind && !(opts2.kind in KINDS)) throw new Error("--kind must be builder, review or resolve");
  let files = [];
  try {
    files = fs37.readdirSync(dir);
  } catch {
  }
  const out = [];
  for (const [kind, mid] of Object.entries(KINDS)) {
    if (opts2.kind && opts2.kind !== kind) continue;
    const cur = `${name}${mid}.out.json`;
    const failedRe = new RegExp(`^${(name + mid).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\.out\\..+\\.failed\\.json$`);
    if (files.includes(cur))
      out.push({
        kind,
        file: path32.join(dir, cur),
        failed: false,
        transcripts: transcriptsOf(path32.join(dir, cur)).map((f) => path32.basename(f)),
        ...finalMessage(path32.join(dir, cur))
      });
    for (const f of files.filter((x) => failedRe.test(x)).sort())
      out.push({ kind, file: path32.join(dir, f), failed: true, ...finalMessage(path32.join(dir, f)) });
  }
  return opts2.all ? out : out.filter((e) => !e.failed);
}
function formatLogs(entries, failedCopies) {
  const o = [];
  for (const e of entries) {
    o.push(
      `== ${e.kind}: ${path32.basename(e.file)}${e.failed ? " (failed copy)" : ""}${e.is_error ? " (is_error)" : ""}`
    );
    o.push(e.result ?? "(no readable result)");
    if (e.transcripts?.length) o.push(`transcript (redacted JSONL): ${e.transcripts[e.transcripts.length - 1]}`);
  }
  if (!entries.length) o.push("no run output");
  if (failedCopies.length) {
    o.push("", "failed copies:");
    for (const f of failedCopies)
      o.push(
        `  ${f.kind}: ${path32.basename(f.file)}${f.result ? ` - ${f.result.replace(/\s+/g, " ").slice(0, 120)}` : ""}`
      );
  }
  return o.join("\n");
}
function taskLogs(ref, opts2) {
  const t = taskStore.find(String(ref), WITH_GARDENER);
  if (!t) throw new Error(`no task "${ref}"`);
  const everything = logsOf(t.name, { kind: opts2.kind, all: true });
  const failed = everything.filter((e) => e.failed);
  const current = everything.filter((e) => !e.failed);
  return { entries: opts2.all ? everything : current, failed: opts2.all ? [] : failed };
}
var redactRuns, KINDS;
var init_taskshow = __esm({
  "packages/sf/src/taskshow.ts"() {
    "use strict";
    init_src();
    init_lib();
    init_cli_sync();
    init_run();
    init_findings_view();
    init_phase2();
    redactRuns = (runs) => runs.map((r) => ({
      ...r,
      findings: r.findings.map((f) => ({ ...f, evidence: redact(f.evidence), fix: redact(f.fix) }))
    }));
    KINDS = { builder: "", review: ".review", resolve: ".resolve" };
  }
});

// packages/sf/src/trace.ts
import fs38 from "node:fs";
function eventsOf3(name, file) {
  let lines;
  try {
    lines = fs38.readFileSync(file, "utf8").split("\n").filter(Boolean);
  } catch {
    return [];
  }
  const out = [];
  for (const l of lines) {
    try {
      const e = JSON.parse(l);
      if (e && e.task === name && typeof e.t === "number") out.push(e);
    } catch {
    }
  }
  return out;
}
function commitsOf(deps, repo, base, branch) {
  for (const tip of [branch, `origin/${branch}`]) {
    try {
      const out = deps.git(repo, [
        "log",
        "--reverse",
        `--format=%H${SEP}%s${SEP}%(trailers:key=Factory-Task,valueonly,separator=%x2c)`,
        `${base}..${tip}`
      ]);
      return out.split("\n").filter(Boolean).map((l) => {
        const [sha = "", subject = "", trailer = ""] = l.split(SEP);
        return {
          sha,
          subject,
          factoryTask: trailer.split(",").map((s) => s.trim()).filter(Boolean)
        };
      });
    } catch {
    }
  }
  return null;
}
async function traceTask(t, deps, repoPath = void 0) {
  const text = fs38.readFileSync(t.file, "utf8");
  const fm = t.fm;
  const str2 = (k3) => fm[k3] === void 0 || fm[k3] === "" ? null : String(fm[k3]);
  const missing = [];
  let project = null;
  if (t.project) {
    const goal = section2(fs38.readFileSync(t.project.file, "utf8"), "Goal");
    project = { id: t.project.id, title: t.project.title, goal };
    if (!goal) missing.push("project goal");
  } else missing.push("project (ad hoc task)");
  const acceptance = bullets(section2(text, "Acceptance criteria"));
  if (!acceptance.length) missing.push("acceptance criteria");
  const repo = str2("repo");
  const branch = str2("branch");
  const baseSha = str2("base_sha");
  if (!branch) missing.push("branch");
  const rounds = parseReview(text);
  const reviews = rounds.map((r) => ({
    round: r.round,
    date: r.date,
    source: r.source,
    verdict: r.verdict,
    mustFix: r.findings.filter((f) => f.severity === "must-fix").length
  }));
  if (!reviews.length) missing.push("review rounds");
  let commits = [];
  const where2 = repoPath ?? repo ?? void 0;
  if (where2 && branch && baseSha) {
    const c = commitsOf(deps, where2, baseSha, branch);
    if (c) commits = c;
    else missing.push("commits (branch not found in the repo)");
  } else missing.push("commits (no repo, branch or base_sha)");
  const prUrl = str2("pr");
  const forge = deps.forge?.(where2) ?? "GitHub";
  let pr = null;
  let merge2 = null;
  const people = [];
  if (!prUrl) missing.push("pull request");
  else {
    const info = await deps.pr(prUrl, where2);
    pr = { url: prUrl, state: info?.state ?? null };
    if (info?.mergeCommit?.oid) merge2 = { sha: info.mergeCommit.oid, by: info.mergedBy?.login ?? null };
    if (!info) missing.push(`pull request state (${forge === "GitHub" ? "gh" : forge} unavailable)`);
  }
  if (!merge2 && String(fm.status) === "done" && prUrl) missing.push("merge commit");
  if (!merge2 && String(fm.status) !== "done") missing.push("merge (not merged yet)");
  const ci = { state: str2("ci_state"), rounds: Number(fm.ci_round) || 0 };
  if (!ci.state) missing.push("CI state");
  const runs = [];
  const events = eventsOf3(t.name, deps.eventsFile);
  for (const e of events) {
    if (!e.type.endsWith("_finished")) continue;
    const u = e.usage ?? null;
    runs.push({
      role: e.type.replace(/_finished$/, "").replace("worker", "builder"),
      at: e.t,
      seconds: typeof e.wall_ms === "number" ? Math.round(e.wall_ms / 1e3) : null,
      models: u?.models ?? [],
      tokensIn: u?.in ?? 0,
      tokensOut: u?.out ?? 0,
      ...u?.is_error !== void 0 ? { isError: u.is_error } : {},
      ...u?.subtype ? { subtype: u.subtype } : {},
      ...u?.result != null ? { result: u.result } : {},
      ...u?.permission_denials?.length ? { permissionDenials: u.permission_denials } : {},
      ...typeof u?.cost_usd === "number" ? { costUsd: u.cost_usd } : {}
    });
  }
  if (!runs.length) missing.push("agent runs (no events)");
  const totals = runs.reduce(
    (a, r) => ({ in: a.in + r.tokensIn, out: a.out + r.tokensOut, usd: a.usd + (r.costUsd ?? 0) }),
    { in: 0, out: 0, usd: 0 }
  );
  if (t.project) {
    const ptext = fs38.readFileSync(t.project.file, "utf8");
    const line2 = ptext.match(/^- .*(?:status: planning|change approved).*$/m)?.[0];
    if (line2) people.push(`project approved by a person (project approve): ${line2.slice(2).trim()}`);
  }
  for (const e of events)
    if (e.type === "done" && e.via === "done_by_hand") people.push("task closed by a person (task done)");
  if (fm.human_merge || fm.human_hold)
    people.push(`PR held for a human merge (${str2("human_hold") || "protected path"})`);
  if (str2("done_via") === "merged_by_person") people.push(`PR merged by ${merge2?.by ?? "a person"} on ${forge}`);
  return {
    task: t.name,
    title: t.title,
    status: String(fm.status ?? ""),
    doneVia: str2("done_via"),
    project,
    acceptance,
    repo,
    branch,
    baseSha,
    pr,
    ci,
    reviews,
    commits,
    merge: merge2,
    runs,
    totals,
    people,
    ...findingsOfText(text) ? { audit: auditOf(text) } : {},
    missing
  };
}
function auditOf(text) {
  const f = findingsOfText(text);
  return {
    lens: f.lens,
    counts: formatCounts(f.counts),
    runs: f.runs.map((r) => ({
      ...r,
      findings: r.findings.map((x) => ({ ...x, evidence: redact(x.evidence), fix: redact(x.fix) }))
    }))
  };
}
function formatTrace(r) {
  const out = [`${r.task}: ${r.title}`, `status: ${r.status}${r.doneVia ? ` (done via ${r.doneVia})` : ""}`];
  out.push("", `project: ${r.project ? `${r.project.id} ${r.project.title}` : "-"}`);
  if (r.project?.goal) out.push(`goal: ${r.project.goal.replace(/\s+/g, " ")}`);
  out.push("", "acceptance criteria:", ...r.acceptance.length ? r.acceptance.map((a) => `  - ${a}`) : ["  -"]);
  out.push("", `repo: ${r.repo ?? "-"}  branch: ${r.branch ?? "-"}  base: ${r.baseSha?.slice(0, 7) ?? "-"}`);
  out.push(`PR: ${r.pr ? `${r.pr.url}${r.pr.state ? ` (${r.pr.state})` : ""}` : "-"}`);
  out.push(`CI: ${r.ci.state ?? "-"}, ${r.ci.rounds} failed round${r.ci.rounds === 1 ? "" : "s"}`);
  out.push("", "reviews:");
  if (!r.reviews.length) out.push("  -");
  for (const v of r.reviews)
    out.push(`  round ${v.round ?? "?"} ${v.date} ${v.source}: ${v.verdict || "no verdict"}, ${v.mustFix} must-fix`);
  out.push("", "commits:");
  if (!r.commits.length) out.push("  -");
  for (const c of r.commits)
    out.push(`  ${c.sha.slice(0, 7)} ${c.subject}  [Factory-Task: ${c.factoryTask.join(",") || "none"}]`);
  out.push("", `merge: ${r.merge ? `${r.merge.sha.slice(0, 7)}${r.merge.by ? ` by ${r.merge.by}` : ""}` : "-"}`);
  out.push("", "runs:");
  if (!r.runs.length) out.push("  -");
  for (const u of r.runs) {
    const cost = typeof u.costUsd === "number" ? `, $${u.costUsd.toFixed(2)}` : "";
    const err = u.isError ? `, ERROR${u.subtype ? ` (${u.subtype})` : ""}` : "";
    out.push(
      `  ${u.role} ${u.seconds ?? "?"}s: ${u.models.join(",") || "unknown model"}, ${k2(u.tokensIn)} in / ${k2(u.tokensOut)} out${cost}${err}`
    );
    if (u.permissionDenials?.length) out.push(`    permission denials: ${u.permissionDenials.join("; ")}`);
    if (u.result) out.push(`    result: ${u.result.replace(/\s+/g, " ").slice(0, 200)}`);
  }
  if (r.runs.length)
    out.push(`  total: ${k2(r.totals.in)} in / ${k2(r.totals.out)} out, ${"$" + r.totals.usd.toFixed(2)}`);
  if (r.audit) {
    out.push("", `audit: ${r.audit.lens ?? "-"}, ${r.audit.counts}`);
    for (const a of r.audit.runs) {
      out.push(
        `  audit run ${a.run} (${a.date})${a.lens ? ` - ${a.lens}` : ""}: ${a.findings.length} finding${a.findings.length === 1 ? "" : "s"}`
      );
      for (const f of a.findings) out.push(...formatFinding(f, "    "));
    }
  }
  out.push("", "people:", ...r.people.length ? r.people.map((p) => `  - ${p}`) : ["  -"]);
  if (r.missing.length) out.push("", `missing: ${r.missing.join("; ")}`);
  return out.join("\n");
}
async function traceOf(ref, deps = realDeps()) {
  const t = findTask2(String(ref), WITH_GARDENER);
  if (!t) throw new Error(`no task "${ref}"`);
  return traceTask(t, deps, repoOf(t));
}
var section2, bullets, SEP, realDeps, k2;
var init_trace = __esm({
  "packages/sf/src/trace.ts"() {
    "use strict";
    init_src();
    init_lib();
    init_findings_view();
    init_cli_sync();
    init_forge2();
    section2 = (text, heading) => {
      const m = new RegExp(`^## ${heading}[ \\t]*$`, "mi").exec(text);
      if (!m) return "";
      const rest = text.slice(m.index + m[0].length);
      const end = rest.search(/\n## /);
      return (end === -1 ? rest : rest.slice(0, end)).trim();
    };
    bullets = (s) => s.split("\n").map((l) => /^\s*(?:[-*]|\d+\.)\s+(?:\[[ xX]\]\s+)?(.*\S)\s*$/.exec(l)?.[1]).filter((x) => !!x);
    SEP = "";
    realDeps = () => ({
      git: (repo, args2) => runSync("git", ["-C", repo, ...args2], { stderr: "ignore" }).trim(),
      pr: (url, repo) => forgeFor(repo).mergeInfo(url),
      forge: forgeName,
      eventsFile: EVENTS
    });
    k2 = (n) => n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(n);
  }
});

// packages/sf/src/view-live.ts
function canMarkDone(t, tasks) {
  return isHuman(t) && t.fm.status === "todo" && depRefs(t).every((d) => resolveDep(tasks, d)?.fm.status === "done");
}
var liveOf, liveOfProject;
var init_view_live = __esm({
  "packages/sf/src/view-live.ts"() {
    "use strict";
    init_lib();
    init_human();
    liveOf = (t) => AGENT_KINDS.filter((k3) => {
      const r = readRecord(k3, t.name);
      return r && isAlive(r);
    }).map((k3) => k3.replace(/s$/, ""));
    liveOfProject = (p) => {
      const out = [];
      const pl = readRecord("planners", p.name);
      if (pl && isAlive(pl)) out.push("planner");
      for (const t of taskStore.list().filter((x) => x.project?.id === p.id)) {
        const l = liveOf(t);
        if (l.length) out.push(`${t.name}: ${l.join(", ")}`);
      }
      return out;
    };
  }
});

// packages/sf/src/view-detail.ts
import fs39 from "node:fs";
function actionsOf(t) {
  const fm = t.fm;
  const st = String(fm.status ?? "");
  const out = [];
  const agentTask = !isHuman(t);
  const idle = liveOf(t).length === 0;
  if (agentTask && st === "blocked" && idle) out.push("retry");
  if (st === "review" && fm.review_verdict === "failed" && idle) out.push("review");
  if (st === "review" && fm.branch && fm.repo && idle) out.push("resolve");
  if (!FINISHED.includes(st) && idle) out.push("cancel");
  if (fm.pr) out.push("pr");
  if (!["todo", ""].includes(st) || fm.rework_round || fm.retries) out.push("lastrun");
  return out;
}
function projectActionsOf(p) {
  switch (p.status) {
    case "draft":
    case "planning":
      return ["approve"];
    case "active":
      return ["pause", "close"];
    case "paused":
      return ["resume", "close"];
    default:
      return [];
  }
}
function auditOf2(file) {
  const f = findingsOfFile(file);
  if (!f) return null;
  return {
    lens: clean2(f.lens ?? ""),
    counts: formatCounts(f.counts),
    findings: f.runs.flatMap((r) => r.findings).slice(0, 50).map((x) => ({
      severity: x.severity,
      where: clean2(findingLocation(x)),
      evidence: clean2(x.evidence).slice(0, 300),
      fix: clean2(x.fix).slice(0, 300),
      validation: clean2(
        x.validation.state === "pending" ? "pending validation" : `${x.validation.state}${x.validation.reason ? ` - ${x.validation.reason}` : ""}`
      )
    }))
  };
}
function lastReviewOf(file) {
  try {
    const r = parseReview(fs39.readFileSync(file, "utf8")).at(-1);
    if (!r) return null;
    return {
      round: r.round,
      verdict: clean2(r.verdict),
      findings: r.findings.slice(0, 30).map((f) => ({
        severity: f.severity,
        where: f.file ? clean2(f.line ? `${f.file}:${f.line}` : f.file) : "",
        text: clean2(f.text).replace(/\s+/g, " ").slice(0, 300)
      }))
    };
  } catch {
    return null;
  }
}
function runsOf(name) {
  const out = [];
  try {
    for (const l of readEventLines().lines) {
      let e;
      try {
        e = JSON.parse(l);
      } catch {
        continue;
      }
      if (e.task !== name || !e.usage || !String(e.type).endsWith("_finished")) continue;
      const role = clean2(
        String(e.type).replace(/_finished$/, "").replace("worker", "builder")
      );
      out.push({
        role,
        round: 0,
        tokens: (e.usage.in || 0) + (e.usage.out || 0),
        cost: typeof e.usage.cost_usd === "number" ? e.usage.cost_usd : null,
        secs: typeof e.wall_ms === "number" && e.wall_ms >= 0 ? Math.round(e.wall_ms / 1e3) : null
      });
    }
  } catch {
  }
  const seen = /* @__PURE__ */ new Map();
  for (const r of out) {
    r.round = (seen.get(r.role) ?? 0) + 1;
    seen.set(r.role, r.round);
  }
  return out.slice(-20);
}
function cutWords(s, max) {
  const t = s.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const head = t.slice(0, max);
  const sp = head.lastIndexOf(" ");
  return `${(sp > max / 2 ? head.slice(0, sp) : head).replace(/[\s,;:.-]+$/, "")}\u2026`;
}
function problemOf(fm, last, reason, detail2) {
  const verdict = String(fm.review_verdict ?? "");
  let reviewNote = "";
  if (verdict && last && last.verdict && last.verdict !== verdict) {
    reviewNote = `latest review ${verdict} (round ${last.round ?? "?"} ${last.verdict} earlier)`;
  }
  let problem = "";
  if (fm.status === "blocked")
    problem = `Blocked: ${cutWords(reason || "no reason recorded", 80)}${detail2 ? ` \u2014 ${cutWords(detail2, 120)}` : ""}`;
  else if (verdict === "failed") problem = "Review failed: the reviewer could not record its verdict";
  if (problem && reviewNote) problem = `${problem}; ${reviewNote}`;
  return { problem, reviewNote };
}
function factsOf(t) {
  const fm = t.fm;
  const n = (k3) => Number(fm[k3]) || 0;
  let lastRun = "";
  try {
    const s = showTask(t.name);
    const r = s.last_run;
    if (r) lastRun = clean2(`${r.role}${r.is_error ? " (error)" : ""}: ${cutWords(r.result ?? "", 200)}`);
  } catch {
  }
  const sp = spendBySubject().get(t.name);
  const blocked = fm.status === "blocked";
  const reason = blocked ? clean2(fm.blocked_reason ?? "") : "";
  const detail2 = blocked ? clean2(fm.blocked_detail ?? "").slice(0, 300) : "";
  const review = lastReviewOf(t.file);
  const { problem, reviewNote } = problemOf(fm, review, reason, detail2);
  return {
    reason,
    detail: detail2,
    chip: "",
    problem,
    reviewNote,
    rounds: { rework: n("rework_round"), ci: n("ci_round"), conflict: n("conflict_round") },
    retries: n("retries"),
    tokens: sp?.tokens ?? 0,
    cost: sp && sp.usd > 0 ? sp.usd : null,
    lastRun,
    review,
    audit: auditOf2(t.file),
    runs: runsOf(t.name)
  };
}
function waitsFor(t, tasks, cfg) {
  if (t.fm.status !== "todo") return [];
  const out = [];
  const unmet = depRefs(t).filter((d) => resolveDep(tasks, d)?.fm.status !== "done");
  if (unmet.length) out.push(`dependencies not done: ${unmet.map((d) => clean2(String(d))).join(", ")}`);
  const hold = blockedBySync(t, readFootprints(), cfg);
  if (hold) out.push(`overlaps ${clean2(hold.by)} on ${clean2(hold.on)}`);
  const p = t.project;
  if (p && p.status === "paused") {
    const spent = projectSpend().get(p.id);
    const usdLimit = projectUsdLimit(p, cfg.budget.default_max_usd);
    const tokLimit = projectLimit(p, cfg.budget.default_max_tokens);
    const why = usdLimit != null && (spent?.usd ?? 0) >= usdLimit ? ` (dollar budget reached: ${usd(spent?.usd ?? 0)} of ${usd(usdLimit)})` : tokLimit != null && (spent?.tokens ?? 0) >= tokLimit ? ` (token budget reached: ${spent?.tokens ?? 0} of ${tokLimit})` : "";
    out.push(`project ${clean2(p.id)} is paused${why}`);
  }
  return out;
}
function detail(kind, name, title, project, file) {
  let text;
  let mtime = 0;
  try {
    text = fs39.readFileSync(file, "utf8");
    mtime = fs39.statSync(file).mtimeMs;
  } catch {
    return { error: `cannot read ${kind} "${name}"` };
  }
  const m = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  const frontmatter = {};
  for (const [k3, v] of Object.entries(m ? parseFrontmatter(`---
${m[1]}
---
`) : {}))
    frontmatter[clean2(k3)] = clean2(fmtValue(v));
  let body = cleanBody(m ? text.slice(m[0].length) : text);
  if (Buffer.byteLength(body) > MAX_BODY)
    body = `${Buffer.from(body).subarray(0, MAX_BODY).toString("utf8").replace(/\uFFFD$/, "")}

[\u2026 cut: the file is larger than ${MAX_BODY / 1024} KB]`;
  return {
    kind,
    name: clean2(name),
    title: clean2(title),
    project: clean2(project),
    frontmatter,
    body,
    updated: Math.floor(mtime)
  };
}
function taskDetail(query) {
  if (!plainName(query)) return { error: `not a task name: "${clean2(query)}"` };
  const tasks = taskStore.list(WITH_GARDENER);
  const q = query.toLowerCase();
  let hits = tasks.filter((t2) => t2.name.toLowerCase() === q);
  if (!hits.length) hits = tasks.filter((t2) => t2.name.toLowerCase().startsWith(q));
  if (!hits.length) return { error: `no task "${query}"` };
  if (hits.length > 1) return { error: `"${query}" is ambiguous: ${hits.map((t2) => t2.name).join(", ")}` };
  const t = hits[0];
  const d = detail("task", t.name, t.title, t.project ? t.project.id : "", t.file);
  if ("error" in d) return d;
  d.records = recordsOf(t.file);
  d.timeline = timelineOf(t.name, t.file);
  d.phase = phaseLabel(phaseOf(t, { tasks, cfg: loadConfig2() }));
  d.waitsFor = waitsFor(t, tasks, loadConfig2());
  d.canDone = canMarkDone(t, tasks);
  d.checkFailing = d.canDone ? failingCheck(t) : "";
  d.facts = factsOf(t);
  d.facts.chip = d.phase ? `${String(t.fm.status ?? "")} \xB7 ${d.phase}` : String(t.fm.status ?? "");
  d.actions = actionsOf(t);
  return d;
}
async function traceText(query) {
  if (!plainName(query)) return { error: `not a task name: "${clean2(query)}"` };
  try {
    return { trace: formatTrace(await traceOf(String(query))) };
  } catch (e) {
    return { error: clean2(e.message) };
  }
}
function failingCheck(t) {
  if (!t.fm.check) return "";
  try {
    const r = JSON.parse(readText(CHECK_RESULTS));
    return t.name in r ? clean2(r[t.name]) || "failed" : "";
  } catch {
    return "";
  }
}
function projectDetail(query) {
  if (!plainName(query)) return { error: `not a project id or name: "${clean2(query)}"` };
  const q = query.toLowerCase();
  const ps = listProjects2();
  const p = ps.find((x) => x.id.toLowerCase() === q) ?? ps.find((x) => x.name.toLowerCase() === q);
  if (!p) return { error: `no project "${query}"` };
  const d = detail("project", p.name, p.title, p.id, p.file);
  if ("error" in d) return d;
  d.projectActions = projectActionsOf(p);
  return d;
}
var MAX_BODY, cleanBody, OVERLAY_ACTIONS, FINISHED, PROJECT_ACTIONS, plainName;
var init_view_detail = __esm({
  "packages/sf/src/view-detail.ts"() {
    "use strict";
    init_src();
    init_findings_view();
    init_lib();
    init_overlap();
    init_phase2();
    init_budget();
    init_prune();
    init_taskshow();
    init_trace();
    init_human();
    init_view_format();
    init_view_live();
    MAX_BODY = 200 * 1024;
    cleanBody = (s) => s.replace(/[\x00-\x08\x0b-\x1f\x7f]/g, "").replace(/\r\n?/g, "\n");
    OVERLAY_ACTIONS = ["retry", "review", "resolve", "cancel", "merge", "pr", "lastrun"];
    FINISHED = ["done", "cancelled"];
    PROJECT_ACTIONS = ["approve", "resume", "pause", "close", "cancel"];
    plainName = (q) => typeof q === "string" && q.length > 0 && q.length <= 200 && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(q) && !q.includes("..");
  }
});

// packages/sf/src/add-missing-keys.ts
var init_add_missing_keys = __esm({
  "packages/sf/src/add-missing-keys.ts"() {
    "use strict";
    init_src();
  }
});

// packages/sf/src/doctor.ts
var init_doctor = __esm({
  "packages/sf/src/doctor.ts"() {
    "use strict";
    init_src();
    init_add_missing_keys();
    init_lint();
    init_forgejo_api();
  }
});

// packages/sf/src/lint.ts
var init_lint = __esm({
  "packages/sf/src/lint.ts"() {
    "use strict";
    init_ideas();
    init_lib();
    init_doctor();
    init_cli_sync();
    init_src();
  }
});

// packages/sf/src/projects.ts
import fs40 from "node:fs";
function findProject(ref) {
  const r = String(ref ?? "").toLowerCase();
  const p = listProjects2().find((x) => x.id.toLowerCase() === r || x.name.toLowerCase() === r);
  if (!p)
    throw new Error(
      `no project "${ref}" (known: ${listProjects2().map((x) => `${x.id} ${x.name}`).join(", ") || "none"})`
    );
  return p;
}
function stopAgents(t, outcome) {
  const stopped = [];
  for (const kind of AGENT_KINDS) {
    const rec = readRecord(kind, t.name);
    if (!rec) continue;
    if (isAlive(rec)) {
      try {
        process.kill(-rec.pid, "SIGTERM");
      } catch {
        try {
          process.kill(rec.pid, "SIGTERM");
        } catch {
        }
      }
      stopped.push(kind.replace(/s$/, ""));
    }
    endRun(kind, t.name, rec, { outcome });
    const wt = t.fm.repo ? worktreeOf(t) : void 0;
    if (kind === "resolvers" && wt && fs40.existsSync(wt)) {
      try {
        gitSync(wt, "merge", "--abort");
      } catch {
      }
    }
  }
  return stopped;
}
async function cancelTask(ref) {
  const t = taskStore.find(String(ref));
  if (!t) throw new Error(`no task "${ref}"`);
  if (FINISHED2.includes(String(t.fm.status))) throw new Error(`${t.name} is already ${t.fm.status}`);
  const notes = [];
  const stopped = stopAgents(t, "cancelled");
  if (stopped.length) notes.push(`stopped ${stopped.join(", ")}`);
  const { branch, pr } = t.fm;
  const repo = repoOf(t);
  const worktree = repo ? worktreeOf(t) : void 0;
  if (pr) {
    try {
      await forgeFor(repo).close(String(pr), "Task cancelled in the factory.");
      notes.push("closed the PR");
    } catch (e) {
      notes.push(`could not close the PR (${String(errStderr3(e) || errMessage3(e)).split("\n")[0]})`);
    }
  }
  if (repo && worktree && fs40.existsSync(worktree)) {
    try {
      gitSync(repo, "worktree", "remove", "--force", worktree);
      notes.push("removed the worktree");
    } catch (e) {
      notes.push(`could not remove the worktree (${String(errMessage3(e)).split("\n")[0]})`);
    }
  }
  if (repo && branch && gitOkSync(repo, "rev-parse", "--verify", `refs/heads/${branch}`)) {
    try {
      gitSync(repo, "branch", "-D", branch);
      notes.push("deleted the branch");
    } catch (e) {
      notes.push(`could not delete the branch (${String(errMessage3(e)).split("\n")[0]})`);
    }
  }
  taskStore.setFields(t.file, { status: "cancelled", updated: ts() });
  taskStore.appendLog(t.file, `cancelled by a human${notes.length ? `: ${notes.join("; ")}` : ""}`);
  return `${t.name} cancelled${notes.length ? ` (${notes.join("; ")})` : ""}`;
}
function retryTask(ref, opts2 = {}) {
  const t = taskStore.find(String(ref));
  if (!t) throw new Error(`no task "${ref}"`);
  if (String(t.fm.assignee ?? "agent").trim().toLowerCase() === "human")
    throw new Error(`${t.name} is a human task; close it with task done`);
  if (FINISHED2.includes(String(t.fm.status))) throw new Error(`${t.name} is already ${t.fm.status}`);
  const live3 = liveAgentsOf(t);
  if (live3.length) throw new Error(`${t.name} has a live agent (${live3.join(", ")}); stop it first`);
  if (t.fm.status !== "blocked") throw new Error(`${t.name} is ${t.fm.status}, not blocked`);
  const keys = [...RETRY_CLEARED, ...opts2.resetRounds ? RETRY_COUNTERS : []];
  taskStore.update(t.file, [
    {
      edit: (text) => {
        const m = text.match(/^---\n([\s\S]*?)\n---/);
        const fm = m ? m[1] : "";
        if (!/^status: blocked$/m.test(fm)) throw new Error(`${t.name} changed status meanwhile; retry again`);
        const present = Object.fromEntries(
          keys.filter((k3) => new RegExp(`^${k3}:`, "m").test(fm)).map((k3) => [k3, opts2.resetRounds && RETRY_COUNTERS.includes(k3) ? 0 : ""])
        );
        return setFieldsText(text, { ...present, status: "todo", updated: ts() });
      }
    },
    { log: `retried by a person${opts2.resetRounds ? " (rounds reset)" : ""}` }
  ]);
  return `${t.name} back to todo${opts2.resetRounds ? " (rounds reset)" : ""}`;
}
function parseSetValue(key2, raw) {
  const spec = fieldSpec(key2);
  if (!spec || !spec.scope.includes("task")) throw new Error(`unknown task field "${key2}"`);
  if (key2 === "status") throw new Error("status is not set by hand: use task retry, cancel or done");
  const v = raw.trim();
  switch (spec.type) {
    case "number":
      if (!/^\d+$/.test(v)) throw new Error(`${key2} must be a non-negative integer (got "${raw}")`);
      return Number(v);
    case "boolean":
      if (v !== "true" && v !== "false") throw new Error(`${key2} must be true or false (got "${raw}")`);
      return v === "true";
    case "enum":
      if (spec.values && !spec.values.includes(v))
        throw new Error(`${key2} is one of ${spec.values.join(", ")} (got "${raw}")`);
      return v;
    case "list":
      return splitList(v.replace(/^\[|\]$/g, "")).map((x) => x.trim());
    case "timestamp":
      if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(v)) throw new Error(`${key2} must be YYYY-MM-DD HH:MM (got "${raw}")`);
      return v;
    default:
      if (/[\n\r]/.test(v)) throw new Error(`${key2} must be one line`);
      return v;
  }
}
function setTaskFields(ref, pairs) {
  const t = taskStore.find(String(ref));
  if (!t) throw new Error(`no task "${ref}"`);
  if (!pairs.length) throw new Error("usage: dispatch.mjs task set <task> key=value...");
  const fields = {};
  for (const p of pairs) {
    const i = p.indexOf("=");
    if (i < 1) throw new Error(`"${p}" is not key=value`);
    const key2 = p.slice(0, i);
    fields[key2] = parseSetValue(key2, p.slice(i + 1));
  }
  const live3 = liveAgentsOf(t);
  if (live3.length) throw new Error(`${t.name} has a live agent (${live3.join(", ")}); stop it first`);
  taskStore.update(t.file, [
    { set: { ...fields, updated: ts() } },
    { log: `set by a person: ${Object.keys(fields).join(", ")}` }
  ]);
  return `${t.name}: set ${Object.keys(fields).join(", ")}`;
}
function requeueReview(ref) {
  const t = taskStore.find(String(ref));
  if (!t) throw new Error(`no task "${ref}"`);
  if (t.fm.status !== "review") throw new Error(`${t.name} is ${t.fm.status}, not review`);
  if (t.fm.review_verdict !== "failed")
    throw new Error(`${t.name} has no failed review (verdict: ${t.fm.review_verdict ?? "none"})`);
  const live3 = liveAgentsOf(t);
  if (live3.length) throw new Error(`${t.name} has a live agent (${live3.join(", ")}); stop it first`);
  taskStore.update(t.file, [
    {
      edit: (text) => {
        const fm = /^---\n([\s\S]*?)\n---/.exec(text)?.[1] ?? "";
        if (!/^status: review$/m.test(fm) || !/^review_verdict: failed$/m.test(fm))
          throw new Error(`${t.name} changed meanwhile; try again`);
        const present = Object.fromEntries(
          ["review_verdict", "reviewed_sha"].filter((k3) => new RegExp(`^${k3}:`, "m").test(fm)).map((k3) => [k3, ""])
        );
        return setFieldsText(text, { ...present, updated: ts() });
      }
    },
    { log: "review re-queued by a person" }
  ]);
  return `${t.name}: review re-queued`;
}
function setProjectStatus(p, status) {
  taskStore.update(p.file, [{ set: { status } }, { history: `status: ${status}` }]);
}
function pauseProject(ref) {
  const p = findProject(ref);
  if (p.status !== "active") throw new Error(`${p.name} is ${p.status}; only an active project can be paused`);
  setProjectStatus(p, "paused");
  const lines = [];
  for (const t of tasksOf(p)) {
    const stopped = stopAgents(t, "paused");
    if (!stopped.length) continue;
    if (t.fm.status === "doing") {
      taskStore.setFields(t.file, { status: "todo", resume: true, updated: ts() });
      taskStore.appendLog(
        t.file,
        `project ${p.name} paused: builder stopped; worktree and branch kept, it resumes from them`
      );
    } else {
      taskStore.appendLog(t.file, `project ${p.name} paused: stopped ${stopped.join(", ")}; it restarts on resume`);
    }
    lines.push(`${t.name}: stopped ${stopped.join(", ")}`);
  }
  return [`${p.name} paused`, ...lines].join("\n");
}
function resumeProject(ref) {
  const p = findProject(ref);
  if (p.status !== "paused") throw new Error(`${p.name} is ${p.status}; only a paused project can be resumed`);
  setProjectStatus(p, "active");
  return `${p.name} resumed`;
}
function closeProject(ref, status) {
  const p = findProject(ref);
  if (["done", "cancelled"].includes(p.status)) throw new Error(`${p.name} is already ${p.status}`);
  if (p.status === "planning") throw new Error(`${p.name} is being planned; wait for the planner`);
  const open = tasksOf(p).filter((t) => !FINISHED2.includes(String(t.fm.status)));
  if (open.length) {
    const live3 = open.filter((t) => liveAgentsOf(t).length).map((t) => `${t.name} (${liveAgentsOf(t).join(", ")} running)`);
    throw new Error(
      `${p.name} cannot be ${status}: ${open.length} unfinished task(s): ${open.map((t) => `${t.name} [${t.fm.status}]`).join(", ")}` + (live3.length ? `
running agents: ${live3.join(", ")}` : "") + `
finish or \`cancel <task>\` each of them first`
    );
  }
  setProjectStatus(p, status);
  return `${p.name} ${status}`;
}
function cloneProjectRepos(p) {
  const { forgejo } = loadConfig2().forge;
  const done = cloneMissingRepos([].concat(p.fm.repos ?? []), WORKSPACE, {
    forgejo,
    configFile: CONFIG_FILE,
    env: forgejoGitEnv(process.env, forgejo)
  }).filter((r) => r.cloned);
  return done.map((r) => `cloned ${r.ref} into ${r.path}
`).join("");
}
function approveProject(ref) {
  const p = findProject(ref);
  const body = fs40.readFileSync(p.file, "utf8");
  if (/^## Open questions[\s\S]*?^- \[ \]/m.test(body))
    throw new Error(`${p.name} still has unchecked open questions; settle them (or tick them off) in project.md first`);
  if (p.status === "draft") {
    if (!/^## Goal\n(?!What should be true)/m.test(body)) throw new Error(`${p.name} has no real "## Goal" yet`);
    const cloned = cloneProjectRepos(p);
    setProjectStatus(p, "planning");
    return `${cloned}${p.name} approved: the dispatcher's planner will write its tasks; the project ends paused so you can review them (project resume ${p.id}). Start the dispatcher if it is not running.`;
  }
  if (String(p.fm.change) === "draft") {
    const cloned = cloneProjectRepos(p);
    taskStore.update(p.file, [{ set: { change: "planning" } }, { history: "change approved" }]);
    return `${cloned}${p.name}: change approved; the planner will add tasks and the project is paused afterwards (project resume ${p.id}).`;
  }
  throw new Error(
    `${p.name} is ${p.status}${p.status === "planning" ? " (already approved, waiting for the planner)" : ""}; only a draft project, or one with change: draft in project.md, can be approved`
  );
}
var FINISHED2, errMessage3, errStderr3, tasksOf, liveAgentsOf, RETRY_COUNTERS, RETRY_CLEARED, doneProject, cancelProject;
var init_projects = __esm({
  "packages/sf/src/projects.ts"() {
    "use strict";
    init_lib();
    init_ideas();
    init_cli_sync();
    init_lint();
    init_forge2();
    init_git_auth();
    init_run();
    init_budget();
    init_src();
    FINISHED2 = ["done", "cancelled"];
    errMessage3 = (e) => e instanceof Error ? e.message : String(e);
    errStderr3 = (e) => String(e?.stderr ?? "");
    tasksOf = (p) => taskStore.list().filter((t) => t.project && t.project.name === p.name);
    liveAgentsOf = (t) => AGENT_KINDS.filter((k3) => {
      const r = readRecord(k3, t.name);
      return r && isAlive(r);
    }).map((k3) => k3.replace(/s$/, ""));
    RETRY_COUNTERS = ["rework_round", "ci_round", "conflict_round", "merge_attempts", "retries"];
    RETRY_CLEARED = ["blocked_reason", "blocked_detail", "blocked_dep", "retry_after"];
    doneProject = (ref) => closeProject(ref, "done");
    cancelProject = (ref) => closeProject(ref, "cancelled");
  }
});

// packages/sf/src/view-actions.ts
import fs41 from "node:fs";
import path33 from "node:path";
import { spawn as spawn3 } from "node:child_process";
import { fileURLToPath as fileURLToPath3 } from "node:url";
function setPaused(paused) {
  const file = CONFIG_FILE;
  const src = readText(file);
  const out = src.replace(/^(\s+paused:\s*)(true|false)/m, `$1${paused}`);
  if (out === src && !new RegExp(`paused:\\s*${paused}`).test(src))
    return `could not find dispatcher.paused in ${CONFIG_FILE}`;
  fs41.writeFileSync(file, out);
  return paused ? "paused: running agents finish, no new ones start" : "resumed: new agents start on the next cycle";
}
function markDone(ref) {
  const tasks = taskStore.list();
  const t = tasks.find((x) => x.name === ref);
  if (!t) return `no task "${clean2(ref ?? "")}"`;
  try {
    if (isHuman(t) && !["done", "cancelled"].includes(String(t.fm.status)) && !canMarkDone(t, tasks))
      return `${t.name} is not your turn yet: its dependencies are not done`;
    return doneHumanTask(t.name);
  } catch (e) {
    return clean2(e.message);
  }
}
async function taskAction(action, ref) {
  if (!OVERLAY_ACTIONS.includes(action)) return `unknown task action "${clean2(action ?? "")}"`;
  const t = taskStore.find(String(ref));
  if (!t) return `no task "${clean2(ref ?? "")}"`;
  try {
    const live3 = liveOf(t);
    if (["retry", "review", "resolve", "cancel"].includes(action) && live3.length)
      return `${t.name} has a live agent (${live3.join(", ")}); wait for it or stop it first`;
    switch (action) {
      case "retry":
        return retryTask(t.name);
      case "review":
        return requeueReview(t.name);
      case "resolve":
        return await resolveNow(t.name, loadConfig2());
      case "cancel":
        return await cancelTask(t.name);
      case "merge":
        return await releaseTask(t.name, loadConfig2());
      case "pr":
        return t.fm.pr ? clean2(String(t.fm.pr)) : `${t.name} has no PR`;
      default: {
        const l = taskLogs(t.name, {});
        return clean2(formatLogs(l.entries.slice(-1), []).slice(0, 1500));
      }
    }
  } catch (e) {
    return clean2(e.message);
  }
}
function projectAction(action, ref) {
  if (!PROJECT_ACTIONS.includes(action)) return `unknown project action "${clean2(action ?? "")}"`;
  const q = String(ref ?? "").toLowerCase();
  const p = listProjects2().find((x) => x.id.toLowerCase() === q || x.name.toLowerCase() === q);
  if (!p) return `no project "${clean2(ref ?? "")}"`;
  try {
    const live3 = liveOfProject(p);
    if (live3.length) return `${p.name} has a live agent (${live3.join("; ")}); wait for it or stop it first`;
    switch (action) {
      case "approve":
        return approveProject(p.id);
      case "pause":
        return pauseProject(p.id);
      case "resume":
        return resumeProject(p.id);
      case "cancel":
        return cancelProject(p.id);
      default:
        return doneProject(p.id);
    }
  } catch (e) {
    return clean2(e.message);
  }
}
function addTaskArgs(input) {
  const args2 = [];
  const put = (k3, v) => {
    if (v !== void 0 && v !== null) args2.push(`--${k3}=${String(v)}`);
  };
  if (input.project !== void 0 && input.project !== null && input.adhoc)
    throw new Error("give a project or ad hoc, not both");
  if (input.project !== void 0 && input.project !== null) put("project", input.project);
  else args2.push("--adhoc");
  put("title", input.title ?? "");
  put("goal", input.goal ?? input.description ?? "");
  put("details", input.details ?? "");
  put("acceptance", input.acceptance ?? "");
  put("overlap", input.overlap);
  put("merge", input.merge);
  put("priority", input.priority);
  return args2;
}
function addTask2(input) {
  try {
    return clean2(taskAdd(addTaskArgs(input ?? {}), CONTROL, () => ""));
  } catch (e) {
    return clean2(e.message);
  }
}
function requestStop() {
  const v = buildView();
  if (!v.running) return "dispatcher is not running";
  fs41.mkdirSync(STATE, { recursive: true });
  fs41.writeFileSync(STOP, String(Date.now()));
  return "stop requested (within 15 s); running agents keep going";
}
function startDispatcher() {
  const v = buildView();
  let lockAge = Infinity;
  try {
    lockAge = Date.now() - fs41.statSync(path33.join(STATE, "lock")).mtimeMs;
  } catch {
  }
  if (v.running || lockAge < 3e4) return "dispatcher is already running (or just started)";
  fs41.mkdirSync(STATE, { recursive: true });
  const out = fs41.openSync(LOG, "a");
  const here = path33.dirname(fileURLToPath3(import.meta.url));
  const dispatcher = [path33.join(here, "dispatch.mjs"), path33.join(here, "dispatch.ts")].find((f) => fs41.existsSync(f)) ?? path33.join(here, "dispatch.mjs");
  const child = spawn3(process.execPath, [dispatcher, "run"], {
    cwd: ROOT,
    detached: true,
    stdio: ["ignore", out, out]
  });
  child.unref();
  return "Dispatcher started";
}
function setField(kind, ref, field, value) {
  if (!SET_FIELDS.includes(field))
    return `cannot set "${clean2(field ?? "")}" here: only ${SET_FIELDS.join(" and ")}`;
  const v = typeof value === "string" ? value.trim() : "";
  try {
    if (kind === "task") {
      const t = taskStore.find(String(ref));
      if (!t) return `no task "${clean2(ref ?? "")}"`;
      const live3 = liveOf(t);
      if (live3.length) return `${t.name} has a live agent (${live3.join(", ")}); wait for it or stop it first`;
      return clean2(setTaskFields(t.name, [`${field}=${v}`]));
    }
    if (kind === "project") {
      const q = String(ref ?? "").toLowerCase();
      const p = listProjects2().find((x) => x.id.toLowerCase() === q || x.name.toLowerCase() === q);
      if (!p) return `no project "${clean2(ref ?? "")}"`;
      const live3 = liveOfProject(p);
      if (live3.length) return `${p.name} has a live agent (${live3.join("; ")}); wait for it or stop it first`;
      const spec = fieldSpec(field);
      if (!spec?.scope.includes("project")) return `unknown project field "${field}"`;
      if (!spec.values?.includes(v)) return `${field} is one of ${spec.values?.join(", ")} (got "${clean2(v)}")`;
      taskStore.update(p.file, [{ set: { [field]: v } }, { history: `${field}: ${v}` }]);
      return `${p.name}: set ${field}`;
    }
    return `unknown kind "${clean2(kind ?? "")}"`;
  } catch (e) {
    return clean2(e.message);
  }
}
var STOP, SET_FIELDS;
var init_view_actions = __esm({
  "packages/sf/src/view-actions.ts"() {
    "use strict";
    init_src();
    init_lib();
    init_projects();
    init_merge();
    init_taskshow();
    init_task_add();
    init_human();
    init_view_format();
    init_view_build();
    init_view_detail();
    init_view_live();
    STOP = path33.join(STATE, "stop");
    SET_FIELDS = ["priority", "merge"];
  }
});

// packages/sf/src/view-cli.ts
async function runCli() {
  const cmd = process.argv[2] || "json";
  const problem = formatProblem(CONTROL);
  if (problem) {
    console.error(problem);
    process.exit(1);
  }
  const act = {
    pause: () => setPaused(true),
    resume: () => setPaused(false),
    stop: requestStop,
    start: startDispatcher
  };
  if (cmd === "json") {
    await refreshDiskFree();
    console.log(JSON.stringify(buildView()));
  } else if (cmd === "graph") console.log(readGraphFile()?.trim() ?? JSON.stringify(currentGraph(loadConfig2())));
  else if (cmd === "task") console.log(JSON.stringify(taskDetail(process.argv[3])));
  else if (cmd === "trace") console.log(JSON.stringify(await traceText(process.argv[3])));
  else if (cmd === "project") console.log(JSON.stringify(projectDetail(process.argv[3])));
  else if (cmd === "done") console.log(JSON.stringify({ message: markDone(process.argv[3]) }));
  else if (OVERLAY_ACTIONS.includes(cmd))
    console.log(JSON.stringify({ message: await taskAction(cmd, process.argv[3]) }));
  else if (cmd === "usage") console.log(JSON.stringify({ message: saveUsage(process.argv[3]) }));
  else if (cmd === "add-task") {
    let input = {};
    try {
      input = JSON.parse(process.argv[3] ?? "{}");
    } catch {
    }
    console.log(JSON.stringify({ message: addTask2(input) }));
  } else if (cmd === "project-action")
    console.log(
      JSON.stringify({
        message: projectAction(process.argv[3], process.argv[4])
      })
    );
  else if (cmd === "set-field")
    console.log(
      JSON.stringify({
        message: setField(process.argv[3], process.argv[4], process.argv[5], process.argv[6])
      })
    );
  else if (act[cmd]) console.log(JSON.stringify({ message: act[cmd]() }));
  else {
    console.error(
      "usage: view [json|graph|pause|resume|start|stop|task <name>|trace <task>|done <task>|retry|review|resolve|cancel|merge|pr|lastrun <task>|project <id or name>|project-action approve|resume|pause|close|cancel <project>|add-task <json>|usage <json>|set-field task|project <name> priority|merge <value>]"
    );
    process.exit(2);
  }
}
var init_view_cli = __esm({
  "packages/sf/src/view-cli.ts"() {
    "use strict";
    init_src();
    init_lib();
    init_graph2();
    init_view_format();
    init_mem();
    init_view_build();
    init_view_detail();
    init_view_actions();
  }
});

// packages/sf/src/view.ts
var view_exports = {};
__export(view_exports, {
  ALERT_TTL_MS: () => ALERT_TTL_MS,
  CI_HEAL_EVENTS: () => CI_HEAL_EVENTS,
  OVERLAY_ACTIONS: () => OVERLAY_ACTIONS,
  PROJECT_ACTIONS: () => PROJECT_ACTIONS,
  SET_FIELDS: () => SET_FIELDS,
  actionsOf: () => actionsOf,
  addTask: () => addTask2,
  addTaskArgs: () => addTaskArgs,
  age: () => age,
  agentsLine: () => agentsLine,
  buildView: () => buildView,
  ciHealAlerts: () => ciHealAlerts,
  ciHealLine: () => ciHealLine,
  clean: () => clean2,
  createNotifier: () => createNotifier,
  factsOf: () => factsOf,
  fit: () => fit,
  kf: () => kf,
  markDone: () => markDone,
  movedOn: () => movedOn,
  parseEvents: () => parseEvents,
  projectAction: () => projectAction,
  projectActionsOf: () => projectActionsOf,
  projectDetail: () => projectDetail,
  readTail: () => readTail,
  readUsage: () => readUsage,
  requestStop: () => requestStop,
  reviewAlert: () => reviewAlert,
  saveUsage: () => saveUsage,
  setField: () => setField,
  setPaused: () => setPaused,
  shortId: () => shortId,
  startDispatcher: () => startDispatcher,
  taskAction: () => taskAction,
  taskDetail: () => taskDetail,
  traceText: () => traceText,
  waitsFor: () => waitsFor,
  weeklySummary: () => weeklySummary
});
import { fileURLToPath as fileURLToPath4 } from "node:url";
var init_view = __esm({
  async "packages/sf/src/view.ts"() {
    "use strict";
    init_view_cli();
    init_view_format();
    init_view_notify();
    init_view_weekly();
    init_view_build();
    init_view_detail();
    init_view_actions();
    if (process.argv[1] === fileURLToPath4(import.meta.url)) await runCli();
  }
});

// packages/sf/src/errorlog.ts
init_src();
import fs9 from "node:fs";
import os2 from "node:os";
import path8 from "node:path";
import { fileURLToPath } from "node:url";
var MAX_BYTES = 200 * 1024;
function controlDir() {
  const dir = locateFactory({ bundleDir: path8.dirname(fileURLToPath(import.meta.url)) });
  return fs9.existsSync(path8.join(dir, "config.yml")) || process.env.FACTORY_CONTROL ? dir : os2.tmpdir();
}
function errorHeadline(err) {
  const text = String(err && err.stack ? `${err.name}: ${err.message}
${err.stack}` : err ?? "");
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const hit = lines.find((l) => /^(\w*Error)\b.*[:\[]/.test(l) || /\bERR_[A-Z_]+\b/.test(l));
  return (hit ?? lines[0] ?? "unknown error").slice(0, 300);
}
function logError(name, err) {
  try {
    const dir = path8.join(controlDir(), ".dispatcher");
    fs9.mkdirSync(dir, { recursive: true });
    const file = path8.join(dir, `${name}.log`);
    try {
      if (fs9.statSync(file).size > MAX_BYTES) fs9.renameSync(file, `${file}.1`);
    } catch {
    }
    const body = String(err && err.stack ? err.stack : err ?? "").replace(/\s+$/, "").slice(0, 2e4);
    fs9.appendFileSync(file, `[${(/* @__PURE__ */ new Date()).toISOString()}] ${errorHeadline(err)}
${body}

`);
    return file;
  } catch {
    return "";
  }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === path8.resolve(process.argv[1])) {
  const [name, ...rest] = process.argv.slice(2);
  if (!name || !/^[a-z][a-z0-9-]*$/.test(name) || !rest.length) {
    console.error("usage: errorlog.mjs <name> <text>");
    process.exit(2);
  }
  console.log(logError(name, rest.join(" ")));
}

// packages/sf/src/logline.ts
var TASK_ID = /^(?:[A-Z][A-Z0-9]*-\d+|T\d+)(?=-|$)/;
var PR_URL = /(?:\bPR )?(?:https:\/\/github\.com\/[^\s/]+\/[^\s/]+\/pull|https?:\/\/[^\s/]+(?:\/(?!api\/v1\/)[^\s/]+){2,}\/pulls)\/(\d+)\S*/g;
function logParts(line2, names2, today) {
  const m = /^\[(\d{4})-(\d\d-\d\d)(?: (\d\d:\d\d)(?::\d\d)?)?\] ?(.*)$/.exec(line2);
  if (!m) return { stamp: "", id: "", name: "", text: line2.replace(PR_URL, "PR #$1") };
  const [, year = "", md = "", hm = "", rest = ""] = m;
  const date = `${year}-${md}`;
  const stamp = date === today && hm ? hm : year === today.slice(0, 4) ? md : date;
  let text = rest;
  let id = "";
  let name = "";
  const t = /^([A-Za-z0-9][\w.-]*): (.*)$/.exec(rest);
  const tok = t?.[1] ?? "";
  if (t) {
    const full = names2.find((n) => n === tok) ?? names2.find((n) => n.startsWith(tok));
    const idm = TASK_ID.exec(tok);
    if (full || idm) {
      name = full ?? "";
      id = idm ? idm[0] : full ?? tok;
      text = t[2] ?? "";
    }
  }
  return { stamp, id, name, text: text.replace(PR_URL, "PR #$1") };
}
var logLine = (p) => `[${p.stamp}${p.id ? ` ${p.id}` : ""}] ${p.text}`;
var localDate = (now = /* @__PURE__ */ new Date()) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

// packages/sf/src/watch.ts
var buildView2;
var setPaused2;
var requestStop2;
var startDispatcher2;
var age2;
var fit2;
var agentsLine2;
var createNotifier2;
var parseEvents2;
var ciHealLine2;
var usd2;
var readEventLines2;
try {
  ({
    buildView: buildView2,
    setPaused: setPaused2,
    requestStop: requestStop2,
    startDispatcher: startDispatcher2,
    age: age2,
    fit: fit2,
    agentsLine: agentsLine2,
    createNotifier: createNotifier2,
    parseEvents: parseEvents2,
    ciHealLine: ciHealLine2
  } = await init_view().then(() => view_exports));
  ({ usd: usd2 } = await Promise.resolve().then(() => (init_budget(), budget_exports)));
  ({ readEventLines: readEventLines2 } = await Promise.resolve().then(() => (init_prune(), prune_exports)));
} catch (e) {
  const file = logError("watch", e);
  console.error(`watch: cannot load the engine: ${errorHeadline(e)}${file ? `
full error in ${file}` : ""}`);
  process.exit(1);
}
var args = process.argv.slice(2);
var every = 3;
var ascii = !!process.env.WATCH_ASCII;
var noColor = !!process.env.NO_COLOR;
var line = false;
var once = false;
for (const a of args) {
  if (a === "--ascii") ascii = true;
  else if (a === "--no-color") noColor = true;
  else if (a === "--line") line = true;
  else if (a === "--once") once = true;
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
var COLOR = {
  doing: CYA,
  review: YEL,
  blocked: RED,
  done: GRN,
  todo: GRY,
  you: paint(35)
};
var col = (s) => COLOR[s] ?? GRY;
var pick = (m, s) => m[s];
var icon = (s) => ascii ? pick({ doing: "*", review: "~", blocked: "x", done: "+", you: ">" }, s) ?? "." : pick({ doing: "\u25CF", review: "\u25D0", blocked: "\u2717", done: "\u2713", you: "\u261E" }, s) ?? "\u25CB";
var barChar = (s) => ascii ? pick({ done: "#", review: "=", doing: ">", blocked: "x" }, s) ?? "." : noColor ? pick({ done: "\u2588", review: "\u2593", doing: "\u2592", blocked: "\u259E" }, s) ?? "\u2591" : s === "todo" ? "\u2591" : "\u2588";
var showClosed = false;
var msg = "";
var confirm = "";
function oneLine4(v) {
  const c = v.counts;
  let s = `factory ${v.paused ? "paused" : v.running ? "up" : "DOWN"} ${c.done}/${c.total}`;
  if (c.doing) s += ` \xB7 ${c.doing} working`;
  if (c.review) s += ` \xB7 ${c.review} review`;
  if (v.attention.length) s += ` \xB7 ! ${v.attention.length} need you`;
  return s;
}
var DAY_MS3 = 864e5;
function usageLine(limits, hold, now) {
  const label = { five_hour: "5h", seven_day: "7d" };
  const parts = limits.filter((l) => label[l.kind]).map((l) => {
    const pct = Math.max(0, Math.min(100, l.percentUsed));
    const filled = Math.round(pct / 20);
    const secs2 = l.resetsAt ? (Date.parse(l.resetsAt) - now) / 1e3 : 0;
    const reset = !Number.isFinite(secs2) || secs2 <= 0 ? "" : secs2 >= 86400 ? `${Math.floor(secs2 / 86400)}d${Math.floor(secs2 % 86400 / 3600)}h` : secs2 < 60 ? `${Math.floor(secs2)}s` : secs2 < 3600 ? `${Math.floor(secs2 / 60)}m` : `${Math.floor(secs2 / 3600)}h${String(Math.floor(secs2 % 3600 / 60)).padStart(2, "0")}m`;
    return `${label[l.kind]} ${"\u2588".repeat(filled)}${"\u2591".repeat(5 - filled)} ${Math.round(pct)}%${reset ? ` \u21BB${reset}` : ""}`;
  });
  if (hold) parts.push(`\u23F8 usage hold until ${hold}`);
  return parts.join(" \xB7 ");
}
function sections(v, cols, max) {
  const out = [];
  const head = (t, n) => out.push(`${B(CYA(t))}${n === void 0 ? "" : ` ${D(`(${n})`)}`}`);
  const more = (n) => n > max && out.push(D(`  +${n - max} more`));
  const groups = /* @__PURE__ */ new Map();
  for (const a of v.attentionItems) groups.set(a.action, (groups.get(a.action) ?? 0) + 1);
  if (groups.size) {
    head("ATTENTION GROUPS", v.attentionItems.length);
    out.push(D(fit2([...groups].map(([k3, n]) => `${k3} ${n}`).join(" \xB7 "), cols)));
  }
  if (v.heldPrs.length) {
    head("HELD PRS", v.heldPrs.length);
    for (const h of v.heldPrs.slice(0, max))
      out.push(
        fit2(
          `  ${h.task} ${h.pr ? `${h.pr} ` : ""}${D(`${h.why}${h.paths ? ` (${h.paths})` : ""}${h.ci ? ` \xB7 ci ${h.ci}` : ""}${h.queued ? " \xB7 queued" : ""}`)}`,
          cols
        )
      );
    more(v.heldPrs.length);
  }
  const notifier = createNotifier2();
  notifier.next([], []);
  const events = parseEvents2(readEventLines2().lines.join("\n"));
  const notices = notifier.next(v.rows, events);
  if (notices.length) {
    head("NOTIFICATIONS", notices.length);
    for (const n of notices.slice(-max).reverse()) out.push(D(fit2(`  ${n.kind}: ${n.message}`, cols)));
    more(notices.length);
  }
  const heals = events.flatMap((e) => {
    const l = ciHealLine2(e);
    return l ? [{ at: e.t, l }] : [];
  });
  if (heals.length) {
    head("CI HEAL", heals.length);
    for (const h of heals.slice(-max).reverse()) out.push(D(fit2(`  ${age2(h.at)} ${h.l}`, cols)));
    more(heals.length);
  }
  const costly = v.projects.filter((p) => p.cost.usd > 0 || p.cost.maxUsd != null);
  if (costly.length) {
    head("COST AND BURN");
    const since = new Date(v.at - 7 * DAY_MS3).toISOString().slice(0, 10);
    for (const p of costly.slice(0, max)) {
      const burn = p.cost.perDay.filter((d) => d.day >= since).reduce((a, d) => a + d.usd, 0) / 7;
      let l = `  ${p.id || p.name} ${usd2(p.cost.usd)}`;
      if (p.cost.maxUsd != null) l += ` of ${usd2(p.cost.maxUsd)} (${Math.round((p.cost.share ?? 0) * 100)}%)`;
      l += ` \xB7 burn ${usd2(burn)}/day`;
      if (p.cost.remaining != null && burn > 0) l += ` \xB7 ~${Math.floor(p.cost.remaining / burn)}d left`;
      out.push(D(fit2(l, cols)));
    }
    more(costly.length);
  }
  const weeks = v.weekly.weeks.filter((w) => w.done || w.merged || w.usd).slice(-2);
  if (weeks.length) {
    head("WEEKLY SUMMARY");
    for (const w of weeks.reverse())
      out.push(
        D(
          fit2(
            `  ${w.week} ${w.done} done \xB7 ${w.merged} merged \xB7 ${usd2(w.usd)} \xB7 first pass ${Math.round(w.firstPassRate * 100)}%`,
            cols
          )
        )
      );
  }
  return out;
}
function draw() {
  const v = buildView2();
  if (line) {
    console.log(oneLine4(v));
    return;
  }
  const cols = once ? 100 : process.stdout.columns || 44;
  const lines = once ? 1e3 : process.stdout.rows || 24;
  const c = v.counts;
  const cn = (k3) => c[k3] ?? 0;
  const out = [];
  const dotc = v.paused ? YEL : v.running ? GRN : RED;
  out.push(
    `${B("factory")} ${dotc(ascii ? "*" : "\u25CF")} ${v.paused ? "paused" : v.running ? "running" : "stopped"}${v.heartbeatAge >= 0 ? ` ${D(`hb ${v.heartbeatAge}s`)}` : ""}  ${D(agentsLine2(v))}`
  );
  const usage = usageLine(v.usageLimits, v.usageHold, Date.now());
  if (usage) out.push(D(fit2(usage, cols)));
  if (msg) out.push(YEL(fit2(msg, cols)));
  const bw = Math.max(10, cols - 11);
  const cell = (n) => n > 0 ? Math.max(1, Math.floor(n * bw / c.total)) : 0;
  const seg = { done: cell(c.done), review: cell(c.review), doing: cell(c.doing), blocked: cell(c.blocked), todo: 0 };
  seg.todo = Math.max(0, bw - seg.done - seg.review - seg.doing - seg.blocked);
  out.push(
    (c.total > 0 ? ["done", "review", "doing", "blocked", "todo"].map((s) => col(s)(barChar(s).repeat(seg[s] ?? 0))).join("") + " " : "") + `${c.done}/${c.total}`
  );
  out.push(
    D(
      fit2(
        ["doing", "review", "blocked", "todo"].filter((s) => cn(s) > 0).map((s) => `${cn(s)} ${s}`).join(" \xB7 "),
        cols
      )
    )
  );
  out.push("");
  if (v.attention.length) {
    out.push(`${B(YEL("NEEDS YOU"))} ${D(`(${v.attention.length})`)}`);
    for (const a of v.attention.slice(0, 3)) out.push(`${YEL("!")} ${fit2(a, cols - 2)}`);
    if (v.attention.length > 3) out.push(D(`  +${v.attention.length - 3} more`));
  } else out.push(D(`${ascii ? "+" : "\u2713"} nothing needs you`));
  for (const n of v.notes) out.push(D(fit2(`~ ${n}`, cols)));
  out.push("");
  if (lines >= 30) {
    const extra = sections(v, cols, once ? 50 : 3);
    if (extra.length) out.push(...extra, "");
  }
  const longest = Math.max(0, ...v.rows.map((r) => r.name.length));
  const namew = Math.max(12, Math.min(longest, Math.floor(cols * 2 / 5) - 3));
  const infow = cols - 10 - namew - 1;
  const tailLines = lines >= 36 ? 7 : lines >= 28 ? 4 : 0;
  const footLines = lines >= 24 ? 2 : 0;
  if (lines >= 20)
    out.push(D(fit2(`  ${"STAGE".padEnd(7)} ${"TASK".padEnd(namew)}${infow >= 8 ? " STATE" : ""}`, cols)));
  const room = Math.max(
    3,
    lines - 1 - out.length - (footLines ? footLines + 1 : 0) - (tailLines ? tailLines + 1 : 0) - 1
  );
  const visible = v.rows.filter((r) => r.status !== "done");
  for (const r of visible.slice(0, room)) {
    const info = infow >= 32 && r.stats && r.status !== "blocked" && r.status !== "todo" ? `${r.info}${r.info ? " \xB7 " : ""}${r.stats}` : r.info;
    const nm = fit2(r.name, namew);
    let l = `${col(r.stage)(`${icon(r.stage)} ${r.stage.padEnd(7)}`)} ${nm}`;
    if (infow >= 8 && info)
      l += `${" ".repeat(Math.max(0, namew - nm.length))} ${(r.status === "blocked" ? RED : D)(fit2(info, infow))}`;
    out.push(l);
  }
  if (visible.length > room) out.push(D(`  +${visible.length - room} more`));
  const closed = v.projects.filter((p) => p.status === "done" || p.status === "cancelled");
  if (closed.length > 0) {
    out.push(D(fit2(`${showClosed ? "c hide" : "c show"} closed projects (${closed.length})`, cols)));
    if (showClosed)
      for (const p of closed)
        out.push(
          D(
            fit2(
              `  ${p.id || p.name} ${p.status} ${p.counts.done}/${p.counts.total} \xB7 ${p.status === "done" ? "took" : "worked"} ${age2(p.workSeconds)}`,
              cols
            )
          )
        );
  }
  if (footLines) {
    out.push("");
    if (v.totals) out.push(D(fit2(v.totals, cols)));
    out.push(D(fit2("t = turns, tokens in/out, finished runs only", cols)));
    out.push(D(fit2("keys: p pause/resume \xB7 s start \xB7 x stop \xB7 c closed projects \xB7 q quit", cols)));
  }
  if (tailLines && v.logTail.length) {
    out.push("");
    for (const l of v.logTail.slice(-tailLines))
      out.push(
        D(
          fit2(
            logLine(
              logParts(
                l,
                v.rows.map((r) => r.name),
                localDate()
              )
            ),
            cols
          )
        )
      );
  }
  if (once) console.log(out.join("\n"));
  else process.stdout.write(`\x1B[H\x1B[J${out.slice(0, lines - 1).join("\n")}`);
}
function key(k3) {
  if (k3 !== "x" && k3 !== "q") confirm = "";
  switch (k3) {
    case "q":
    case "":
      process.exit(0);
      break;
    case "c":
      showClosed = !showClosed;
      break;
    case "a":
      ascii = !ascii;
      break;
    case "p":
      msg = setPaused2(!buildView2().paused);
      break;
    case "s":
      msg = startDispatcher2();
      break;
    case "x":
      if (!buildView2().running) msg = "dispatcher is not running";
      else if (confirm === "x") {
        msg = requestStop2();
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
var lastError = "";
function safeDraw() {
  try {
    draw();
    lastError = "";
  } catch (e) {
    const head = errorHeadline(e);
    if (head !== lastError) logError("watch", e);
    lastError = head;
    if (!line)
      process.stdout.write(
        `\x1B[${process.stdout.rows || 24};1H\x1B[2K${YEL(fit2(`stale: ${head}`, process.stdout.columns || 44))}`
      );
  }
}
if (line || once) {
  try {
    draw();
  } catch (e) {
    logError("watch", e);
    console.log(`factory ? (${errorHeadline(e)})`);
  }
  process.exit(0);
}
var restore = () => process.stdout.write("\x1B[?25h\x1B[?1049l");
process.on("exit", restore);
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => process.exit(0));
process.stdout.write("\x1B[?1049h\x1B[?25l");
process.stdout.on("resize", safeDraw);
if (process.stdin.isTTY) {
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (k3) => {
    msg = "";
    try {
      key(k3);
    } catch (e) {
      msg = errorHeadline(e);
      logError("watch", e);
    }
    safeDraw();
  });
}
safeDraw();
setInterval(safeDraw, every * 1e3);
export {
  usageLine
};
