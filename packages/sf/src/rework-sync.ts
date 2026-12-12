// Before a rework builder starts (CI failure, review sent back, conflict), the base branch is merged into the task's
// branch, locally and without a push: the builder's own push carries it, so CI runs once on the final tree. A conflict
// starts a resolver first and the builder waits for it. Setting: `recovery.sync_base_before_rework`.

import fs from 'node:fs';
import { logNames } from '@software-factory/core';
import type { Config } from '@software-factory/core';
import type { Say, Task } from './lib.ts';
import { taskStore, git, gitOk, baseBranch, repoOf, worktreeOf, ts } from './lib.ts';
import { heavyGit, autoResolveGenerated } from './merge-conflicts.ts';
import { abortMerge, startResolver, resolving } from './agents/resolver.ts';
import { errMessage, num, names } from './merge-util.ts';

/** Resolver runs one task may need here before the builder starts without the merge (they are not a round counter). */
export const MAX_SYNC_RESOLVERS = 3;

export const isRework = (t: Task): boolean => num(t.fm.rework_round) > 0 || num(t.fm.ci_round) > 0;

/** 'go': start the builder now. 'wait': a resolver was started or is running; the builder starts after it. */
export async function syncBaseBeforeRework(t: Task, cfg: Config, say: Say): Promise<'go' | 'wait'> {
  if (!cfg.recovery.sync_base_before_rework || !t.fm.repo || !isRework(t)) return 'go';
  try {
    return await sync(t, cfg, say);
  } catch (e) {
    taskStore.appendLogOnce(
      t.file,
      `could not merge the base branch before the rework builder: ${errMessage(e).split('\n')[0]}`,
    );
    return 'go';
  }
}

/** A fallback committer for the merge commit when git has no identity configured (a bare CI or service account). */
async function identity(dir: string): Promise<string[]> {
  const set = async (k: string) => (await git(dir, 'config', '--get', k).catch(() => '')).length > 0;
  const out: string[] = [];
  if (!(await set('user.name'))) out.push('-c', 'user.name=software-factory');
  if (!(await set('user.email'))) out.push('-c', 'user.email=factory@localhost');
  return out;
}

async function sync(t: Task, cfg: Config, say: Say): Promise<'go' | 'wait'> {
  if (resolving(t.name)) return 'wait';
  const repo = repoOf(t) as string;
  const worktree = worktreeOf(t, cfg);
  if (!worktree || !fs.existsSync(worktree)) return 'go';
  if (
    (await gitOk(worktree, 'rev-parse', '-q', '--verify', 'MERGE_HEAD')) ||
    (await git(worktree, 'status', '--porcelain', '--untracked-files=no'))
  ) {
    taskStore.appendLogOnce(
      t.file,
      'the worktree has a merge in progress or uncommitted changes; the base branch was not merged in',
    );
    return 'go';
  }
  const base = await baseBranch(repo, cfg);
  try {
    await git(worktree, 'fetch', 'origin', base);
  } catch {
    /* no remote: use the local base */
  }
  const target = (await gitOk(worktree, 'rev-parse', '--verify', `refs/remotes/origin/${base}`))
    ? `origin/${base}`
    : base;
  if (await gitOk(worktree, 'merge-base', '--is-ancestor', target, 'HEAD')) return 'go';
  const tries = num(t.fm.rework_sync_tries);
  if (tries >= MAX_SYNC_RESOLVERS) {
    taskStore.appendLogOnce(
      t.file,
      `merging ${target} before the rework builder failed ${tries} times; starting the builder without it`,
    );
    return 'go';
  }
  try {
    await heavyGit(cfg, worktree, ...(await identity(worktree)), 'merge', '--no-edit', target);
  } catch {
    const files = names(await git(worktree, 'diff', '--name-only', '--diff-filter=U'));
    if (!files.length) {
      await abortMerge(worktree);
      throw new Error(`merging ${target} failed without conflicts`);
    }
    if (await autoResolveGenerated(t, cfg, target, files)) {
      taskStore.setFields(t.file, { rework_sync_tries: tries + 1, updated: ts() });
      taskStore.appendLog(
        t.file,
        `merging ${target} before the rework builder conflicted in ${logNames(files)}; started a resolver (no round counted); the builder starts after it`,
      );
      say(`${t.name}: merging ${target} before the rework builder conflicted -> resolver first`);
      try {
        await startResolver(t, cfg, files);
      } catch (e) {
        await abortMerge(worktree);
        throw e;
      }
      return 'wait';
    }
  }
  const tip = (await git(worktree, 'rev-parse', 'HEAD')).slice(0, 7);
  taskStore.appendLog(
    t.file,
    `merged ${target} into the branch before the rework builder (${tip}); not pushed, the builder's push carries it`,
  );
  say(`${t.name}: merged ${target} before the rework builder`);
  return 'go';
}
