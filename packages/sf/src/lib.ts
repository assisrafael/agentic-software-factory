// Shared helpers for the software factory dispatcher: paths, config, events, task files, git
// and the run records of agent processes. No dependencies.

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadConfig as coreLoadConfig, stripComment, parseScalar } from '@software-factory/core';
import type { Config, Scalar } from '@software-factory/core';

export type Frontmatter = Record<string, Scalar | Scalar[] | undefined>;
export interface Project { name: string; dir: string; file: string; fm: Frontmatter; id: string; status: string; priority: string; title: string }
export interface Task { name: string; file: string; fm: Frontmatter; title: string; project: Project | null }
export interface AgentRecord { pid: number; [key: string]: unknown }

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

export { EFFORTS, DEFAULTS, stripComment, splitList, parseScalar } from '@software-factory/core';
export const loadConfig = () => coreLoadConfig(CONFIG_FILE);

// ---------------------------------------------------------------- events (metrics)

// One JSON object per line in .dispatcher/events.jsonl: { t, at, type, task, ...data }.
// src/metrics.mjs turns it into the report.
export function event(type: string, task: string | null, data: Record<string, unknown> = {}): void {
  try {
    fs.mkdirSync(STATE, { recursive: true });
    const t = Date.now();
    fs.appendFileSync(EVENTS, JSON.stringify({ t, at: new Date(t).toISOString(), type, task, ...data }) + '\n');
  } catch { /* metrics must never break the dispatcher */ }
}

// True the first time a task is seen as eligible to start (and records the event).
export function markEligible(name: string): boolean {
  let seen: Record<string, number> = {};
  try { seen = JSON.parse(fs.readFileSync(ELIGIBLE, 'utf8')); } catch { /* first time */ }
  if (seen[name]) return false;
  seen[name] = Date.now();
  try { fs.mkdirSync(STATE, { recursive: true }); fs.writeFileSync(ELIGIBLE, JSON.stringify(seen)); } catch { /* ignore */ }
  event('eligible', name);
  return true;
}

// ---------------------------------------------------------------- task files

export const ts = () => {
  const d = new Date(); const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

export const PRIORITIES = ['low', 'medium', 'high', 'critical'];   // ascending: critical is picked first
export const PROJECT_STATUSES = ['draft', 'planning', 'active', 'paused', 'done', 'cancelled'];

export function parseFrontmatter(text: string): Frontmatter {
  const m = text.match(/^---\n([\s\S]*?)\n---/);
  const fm: Frontmatter = {};
  if (m) {
    for (const l of (m[1] as string).split('\n')) {
      const kv = stripComment(l).match(/^([A-Za-z0-9_]+):\s*(.*)$/);
      if (kv) fm[kv[1] as string] = parseScalar(kv[2] as string);
    }
  }
  return fm;
}

// Projects: projects/<name>/project.md with `id` (2-6 capital letters), `status`, `priority`.
export function listProjects(): Project[] {
  if (!fs.existsSync(PROJECTS_DIR)) return [];
  const out: Project[] = [];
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
export function listTasks(): Task[] {
  const tasks: Task[] = [];
  for (const p of listProjects()) {
    const dir = path.join(p.dir, 'tasks');
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.md')).sort()) tasks.push(readTask(path.join(dir, f), p));
  }
  if (fs.existsSync(TASKS_DIR)) for (const f of fs.readdirSync(TASKS_DIR).filter((x) => x.endsWith('.md')).sort()) tasks.push(readTask(path.join(TASKS_DIR, f), null));
  return tasks;
}

export function readTask(full: string, project: Project | null = null): Task {
  const text = fs.readFileSync(full, 'utf8');
  const file = path.basename(full);
  const title = (text.match(/^# (.+)$/m) || [])[1] || file;
  return { name: file.replace(/\.md$/, ''), file: full, fm: parseFrontmatter(text), title, project };
}

// New agents (builders, scouts, reviewers, resolvers, merges) start only for tasks of an active project, or ad hoc ones.
export const runnable = (t: Task) => !t.project || t.project.status === 'active';
// The priority a task is scheduled with: its project's, or its own `priority:` when ad hoc (default medium).
export const priorityOf = (t: Task): number => {
  const i = PRIORITIES.indexOf(t.project ? t.project.priority : String(t.fm.priority ?? 'medium'));
  return i === -1 ? PRIORITIES.indexOf('medium') : i;
};
// depends_on entries name a task by its full name or by its id alone (TODO-0001).
export const depRefs = (t: Task): string[] => (Array.isArray(t.fm.depends_on) ? t.fm.depends_on : t.fm.depends_on ? [t.fm.depends_on] : []).map(String);
export const resolveDep = (tasks: Task[], ref: string): Task | null => tasks.find((x) => x.name === ref) ?? tasks.find((x) => x.name.startsWith(`${ref}-`)) ?? null;
export const findTask = (ref: string | number): Task | null => resolveDep(listTasks(), String(ref).replace(/\.md$/, ''));

export const fmtValue = (v: unknown): string => (Array.isArray(v) ? `[${v.join(', ')}]` : String(v));

export function setFields(file: string, fields: Record<string, unknown>): void {
  let text = fs.readFileSync(file, 'utf8');
  const m = text.match(/^---\n([\s\S]*?)\n---/);
  if (!m) throw new Error(`no frontmatter in ${file}`);
  let block = (m[1] as string);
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

export function appendLog(file: string, msg: string): void {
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

const errMessage = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const errStderr = (e: unknown): string => String((e as { stderr?: unknown } | null)?.stderr ?? '');

export function git(repo: string, ...args: string[]): string {
  return execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}
// Put the "approved" label on a task's pull request, or take it off (`on` false). Used by the reviewer when it
// approves (or sends the task back) and, as a safety net, by the merge. Returns '' or the error text; it never throws.
export function setApprovedLabel(repo: string, pr: string | number | null | undefined, label: string, on = true): string {
  if (!label || !pr) return '';
  const gh = (...a: string[]) => execFileSync('gh', a, { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  try {
    if (on) {
      try { gh('label', 'create', label, '--color', '0E8A16', '--description', 'Approved by the factory reviewer'); } catch { /* exists already */ }
      gh('pr', 'edit', String(pr), '--add-label', label);
    } else gh('pr', 'edit', String(pr), '--remove-label', label);
    return '';
  } catch (e) { return String(errStderr(e) || errMessage(e)).split('\n')[0] as string; }
}

export const gitOk = (repo: string, ...args: string[]): boolean => { try { git(repo, ...args); return true; } catch { return false; } };

// After a PR landed on the remote, bring the local base branch up to date so new worktrees start
// from it. Fast-forward only; returns an error message, or null when it worked.
export function syncBaseFromRemote(repo: string, cfg: Config): string | null {
  try {
    const base = baseBranch(repo, cfg);
    git(repo, 'fetch', 'origin', base);
    if (git(repo, 'rev-parse', '--abbrev-ref', 'HEAD') !== base) return `${repo} is not on ${base}`;
    git(repo, 'merge', '--ff-only', `origin/${base}`);
    return null;
  } catch (e) { return String(errMessage(e)).split('\n')[0] as string; }
}

export function baseBranch(repo: string, cfg: Config): string {
  if (cfg.git.base_branch) return cfg.git.base_branch;
  try { return git(repo, 'symbolic-ref', '--short', 'refs/remotes/origin/HEAD').replace(/^origin\//, ''); } catch { /* no remote */ }
  for (const b of ['main', 'master']) if (gitOk(repo, 'rev-parse', '--verify', `refs/heads/${b}`)) return b;
  return git(repo, 'rev-parse', '--abbrev-ref', 'HEAD');
}

export function finish(t: Task, cfg: Config, why: string): void {
  let stats: Record<string, number> = {};
  try {
    const { repo, branch, base_sha: from } = t.fm as Record<string, string | undefined>;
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
  const wt = t.fm.worktree as string | undefined; const repo = t.fm.repo as string | undefined;
  if (repo && wt && fs.existsSync(wt)) {
    try { git(repo, 'worktree', 'remove', wt); appendLog(t.file, `removed worktree ${wt}`); }
    catch (e) { appendLog(t.file, `could not remove worktree ${wt}: ${String(errMessage(e)).split('\n')[0]}`); }
  }
}

// ---------------------------------------------------------------- claude processes

// A finished child whose parent is gone becomes a zombie when PID 1 does not reap
// it (as in claude-box), and kill(pid, 0) still succeeds for a zombie. Check /proc.
export const isAlive = (pid: number): boolean => {
  try { process.kill(pid, 0); } catch { return false; }
  try {
    const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
    return stat[stat.lastIndexOf(')') + 2] !== 'Z';
  } catch { return true; }
};
export const recordFile = (kind: string, name: string): string => path.join(STATE, kind, `${name}.json`);
export const readRecord = (kind: string, name: string): AgentRecord | null => { try { return JSON.parse(fs.readFileSync(recordFile(kind, name), 'utf8')); } catch { return null; } };
export const removeRecord = (kind: string, name: string): void => fs.rmSync(recordFile(kind, name), { force: true });
export const listRecords = (kind: string): string[] => {
  try { return fs.readdirSync(path.join(STATE, kind)).filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, '')); } catch { return []; }
};

// Every agent process counts against dispatcher.max_parallel_workers, whatever its kind,
// so the machine is not exhausted. Priority when slots are scarce: resolvers, reviewers,
// scouts, then builders (finish started work before starting new work).
export const AGENT_KINDS = ['builders', 'reviewers', 'scouts', 'resolvers', 'planners'];
export const liveAgents = (): number => AGENT_KINDS.reduce((n, k) => n + listRecords(k).filter((name) => { const r = readRecord(k, name); return r && isAlive(r.pid); }).length, 0);
export const agentBudget = (cfg: Config): { left: number } => ({ left: Math.max(0, cfg.dispatcher.max_parallel_workers - liveAgents()) });

// State dir rename: .dispatcher/workers/ became .dispatcher/builders/.
export function migrateState(): void {
  const old = path.join(STATE, 'workers'); const now = path.join(STATE, 'builders');
  try { if (fs.existsSync(old) && !fs.existsSync(now)) fs.renameSync(old, now); } catch { /* ignore */ }
}

// True when any recorded agent (of any kind) has a dead process: its stage is over and the next
// one can start, so the dispatcher's sleep ends early instead of waiting for the next poll.
// Records are removed once collected, so this is false again after the pass that handled them.
export const agentsReady = (): boolean => AGENT_KINDS.some((k) => listRecords(k).some((n) => { const r = readRecord(k, n); return r && !isAlive(r.pid); }));
