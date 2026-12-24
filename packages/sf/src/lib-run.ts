// The command runner: config-derived timeouts, the dispatcher heartbeat and the timing records of commands and passes.

import { AsyncLocalStorage } from 'node:async_hooks';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { HEARTBEAT_INTERVAL_S } from '@software-factory/core';
import { STATE, BEAT, CONFIG_FILE, loadConfig, event } from './lib-config.ts';
import { commandEnv } from './forge/git-auth.ts';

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

// Dispatcher heartbeat: a timer in the dispatcher writes it every HEARTBEAT_INTERVAL_S, so it stays fresh while commands
// run (every external command is awaited and leaves the event loop free). Only the dispatcher enables it.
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
const cmdTaskStore = new AsyncLocalStorage<string | null>();
/** Runs `fn` with its commands attributed to `name`, whatever else runs at the same time. */
export function withCmdTask<T>(name: string | null, fn: () => T): T {
  return cmdTaskStore.run(name, fn);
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
/** Runs `fn` (a command) and records how long it took and whether it failed. */
export function timed<T>(kind: string, fn: () => T): T {
  const start = Date.now();
  // only the live dispatcher records (not dry runs or CLI commands, which must not write events)
  const record = (ok: boolean) => {
    if (beatEnabled)
      event('cmd', cmdTaskStore.getStore() ?? cmdTask, {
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
/** The one way the dispatcher runs an external command (`git`, `gh`, setup commands, builds): awaited, so the event
 *  loop keeps serving timers (heartbeat, stop requests, agent exits) while the command works. It has a time limit
 *  (`dispatcher.command_timeout_seconds`, longer for `long` ones), an output cap and a `cmd` timing event. A command
 *  over its limit is killed with SIGKILL and rejects with an error carrying `code: 'ETIMEDOUT'`, `killed`, `signal`,
 *  `stdout`, `stderr` and `status`. Commands run by people or agents through a CLI use `cli-sync.ts` instead. */
export function run(cmd: 'git' | 'gh' | 'sh' | (string & {}), args: string[], opts: RunOpts = {}): Promise<string> {
  const exec = () =>
    new Promise<string>((resolve, reject) => {
      const timeout = opts.timeoutMs ?? commandTimeoutMs(opts.long);
      const maxBuffer = opts.maxBuffer ?? 1024 * 1024;
      const env = commandEnv(cmd, args, opts.env);
      const child = spawn(cmd, args, {
        cwd: opts.cwd,
        stdio: [opts.input === undefined ? 'ignore' : 'pipe', 'pipe', opts.stderr ?? 'pipe'],
        ...(env ? { env } : {}),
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
