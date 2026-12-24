// Blocking `git` and `gh` calls for the commands that people or agents run from a terminal (`prune`, `lint`, `task
// show`, `trace`, task cancel and push, the status and view read models). The dispatcher's pass never calls these: every
// external command it runs goes through the awaited `run()` in `lib.ts`.

import { execFileSync } from 'node:child_process';
import type { Config } from '@software-factory/core';
import { commandTimeoutMs } from './lib.ts';
import { commandEnv } from './forge/git-auth.ts';

export function runSync(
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
  const env = commandEnv(cmd, args, opts.env);
  return execFileSync(cmd, args, {
    cwd: opts.cwd,
    encoding: 'utf8',
    stdio: [opts.input === undefined ? 'ignore' : 'pipe', 'pipe', opts.stderr ?? 'pipe'],
    ...(opts.input === undefined ? {} : { input: opts.input }),
    ...(env ? { env } : {}),
    timeout: commandTimeoutMs(opts.long),
    killSignal: 'SIGKILL',
    ...(opts.maxBuffer ? { maxBuffer: opts.maxBuffer } : {}),
  });
}

export function gitSync(repo: string, ...args: string[]): string {
  return runSync('git', ['-C', repo, ...args], { long: args[0] === 'push' }).trim();
}

export const gitOkSync = (repo: string, ...args: string[]): boolean => {
  try {
    gitSync(repo, ...args);
    return true;
  } catch {
    return false;
  }
};

export function baseBranchSync(repo: string, cfg: Config): string {
  if (cfg.git.base_branch) return cfg.git.base_branch;
  try {
    return gitSync(repo, 'symbolic-ref', '--short', 'refs/remotes/origin/HEAD').replace(/^origin\//, '');
  } catch {
    /* no remote */
  }
  for (const b of ['main', 'master']) if (gitOkSync(repo, 'rev-parse', '--verify', `refs/heads/${b}`)) return b;
  return gitSync(repo, 'rev-parse', '--abbrev-ref', 'HEAD');
}

// Push a task branch for `task push`. A plain push first; if the remote has diverged and the branch is a `task/*`
// branch, retry with `--force-with-lease` pinned to the remote tip read just now. `opts.lease` false turns the retry off.
export function pushBranchSync(repo: string, branch: string, opts: { lease?: boolean } = {}): string {
  try {
    return gitSync(repo, 'push', 'origin', branch);
  } catch (e) {
    const msg = `${(e as { stderr?: unknown })?.stderr ?? ''}${e instanceof Error ? e.message : ''}`;
    if (opts.lease === false || !branch.startsWith('task/') || !/non-fast-forward|fetch first|\[rejected\]/.test(msg))
      throw e;
    const remote = gitSync(repo, 'ls-remote', 'origin', `refs/heads/${branch}`).split(/\s/)[0];
    if (!remote) throw e;
    return gitSync(repo, 'push', `--force-with-lease=refs/heads/${branch}:${remote}`, 'origin', branch);
  }
}
