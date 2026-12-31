import fs from 'node:fs';
import { DEFAULTS, EFFORTS } from './defaults.ts';
import { redact } from '../redact.ts';
import { checkForge } from './forge.ts';
import { parseScalar, stripComment } from './parse.ts';
import type { Config } from './types.ts';

type Loaded = Config & { warnings: string[] };

/**
 * Reads the factory's config.yml (path supplied by the caller) over the defaults.
 * A missing or unreadable file yields the defaults. An invalid effort is reset to null with a warning.
 */
export function loadConfig(configFile: string): Config {
  const cfg = structuredClone(DEFAULTS) as Config;
  let text = '';
  try {
    text = fs.readFileSync(configFile, 'utf8');
  } catch {
    return cfg;
  }
  const loaded: Loaded = Object.assign(cfg, { warnings: readInto(cfg, text) });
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

/** Applies the file's text over `cfg`; returns warnings for lines that could not be read. */
function readInto(cfg: Config, text: string): string[] {
  const sections = cfg as unknown as Record<string, Record<string, unknown>>;
  const unread: string[] = [];
  let section: string | null = null;
  let sub: string | null = null; // a nested group such as `recovery.ci_heal`, one level below a section
  for (const raw of text.split('\n')) {
    const line = stripComment(raw).replace(/\s+$/, '');
    if (!line.trim()) continue;
    const m = line.match(/^(\s*)([A-Za-z0-9_]+|"[^"]+"|'[^']+'|[A-Za-z0-9_.-]+):\s*(.*)$/);
    if (!m) {
      // e.g. a `- api_url: ...` list under `forge`, which this YAML subset does not read
      if (section === 'forge' && /^\s/.test(line))
        unread.push(`config: forge: cannot read "${redact(line.trim())}"; ignoring it (see config.example.yml)`);
      continue;
    }
    const indent = m[1] as string;
    const rawKey = m[2] as string;
    const key = /^(["']).*\1$/.test(rawKey) ? rawKey.slice(1, -1) : rawKey;
    const value = m[3] as string;
    if (indent.length === 0 && value === '') {
      section = key;
      sub = null;
      sections[section] ??= {};
      continue;
    }
    if (section && indent.length > 0)
      sub = setNested(sections[section] as Record<string, unknown>, sub, key, value, indent.length);
  }
  return unread;
}

/** Sets an indented key in its section; returns the nested group that is now open, if any. */
function setNested(
  sec: Record<string, unknown>,
  sub: string | null,
  key: string,
  value: string,
  indent: number,
): string | null {
  if (value === '') {
    const cur = sec[key];
    if (cur !== null && typeof cur === 'object' && !Array.isArray(cur)) return key;
  }
  const subPad = sub && typeof sec[sub] === 'object' ? sec[sub] : null;
  if (subPad && indent >= 4) {
    (subPad as Record<string, unknown>)[key] = parseScalar(value);
    return sub;
  }
  sec[key] = parseScalar(value);
  return null;
}

function checkEfforts(cfg: Loaded): void {
  for (const [sec, key] of [
    ['workers', 'effort'],
    ['reviewer', 'effort'],
    ['planner', 'effort'],
    ['gardener', 'effort'],
  ] as const) {
    const target = cfg[sec] as { effort: string | null };
    const v = target[key];
    if (v != null && !(EFFORTS as readonly string[]).includes(String(v))) {
      cfg.warnings.push(`config: ${sec}.${key} is "${v}", expected one of ${EFFORTS.join(', ')}; ignoring it`);
      target[key] = null;
    }
  }
}

function checkLimits(cfg: Loaded): void {
  {
    const n = cfg.workers.max_parallel_builders as unknown;
    if (n != null && (typeof n !== 'number' || !Number.isInteger(n) || n < 1)) {
      cfg.warnings.push(
        'config: workers.max_parallel_builders must be a whole number of 1 or more or null; using null',
      );
      cfg.workers.max_parallel_builders = null;
    }
  }
  for (const k of ['max_network_calls', 'max_heavy_commands'] as const) {
    const n = cfg.dispatcher[k] as unknown;
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 1) {
      cfg.warnings.push(`config: dispatcher.${k} must be a whole number of 1 or more; using ${DEFAULTS.dispatcher[k]}`);
      cfg.dispatcher[k] = DEFAULTS.dispatcher[k];
    }
  }
  for (const k of ['disk_warn_mb', 'disk_alert_mb', 'usage_7d_pct'] as const) {
    const n = cfg.status_line[k] as unknown;
    if (typeof n !== 'number' || !Number.isFinite(n) || n < 0) {
      cfg.warnings.push(`config: status_line.${k} must be a number of 0 or more; using ${DEFAULTS.status_line[k]}`);
      cfg.status_line[k] = DEFAULTS.status_line[k];
    }
  }
}

function checkTimingAndBudget(cfg: Loaded): void {
  const fg = cfg.dispatcher.freeze_gap_minutes as unknown;
  const poll = Number(cfg.dispatcher.poll_interval_minutes);
  if (typeof fg !== 'number' || !Number.isFinite(fg) || fg <= 0) {
    cfg.warnings.push(
      `config: dispatcher.freeze_gap_minutes must be a number of minutes above 0; using ${DEFAULTS.dispatcher.freeze_gap_minutes}`,
    );
    cfg.dispatcher.freeze_gap_minutes = DEFAULTS.dispatcher.freeze_gap_minutes;
  } else if (Number.isFinite(poll) && fg < poll) {
    cfg.warnings.push(
      `config: dispatcher.freeze_gap_minutes (${fg}) is below dispatcher.poll_interval_minutes (${poll}); using ${DEFAULTS.dispatcher.freeze_gap_minutes}`,
    );
    cfg.dispatcher.freeze_gap_minutes = DEFAULTS.dispatcher.freeze_gap_minutes;
  }
  const guard = cfg.budget.weekly_usage_guard_pct as unknown;
  if (guard != null && (typeof guard !== 'number' || !Number.isFinite(guard) || guard < 1 || guard > 100)) {
    cfg.warnings.push('config: budget.weekly_usage_guard_pct must be a number from 1 to 100 or null; the guard is off');
    cfg.budget.weekly_usage_guard_pct = null;
  }
}

function checkPolicies(cfg: Loaded): void {
  const heal = cfg.recovery.ci_heal;
  if (!['propose', 'auto'].includes(String(heal.mode))) {
    cfg.warnings.push(`config: recovery.ci_heal.mode is "${heal.mode}", expected propose or auto; using propose`);
    heal.mode = 'propose';
  }
  for (const k of ['daily_limit', 'max_reruns'] as const) {
    const n = heal[k] as unknown;
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 0) {
      cfg.warnings.push(
        `config: recovery.ci_heal.${k} must be a whole number of 0 or more; using ${DEFAULTS.recovery.ci_heal[k]}`,
      );
      heal[k] = DEFAULTS.recovery.ci_heal[k];
    }
  }
  const rc = cfg.reviewer.run_checks as unknown;
  if (rc === true) cfg.reviewer.run_checks = 'when_no_ci';
  else if (rc === false) cfg.reviewer.run_checks = 'never';
  else if (!['always', 'when_no_ci', 'never'].includes(String(rc))) {
    cfg.warnings.push(`config: reviewer.run_checks is "${rc}", expected always, when_no_ci or never; using when_no_ci`);
    cfg.reviewer.run_checks = 'when_no_ci';
  }
  const gw = cfg.quality.gating_workflows as unknown;
  if (!Array.isArray(gw) || !gw.every((x) => typeof x === 'string')) {
    cfg.warnings.push('config: quality.gating_workflows must be a flow list like [CI]; using the default');
    cfg.quality.gating_workflows = [...DEFAULTS.quality.gating_workflows];
  }
}

function checkControlSync(cfg: Loaded): void {
  const cs = cfg.control_sync;
  if (!['off', 'commit', 'push'].includes(String(cs.mode))) {
    cfg.warnings.push(`config: control_sync.mode is "${cs.mode}", expected off, commit or push; using off`);
    cs.mode = 'off';
  }
  const iv = cs.interval_minutes as unknown;
  if (typeof iv !== 'number' || !Number.isInteger(iv) || iv < 1) {
    cfg.warnings.push(
      `config: control_sync.interval_minutes must be a whole number of 1 or more; using ${DEFAULTS.control_sync.interval_minutes}`,
    );
    cs.interval_minutes = DEFAULTS.control_sync.interval_minutes;
  }
  const cp = cs.paths as unknown;
  if (!Array.isArray(cp) || !cp.every((x) => typeof x === 'string' && x.trim() !== '')) {
    cfg.warnings.push('config: control_sync.paths must be a flow list like [tasks/, projects/]; using the default');
    cs.paths = [...DEFAULTS.control_sync.paths];
  }
  for (const k of ['author_name', 'author_email'] as const) {
    const v = cs[k] as unknown;
    if (v != null && (typeof v !== 'string' || v.trim() === '')) {
      cfg.warnings.push(`config: control_sync.${k} must be a non-empty text or null; using null`);
      cs[k] = null;
    }
  }
}

function checkCiAndHuman(cfg: Loaded): void {
  const rc2 = cfg.ci.required_checks as unknown;
  if (!Array.isArray(rc2) || !rc2.every((x) => typeof x === 'string')) {
    cfg.warnings.push('config: ci.required_checks must be a flow list like [checks]; using the default (empty)');
    cfg.ci.required_checks = [];
  }
  const sw = Number(cfg.ci.start_wait_minutes);
  if (!Number.isFinite(sw) || sw < 0) {
    cfg.warnings.push('config: ci.start_wait_minutes must be a number of minutes, 0 or more; using 30');
    cfg.ci.start_wait_minutes = DEFAULTS.ci.start_wait_minutes;
  }
  const allow = cfg.human.check_allow as unknown;
  if (!Array.isArray(allow) || !allow.every((x) => typeof x === 'string')) {
    cfg.warnings.push('config: human.check_allow must be a flow list like [gh api, "test "]; using the defaults');
    cfg.human.check_allow = [...DEFAULTS.human.check_allow];
  }
}

function checkRepoMaps(cfg: Loaded): void {
  for (const [sec, want] of [
    ['setup', 'a command string'],
    ['fixups', 'a list like [pnpm format, pnpm build]'],
  ] as const) {
    const map = cfg[sec] as Record<string, unknown>;
    for (const [repo, v] of Object.entries(map)) {
      const ok =
        sec === 'setup'
          ? typeof v === 'string' && v.trim() !== ''
          : Array.isArray(v) && v.every((x) => typeof x === 'string');
      if (!ok) {
        if (v !== null) cfg.warnings.push(`config: ${sec}.${repo} must be ${want}; ignoring it`);
        delete map[repo];
      }
    }
  }
}

function checkTracker(cfg: Loaded): void {
  const tr = cfg.tracker;
  if (typeof (tr.enabled as unknown) !== 'boolean') {
    cfg.warnings.push('config: tracker.enabled must be true or false; using false');
    tr.enabled = false;
  }
  if (typeof (tr.label as unknown) !== 'string' || tr.label.trim() === '') {
    cfg.warnings.push(`config: tracker.label must be a non-empty text; using "${DEFAULTS.tracker.label}"`);
    tr.label = DEFAULTS.tracker.label;
  }
  const au = tr.authors as unknown;
  if (
    !(typeof au === 'string' && au.trim() !== '') &&
    !(Array.isArray(au) && au.every((x) => typeof x === 'string' && x.trim() !== ''))
  ) {
    cfg.warnings.push(
      'config: tracker.authors must be collaborators, any or a flow list of logins; using collaborators',
    );
    tr.authors = 'collaborators';
  }
}

function checkTrackerLabels(cfg: Loaded): void {
  const tr = cfg.tracker;
  for (const sec of ['status_labels', 'priority_labels'] as const) {
    const map = tr[sec] as unknown as Record<string, unknown>;
    const def = DEFAULTS.tracker[sec] as Record<string, string>;
    if (map === null || typeof map !== 'object' || Array.isArray(map)) {
      cfg.warnings.push(`config: tracker.${sec} must be a map of name to label; using the defaults`);
      (tr as Record<string, unknown>)[sec] = { ...def };
      continue;
    }
    for (const k of Object.keys(map))
      if (!(k in def)) {
        cfg.warnings.push(
          `config: unknown key tracker.${sec}.${k} (expected ${Object.keys(def).join(', ')}); ignoring it`,
        );
        delete map[k];
      }
    for (const [k, d] of Object.entries(def)) {
      const v = map[k];
      if (typeof v !== 'string' || v.trim() === '') {
        cfg.warnings.push(`config: tracker.${sec}.${k} must be a non-empty label; using "${d}"`);
        map[k] = d;
      }
    }
  }
  for (const k of Object.keys(tr))
    if (!(k in DEFAULTS.tracker)) {
      cfg.warnings.push(`config: unknown key tracker.${k}; ignoring it`);
      delete (tr as Record<string, unknown>)[k];
    }
  {
    const labels = [tr.label, ...Object.values(tr.status_labels), ...Object.values(tr.priority_labels)];
    if (new Set(labels).size !== labels.length)
      cfg.warnings.push(
        'config: tracker labels (label, status_labels, priority_labels) must all differ from each other',
      );
  }
}

function checkGardener(cfg: Loaded): void {
  for (const k of ['max_tokens', 'max_files', 'max_changed_lines', 'pr_timeout_days'] as const) {
    const n = cfg.gardener[k] as unknown;
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 1) {
      cfg.warnings.push(`config: gardener.${k} must be a whole number of 1 or more; using ${DEFAULTS.gardener[k]}`);
      cfg.gardener[k] = DEFAULTS.gardener[k];
    }
  }
  for (const sec of ['tools', 'forbidden_paths', 'checks', 'coverage'] as const) {
    const map = cfg.gardener[sec] as unknown;
    if (map === null || typeof map !== 'object' || Array.isArray(map)) {
      cfg.warnings.push(`config: gardener.${sec} must be a map of repo to a list; ignoring it`);
      cfg.gardener[sec] = {};
      continue;
    }
    const m = map as Record<string, unknown>;
    for (const [repo, v] of Object.entries(m)) {
      if (!Array.isArray(v) || !v.every((x) => typeof x === 'string')) {
        if (v !== null)
          cfg.warnings.push(`config: gardener.${sec}.${repo} must be a flow list like [a, b]; ignoring it`);
        delete m[repo];
      }
    }
  }
}
