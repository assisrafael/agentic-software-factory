// Running an agent: a detached headless `claude -p` with its prompt on stdin, its record
// in .dispatcher/<kind>/<name>.json, its log and its usage. Shared by every agent kind
// (builder, reviewer, scout, resolver).

import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  STATE,
  CONTROL,
  LOGS,
  recordFile,
  removeRecord,
  event,
  procStart,
  AGENT_ROLES,
  journalFile,
  consolidateTaskJournal,
  snapshotTask,
  lockTask,
  ROOT,
} from '../lib.ts';
import type { AgentRecord, Task } from '../lib.ts';
import { RECORD_FORMAT } from '../selfupdate.ts';
import { agentEnv, denyRules } from './guard.ts';
import type { Role } from '../journal.ts';
import { agentExits } from '../wake.ts';
import { redact } from '@software-factory/core';
import type { Config, EventType } from '@software-factory/core';

export type RunKind = 'limit' | 'transient' | 'crash' | 'error' | 'ok';
export interface RunClass {
  kind: RunKind;
  message: string;
}
export interface Usage {
  turns: number | null;
  api_ms: number | null;
  is_error: boolean;
  subtype: string | null;
  models: string[];
  in: number;
  out: number;
  cache_read: number;
  cache_create: number;
  /** The run's final message, first 500 characters, redacted. */
  result: string | null;
  /** Tools the run was denied, `tool: input`, at most 10, redacted. */
  permission_denials: string[];
  /** `total_cost_usd` of the result. */
  cost_usd: number | null;
}
export interface SpawnOptions {
  kind: string;
  name: string;
  cwd: string;
  prompt: string;
  cfg: Config;
  model?: string | null;
  effort?: string | null;
  addDirs: string[];
  logName: string;
  meta?: Record<string, unknown>;
  /** Extra environment for the agent (e.g. FACTORY_PR_SUMMARY=1 for a builder of a task with a repo). */
  env?: Record<string, string>;
  /** Continue this earlier session (`claude -p --resume <id>`); `prompt` is then the follow-up message. */
  resumeSession?: string;
  onError: (e: Error) => void;
}
interface ClaudeResult {
  result?: unknown;
  is_error?: boolean;
  terminal_reason?: string;
  num_turns?: number;
  duration_api_ms?: number;
  subtype?: string;
  total_cost_usd?: number;
  permission_denials?: { tool_name?: string; tool_input?: unknown }[];
  modelUsage?: Record<string, unknown>;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    cache_read_input_tokens?: number;
    cache_creation_input_tokens?: number;
  };
}

// The folder put on an agent's PATH: one small launcher per role CLI (`sf-builder`, ...), so the prompt can say
// `sf-builder log ...` and the command pattern can be allowed for that role alone. Written to the factory's
// state folder, never to the (read-only) plugin folder.
export const ROLE_CLIS = ['builder', 'reviewer', 'resolver', 'planner', 'auditor'] as const;
export function roleBin(): string {
  const dir = path.join(STATE, 'bin');
  fs.mkdirSync(dir, { recursive: true });
  for (const r of ROLE_CLIS) {
    const file = path.join(dir, `sf-${r}`);
    const body = `#!/bin/sh\nexec "${process.execPath}" "${path.join(ROOT, 'dist', `sf-${r}.mjs`)}" "$@"\n`;
    let cur = '';
    try {
      cur = fs.readFileSync(file, 'utf8');
    } catch {
      /* new */
    }
    if (cur !== body) fs.writeFileSync(file, body, { mode: 0o755 });
    fs.chmodSync(file, 0o755);
  }
  return dir;
}

// Sources of Claude Code settings an agent may load. A branch checkout carries its own `.claude/settings.json`
// (hooks, permissions) and `.mcp.json`; `user` leaves only the user's and the managed settings, so a branch cannot
// configure the agent that runs in it (a hook could otherwise report a verdict as the reviewer).
export const AGENT_SETTING_SOURCES = 'user';

// The user-level `sf` plugin (sidebar, status line, skills) is for the person's own session. An agent does not use
// it (its role CLI comes through PATH), and loading it only starts a `view.mjs json` poller per agent.
export const AGENT_SETTINGS = JSON.stringify({ enabledPlugins: { 'sf@software-factory': false } });

/** The `claude -p` arguments of one agent run (the prompt goes on stdin). */
export function claudeArgs({
  kind,
  cfg,
  model,
  effort,
  addDirs,
  resumeSession,
  role: roleOverride,
}: Pick<SpawnOptions, 'kind' | 'cfg' | 'model' | 'effort' | 'addDirs' | 'resumeSession'> & {
  /** The role whose limits apply, for a run that is not a journal-bound agent record (the gardener). */
  role?: Role;
}): string[] {
  const args: string[] = [
    '-p',
    '--output-format',
    'stream-json',
    '--verbose',
    '--permission-mode',
    cfg.workers.permission_mode,
    '--setting-sources',
    AGENT_SETTING_SOURCES,
    '--settings',
    AGENT_SETTINGS,
    '--strict-mcp-config', // no MCP servers from the branch's `.mcp.json`
  ];
  if (resumeSession) args.push('--resume', resumeSession);
  for (const d of addDirs) args.push('--add-dir', d);
  if (Array.isArray(cfg.workers.allowed_tools) && cfg.workers.allowed_tools.length)
    args.push('--allowedTools', cfg.workers.allowed_tools.join(','));
  const role = roleOverride ?? AGENT_ROLES[kind];
  args.push('--disallowedTools', denyRules(CONTROL, role ?? null).join(','));
  if (model) args.push('--model', String(model));
  if (effort) args.push('--effort', String(effort));
  return args;
}

// Starts a detached headless `claude -p` process (prompt on stdin) and writes its
// record to .dispatcher/<kind>/<name>.json. `meta` is stored in the record.
export function spawnClaude({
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
  onError,
}: SpawnOptions): string {
  fs.mkdirSync(path.join(STATE, kind), { recursive: true });
  fs.mkdirSync(LOGS, { recursive: true });
  const logPath = path.join(LOGS, logName);
  const outPath = logPath.replace(/\.log$/, '.out.json');
  const run = randomUUID();
  // stdout is the run's transcript (`--output-format stream-json`, one JSON event per line); `.out.json` is cut
  // from its last `result` line when the run is read (ensureOut). The stale result of the previous run goes first.
  const transcript = outPath.replace(/\.out\.json$/, `.${run}.jsonl`);
  fs.writeFileSync(outPath, '');
  const err = fs.openSync(logPath, 'a');
  const out = fs.openSync(transcript, 'w', 0o600);
  const role = AGENT_ROLES[kind];
  const args = claudeArgs({ kind, cfg, model, effort, addDirs, resumeSession });
  // The journal binding: the agent's role CLI takes its task from here, never from an argument.
  const env = role
    ? {
        ...agentEnv(),
        FACTORY_TASK: name,
        FACTORY_ROLE: role,
        FACTORY_RUN: run,
        FACTORY_JOURNAL: journalFile(name),
        FACTORY_CONTROL: CONTROL,
        ...extraEnv,
        PATH: `${roleBin()}${path.delimiter}${process.env.PATH ?? ''}`,
      }
    : { ...agentEnv(), ...extraEnv };
  // Snapshot and lock first: a failure here leaves no child. The record is written right after the spawn; if
  // that fails the child is killed and no record remains.
  let snapHash: string | null = null;
  if (role) {
    try {
      consolidateTaskJournal(name, () => {}); // a replaced record's unread entries first
      snapHash = snapshotTask(name); // the backstop for direct edits of the task file
      lockTask(name); // read-only until the run ends (removeRecord or the next pass unlocks it)
    } catch (e) {
      fs.closeSync(err);
      fs.closeSync(out);
      throw e;
    }
  }
  const child = spawn(cfg.workers.claude_command, args, { cwd, env, detached: true, stdio: ['pipe', out, err] });
  child.on('error', (e: Error) => {
    removeRecord(kind, name);
    onError(e);
  });
  child.on('exit', () => agentExits.emit('exit'));
  child.stdin?.on('error', () => {});
  child.stdin?.end(prompt);
  child.unref();
  try {
    fs.writeFileSync(
      recordFile(kind, name),
      JSON.stringify({
        format: RECORD_FORMAT,
        pid: child.pid,
        started: Date.now(),
        pstart: child.pid ? (procStart(child.pid) ?? undefined) : undefined,
        log: logPath,
        out: outPath,
        transcript,
        cwd,
        ...(role ? { run, snapHash } : {}),
        ...meta,
      }),
    );
  } catch (e) {
    try {
      if (child.pid) process.kill(-child.pid, 'SIGKILL');
    } catch {
      /* already gone */
    }
    removeRecord(kind, name);
    throw e;
  }
  return logPath;
}

// The transcripts of a run kind: `<base>.<run>.jsonl` beside `<base>.out.json`, oldest first.
const RUN_ID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
export function transcriptsOf(outPath: string): string[] {
  const dir = path.dirname(outPath);
  const base = path.basename(outPath).replace(/\.out\.json$/, '');
  const re = new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.${RUN_ID}\\.jsonl$`);
  try {
    return fs
      .readdirSync(dir)
      .filter((f) => re.test(f))
      .map((f) => path.join(dir, f))
      .map((f) => [f, fs.statSync(f).mtimeMs] as const)
      .sort((a, b) => a[1] - b[1])
      .map((x) => x[0]);
  } catch {
    return [];
  }
}

// Makes `.out.json` hold the final result object of the newest transcript, once: the transcript is redacted at
// that point (it is complete) and `.out.json` gets the transcript's mtime, which is when the run ended. A run
// with no result line (crash) leaves `.out.json` empty. A file that already has content is left alone.
export function ensureOut(outPath: string, final = false): void {
  try {
    if (fs.statSync(outPath).size > 0) return;
  } catch {
    if (!transcriptsOf(outPath).length) return;
  }
  const t = transcriptsOf(outPath).pop();
  if (!t) return;
  const st = fs.statSync(t);
  const lines = fs.readFileSync(t, 'utf8').split('\n');
  let result: string | null = null;
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = (lines[i] ?? '').trim();
    if (!l) continue;
    try {
      if (JSON.parse(l)?.type === 'result') {
        result = l;
        break;
      }
    } catch {
      /* partial line */
    }
  }
  if (result !== null) {
    fs.writeFileSync(outPath, result + '\n');
    fs.utimesSync(outPath, st.atime, st.mtime);
  } else if (!final) return;
  const red = lines.map((l) => redact(l)).join('\n');
  fs.writeFileSync(t, red);
  fs.utimesSync(t, st.atime, st.mtime);
}

// Usage of a finished run, from its `--output-format json` result; null if unreadable.
export function readUsage(outPath: string): Usage | null {
  try {
    ensureOut(outPath);
    const d = JSON.parse(fs.readFileSync(outPath, 'utf8'));
    const o: ClaudeResult = Array.isArray(d) ? d[d.length - 1] : d;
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
        const input = typeof x.tool_input === 'string' ? x.tool_input : JSON.stringify(x.tool_input ?? '');
        return redact(`${x.tool_name ?? '?'}: ${input}`).slice(0, 200);
      }),
      cost_usd: typeof o.total_cost_usd === 'number' ? o.total_cost_usd : null,
    };
  } catch {
    return null;
  }
}

// Ends an agent run: records its usage as an event and removes its record.
export function endRun(
  kind: string,
  name: string,
  rec: AgentRecord & { out?: string; started: number },
  extra: Record<string, unknown> = {},
): void {
  // The run ended when its output file was last written, not when the dispatcher noticed (up to one poll later).
  let ended = Date.now();
  if (rec.out) ensureOut(rec.out, true);
  try {
    if (rec.out) ended = Math.min(ended, fs.statSync(rec.out).mtimeMs);
  } catch {}
  if (rec.out && classifyRun(rec.out).kind === 'ok') breakerSuccess();
  else if (rec.out) keepFailedOutput(rec.out);
  event(`${kind.replace(/s$/, '')}_finished` as EventType, name, {
    wall_ms: Math.max(0, Math.round(ended - rec.started)),
    ...(rec.out ? { usage: readUsage(rec.out) } : {}),
    ...extra,
  });
  removeRecord(kind, name);
}

// A failed run's output is overwritten by the next run of the same task, so keep a copy beside it
// (`<name>.out.<timestamp>.failed.json`) for post-mortems. An empty or missing output is not kept.
export function keepFailedOutput(outPath: string): string | null {
  try {
    if (!fs.statSync(outPath).size) return null;
    const dest = outPath.replace(/\.json$/, '') + `.${new Date().toISOString().replace(/[:.]/g, '-')}.failed.json`;
    fs.copyFileSync(outPath, dest);
    return dest;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- usage limit
// An agent that hits the account's usage limit exits at once with an error result such as
// "You've hit your 5-hour limit · resets 10:30pm (UTC)". That is not the task's fault: the
// dispatcher holds every new agent until the reset instead of blocking or failing tasks.

const LIMIT_FILE = path.join(STATE, 'limit');
const TRANSIENT_RE =
  /overloaded|\b(429|500|502|503|504|529)\b|timed? ?out|ECONN|ETIMEDOUT|EAI_AGAIN|socket hang up|network|temporar|try again|internal server error|unavailable/i;
const LIMIT_RE = /hit your .{0,40}limit|usage limit|rate limit|limit reached/i;

// How an agent run ended, from its `--output-format json` result:
//   limit      the account's usage limit (held until the reset, never counted as a failure)
//   transient  an API or network error that a retry can fix (overloaded, timeout, 5xx, connection)
//   crash      no readable result at all: the process died or the container restarted
//   error      the agent ran and reported a real error (max turns, tool failure): not retried
//   ok         the agent finished its run
export function classifyRun(outPath: string): RunClass {
  let o: ClaudeResult;
  try {
    ensureOut(outPath);
    const raw = fs.readFileSync(outPath, 'utf8');
    if (!raw.trim()) return { kind: 'crash', message: 'no output' };
    const d = JSON.parse(raw);
    o = Array.isArray(d) ? d[d.length - 1] : d;
  } catch {
    return { kind: 'crash', message: 'no readable output' };
  }
  const msg = String(o.result ?? '')
    .replace(/[\x00-\x1f\x7f]/g, ' ')
    .slice(0, 200);
  if (!o.is_error) return { kind: 'ok', message: msg };
  if (LIMIT_RE.test(msg)) return { kind: 'limit', message: msg };
  if (o.terminal_reason === 'api_error' || TRANSIENT_RE.test(msg))
    return { kind: 'transient', message: msg || String(o.terminal_reason) };
  return { kind: 'error', message: msg };
}

// The session id of a finished run, from its `--output-format json` result; null if unreadable.
export function readSessionId(outPath: string): string | null {
  try {
    ensureOut(outPath);
    const d = JSON.parse(fs.readFileSync(outPath, 'utf8'));
    const o = Array.isArray(d) ? d[d.length - 1] : d;
    return typeof o?.session_id === 'string' && /^[\w-]+$/.test(o.session_id) ? o.session_id : null;
  } catch {
    return null;
  }
}

// The message of a run that ended on a usage limit, from its `--output-format json` result; else null.
export function readLimit(outPath: string): string | null {
  const c = classifyRun(outPath);
  return c.kind === 'limit' ? c.message : null;
}

// A failure a retry can fix, with the retry budget of a task: `retries` counts in the task's frontmatter.
export const retryable = (c: RunClass): boolean => c.kind === 'transient' || c.kind === 'crash';
export const retriesLeft = (cfg: Config, t: Task, field = 'retries'): boolean =>
  cfg.recovery.enabled && (Number(t.fm[field]) || 0) < cfg.recovery.max_retries;
// Minutes to wait before retry number `n` (1-based): backoff, 2x backoff, 3x backoff...
export const backoffMs = (cfg: Config, n: number): number => cfg.recovery.backoff_minutes * 60e3 * Math.max(1, n);

// When the limit resets, from "resets 10:30pm (UTC)"; a half hour from now when it says nothing usable.
export function resetAt(msg: string, now = Date.now()): number {
  const m = /resets\s+(\d{1,2})(?::(\d\d))?\s*(am|pm)?\s*\(UTC\)/i.exec(msg);
  if (m) {
    let h = Number(m[1]) % 12;
    if (/pm/i.test(m[3] || '')) h += 12;
    else if (!m[3]) h = Number(m[1]);
    const d = new Date(now);
    d.setUTCHours(h, Number(m[2] || 0), 0, 0);
    if (d.getTime() <= now) d.setUTCDate(d.getUTCDate() + 1);
    return d.getTime() + 60e3;
  }
  return now + 30 * 60e3;
}

export function holdForLimit(msg: string): number {
  const until = resetAt(msg);
  try {
    fs.mkdirSync(STATE, { recursive: true });
    fs.writeFileSync(LIMIT_FILE, JSON.stringify({ until, message: msg, at: Date.now() }));
  } catch {
    /* ignore */
  }
  return until;
}

// The active hold ({ until, message }), or null; an expired one is removed.
export function limitHold(): { until: number; message: string; at?: number } | null {
  try {
    const h = JSON.parse(fs.readFileSync(LIMIT_FILE, 'utf8'));
    if (Date.now() < h.until) return h; // an expired file is ignored, never deleted here: reads stay write-free
  } catch {
    /* none */
  }
  return null;
}

export const hhmm = (ms: number): string => new Date(ms).toISOString().slice(11, 16) + ' UTC';

// ---------------------------------------------------------------- circuit breaker
// Retries fix a task's bad luck; they do not fix the environment. When `breaker_failures`
// retryable failures (transient error, crash, could not start) happen in a row, across any
// tasks, with no agent run finishing fine in between, the breaker opens: no new agents for
// `breaker_minutes`, so a revoked token or a dead network does not burn every task's retries.
// When it closes again the next failure opens it at once (a probe), and a good run resets it.

const BREAKER_FILE = path.join(STATE, 'breaker.json');
interface Breaker {
  failures?: number;
  until?: number;
  message?: string;
}
const readBreaker = (): Breaker => {
  try {
    return JSON.parse(fs.readFileSync(BREAKER_FILE, 'utf8'));
  } catch {
    return { failures: 0 };
  }
};
const writeBreaker = (b: Breaker): void => {
  try {
    fs.mkdirSync(STATE, { recursive: true });
    fs.writeFileSync(BREAKER_FILE, JSON.stringify(b));
  } catch {
    /* ignore */
  }
};

export function breakerFailure(cfg: Config, message: unknown): void {
  if (!cfg.recovery.enabled) return;
  let b = readBreaker();
  // an expired breaker is half-open: one more failure reopens it
  if (b.until && Date.now() >= b.until) {
    b = { failures: Math.max(0, cfg.recovery.breaker_failures - 1), message: b.message };
  }
  b.failures = (b.failures || 0) + 1;
  b.message = String(message).slice(0, 160);
  if (b.failures >= cfg.recovery.breaker_failures) b.until = Date.now() + cfg.recovery.breaker_minutes * 60e3;
  writeBreaker(b);
}

export function breakerSuccess(): void {
  const b = readBreaker();
  if (b.failures || b.until) writeBreaker({ failures: 0 });
}

// The open breaker ({ until, message }), or null. Read-only (dry-run and view call it); an expired
// breaker half-opens inside breakerFailure, which is the only place that needs the change.
export function breakerHold(_cfg: Config): Breaker | null {
  const b = readBreaker();
  return b.until && Date.now() < b.until ? b : null;
}

// Memory hold: MemAvailable (MB) from /proc/meminfo, or null where it is unreadable (no hold then).
export function readMemAvailableMb(file = '/proc/meminfo'): number | null {
  try {
    const m = /^MemAvailable:\s+(\d+)\s*kB/m.exec(fs.readFileSync(file, 'utf8'));
    return m ? Math.floor(Number(m[1]) / 1024) : null;
  } catch {
    return null;
  }
}

// A message when free memory is below `dispatcher.min_free_mb` (0 = off), else null.
export function memoryHold(cfg: Config, read: () => number | null = readMemAvailableMb): string | null {
  const min = cfg.dispatcher.min_free_mb;
  if (!(min > 0)) return null;
  const free = read();
  return free !== null && free < min ? `low memory: below dispatcher.min_free_mb ${min}` : null;
}

// What holds new agents now: a usage limit, else an open breaker; null when nothing does.
export function activeHold(cfg: Config): (Breaker & { why: string }) | null {
  const l = limitHold();
  if (l) return { ...l, why: 'usage limit' };
  const b = breakerHold(cfg);
  return b ? { ...b, why: 'circuit breaker open after repeated failures' } : null;
}
