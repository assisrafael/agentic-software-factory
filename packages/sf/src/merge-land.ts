// Landing a PR on the base branch and syncing a task branch with the base (clean merge, or hand over to a resolver).

import { logNames } from '@software-factory/core';
import type { Config } from '@software-factory/core';
import { globRe, dropGenerated } from './overlap.ts';
import { carryApproval } from './queue.ts';
import type { Budget, Say, Task } from './lib.ts';
import {
  ts,
  git,
  gitOk,
  baseBranch,
  syncBaseFromRemote,
  pushBranch,
  setApprovedLabel,
  finish,
  event,
  repoOf,
  worktreeOf,
  taskStore,
} from './lib.ts';
import { forgeFor, forgeName } from './forge/index.ts';
import fs from 'node:fs';
import { abortMerge } from './agents/resolver.ts';
import { resolveConflict, autoResolveGenerated, heavyGit } from './merge-conflicts.ts';
import { errMessage, num, names, pushTip, rawChanged } from './merge-util.ts';

// The one place the base is merged into a task branch (the PR pass and the merge stage both use it). A conflict goes to a
// resolver ('conflict'); a clean merge is pushed when the task has a PR, then `merge.rereview` decides whether the approval
// carries over or the new tip needs a new review. Returns what happened: 'carried' | 'rereview' | 'conflict'; `pushed`
// is false when the push failed (the tip is then pushed by the PR pass, which sees the PR head behind the branch).
export type SyncResult = {
  result: 'carried' | 'rereview' | 'conflict';
  pushed: boolean;
};

// ---- Landing, syncing and the conflict path ---------------------------------------------------------------------
// Every external command is awaited, so the event loop keeps serving timers (and the heartbeat) while a command runs.
// Task-file writes stay synchronous. A unit of work (a merge with its commit, a sync with its push) is never left
// half-written: whatever stops a step (a failed or timed-out command) goes through the abort/restore.

/** `tip` is the approved commit, the branch's head. */
export async function landPr(
  t: Task,
  cfg: Config,
  repo: string,
  branch: string,
  base: string,
  tip: string,
): Promise<void> {
  const label = cfg.merge.pr_label;
  await pushBranch(repo, branch);
  const labelErr = await setApprovedLabel(repo, t.fm.pr as string | number, label, true);
  if (labelErr) throw new Error(`could not label PR ${t.fm.pr} ${label}: ${labelErr}`);
  await forgeFor(repo).merge(String(t.fm.pr), cfg.merge.pr_method, tip);
  const err = await syncBaseFromRemote(repo, cfg);
  const before = `PR ${t.fm.pr} (${label || 'no label'}) merged into ${base} on ${forgeName(repo)}`;
  taskStore.appendLog(t.file, err ? `${before}; the local ${base} could not be updated: ${err}` : before);
  await finish(t, cfg, `PR merged by the dispatcher`, 'merged_by_dispatcher');
}

export async function syncBranch(
  t: Task,
  cfg: Config,
  target: string,
  why: string,
  say: Say,
  budget: Budget,
): Promise<SyncResult> {
  const { branch, pr } = t.fm as Record<string, string | undefined>;
  const repo = repoOf(t) as string;
  const worktree = worktreeOf(t, cfg);
  const mb = await git(repo, 'merge-base', target, branch as string);
  const onBranch = new Set(
    await dropGenerated(t, cfg, names(await git(repo, 'diff', '--name-only', mb, branch as string))),
  );
  const baseRaw = await rawChanged(repo, `${mb}..${target}`);
  const baseChanged = await dropGenerated(t, cfg, baseRaw);
  const overlap = baseChanged.filter((f) => onBranch.has(f));
  const sensitiveRes = (cfg.merge.rereview_paths ?? []).map(globRe);
  // matched against the raw list: a base-side file marked generated still needs a re-review when it is on a sensitive path
  const sensitive = baseRaw.filter((f) => sensitiveRes.some((re) => re.test(f)));
  let autoNote = '';
  try {
    await heavyGit(cfg, worktree, 'merge', '--no-edit', target);
  } catch {
    const files = names(await git(worktree, 'diff', '--name-only', '--diff-filter=U'));
    if (!files.length) {
      await abortMerge(worktree);
      throw new Error(`merging ${target} failed without conflicts`);
    }
    const failed = await autoResolveGenerated(t, cfg, target, files);
    if (failed) {
      if (failed !== 'not only generated files')
        taskStore.appendLog(
          t.file,
          `merge conflict only in generated files (${logNames(files)}) could not be resolved automatically: ${failed}; handing it to a resolver`,
        );
      await resolveConflict(t, cfg, files, say, budget);
      return { result: 'conflict', pushed: false };
    }
    event('conflict', t.name, { round: num(t.fm.conflict_round), files, auto: true });
    autoNote = `the conflict in ${logNames(files)} (generated files only) was resolved by taking the base version and rebuilding; `;
  }
  const tip = await git(repo, 'rev-parse', branch as string);
  const carry =
    cfg.merge.rereview === 'never' ||
    (cfg.merge.rereview === 'overlap' && overlap.length === 0 && sensitive.length === 0);
  event('synced', t.name, {
    overlap: overlap.length,
    carried: carry,
    ...(pr ? { pr: true } : {}),
  });
  let pushed = false;
  let pushNote = '';
  if (pr) {
    pushed = !(await pushTip(t, worktree, branch as string));
    pushNote = pushed ? ` and pushed ${branch} to PR ${pr}` : ` (the push to PR ${pr} failed; it is retried)`;
  }
  if (carry) {
    taskStore.setFields(t.file, { reviewed_sha: tip, updated: ts() });
    carryApproval(t.name, tip);
    taskStore.appendLog(
      t.file,
      `merged ${target}${autoNote ? '' : ' cleanly'}${pushNote}; ${autoNote}no file changed on both sides, so the approval carries over`,
    );
    say(`${t.name}: ${why}, fixed by a clean merge${pushed ? ', pushed' : ''}; approval carried over`);
    return { result: 'carried', pushed };
  }
  const parts: string[] = [];
  if (overlap.length) parts.push(`${logNames(overlap)} changed on both sides`);
  if (sensitive.length) parts.push(`${logNames(sensitive)} changed on the base side (merge.rereview_paths)`);
  const detail = parts.length ? parts.join('; ') : 're-review is required by merge.rereview';
  let labelNote = '';
  if (pr) {
    const err = await setApprovedLabel(repo, pr, cfg.merge.pr_label, false);
    if (err) labelNote = ` (could not remove the ${cfg.merge.pr_label} label: ${err})`;
  }
  taskStore.setFields(t.file, { updated: ts() });
  taskStore.appendLog(
    t.file,
    `merged ${target}${autoNote ? '' : ' cleanly'}${pushNote}; ${autoNote}${detail}, so the new tip gets a new review${labelNote}`,
  );
  say(`${t.name}: ${why}, fixed by a clean merge${pushed ? ', pushed' : ''} -> needs a new review (${detail})`);
  return { result: 'rereview', pushed };
}

export async function syncPr(t: Task, cfg: Config, why: string, say: Say, budget: Budget): Promise<void> {
  const { pr } = t.fm as Record<string, string | undefined>;
  const repo = repoOf(t) as string;
  const worktree = worktreeOf(t, cfg);
  if (
    !worktree ||
    !fs.existsSync(worktree) ||
    (await gitOk(worktree, 'rev-parse', '-q', '--verify', 'MERGE_HEAD')) ||
    (await git(worktree, 'status', '--porcelain', '--untracked-files=no'))
  ) {
    say(`${t.name}: PR ${pr} is ${why}, but its worktree is missing, has a merge in progress or uncommitted changes`);
    return;
  }
  try {
    const base = await baseBranch(repo, cfg);
    try {
      await git(worktree, 'fetch', 'origin', base);
    } catch {
      /* no remote: use the local base */
    }
    const target = (await gitOk(worktree, 'rev-parse', '--verify', `refs/remotes/origin/${base}`))
      ? `origin/${base}`
      : base;
    taskStore.appendLog(t.file, `PR ${pr} is ${why} (${forgeName(repo)} says so); merging ${target} into the branch`);
    await syncBranch(t, cfg, target, `PR ${pr} ${why}`, say, budget);
  } catch (e) {
    say(`${t.name}: PR pass failed: ${String(errMessage(e)).split('\n')[0]}`);
    taskStore.appendLogOnce(t.file, `PR pass failed: ${String(errMessage(e)).split('\n')[0]}`);
  }
}
