// Per-repo commands the engine runs itself, declared in config.yml and never guessed:
// `setup:` once when a worktree is created, `fixups:` in the worktree before the branch is pushed.

import path from 'node:path';
import type { Config } from '@software-factory/core';
import { git, run, repoOf, commandTimeoutMs, WORKSPACE } from '../lib.ts';
import type { Task } from '../lib.ts';
import { runHeavy, setHeavyCap } from '../lanes.ts';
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

function commandFailure(cmd: string, e: unknown): Error {
  const x = e as { stderr?: unknown; stdout?: unknown; message?: string; code?: string };
  const out = `${String(x.stderr ?? '')}\n${String(x.stdout ?? '')}`.trim().split('\n').filter(Boolean).slice(-3);
  // a timeout reads like the one of the earlier blocking runner, so the failure line stays the same
  const msg = x.code === 'ETIMEDOUT' ? 'spawnSync sh ETIMEDOUT' : String(x.message ?? e).split('\n')[0];
  return new Error(`\`${cmd}\` failed: ${out.join(' | ') || msg}`);
}

/** Runs one declared command in a shell, with a limit of ten times the command timeout and a 16 MB output cap. */
export async function runCommand(cmd: string, cwd: string, kind = 'setup'): Promise<void> {
  try {
    await runHeavy(() =>
      run('sh', ['-c', cmd], {
        cwd,
        timeoutMs: commandTimeoutMs() * CMD_FACTOR,
        maxBuffer: 16 * 1024 * 1024,
        kind,
      }),
    );
  } catch (e) {
    throw commandFailure(cmd, e);
  }
}

/** Runs the `setup:` command declared for the task's repo, if any. */
export async function runSetup(t: Task, cfg: Config, wt: string): Promise<void> {
  setHeavyCap(cfg);
  const key = repoKey(t);
  const cmd = key === undefined ? undefined : cfg.setup[key];
  if (cmd) await runCommand(cmd, wt);
}

/** Runs the `fixups:` commands of the task's repo in `dir` and commits what they changed. */
export async function runFixups(
  t: Task,
  cfg: Config,
  dir: string,
): Promise<{ failures: string[]; committed: boolean }> {
  setHeavyCap(cfg);
  const key = repoKey(t);
  const cmds = (key === undefined ? undefined : cfg.fixups[key]) ?? [];
  const failures: string[] = [];
  if (!cmds.length || dir === repoOf(t)) return { failures, committed: false };
  for (const cmd of cmds) {
    try {
      await runCommand(cmd, dir, 'fixup');
    } catch (e) {
      failures.push((e as Error).message);
    }
  }
  let committed = false;
  if (await git(dir, 'status', '--porcelain')) {
    const [tr, ag] = provenanceTrailers('builder', t.name, cfg.workers.model, cfg.workers.effort);
    await git(dir, 'add', '-A');
    await git(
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
