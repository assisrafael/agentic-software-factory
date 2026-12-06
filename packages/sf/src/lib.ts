// Shared helpers for the software factory dispatcher: paths, config, events, task files, git
// and the run records of agent processes. No dependencies.

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  loadConfig as coreLoadConfig,
  listProjects as coreListProjects,
  listTasks as coreListTasks,
  findTask as coreFindTask,
  setFields as coreSetFields,
  appendLog as coreAppendLog,
  appendLogOnce as coreAppendLogOnce,
  configureTaskWriter,
  HEARTBEAT_INTERVAL_S,
  updateTask as coreUpdateTask,
  createTaskFile as coreCreateTaskFile,
  ts,
  resolveRepo,
  locate,
} from '@software-factory/core';
import type { Config, EventType, Project, Scalar, Task } from '@software-factory/core';
import { consolidateJournal } from './journal.ts';
export { blockedDetail } from './journal.ts';
import type { Role, RunInfo } from './journal.ts';

export type { Frontmatter, Project, Task } from '@software-factory/core';
// Callbacks and counters a scheduling pass hands to the agent stages.
export type Say = (line: string) => void;
export type Act = { (fn: () => void): void; dry?: boolean };
export interface Budget {
  left: number;
}
export interface AgentRecord {
  pid: number;
  started: number;
  pstart?: number; // process start time in clock ticks, to tell a recycled pid
  out?: string;
  log?: string;
  sha?: string;
  tip?: string;
  [key: string]: unknown;
}

// The factory has three parts: the plugin (rules, config template, engine), a factory folder
// with the tasks and the dispatcher's runtime state, and the product repo the tasks
// target. Where they are is decided in @software-factory/core (locate): CONTROL is $FACTORY_CONTROL, else the
// current folder if it is a factory folder, else a sibling `factory-control/`, else the monorepo's `examples/factory/`, else ROOT.
const LOC = locate({ bundleDir: path.dirname(fileURLToPath(import.meta.url)) });
export const ROOT = LOC.pluginRoot;
export const WORKSPACE = LOC.workspaceRoot ?? path.dirname(LOC.factory); // no workspace found: the folder beside the factory
export const CONTROL = LOC.factory;
export const TASKS_DIR = path.join(CONTROL, 'tasks'); // ad hoc tasks, too small for a project
export const PROJECTS_DIR = path.join(CONTROL, 'projects'); // projects/<name>/project.md + projects/<name>/tasks/
export const CONFIG_FILE = path.join(CONTROL, 'config.yml'); // this factory's settings; config.example.yml in the definition is the template
export const STATE = path.join(CONTROL, '.dispatcher');
// Every task-file write takes this lock briefly, so the dispatcher and CLI commands never interleave.
configureTaskWriter({ lockFile: path.join(STATE, 'writer.lock') });
export const BUILDERS = path.join(STATE, 'builders');
export const LOGS = path.join(STATE, 'logs');
export const LOCK = path.join(STATE, 'lock');
export const BEAT = path.join(STATE, 'heartbeat');
export const EVENTS = path.join(STATE, 'events.jsonl');
export const ELIGIBLE = path.join(STATE, 'eligible.json');
export const JOURNAL = path.join(STATE, 'journal'); // <task>.jsonl, written by agents; <task>.offset, how far the dispatcher has applied it
export const METRICS_MD = path.join(STATE, 'metrics.md');

// ---------------------------------------------------------------- repos

// The local path of a task's `repo:` (a name under .repos/, a GitHub URL or an absolute path), or undefined
// without one. An unresolvable reference is returned as written, so callers fail on it like on a missing path.
export function repoOf(t: Task, workspace: string = WORKSPACE): string | undefined {
  const ref = t.fm.repo;
  if (!ref) return undefined;
  const r = resolveRepo(String(ref), workspace);
  return r.path || String(ref);
}

// Where a task's worktree is: `<workspace>/<git.worktree_dir>/<task name>`. It is derived, never stored in the
// task file, so task files carry no machine path.
export function worktreeOf(t: Task, cfg: Config = loadConfig(), workspace: string = WORKSPACE): string {
  return path.resolve(workspace, cfg.git.worktree_dir, t.name);
}

// A path as written into task Logs: relative to the factory folder, never an absolute machine path.
export const portablePath = (p: string | undefined): string => {
  if (!p) return '(none)';
  const rel = path.relative(CONTROL, p);
  return rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? `<factory>/${rel}` : path.basename(p);
};

// The merge mode that applies to a task: its `merge:`, else its project's, else `merge.mode` in config.yml.
export const mergeModeOf = (t: Task, cfg: Config): string =>
  // a fix task whose pull request changes engine or core source is merged by a person (`ci_heal_manual`, set by the gate)
  t.fm.ci_heal_manual ? 'manual' : String(t.fm.merge ?? t.project?.fm.merge ?? cfg.merge.mode);

// Why a task's repo cannot be used (naming the reference, the path looked at and the fix), or null when it is fine
// or the task has no repo. The engine never clones: a missing repo is for a person to clone into .repos/.
export function repoProblem(t: Task, workspace: string = WORKSPACE): string | null {
  const ref = t.fm.repo;
  if (!ref) return null;
  const r = resolveRepo(String(ref), workspace);
  if (r.ok) return null;
  return `repo ${String(ref)} is not usable (looked at ${r.path || 'no path'}): ${r.error ?? 'unknown problem'}. Fix it, then set status: todo`;
}

// ---------------------------------------------------------------- config

export { EFFORTS, DEFAULTS, stripComment, splitList, parseScalar } from '@software-factory/core';
export const loadConfig = () => coreLoadConfig(CONFIG_FILE);

// ---------------------------------------------------------------- events (metrics)

// One JSON object per line in .dispatcher/events.jsonl: { t, at, type, task, ...data }.
// src/metrics.ts turns it into the report.
export function event(type: EventType, task: string | null, data: Record<string, unknown> = {}): void {
  try {
    fs.mkdirSync(STATE, { recursive: true });
    const t = Date.now();
    fs.appendFileSync(
      EVENTS,
      JSON.stringify({
        t,
        at: new Date(t).toISOString(),
        type,
        task,
        ...data,
      }) + '\n',
    );
  } catch {
    /* metrics must never break the dispatcher */
  }
}

// True the first time a task is seen as eligible to start (and records the event).
export function markEligible(name: string): boolean {
  let seen: Record<string, number> = {};
  try {
    seen = JSON.parse(fs.readFileSync(ELIGIBLE, 'utf8'));
  } catch {
    /* first time */
  }
  if (seen[name]) return false;
  seen[name] = Date.now();
  try {
    fs.mkdirSync(STATE, { recursive: true });
    fs.writeFileSync(ELIGIBLE, JSON.stringify(seen));
  } catch {
    /* ignore */
  }
  event('eligible', name);
  return true;
}

// ---------------------------------------------------------------- task files

export {
  ts,
  PRIORITIES,
  PROJECT_STATUSES,
  fmtValue,
  runnable,
  priorityOf,
  depRefs,
  resolveDep,
  readTask,
  parseFrontmatter,
} from '@software-factory/core';

// The factory folder is passed to core explicitly; these keep the engine's call signatures.
const ctx = { control: CONTROL };
export const listProjects = (): Project[] => coreListProjects(ctx);
export const listTasks = (): Task[] => coreListTasks(ctx);
export const findTask = (ref: string | number): Task | null => coreFindTask(ctx, String(ref));

// Task files of tasks with a journal-bound agent are shadowed in .dispatcher/snapshots/: every write the factory
// makes refreshes the copy, so the copy is "what the factory last wrote" and a difference is an agent's own edit.
export const SNAPSHOTS = path.join(STATE, 'snapshots');
const snapshotOf = (file: string): string => path.join(SNAPSHOTS, path.basename(file));
const hashOf = (text: string): string => createHash('sha256').update(text).digest('hex');
// Writes the snapshot as a fresh 644 file: a copy would carry the task file's 444 mode and the next copy over it
// fails with EACCES on some mounts. Returns the hash of what was written.
const writeSnapshot = (file: string, text: string): string => {
  const snap = snapshotOf(file);
  fs.rmSync(snap, { force: true });
  fs.writeFileSync(snap, text, { mode: 0o644 });
  return hashOf(text);
};
// A failed refresh is loud: the snapshot is stale, so the backstop must not trust it.
let snapshotSay: Say = (line) => console.error(line);
export const setSnapshotSay = (say: Say): void => {
  snapshotSay = say;
};
const refreshSnapshot = (file: string): void => {
  if (!fs.existsSync(snapshotOf(file))) return;
  const name = path.basename(file, '.md');
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    return; /* the task file is gone */
  }
  try {
    // the last factory write, kept in the agent records first (independent of the snapshot write): the backstop
    // compares against it, so a snapshot that fails to refresh is seen as stale instead of reverting the write
    const h = hashOf(text);
    for (const kind of Object.keys(AGENT_ROLES)) {
      const r = readRecord(kind, name);
      if (r) fs.writeFileSync(recordFile(kind, name), JSON.stringify({ ...r, snapHash: h }));
    }
    writeSnapshot(file, text);
  } catch (e) {
    event('task_edit_reverted', name, {
      fields: [],
      role: null,
      error: `snapshot refresh failed: ${errMessage(e)}`,
    });
    snapshotSay(`${name}: could not refresh the task snapshot: ${errMessage(e)}`);
  }
};

/** Why a task is `blocked` (frontmatter `blocked_reason`); see docs/TAXONOMY.md. */
export const BLOCKED_REASONS = [
  'dep_cancelled',
  'builder_failed',
  'builder_timeout',
  'no_commits',
  'branch_gone',
  'pr_closed',
  'conflict_limit',
  'merge_attempts',
  'rework_limit',
  'ci_limit',
  'dep_ci_fix',
  'repo_unusable',
  'start_failed',
  'needs_human',
] as const;

export function setFields(file: string, fields: Record<string, Scalar | undefined>): void {
  if (fields.status && path.basename(file) !== 'project.md') {
    const before = (fs.readFileSync(file, 'utf8').match(/^status:\s*(.*)$/m) || [])[1];
    if (fields.status !== before)
      event('status', path.basename(file, '.md'), {
        from: before ?? null,
        to: fields.status,
      });
  }
  // leaving `blocked` drops its reason
  if (
    fields.status &&
    fields.status !== 'blocked' &&
    (!('blocked_reason' in fields) || !('blocked_detail' in fields))
  ) {
    const text = fs.readFileSync(file, 'utf8');
    if (!('blocked_reason' in fields) && /^blocked_reason:/m.test(text)) fields = { ...fields, blocked_reason: '' };
    if (!('blocked_detail' in fields) && /^blocked_detail:/m.test(text)) fields = { ...fields, blocked_detail: '' };
  }
  coreSetFields(file, fields);
  refreshSnapshot(file);
}

export function appendLog(file: string, msg: string): void {
  coreAppendLog(file, msg);
  refreshSnapshot(file);
}
export function appendLogOnce(file: string, msg: string): void {
  coreAppendLogOnce(file, msg);
  refreshSnapshot(file);
}
export const updateTask: typeof coreUpdateTask = (file, change) => {
  coreUpdateTask(file, change);
  refreshSnapshot(file);
};
export const createTaskFile = coreCreateTaskFile;

// ---------------------------------------------------------------- git

const errMessage = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const errStderr = (e: unknown): string => String((e as { stderr?: unknown } | null)?.stderr ?? '');

// Seconds a `git` or `gh` call may run before it is killed. A hung call (network stall, credential prompt) would
// otherwise freeze the single-threaded dispatcher. `long` calls (push, PR merge, CI logs) get LONG_FACTOR times as much.
export const LONG_FACTOR = 3;
// The setting is cached and re-read only when config.yml changes (size or mtime), not on every call.
let timeoutCache: { key: string; s: number } | null = null;
export function commandTimeoutMs(long = false): number {
  let key = '';
  try {
    const st = fs.statSync(CONFIG_FILE);
    key = `${st.mtimeMs}:${st.size}`;
  } catch {
    /* no config file: the default */
  }
  if (!timeoutCache || timeoutCache.key !== key) {
    let s = 120;
    try {
      s = loadConfig().dispatcher.command_timeout_seconds;
    } catch {
      /* unreadable config: keep the default */
    }
    if (!(s > 0)) s = 120;
    timeoutCache = { key, s };
  }
  const s = timeoutCache.s;
  return Math.round(s * 1000 * (long ? LONG_FACTOR : 1));
}

// The one way the engine runs `git` and `gh`: always with a timeout (a timeout throws like any failed call).
// Dispatcher heartbeat. The pass is synchronous (execFileSync), so no timer can fire inside it: `run()` beats before and
// after each call (at most every HEARTBEAT_INTERVAL_S) and, for a call that may outlast the freshness window, a tiny
// helper process keeps writing the file until the call returns. Only the dispatcher enables it.
let beatEnabled = false;
let lastBeat = 0;
let maxBeatGap = 0; // longest in-process stretch without a beat in the current pass (helper-covered calls excluded)
export function writeBeat(covered = false): void {
  const now = Date.now();
  if (!covered && lastBeat) maxBeatGap = Math.max(maxBeatGap, now - lastBeat);
  lastBeat = now;
  try {
    fs.mkdirSync(STATE, { recursive: true });
    fs.writeFileSync(BEAT, String(Math.floor(lastBeat / 1000)));
  } catch {
    /* ignore */
  }
}
let beatTimer: ReturnType<typeof setInterval> | undefined;
/** Turns the heartbeat on: a timer in the dispatcher itself writes it (async commands leave the event loop free). */
export function enableHeartbeat(): void {
  beatEnabled = true;
  if (!beatTimer) {
    beatTimer = setInterval(() => writeBeat(true), HEARTBEAT_INTERVAL_S * 1000);
    beatTimer.unref();
  }
}
const beatIfDue = (): void => {
  if (beatEnabled && Date.now() - lastBeat >= HEARTBEAT_INTERVAL_S * 1000) writeBeat();
};
const HELPER = `const fs=require('node:fs');const [f,ms,pp]=process.argv.slice(1);const t=()=>{try{process.kill(+pp,0)}catch{process.exit(0)};try{fs.writeFileSync(f,String(Math.floor(Date.now()/1000)))}catch{}};setInterval(t,+ms);`;
// Run a blocking function while a helper process keeps the heartbeat fresh.
export function withHeartbeat<T>(fn: () => T): T {
  if (!beatEnabled) return fn();
  beatIfDue();
  let helper: ReturnType<typeof spawn> | undefined;
  try {
    helper = spawn(process.execPath, ['-e', HELPER, BEAT, String(HEARTBEAT_INTERVAL_S * 1000), String(process.pid)], {
      stdio: 'ignore',
    });
    helper.unref();
  } catch {
    /* beating from before and after the call still applies */
  }
  try {
    return fn();
  } finally {
    helper?.kill('SIGKILL');
    writeBeat(!!helper); // a helper kept the file fresh during the call
  }
}

// ---- timing (ASY-0006): every command the dispatcher waits for is recorded as a `cmd` event, every pass as a `pass`
// event. Nothing here changes what runs; the cost is one appended line per command.
let cmdTask: string | null = null;
let passId: number | null = null;
let passStart = 0;
let passSlots: { free: number; max: number } | null = null;
let passEligible: string[] = [];
/** The task the commands that follow are for (null: shared work). Set per task by the loops of the pass. */
export function setCmdTask(name: string | null): void {
  cmdTask = name;
}
export function beginPass(): void {
  passId = passStart = Date.now();
  passSlots = null;
  passEligible = [];
  maxBeatGap = 0;
  cmdTask = null;
}
export function notePassSlots(free: number, max: number): void {
  passSlots = { free, max };
}
/** A task that could start now were an agent slot free (eligible, not held by dependencies, overlap or a pause). */
export function notePassEligible(name: string): void {
  passEligible.push(name);
}
export function endPass(): void {
  if (passId === null) return;
  const end = Date.now();
  event('pass', null, {
    pass: passId,
    start: passStart,
    end,
    ms: end - passStart,
    slots_free: passSlots?.free ?? null,
    slots_max: passSlots?.max ?? null,
    max_beat_gap_ms: maxBeatGap,
    eligible: passEligible.length,
    eligible_tasks: passEligible.slice(0, 5),
  });
  passId = null;
  cmdTask = null;
}
/** Kind of a command for the report: `gh pr merge`, `git push`, `setup`. */
export function cmdKind(cmd: string, args: string[]): string {
  if (cmd !== 'git' && cmd !== 'gh') return cmd;
  const a = args[0] === '-C' ? args.slice(2) : args;
  return cmd === 'gh'
    ? `gh ${a[0] ?? ''} ${a[1] && !a[1].startsWith('-') ? a[1] : ''}`.trim()
    : `git ${a[0] ?? ''}`.trim();
}
/** Runs `fn` (a command, blocking or async) and records how long it took and whether it failed. */
export function timed<T>(kind: string, fn: () => T): T {
  const start = Date.now();
  // only the live dispatcher records (not dry runs or CLI commands, which must not write events)
  const record = (ok: boolean) => {
    if (beatEnabled)
      event('cmd', cmdTask, {
        kind,
        start,
        ms: Date.now() - start,
        ok,
        pass: passId,
      });
  };
  let result: T;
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
      },
    ) as T;
  }
  record(true);
  return result;
}

export function run(
  cmd: 'git' | 'gh',

  args: string[],
  opts: {
    cwd?: string;
    long?: boolean;
    maxBuffer?: number;
    stderr?: 'pipe' | 'ignore';
    input?: string;
    env?: NodeJS.ProcessEnv;
  } = {},
): string {
  const exec = () =>
    execFileSync(cmd, args, {
      cwd: opts.cwd,
      encoding: 'utf8',
      stdio: [opts.input === undefined ? 'ignore' : 'pipe', 'pipe', opts.stderr ?? 'pipe'],
      ...(opts.input === undefined ? {} : { input: opts.input }),
      ...(opts.env ? { env: opts.env } : {}),
      timeout: commandTimeoutMs(opts.long),
      killSignal: 'SIGKILL',
      ...(opts.maxBuffer ? { maxBuffer: opts.maxBuffer } : {}),
    });
  // a call that can outlast a third of the freshness window gets the helper; shorter ones just beat around it
  const kind = cmdKind(cmd, args);
  if (commandTimeoutMs(opts.long) < 30e3) {
    beatIfDue();
    return timed(kind, exec);
  }
  return timed(kind, () => withHeartbeat(exec));
}

export type RunOpts = {
  cwd?: string;
  long?: boolean;
  maxBuffer?: number;
  stderr?: 'pipe' | 'ignore';
  input?: string;
  env?: NodeJS.ProcessEnv;
  /** Overrides the limit derived from `long` (declared setup commands get a multiple of it). */
  timeoutMs?: number;
  /** Timing event kind, when not derived from the command (`setup`, `fixup`). */
  kind?: string;
};
/** Non-blocking twin of `run`: same limits, input, environment, output cap and timing event, but the event loop keeps
 *  serving timers while the command works. A command over its limit is killed with SIGKILL and rejects with an error
 *  like execFileSync's (`code: 'ETIMEDOUT'`, `killed`, `signal`, `stdout`, `stderr`, `status`). */
export function runAsync(
  cmd: 'git' | 'gh' | 'sh' | (string & {}),
  args: string[],
  opts: RunOpts = {},
): Promise<string> {
  const exec = () =>
    new Promise<string>((resolve, reject) => {
      const timeout = opts.timeoutMs ?? commandTimeoutMs(opts.long);
      const maxBuffer = opts.maxBuffer ?? 1024 * 1024;
      const child = spawn(cmd, args, {
        cwd: opts.cwd,
        stdio: [opts.input === undefined ? 'ignore' : 'pipe', 'pipe', opts.stderr ?? 'pipe'],
        ...(opts.env ? { env: opts.env } : {}),
      });
      const out: Buffer[] = [];
      const err: Buffer[] = [];
      let outLen = 0;
      let errLen = 0;
      let failure: Error | null = null;
      let killed = false;
      let settled = false;
      const kill = () => {
        killed = true;
        child.kill('SIGKILL');
      };
      const timer = setTimeout(() => {
        failure ??= Object.assign(new Error(`spawnAsync ${cmd} ETIMEDOUT`), {
          code: 'ETIMEDOUT',
        });
        kill();
      }, timeout);
      const collect = (chunks: Buffer[], len: number, d: Buffer): number => {
        chunks.push(d);
        len += d.length;
        if (len > maxBuffer && !killed) {
          failure ??= Object.assign(new Error(`${cmd} stdout maxBuffer length exceeded`), {
            code: 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER',
          });
          kill();
        }
        return len;
      };
      child.stdout!.on('data', (d: Buffer) => (outLen = collect(out, outLen, d)));
      child.stderr?.on('data', (d: Buffer) => (errLen = collect(err, errLen, d)));
      child.on('error', (e) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(e);
      });
      // a killed shell can leave a grandchild holding the pipes: do not wait for them to close
      child.on('exit', (status, signal) => {
        if (failure) finish(status, signal);
      });
      child.on('close', (status, signal) => finish(status, signal));
      const finish = (status: number | null, signal: NodeJS.Signals | null) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        const stdout = Buffer.concat(out).toString('utf8');
        const stderr = Buffer.concat(err).toString('utf8');
        if (!failure && status === 0) return resolve(stdout);
        const e = failure ?? new Error(`Command failed: ${cmd} ${args.join(' ')}\n${stderr}`);
        reject(
          Object.assign(e, {
            pid: child.pid,
            status,
            signal,
            killed: killed && !!failure,
            stdout,
            stderr: opts.stderr === 'ignore' ? null : stderr,
          }),
        );
      };
      if (opts.input !== undefined) {
        child.stdin!.on('error', () => {
          /* the command exited before reading its input: its exit status tells the rest */
        });
        child.stdin!.end(opts.input);
      }
    });
  beatIfDue();
  return timed(opts.kind ?? cmdKind(cmd, args), exec);
}

export function gitAsync(repo: string, ...args: string[]): Promise<string> {
  return runAsync('git', ['-C', repo, ...args], {
    long: args[0] === 'push',
  }).then((o) => o.trim());
}

export function git(repo: string, ...args: string[]): string {
  return run('git', ['-C', repo, ...args], { long: args[0] === 'push' }).trim();
}
// Push a task branch. A plain push first; if the remote has diverged (an agent amended or rebased its commits) and the
// branch is a `task/*` branch, retry with `--force-with-lease` pinned to the remote tip read just now, so a commit
// pushed by someone else in between is never overwritten. Any other branch is never force-pushed.
// `opts.lease` false (the manual `task push` without `--lease`) turns the retry off: a diverged branch then fails.
export function pushBranch(repo: string, branch: string, opts: { lease?: boolean } = {}): string {
  try {
    return git(repo, 'push', 'origin', branch);
  } catch (e) {
    const msg = `${(e as { stderr?: unknown })?.stderr ?? ''}${e instanceof Error ? e.message : ''}`;
    if (opts.lease === false || !branch.startsWith('task/') || !/non-fast-forward|fetch first|\[rejected\]/.test(msg))
      throw e;
    const remote = git(repo, 'ls-remote', 'origin', `refs/heads/${branch}`).split(/\s/)[0];
    if (!remote) throw e;
    return git(repo, 'push', `--force-with-lease=refs/heads/${branch}:${remote}`, 'origin', branch);
  }
}
/** Non-blocking twin of `pushBranch`: same commands in the same order, same errors. */
export async function pushBranchAsync(repo: string, branch: string, opts: { lease?: boolean } = {}): Promise<string> {
  try {
    return await gitAsync(repo, 'push', 'origin', branch);
  } catch (e) {
    const msg = `${(e as { stderr?: unknown })?.stderr ?? ''}${e instanceof Error ? e.message : ''}`;
    if (opts.lease === false || !branch.startsWith('task/') || !/non-fast-forward|fetch first|\[rejected\]/.test(msg))
      throw e;
    const remote = (await gitAsync(repo, 'ls-remote', 'origin', `refs/heads/${branch}`)).split(/\s/)[0];
    if (!remote) throw e;
    return await gitAsync(repo, 'push', `--force-with-lease=refs/heads/${branch}:${remote}`, 'origin', branch);
  }
}
// Put the "approved" label on a task's pull request, or take it off (`on` false). Used by the reviewer when it
// approves (or sends the task back) and, as a safety net, by the merge. Returns '' or the error text; it never throws.
export function setApprovedLabel(
  repo: string,
  pr: string | number | null | undefined,
  label: string,
  on = true,
): string {
  if (!label || !pr) return '';
  const gh = (...a: string[]) => run('gh', a, { cwd: repo }).trim();
  try {
    if (on) {
      try {
        gh('label', 'create', label, '--color', '0E8A16', '--description', 'Approved by the factory reviewer');
      } catch {
        /* exists already */
      }
      gh('pr', 'edit', String(pr), '--add-label', label);
    } else gh('pr', 'edit', String(pr), '--remove-label', label);
    return '';
  } catch (e) {
    return String(errStderr(e) || errMessage(e)).split('\n')[0] as string;
  }
}

/** Non-blocking twin of `setApprovedLabel`: same `gh` calls, returns '' or the error text, never throws. */
export async function setApprovedLabelAsync(
  repo: string,
  pr: string | number | null | undefined,
  label: string,
  on = true,
): Promise<string> {
  if (!label || !pr) return '';
  const gh = async (...a: string[]) => (await runAsync('gh', a, { cwd: repo })).trim();
  try {
    if (on) {
      try {
        await gh('label', 'create', label, '--color', '0E8A16', '--description', 'Approved by the factory reviewer');
      } catch {
        /* exists already */
      }
      await gh('pr', 'edit', String(pr), '--add-label', label);
    } else await gh('pr', 'edit', String(pr), '--remove-label', label);
    return '';
  } catch (e) {
    return String(errStderr(e) || errMessage(e)).split('\n')[0] as string;
  }
}

// The hold state of a PR the factory will not merge: a draft with the hold label (`hold` true), or ready without it.
// Acts only where `isDraft` / `labels` (from the PR signals pass's `gh pr view`) differ. Returns the errors, one per
// failed `gh` call, and never throws.
export function setHoldState(
  repo: string,
  pr: string | number,
  label: string,
  hold: boolean,
  seen: { isDraft?: boolean; labels?: { name: string }[] | null },
): string[] {
  const errs: string[] = [];
  const gh = (...a: string[]) => run('gh', a, { cwd: repo }).trim();
  const attempt = (what: string, f: () => void) => {
    try {
      f();
    } catch (e) {
      errs.push(`${what}: ${String(errStderr(e) || errMessage(e)).split('\n')[0]}`);
    }
  };
  const isDraft = seen.isDraft === true;
  const hasLabel = !!label && !!seen.labels?.some((l) => l.name === label);
  if (hold && !isDraft) attempt('could not convert to draft', () => gh('pr', 'ready', String(pr), '--undo'));
  if (!hold && isDraft) attempt('could not mark ready', () => gh('pr', 'ready', String(pr)));
  if (label && hold && !hasLabel)
    attempt(`could not add the ${label} label`, () => {
      try {
        gh('label', 'create', label, '--color', 'B60205', '--description', 'The factory will not merge this PR yet');
      } catch {
        /* exists already */
      }
      gh('pr', 'edit', String(pr), '--add-label', label);
    });
  if (label && !hold && hasLabel)
    attempt(`could not remove the ${label} label`, () => gh('pr', 'edit', String(pr), '--remove-label', label));
  return errs;
}

/** Non-blocking twin of `setHoldState`: same `gh` calls in the same order, returns the errors, never throws. */
export async function setHoldStateAsync(
  repo: string,
  pr: string | number,
  label: string,
  hold: boolean,
  seen: { isDraft?: boolean; labels?: { name: string }[] | null },
): Promise<string[]> {
  const errs: string[] = [];
  const gh = async (...a: string[]) => (await runAsync('gh', a, { cwd: repo })).trim();
  const attempt = async (what: string, f: () => Promise<unknown>) => {
    try {
      await f();
    } catch (e) {
      errs.push(`${what}: ${String(errStderr(e) || errMessage(e)).split('\n')[0]}`);
    }
  };
  const isDraft = seen.isDraft === true;
  const hasLabel = !!label && !!seen.labels?.some((l) => l.name === label);
  if (hold && !isDraft) await attempt('could not convert to draft', () => gh('pr', 'ready', String(pr), '--undo'));
  if (!hold && isDraft) await attempt('could not mark ready', () => gh('pr', 'ready', String(pr)));
  if (label && hold && !hasLabel)
    await attempt(`could not add the ${label} label`, async () => {
      try {
        await gh(
          'label',
          'create',
          label,
          '--color',
          'B60205',
          '--description',
          'The factory will not merge this PR yet',
        );
      } catch {
        /* exists already */
      }
      await gh('pr', 'edit', String(pr), '--add-label', label);
    });
  if (label && !hold && hasLabel)
    await attempt(`could not remove the ${label} label`, () => gh('pr', 'edit', String(pr), '--remove-label', label));
  return errs;
}

export const gitOk = (repo: string, ...args: string[]): boolean => {
  try {
    git(repo, ...args);
    return true;
  } catch {
    return false;
  }
};

export const gitOkAsync = async (repo: string, ...args: string[]): Promise<boolean> => {
  try {
    await gitAsync(repo, ...args);
    return true;
  } catch {
    return false;
  }
};

// After a PR landed on the remote, bring the local base branch up to date so new worktrees start
// from it. Fast-forward only; returns an error message, or null when it worked.
export function syncBaseFromRemote(repo: string, cfg: Config): string | null {
  try {
    const base = baseBranch(repo, cfg);
    git(repo, 'fetch', 'origin', base);
    if (git(repo, 'rev-parse', '--abbrev-ref', 'HEAD') !== base) return `${repo} is not on ${base}`;
    git(repo, 'merge', '--ff-only', `origin/${base}`);
    return null;
  } catch (e) {
    return String(errMessage(e)).split('\n')[0] as string;
  }
}

/** Non-blocking twin of `syncBaseFromRemote`. */
export async function syncBaseFromRemoteAsync(repo: string, cfg: Config): Promise<string | null> {
  try {
    const base = await baseBranchAsync(repo, cfg);
    await gitAsync(repo, 'fetch', 'origin', base);
    if ((await gitAsync(repo, 'rev-parse', '--abbrev-ref', 'HEAD')) !== base) return `${repo} is not on ${base}`;
    await gitAsync(repo, 'merge', '--ff-only', `origin/${base}`);
    return null;
  } catch (e) {
    return String(errMessage(e)).split('\n')[0] as string;
  }
}

// The commit a new task branch starts from: `origin/<base>` when the remote exists and is strictly ahead of the
// local base (the local sync may have failed on a dirty checkout), else the local base. Fetches first; a fetch
// failure is returned as `warn` (the caller logs it once) and the local base is used.
export function startPoint(repo: string, cfg: Config, base: string): { ref: string; warn?: string } {
  if (!gitOk(repo, 'remote', 'get-url', 'origin')) return { ref: base };
  let warn: string | undefined;
  try {
    git(repo, 'fetch', 'origin', base);
  } catch (e) {
    warn = `could not fetch origin/${base} (${String(errMessage(e)).split('\n')[0]}); started from local ${base}`;
  }
  const remote = `refs/remotes/origin/${base}`;
  if (
    !warn &&
    gitOk(repo, 'rev-parse', '--verify', remote) &&
    git(repo, 'rev-parse', remote) !== git(repo, 'rev-parse', base) &&
    gitOk(repo, 'merge-base', '--is-ancestor', base, remote)
  )
    return { ref: remote };
  return { ref: base, ...(warn ? { warn } : {}) };
}

/** Non-blocking twin of `startPoint`. */
export async function startPointAsync(
  repo: string,
  cfg: Config,
  base: string,
): Promise<{ ref: string; warn?: string }> {
  if (!(await gitOkAsync(repo, 'remote', 'get-url', 'origin'))) return { ref: base };
  let warn: string | undefined;
  try {
    await gitAsync(repo, 'fetch', 'origin', base);
  } catch (e) {
    warn = `could not fetch origin/${base} (${String(errMessage(e)).split('\n')[0]}); started from local ${base}`;
  }
  const remote = `refs/remotes/origin/${base}`;
  if (
    !warn &&
    (await gitOkAsync(repo, 'rev-parse', '--verify', remote)) &&
    (await gitAsync(repo, 'rev-parse', remote)) !== (await gitAsync(repo, 'rev-parse', base)) &&
    (await gitOkAsync(repo, 'merge-base', '--is-ancestor', base, remote))
  )
    return { ref: remote };
  return { ref: base, ...(warn ? { warn } : {}) };
}

export function baseBranch(repo: string, cfg: Config): string {
  if (cfg.git.base_branch) return cfg.git.base_branch;
  try {
    return git(repo, 'symbolic-ref', '--short', 'refs/remotes/origin/HEAD').replace(/^origin\//, '');
  } catch {
    /* no remote */
  }
  for (const b of ['main', 'master']) if (gitOk(repo, 'rev-parse', '--verify', `refs/heads/${b}`)) return b;
  return git(repo, 'rev-parse', '--abbrev-ref', 'HEAD');
}

export async function baseBranchAsync(repo: string, cfg: Config): Promise<string> {
  if (cfg.git.base_branch) return cfg.git.base_branch;
  try {
    return (await gitAsync(repo, 'symbolic-ref', '--short', 'refs/remotes/origin/HEAD')).replace(/^origin\//, '');
  } catch {
    /* no remote */
  }
  for (const b of ['main', 'master']) if (await gitOkAsync(repo, 'rev-parse', '--verify', `refs/heads/${b}`)) return b;
  return gitAsync(repo, 'rev-parse', '--abbrev-ref', 'HEAD');
}

export const DONE_VIA = [
  'merged_by_dispatcher',
  'merged_by_person',
  'delivered',
  'check_passed',
  'done_by_hand',
] as const;
export type DoneVia = (typeof DONE_VIA)[number];

export function finish(t: Task, cfg: Config, why: string, via: DoneVia): void {
  let stats: Record<string, number> = {};
  try {
    const { branch, base_sha: from } = t.fm as Record<string, string | undefined>;
    const repo = repoOf(t);
    if (repo && branch && from) {
      const num = git(repo, 'diff', '--numstat', from, branch)
        .split('\n')
        .filter(Boolean)
        .map((l) => l.split('\t'));
      stats = {
        commits: Number(git(repo, 'rev-list', '--count', '--no-merges', `${from}..${branch}`)),
        files: num.length,
        added: num.reduce((a, r) => a + (Number(r[0]) || 0), 0),
        removed: num.reduce((a, r) => a + (Number(r[1]) || 0), 0),
      };
    }
  } catch {
    /* stats are best effort */
  }
  event('done', t.name, { why, via, ...stats });
  setFields(t.file, { status: 'done', done_via: via, updated: ts() });
  appendLog(t.file, `done: ${why}`);
  // a finished task keeps no journal or offset (archiving the task itself is `gc`'s)
  for (const f of [journalFile(t.name), path.join(JOURNAL, `${t.name}.offset`)]) fs.rmSync(f, { force: true });
  const repo = repoOf(t);
  const wt = repo ? worktreeOf(t) : undefined;
  if (repo && wt && fs.existsSync(wt)) {
    try {
      git(repo, 'worktree', 'remove', wt);
      appendLog(t.file, 'removed worktree <worktree>');
    } catch (e) {
      appendLog(t.file, `could not remove worktree <worktree>: ${String(errMessage(e)).split('\n')[0]}`);
    }
  }
}

// ---------------------------------------------------------------- claude processes

// Start time of a process in clock ticks (field 22 of /proc/<pid>/stat), or null where
// /proc is unavailable. The comm field may contain spaces and parentheses, so fields are
// counted from the last ")".
export const procStart = (pid: number, procRoot = '/proc'): number | null => {
  try {
    const stat = fs.readFileSync(`${procRoot}/${pid}/stat`, 'utf8');
    const n = Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19]);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
};

// A finished child whose parent is gone becomes a zombie when PID 1 does not reap
// it (as in claude-box), and kill(pid, 0) still succeeds for a zombie. Check /proc.
// A recycled pid (after a restart or reboot) is another process: when the record carries
// the start time (`pstart`), a different start time means the agent is gone.
export const isAlive = (who: number | { pid: number; pstart?: unknown }, procRoot = '/proc'): boolean => {
  const pid = typeof who === 'number' ? who : who.pid;
  try {
    process.kill(pid, 0);
  } catch {
    return false;
  }
  try {
    const stat = fs.readFileSync(`${procRoot}/${pid}/stat`, 'utf8');
    if (stat[stat.lastIndexOf(')') + 2] === 'Z') return false;
    if (typeof who !== 'number' && typeof who.pstart === 'number') {
      const now = procStart(pid, procRoot);
      if (now !== null && now !== who.pstart) return false;
    }
    return true;
  } catch {
    return true;
  }
};
export const recordFile = (kind: string, name: string): string => path.join(STATE, kind, `${name}.json`);
export const readRecord = (kind: string, name: string): AgentRecord | null => {
  try {
    return JSON.parse(fs.readFileSync(recordFile(kind, name), 'utf8'));
  } catch {
    return null;
  }
};
// Removes an agent's record. The task's journal is swept first, while the record still names the run, so the
// entries of an agent that exited since the pass began are not lost (README, "Agent journal").
export const removeRecord = (kind: string, name: string): void => {
  if (AGENT_ROLES[kind]) consolidateTaskJournal(name, () => {});
  fs.rmSync(recordFile(kind, name), { force: true });
  if (AGENT_ROLES[kind] && !Object.keys(AGENT_ROLES).some((k) => readRecord(k, name))) {
    fs.rmSync(path.join(SNAPSHOTS, `${name}.md`), { force: true });
    unlockTask(name);
  }
};
export const listRecords = (kind: string): string[] => {
  try {
    return fs
      .readdirSync(path.join(STATE, kind))
      .filter((f) => f.endsWith('.json'))
      .map((f) => f.replace(/\.json$/, ''));
  } catch {
    return [];
  }
};

// Every agent process counts against dispatcher.max_parallel_workers, whatever its kind,
// so the machine is not exhausted. Priority when slots are scarce: resolvers, reviewers,
// scouts, then builders (finish started work before starting new work).
export const AGENT_KINDS = ['builders', 'reviewers', 'scouts', 'resolvers', 'planners'];
// Running agents per kind (a record whose process is alive), for the slot limit and the views.
export const liveAgentCounts = (): Record<string, number> =>
  Object.fromEntries(
    AGENT_KINDS.map((k) => [
      k,
      listRecords(k).filter((name) => {
        const r = readRecord(k, name);
        return r && isAlive(r);
      }).length,
    ]),
  );
export const liveAgents = (): number => Object.values(liveAgentCounts()).reduce((a, b) => a + b, 0);
export const agentBudget = (cfg: Config): { left: number } => ({
  left: Math.max(0, cfg.dispatcher.max_parallel_workers - liveAgents()),
});

// State dir rename: .dispatcher/workers/ became .dispatcher/builders/.
export function migrateState(): void {
  const old = path.join(STATE, 'workers');
  const now = path.join(STATE, 'builders');
  try {
    if (fs.existsSync(old) && !fs.existsSync(now)) fs.renameSync(old, now);
  } catch {
    /* ignore */
  }
}

// True when any recorded agent (of any kind) has a dead process: its stage is over and the next
// one can start, so the dispatcher's sleep ends early instead of waiting for the next poll.
// Records are removed once collected, so this is false again after the pass that handled them.
export const agentsReady = (): boolean =>
  AGENT_KINDS.some((k) =>
    listRecords(k).some((n) => {
      const r = readRecord(k, n);
      return r && !isAlive(r);
    }),
  );

// ---------------------------------------------------------------- agent journals

// Tasks by name. Callers that handle many tasks build it once instead of parsing every task file per task.
export const taskMap = (tasks: Task[] = listTasks()): Map<string, Task> => new Map(tasks.map((t) => [t.name, t]));

// Which role each kind of agent record is, for the journal.
export const AGENT_ROLES: Record<string, Role> = {
  builders: 'builder',
  reviewers: 'reviewer',
  resolvers: 'resolver',
  planners: 'planner',
};
export const journalFile = (task: string): string => path.join(JOURNAL, `${task}.jsonl`);

// Applies the new lines of every task's journal to its task file (README, "Agent journal"). Runs at the start
// of every pass, before finished agents are collected, so it is also the final sweep of an agent that exited
// (or was killed) and a catch-up after the dispatcher was stopped.
export function consolidateJournals(say: Say, tasks: Task[] = listTasks()): void {
  let names: string[];
  try {
    names = fs.readdirSync(JOURNAL).filter((f) => f.endsWith('.jsonl'));
  } catch {
    return;
  }
  const byName = taskMap(tasks);
  for (const f of names) consolidateTaskJournal(f.replace(/\.jsonl$/, ''), say, byName);
}

// One task's journal: applies its new lines using the runs recorded for it right now. Called by the pass and
// before an agent record is removed or replaced (the final sweep of that run).
export function consolidateTaskJournal(name: string, say: Say, byName?: Map<string, Task>): void {
  if (!fs.existsSync(journalFile(name))) return;
  const t = (byName ?? taskMap()).get(name);
  if (!t) return; // no such task (a planner's project journal belongs to the planner CLI)
  const runs: Record<string, RunInfo> = {};
  for (const [kind, role] of Object.entries(AGENT_ROLES)) {
    const r = readRecord(kind, name);
    if (r && typeof r.run === 'string')
      runs[r.run] = {
        role,
        sha: typeof r.sha === 'string' ? r.sha : undefined,
        round: typeof r.round === 'number' ? r.round : undefined,
      };
  }
  const statusBefore = /^status:\s*(.*)$/m.exec(fs.readFileSync(t.file, 'utf8'))?.[1];
  try {
    const res = consolidateJournal({
      taskFile: t.file,
      journal: journalFile(name),
      offsetFile: path.join(JOURNAL, `${name}.offset`),
      runs,
      hasRepo: !!t.fm.repo,
    });
    refreshSnapshot(t.file);
    const statusAfter = /^status:\s*(.*)$/m.exec(fs.readFileSync(t.file, 'utf8'))?.[1];
    if (statusAfter !== statusBefore)
      event('status', name, {
        from: statusBefore ?? null,
        to: statusAfter ?? null,
      });
    if (res.applied) event('journal_applied', name, { entries: res.applied });
    if (res.dropped) {
      event('journal_dropped', name, {
        entries: res.dropped,
        reasons: res.reasons,
      });
      say(`${name}: dropped ${res.dropped} journal entr${res.dropped === 1 ? 'y' : 'ies'} (${res.reasons.join('; ')})`);
    }
  } catch (e) {
    say(`${name}: could not apply the journal: ${errMessage(e)}`);
  }
}

// Starts shadowing a task's file for the backstop below (the agent was just started, so the file is as the
// factory wrote it).
// Throws when the snapshot cannot be written; returns the hash of the file as the factory wrote it.
export function snapshotTask(name: string, byName?: Map<string, Task>): string | null {
  const t = (byName ?? taskMap()).get(name);
  if (!t) return null;
  fs.mkdirSync(SNAPSHOTS, { recursive: true });
  return writeSnapshot(t.file, fs.readFileSync(t.file, 'utf8'));
}

// True while any agent (of any kind) of this task or project runs.
export const taskAgentAlive = (name: string): boolean =>
  AGENT_KINDS.some((k) => {
    const r = readRecord(k, name);
    return !!r && isAlive(r);
  });

// The task file is read-only (mode 444) while an agent runs on it. The factory writes by rename into the folder,
// which a read-only file does not block, and the write module keeps the file's mode. Root ignores the mode bits.
const taskFile = (name: string, byName?: Map<string, Task>): string | undefined =>
  (byName ?? taskMap()).get(name)?.file;
export function lockTask(name: string, byName?: Map<string, Task>): void {
  const f = taskFile(name, byName);
  if (f) fs.chmodSync(f, 0o444);
}
export function unlockTask(name: string, byName?: Map<string, Task>): void {
  const f = taskFile(name, byName);
  if (f && !(fs.statSync(f).mode & 0o200)) fs.chmodSync(f, 0o644);
}
// A killed dispatcher or agent can leave a task locked with no agent record: the next pass makes it writable.
export function unlockIdleTasks(): void {
  for (const t of listTasks()) {
    try {
      if (fs.statSync(t.file).mode & 0o200) continue;
      if (!Object.keys(AGENT_ROLES).some((k) => readRecord(k, t.name))) fs.chmodSync(t.file, 0o644);
    } catch {
      /* gone */
    }
  }
}

const fmLines = (text: string): string[] => (/^---\n([\s\S]*?)\n---/.exec(text)?.[1] ?? '').split('\n');

// Backstop: a task file an agent edited directly (instead of using its role CLI) is restored from the snapshot
// and the edit is logged. Runs at the start of every pass, before the journals are applied. A task with a
// running agent from before the journal existed (its record has no `run`) is left alone: that agent still
// writes the file the old way and is read once. Remove this compatibility one release after RVW-0015 ships.
export function restoreAgentEdits(say: Say, tasks: Task[] = listTasks()): void {
  const byName = taskMap(tasks);
  let names: string[];
  try {
    names = fs.readdirSync(SNAPSHOTS).filter((f) => f.endsWith('.md'));
  } catch {
    return;
  }
  for (const f of names) {
    const name = f.replace(/\.md$/, '');
    const t = byName.get(name);
    if (!t) {
      fs.rmSync(path.join(SNAPSHOTS, f), { force: true });
      continue;
    }
    const snap = fs.readFileSync(path.join(SNAPSHOTS, f), 'utf8');
    const now = fs.readFileSync(t.file, 'utf8');
    const rec = Object.keys(AGENT_ROLES)
      .map((k) => readRecord(k, name))
      .find((r) => r);
    const expected = typeof rec?.snapHash === 'string' ? rec.snapHash : hashOf(snap);
    if (hashOf(now) === expected) continue;
    if (hashOf(snap) !== expected) {
      // the copy is stale (a failed refresh): reverting to it would undo the factory's own writes
      say(`${name}: the task snapshot is stale; not reverting, taking the file as it is`);
      refreshSnapshot(t.file);
      continue;
    }
    const legacy = Object.keys(AGENT_ROLES).some((k) => {
      const r = readRecord(k, name);
      return r && typeof r.run !== 'string';
    });
    if (legacy) {
      refreshSnapshot(t.file);
      continue;
    }
    const was = new Set(fmLines(snap));
    const changed = [
      ...new Set(
        fmLines(now)
          .filter((l) => !was.has(l))
          .map((l) => l.split(':')[0] as string),
      ),
    ];
    const agent = Object.entries(AGENT_ROLES).find(([kind]) => readRecord(kind, name))?.[1];
    const by = agent ? `a ${agent}` : 'an agent';
    coreUpdateTask(t.file, () => snap);
    coreAppendLog(
      t.file,
      `dispatcher: reverted a direct edit of the task file by ${by}${changed.length ? ` (frontmatter: ${changed.join(', ')})` : ''}; agents report through their sf-<role> CLI`,
    );
    refreshSnapshot(t.file);
    event('task_edit_reverted', name, { fields: changed, role: agent ?? null });
    say(`${name}: reverted a direct edit of the task file by ${by}${changed.length ? ` (${changed.join(', ')})` : ''}`);
  }
}

/** Lines of a "waiting" state: logged once, again only after the line changed or went away for a pass. Plain substring checks, no backtracking. */
const WAITING_PARTS = [
  ': eligible, waiting for a',
  ': eligible, no free agent slot',
  ': eligible, scout is guessing',
  ': held, overlaps',
  ': ready, but project',
  ': approved, waiting for a planner',
  ': approved, no free agent slot',
  ' task(s) waiting on dependencies',
  ' task(s) eligible, but',
  'low memory: below dispatcher.min_free_mb',
];
export const WAITING_LINE = {
  test(l: string): boolean {
    if (WAITING_PARTS.some((p) => l.includes(p))) return true;
    if (l.includes(': eligible, but ') && (l.includes(' holds new agents') || l.includes(' is paused'))) return true;
    if (/: retry \d+ waits/.test(l)) return true;
    return l.includes('CI on PR ') && l.endsWith('; waiting');
  },
};

/** Drops the waiting lines a pass repeats from the pass before; returns the lines to log and the set to pass to the next call. */
export function logOnce(lines: string[], previous: ReadonlySet<string>): { out: string[]; seen: Set<string> } {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const l of lines) {
    if (WAITING_LINE.test(l)) {
      seen.add(l);
      if (previous.has(l)) continue;
    }
    out.push(l);
  }
  return { out, seen };
}
