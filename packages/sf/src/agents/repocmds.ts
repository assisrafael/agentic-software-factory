// Per-repo commands the engine runs itself, declared in config.yml and never guessed:
// `setup:` once when a worktree is created, `fixups:` in the worktree before the branch is pushed.

import path from 'node:path';
import { execFileSync } from 'node:child_process';
import type { Config } from '@software-factory/core';
import { git, gitAsync, runAsync, repoOf, commandTimeoutMs, withHeartbeat, timed, WORKSPACE } from '../lib.ts';
import type { Task } from '../lib.ts';
import { provenanceTrailers } from './rules.ts';

/** The key of a task's repo in `setup:` and `fixups:`: `.` for the workspace itself, else the repo folder's name. */
export function repoKey(t: Task): string | undefined {
  const dir = repoOf(t);
  if (!dir) return undefined;
  const abs = path.resolve(dir);
  return abs === path.resolve(WORKSPACE) ? '.' : path.basename(abs);
}

// A setup or fixup command may be a long install or build: it gets 10x the git/gh call timeout.
const CMD_FACTOR = 10;

/** Runs one declared command through the shell in `cwd`; throws an Error whose message ends with the output tail. */
export function runCommand(cmd: string, cwd: string, kind = 'setup'): void {
  try {
    timed(kind, () =>
      withHeartbeat(() =>
        execFileSync('sh', ['-c', cmd], {
          cwd,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
          timeout: commandTimeoutMs() * CMD_FACTOR,
          killSignal: 'SIGKILL',
          maxBuffer: 16 * 1024 * 1024,
        }),
      ),
    );
  } catch (e) {
    throw commandFailure(cmd, e);
  }
}

function commandFailure(cmd: string, e: unknown, sync = true): Error {
  const x = e as { stderr?: unknown; stdout?: unknown; message?: string; code?: string };
  const out = `${String(x.stderr ?? '')}\n${String(x.stdout ?? '')}`.trim().split('\n').filter(Boolean).slice(-3);
  // a timeout reads as execFileSync's own message, so the failure line is the same as the blocking version's
  const msg = !sync && x.code === 'ETIMEDOUT' ? 'spawnSync sh ETIMEDOUT' : String(x.message ?? e).split('\n')[0];
  return new Error(`\`${cmd}\` failed: ${out.join(' | ') || msg}`);
}

/** Non-blocking twin of `runCommand`: same shell, limit, output cap, timing kind and failure message. */
export async function runCommandAsync(cmd: string, cwd: string, kind = 'setup'): Promise<void> {
  try {
    await runAsync('sh', ['-c', cmd], {
      cwd,
      timeoutMs: commandTimeoutMs() * CMD_FACTOR,
      maxBuffer: 16 * 1024 * 1024,
      kind,
    });
  } catch (e) {
    throw commandFailure(cmd, e, false);
  }
}

/** The repo's `setup:` command, run in a freshly created worktree. A failure throws (the task becomes `start_failed`). */
export function runSetup(t: Task, cfg: Config, wt: string): void {
  const key = repoKey(t);
  const cmd = key === undefined ? undefined : cfg.setup[key];
  if (cmd) runCommand(cmd, wt);
}

/**
 * The repo's `fixups:` commands, run in the worktree after the builder's result and before the push. What they change
 * is committed as `chore: fixups` with the factory trailers. Returns the failures (each fixup runs; a failure is
 * reported, not fatal: CI stays the check).
 */
export function runFixups(t: Task, cfg: Config, dir: string): { failures: string[]; committed: boolean } {
  const key = repoKey(t);
  const cmds = (key === undefined ? undefined : cfg.fixups[key]) ?? [];
  const failures: string[] = [];
  if (!cmds.length || dir === repoOf(t)) return { failures, committed: false };
  for (const cmd of cmds) {
    try {
      runCommand(cmd, dir, 'fixup');
    } catch (e) {
      failures.push((e as Error).message);
    }
  }
  let committed = false;
  if (git(dir, 'status', '--porcelain')) {
    const [tr, ag] = provenanceTrailers('builder', t.name, cfg.workers.model, cfg.workers.effort);
    git(dir, 'add', '-A');
    git(
      dir,
      '-c',
      'user.name=software-factory',
      '-c',
      'user.email=factory@localhost',
      'commit',
      '-q',
      '-m',
      'chore: fixups',
      '--trailer',
      tr as string,
      '--trailer',
      ag as string,
    );
    committed = true;
  }
  return { failures, committed };
}

/** Non-blocking twin of `runSetup`. */
export async function runSetupAsync(t: Task, cfg: Config, wt: string): Promise<void> {
  const key = repoKey(t);
  const cmd = key === undefined ? undefined : cfg.setup[key];
  if (cmd) await runCommandAsync(cmd, wt);
}

/** Non-blocking twin of `runFixups`: the same commands in the same order, the same results. */
export async function runFixupsAsync(
  t: Task,
  cfg: Config,
  dir: string,
): Promise<{ failures: string[]; committed: boolean }> {
  const key = repoKey(t);
  const cmds = (key === undefined ? undefined : cfg.fixups[key]) ?? [];
  const failures: string[] = [];
  if (!cmds.length || dir === repoOf(t)) return { failures, committed: false };
  for (const cmd of cmds) {
    try {
      await runCommandAsync(cmd, dir, 'fixup');
    } catch (e) {
      failures.push((e as Error).message);
    }
  }
  let committed = false;
  if (await gitAsync(dir, 'status', '--porcelain')) {
    const [tr, ag] = provenanceTrailers('builder', t.name, cfg.workers.model, cfg.workers.effort);
    await gitAsync(dir, 'add', '-A');
    await gitAsync(
      dir,
      '-c',
      'user.name=software-factory',
      '-c',
      'user.email=factory@localhost',
      'commit',
      '-q',
      '-m',
      'chore: fixups',
      '--trailer',
      tr as string,
      '--trailer',
      ag as string,
    );
    committed = true;
  }
  return { failures, committed };
}
