// Shared helpers for the software factory dispatcher: paths, config, events, task files, git
// and the run records of agent processes. No dependencies.

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// The factory has three parts: this definition (rules, config, engine), a control folder
// with the tasks and the dispatcher's runtime state, and the product repo the tasks
// target. CONTROL is $FACTORY_CONTROL, else the current folder if it is a factory folder (config.yml + projects/), else a sibling `factory-control/`, else the monorepo's `examples/factory/`, else ROOT
// (tasks/ and .dispatcher/ next to the engine, the old single-folder layout).
export const CONTROL = process.env.FACTORY_CONTROL
  ? path.resolve(process.env.FACTORY_CONTROL)
  : fs.existsSync(path.join(process.cwd(), 'config.yml')) && fs.existsSync(path.join(process.cwd(), 'projects')) ? process.cwd()   // run from inside a factory folder (plugin install)
  : fs.existsSync(path.join(ROOT, '..', 'factory-control')) ? path.resolve(ROOT, '..', 'factory-control')
  : fs.existsSync(path.join(ROOT, '..', '..', 'examples', 'factory')) ? path.resolve(ROOT, '..', '..', 'examples', 'factory')   // the monorepo's sample factory
  : ROOT;
export const TASKS_DIR = path.join(CONTROL, 'tasks');          // ad hoc tasks, too small for a project
export const PROJECTS_DIR = path.join(CONTROL, 'projects');    // projects/<name>/project.md + projects/<name>/tasks/
export const CONFIG_FILE = path.join(CONTROL, 'config.yml');   // this factory's settings; config.example.yml in the definition is the template
export const STATE = path.join(CONTROL, '.dispatcher');
export const BUILDERS = path.join(STATE, 'builders');
export const LOGS = path.join(STATE, 'logs');
export const LOCK = path.join(STATE, 'lock');
export const BEAT = path.join(STATE, 'heartbeat');
export const EVENTS = path.join(STATE, 'events.jsonl');
export const ELIGIBLE = path.join(STATE, 'eligible.json');
export const METRICS_MD = path.join(STATE, 'metrics.md');

// ---------------------------------------------------------------- config

export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];

export const DEFAULTS = {
  dispatcher: { poll_interval_minutes: 5, max_parallel_workers: 3, stale_doing_hours: 2, paused: false },
  git: { branch_prefix: 'task/', worktree_dir: '../.worktrees', open_pr: true, draft_pr: false, base_branch: null },
  recovery: { enabled: true, max_retries: 3, backoff_minutes: 10, breaker_failures: 3, breaker_minutes: 30 },
  merge: { mode: 'auto', rereview: 'overlap', max_attempts: 3, max_conflict_rounds: 5, pr_label: 'approved', pr_method: 'squash' },
  planner: { model: null, effort: null, max_minutes: 20 },
  resolver: { model: null, effort: null, max_minutes: 20 },
  scheduler: { overlap: 'serialize', scout: true, max_parallel_scouts: 2, scout_minutes: 5, scout_model: null, scout_effort: null },
  reviewer: { enabled: true, max_parallel_reviewers: 2, max_rework_rounds: 2, max_review_minutes: 30, run_checks: true, model: null, effort: null },
  workers: {
    run_tests: true,
    on_ambiguity: 'assume',
    max_task_hours: 4,
    claude_command: 'claude',
    model: null,
    effort: null,
    permission_mode: 'auto',
    allowed_tools: null,
  },
};

export function stripComment(line) {
  let q = null;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === q) q = null; }
    else if (c === '"' || c === "'") q = c;
    else if (c === '#' && (i === 0 || /\s/.test(line[i - 1]))) return line.slice(0, i);
  }
  return line;
}

export function splitList(s) {
  const out = []; let cur = ''; let q = null;
  for (const c of s) {
    if (q) { cur += c; if (c === q) q = null; }
    else if (c === '"' || c === "'") { q = c; cur += c; }
    else if (c === ',') { out.push(cur); cur = ''; }
    else cur += c;
  }
  if (cur.trim() !== '') out.push(cur);
  return out;
}

export function parseScalar(v) {
  v = v.trim();
  if (v === '') return null;
  if (v.startsWith('[') && v.endsWith(']')) return splitList(v.slice(1, -1)).map(parseScalar).filter((x) => x !== null);
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) return v.slice(1, -1);
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (v === 'null' || v === '~') return null;
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  return v;
}

export function loadConfig() {
  const cfg = structuredClone(DEFAULTS);
  let text = '';
  try { text = fs.readFileSync(CONFIG_FILE, 'utf8'); } catch { return cfg; }
  let section = null;
  for (const raw of text.split('\n')) {
    const line = stripComment(raw).replace(/\s+$/, '');
    if (!line.trim()) continue;
    const m = line.match(/^(\s*)([A-Za-z0-9_]+):\s*(.*)$/);
    if (!m) continue;
    if (m[1].length === 0 && m[3] === '') { section = m[2]; cfg[section] ??= {}; continue; }
    if (section && m[1].length > 0) cfg[section][m[2]] = parseScalar(m[3]);
  }
  cfg.warnings = [];
  for (const [sec, key] of [['workers', 'effort'], ['reviewer', 'effort'], ['planner', 'effort']]) {
    const v = cfg[sec][key];
    if (v != null && !EFFORTS.includes(String(v))) {
      cfg.warnings.push(`config: ${sec}.${key} is "${v}", expected one of ${EFFORTS.join(', ')}; ignoring it`);
      cfg[sec][key] = null;
    }
  }
  return cfg;
}

// ---------------------------------------------------------------- events (metrics)

// One JSON object per line in .dispatcher/events.jsonl: { t, at, type, task, ...data }.
// src/metrics.mjs turns it into the report.
export function event(type, task, data = {}) {
  try {
    fs.mkdirSync(STATE, { recursive: true });
    const t = Date.now();
    fs.appendFileSync(EVENTS, JSON.stringify({ t, at: new Date(t).toISOString(), type, task, ...data }) + '\n');
  } catch { /* metrics must never break the dispatcher */ }
}

// True the first time a task is seen as eligible to start (and records the event).
export function markEligible(name) {
  let seen = {};
  try { seen = JSON.parse(fs.readFileSync(ELIGIBLE, 'utf8')); } catch { /* first time */ }
  if (seen[name]) return false;
  seen[name] = Date.now();
  try { fs.mkdirSync(STATE, { recursive: true }); fs.writeFileSync(ELIGIBLE, JSON.stringify(seen)); } catch { /* ignore */ }
  event('eligible', name);
  return true;
}

// ---------------------------------------------------------------- task files

export const ts = () => {
  const d = new Date(); const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

export const PRIORITIES = ['low', 'medium', 'high', 'critical'];   // ascending: critical is picked first
export const PROJECT_STATUSES = ['draft', 'planning', 'active', 'paused', 'done', 'cancelled'];

function parseFrontmatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---/);
  const fm = {};
  if (m) {
    for (const l of m[1].split('\n')) {
      const kv = stripComment(l).match(/^([A-Za-z0-9_]+):\s*(.*)$/);
      if (kv) fm[kv[1]] = parseScalar(kv[2]);
    }
  }
  return fm;
}

// Projects: projects/<name>/project.md with `id` (2-6 capital letters), `status`, `priority`.
export function listProjects() {
  if (!fs.existsSync(PROJECTS_DIR)) return [];
  const out = [];
  for (const d of fs.readdirSync(PROJECTS_DIR).sort()) {
    const dir = path.join(PROJECTS_DIR, d); const file = path.join(dir, 'project.md');
    if (!fs.existsSync(file)) continue;
    const text = fs.readFileSync(file, 'utf8');
    const fm = parseFrontmatter(text);
    out.push({
      name: d, dir, file, fm, id: String(fm.id ?? ''), status: String(fm.status ?? 'active'),
      priority: PRIORITIES.includes(String(fm.priority)) ? String(fm.priority) : 'medium',
      title: (text.match(/^# (.+)$/m) || [])[1] || d,
    });
  }
  return out;
}

// Every task: those of each project (t.project = the project), then the ad hoc ones (t.project = null).
export function listTasks() {
  const tasks = [];
  for (const p of listProjects()) {
    const dir = path.join(p.dir, 'tasks');
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.md')).sort()) tasks.push(readTask(path.join(dir, f), p));
  }
  if (fs.existsSync(TASKS_DIR)) for (const f of fs.readdirSync(TASKS_DIR).filter((x) => x.endsWith('.md')).sort()) tasks.push(readTask(path.join(TASKS_DIR, f), null));
  return tasks;
}

export function readTask(full, project = null) {
  const text = fs.readFileSync(full, 'utf8');
  const file = path.basename(full);
  const title = (text.match(/^# (.+)$/m) || [])[1] || file;
  return { name: file.replace(/\.md$/, ''), file: full, fm: parseFrontmatter(text), title, project };
}

// New agents (builders, scouts, reviewers, resolvers, merges) start only for tasks of an active project, or ad hoc ones.
export const runnable = (t) => !t.project || t.project.status === 'active';
// The priority a task is scheduled with: its project's, or its own `priority:` when ad hoc (default medium).
export const priorityOf = (t) => {
  const i = PRIORITIES.indexOf(t.project ? t.project.priority : String(t.fm.priority ?? 'medium'));
  return i === -1 ? PRIORITIES.indexOf('medium') : i;
};
// depends_on entries name a task by its full name or by its id alone (TODO-0001).
export const depRefs = (t) => (Array.isArray(t.fm.depends_on) ? t.fm.depends_on : t.fm.depends_on ? [t.fm.depends_on] : []).map(String);
export const resolveDep = (tasks, ref) => tasks.find((x) => x.name === ref) ?? tasks.find((x) => x.name.startsWith(`${ref}-`)) ?? null;
export const findTask = (ref) => resolveDep(listTasks(), String(ref).replace(/\.md$/, ''));

export const fmtValue = (v) => (Array.isArray(v) ? `[${v.join(', ')}]` : String(v));

export function setFields(file, fields) {
  let text = fs.readFileSync(file, 'utf8');
  const m = text.match(/^---\n([\s\S]*?)\n---/);
  if (!m) throw new Error(`no frontmatter in ${file}`);
  let block = m[1];
  const before = (block.match(/^status:\s*(.*)$/m) || [])[1];
  if (fields.status && fields.status !== before && path.basename(file) !== 'project.md') event('status', path.basename(file, '.md'), { from: before ?? null, to: fields.status });
  for (const [k, v] of Object.entries(fields)) {
    if (v === null || v === undefined) continue;
    const re = new RegExp(`^${k}:.*$`, 'm');
    block = re.test(block) ? block.replace(re, () => `${k}: ${fmtValue(v)}`) : `${block}\n${k}: ${fmtValue(v)}`;
  }
  text = `---\n${block}\n---` + text.slice(m[0].length);
  fs.writeFileSync(file, text);
}

export function appendLog(file, msg) {
  const text = fs.readFileSync(file, 'utf8');
  const line = `- ${ts()} ${msg}`;
  const idx = text.indexOf('\n## Log');
  if (idx === -1) { fs.writeFileSync(file, `${text.replace(/\s+$/, '')}\n\n## Log\n\n${line}\n`); return; }
  const next = text.indexOf('\n## ', idx + 1);
  const end = next === -1 ? text.length : next;
  const section = text.slice(idx, end).replace(/\s+$/, '');
  fs.writeFileSync(file, `${text.slice(0, idx)}${section}\n${line}\n${text.slice(end)}`);
}

// ---------------------------------------------------------------- git

export function git(repo, ...args) {
  return execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}
// Put the "approved" label on a task's pull request, or take it off (`on` false). Used by the reviewer when it
// approves (or sends the task back) and, as a safety net, by the merge. Returns '' or the error text; it never throws.
export function setApprovedLabel(repo, pr, label, on = true) {
  if (!label || !pr) return '';
  const gh = (...a) => execFileSync('gh', a, { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  try {
    if (on) {
      try { gh('label', 'create', label, '--color', '0E8A16', '--description', 'Approved by the factory reviewer'); } catch { /* exists already */ }
      gh('pr', 'edit', String(pr), '--add-label', label);
    } else gh('pr', 'edit', String(pr), '--remove-label', label);
    return '';
  } catch (e) { return String(e.stderr || e.message).split('\n')[0]; }
}

export const gitOk = (repo, ...args) => { try { git(repo, ...args); return true; } catch { return false; } };

// After a PR landed on the remote, bring the local base branch up to date so new worktrees start
// from it. Fast-forward only; returns an error message, or null when it worked.
export function syncBaseFromRemote(repo, cfg) {
  try {
    const base = baseBranch(repo, cfg);
    git(repo, 'fetch', 'origin', base);
    if (git(repo, 'rev-parse', '--abbrev-ref', 'HEAD') !== base) return `${repo} is not on ${base}`;
    git(repo, 'merge', '--ff-only', `origin/${base}`);
    return null;
  } catch (e) { return String(e.message).split('\n')[0]; }
}

export function baseBranch(repo, cfg) {
  if (cfg.git.base_branch) return cfg.git.base_branch;
  try { return git(repo, 'symbolic-ref', '--short', 'refs/remotes/origin/HEAD').replace(/^origin\//, ''); } catch { /* no remote */ }
  for (const b of ['main', 'master']) if (gitOk(repo, 'rev-parse', '--verify', `refs/heads/${b}`)) return b;
  return git(repo, 'rev-parse', '--abbrev-ref', 'HEAD');
}

export function finish(t, cfg, why) {
  let stats = {};
  try {
    const { repo, branch, base_sha: from } = t.fm;
    if (repo && branch && from) {
      const num = git(repo, 'diff', '--numstat', from, branch).split('\n').filter(Boolean).map((l) => l.split('\t'));
      stats = {
        commits: Number(git(repo, 'rev-list', '--count', '--no-merges', `${from}..${branch}`)),
        files: num.length,
        added: num.reduce((a, r) => a + (Number(r[0]) || 0), 0),
        removed: num.reduce((a, r) => a + (Number(r[1]) || 0), 0),
      };
    }
  } catch { /* stats are best effort */ }
  event('done', t.name, { why, ...stats });
  setFields(t.file, { status: 'done', updated: ts() });
  appendLog(t.file, `done: ${why}`);
  const wt = t.fm.worktree; const repo = t.fm.repo;
  if (repo && wt && fs.existsSync(wt)) {
    try { git(repo, 'worktree', 'remove', wt); appendLog(t.file, `removed worktree ${wt}`); }
    catch (e) { appendLog(t.file, `could not remove worktree ${wt}: ${String(e.message).split('\n')[0]}`); }
  }
}

// ---------------------------------------------------------------- claude processes

// A finished child whose parent is gone becomes a zombie when PID 1 does not reap
// it (as in claude-box), and kill(pid, 0) still succeeds for a zombie. Check /proc.
export const isAlive = (pid) => {
  try { process.kill(pid, 0); } catch { return false; }
  try {
    const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
    return stat[stat.lastIndexOf(')') + 2] !== 'Z';
  } catch { return true; }
};
export const recordFile = (kind, name) => path.join(STATE, kind, `${name}.json`);
export const readRecord = (kind, name) => { try { return JSON.parse(fs.readFileSync(recordFile(kind, name), 'utf8')); } catch { return null; } };
export const removeRecord = (kind, name) => fs.rmSync(recordFile(kind, name), { force: true });
export const listRecords = (kind) => {
  try { return fs.readdirSync(path.join(STATE, kind)).filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, '')); } catch { return []; }
};

// Every agent process counts against dispatcher.max_parallel_workers, whatever its kind,
// so the machine is not exhausted. Priority when slots are scarce: resolvers, reviewers,
// scouts, then builders (finish started work before starting new work).
export const AGENT_KINDS = ['builders', 'reviewers', 'scouts', 'resolvers', 'planners'];
export const liveAgents = () => AGENT_KINDS.reduce((n, k) => n + listRecords(k).filter((name) => { const r = readRecord(k, name); return r && isAlive(r.pid); }).length, 0);
export const agentBudget = (cfg) => ({ left: Math.max(0, cfg.dispatcher.max_parallel_workers - liveAgents()) });

// State dir rename: .dispatcher/workers/ became .dispatcher/builders/.
export function migrateState() {
  const old = path.join(STATE, 'workers'); const now = path.join(STATE, 'builders');
  try { if (fs.existsSync(old) && !fs.existsSync(now)) fs.renameSync(old, now); } catch { /* ignore */ }
}

// True when any recorded agent (of any kind) has a dead process: its stage is over and the next
// one can start, so the dispatcher's sleep ends early instead of waiting for the next poll.
// Records are removed once collected, so this is false again after the pass that handled them.
export const agentsReady = () => AGENT_KINDS.some((k) => listRecords(k).some((n) => { const r = readRecord(k, n); return r && !isAlive(r.pid); }));
