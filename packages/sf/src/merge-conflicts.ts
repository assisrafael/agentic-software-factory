// Merge conflicts: starting a resolver, resolving by hand, and the automatic resolution of generated files.

import fs from 'node:fs';
import { startResolver, abortMerge } from './agents/resolver.ts';
import { logNames } from '@software-factory/core';
import type { Config } from '@software-factory/core';
import { dropGenerated } from './overlap.ts';
import type { Budget, Say, Task } from './lib.ts';
import { runHeavy, setHeavyCap } from './lanes.ts';
import {
  ts,
  WITH_GARDENER,
  git,
  gitOk,
  run,
  baseBranch,
  pushBranch,
  setApprovedLabel,
  event,
  repoOf,
  worktreeOf,
  blockedDetail,
  taskStore,
} from './lib.ts';
import { errMessage, errStderr, num, names, live } from './merge-util.ts';

// The command that rebuilds generated files after an automatic conflict resolution, run in the task's worktree
// (the repo's own hooks run the same `pnpm build`). Exported so a test can point it at something cheaper.
export const rebuild = { command: 'pnpm build', timeoutMs: 600000 };

export async function resolveConflict(t: Task, cfg: Config, files: string[], say: Say, budget: Budget): Promise<void> {
  const worktree = worktreeOf(t, cfg);
  const n = num(t.fm.conflict_round);
  const list = logNames(files) || '(see git)';
  if (n >= cfg.merge.max_conflict_rounds) {
    await git(worktree, 'merge', '--abort');
    say(`${t.name}: merge conflict after ${n} resolver round(s) -> blocked`);
    const why = `merging the base branch conflicted in ${list}, and the conflict limit (merge.max_conflict_rounds) is reached; needs a human`;
    taskStore.setFields(t.file, {
      status: 'blocked',
      blocked_reason: 'conflict_limit',
      blocked_detail: blockedDetail(why),
      updated: ts(),
    });
    taskStore.appendLog(t.file, why);
    return;
  }
  if (budget.left <= 0) {
    await git(worktree, 'merge', '--abort');
    say(`${t.name}: merge conflict in ${list}, waiting for a free agent slot`);
    return;
  }
  budget.left--;
  say(`${t.name}: merge conflict in ${list} -> resolver (round ${n + 1})`);
  event('conflict', t.name, { round: n + 1, files });
  taskStore.setFields(t.file, { conflict_round: n + 1, updated: ts() });
  taskStore.appendLog(
    t.file,
    `merging the base branch conflicted in ${list}; started a resolver (round ${n + 1} of ${cfg.merge.max_conflict_rounds})`,
  );
  try {
    await startResolver(t, cfg, files);
  } catch (e) {
    await git(worktree, 'merge', '--abort');
    throw e;
  }
}

export async function resolveNow(ref: string | undefined, cfg: Config): Promise<string> {
  const tasks = taskStore.list(WITH_GARDENER);
  const t = tasks.find((x) => x.name === ref) ?? tasks.find((x) => x.name.startsWith(`${ref}-`));
  if (!t) throw new Error(`no task "${ref}"`);
  const { branch, pr } = t.fm as Record<string, string | undefined>;
  const repo = repoOf(t);
  const worktree = repo ? worktreeOf(t, cfg) : '';
  if (t.fm.status !== 'review') throw new Error(`${t.name} is ${t.fm.status}; only a task in review can be resolved`);
  if (!repo || !branch || !worktree || !fs.existsSync(worktree))
    throw new Error(`${t.name} has no worktree to merge in`);
  if (live('resolvers', t.name)) throw new Error(`${t.name} already has a resolver running`);
  if (live('reviewers', t.name)) throw new Error(`${t.name} is being reviewed; wait for the review to finish`);
  if (await gitOk(worktree, 'rev-parse', '-q', '--verify', 'MERGE_HEAD'))
    throw new Error(`${t.name} has a merge in progress in <worktree>; finish or abort it first`);
  if (await git(worktree, 'status', '--porcelain', '--untracked-files=no'))
    throw new Error(`<worktree> has uncommitted changes; commit or discard them first`);
  const base = await baseBranch(repo, cfg);
  try {
    await git(worktree, 'fetch', 'origin', base);
  } catch {
    /* no remote: use the local base */
  }
  const target = (await gitOk(worktree, 'rev-parse', '--verify', `refs/remotes/origin/${base}`))
    ? `origin/${base}`
    : base;
  const before = await git(worktree, 'rev-parse', 'HEAD');
  try {
    await heavyGit(cfg, worktree, 'merge', '--no-edit', target);
  } catch {
    const files = names(await git(worktree, 'diff', '--name-only', '--diff-filter=U'));
    if (!files.length) {
      await abortMerge(worktree);
      throw new Error(`merging ${target} failed without conflicts; see git in <worktree>`);
    }
    const n = num(t.fm.conflict_round) + 1;
    taskStore.setFields(t.file, { conflict_round: n, updated: ts() });
    taskStore.appendLog(
      t.file,
      `resolve requested by hand: merging ${target} conflicted in ${logNames(files)}; started a resolver (round ${n})`,
    );
    event('conflict', t.name, { round: n, files, manual: true });
    try {
      await startResolver(t, cfg, files);
    } catch (e) {
      await abortMerge(worktree);
      throw e;
    }
    return `${t.name}: conflicts in ${logNames(files)}; resolver started (output: .dispatcher/logs/${t.name}.resolve.out.json). The running dispatcher collects it, pushes the branch and queues a new review.`;
  }
  const after = await git(worktree, 'rev-parse', 'HEAD');
  if (after === before) return `${t.name}: already up to date with ${target}; nothing to resolve`;
  taskStore.appendLog(
    t.file,
    `resolve requested by hand: merged ${target} cleanly into the branch (${after.slice(0, 7)}); the new tip gets a new review`,
  );
  let pushed = 'not pushed (no PR)';
  if (pr) {
    await pushBranch(worktree, branch);
    const err = await setApprovedLabel(repo, pr, cfg.merge.pr_label, false);
    if (err) taskStore.appendLogOnce(t.file, `could not remove the ${cfg.merge.pr_label} label from PR ${pr}: ${err}`);
    pushed = `pushed to PR ${pr}`;
    taskStore.appendLog(
      t.file,
      `pushed ${branch}; the ${cfg.merge.pr_label} label is off until the new tip is approved`,
    );
  }
  return `${t.name}: merged ${target} cleanly (${after.slice(0, 7)}), ${pushed}; the new tip gets a new review`;
}

/** A git command that runs repository hooks (merge): one at a time per `dispatcher.max_heavy_commands`, on the heavy lane. */
export function heavyGit(cfg: Config, dir: string, ...args: string[]): Promise<string> {
  setHeavyCap(cfg);
  return runHeavy(() => git(dir, ...args));
}

export async function autoResolveGenerated(t: Task, cfg: Config, target: string, files: string[]): Promise<string> {
  setHeavyCap(cfg);
  const worktree = worktreeOf(t, cfg);
  if (!files.length || (await dropGenerated(t, cfg, files)).length) return 'not only generated files';
  const restore = async (why: string): Promise<string> => {
    await abortMerge(worktree);
    try {
      await heavyGit(cfg, worktree, 'merge', '--no-edit', target);
    } catch {
      /* conflicts again, as before */
    }
    return why;
  };
  try {
    await git(worktree, 'checkout', '--theirs', '--', ...files);
    await git(worktree, 'add', '--', ...files);
    await runHeavy(async () => {
      await run('sh', ['-c', rebuild.command], { cwd: worktree, timeoutMs: rebuild.timeoutMs, kind: 'rebuild' });
      await git(worktree, 'add', '-u');
      await git(worktree, 'commit', '--no-edit'); // the commit's hooks may build again
    });
    if (await gitOk(worktree, 'rev-parse', '-q', '--verify', 'MERGE_HEAD'))
      return await restore('merge still in progress');
    return '';
  } catch (e) {
    const out = `${errStderr(e)}${String((e as { stdout?: unknown } | null)?.stdout ?? '')}`.trim().split('\n');
    return await restore(`${rebuild.command} failed: ${(out.filter(Boolean).pop() ?? errMessage(e)).slice(0, 200)}`);
  }
}
