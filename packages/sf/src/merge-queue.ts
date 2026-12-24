// The merge queue: releases of held tasks, the landing queue announcements, the human-merge hold and the merge entry point.

import fs from 'node:fs';
import { forgeName } from './forge/index.ts';
import { logNames } from '@software-factory/core';
import type { Config } from '@software-factory/core';
import { computeQueues } from './queue.ts';
import type { Queues } from './queue.ts';
import type { Act, Budget, Say, Task } from './lib.ts';
import {
  STATE,
  ts,
  WITH_GARDENER,
  byPriority,
  runnable,
  git,
  gitOk,
  baseBranch,
  setApprovedLabel,
  finish,
  repoOf,
  worktreeOf,
  mergeModeOf,
  blockedDetail,
  setCmdTask,
  taskStore,
} from './lib.ts';
import { gateFixPr } from './merge-ci.ts';
import { heavyGit } from './merge-conflicts.ts';
import { landPr, syncBranch } from './merge-land.ts';
import { prSignals } from './merge-signals.ts';
import { errMessage, num, live, protectedHits } from './merge-util.ts';

// A person's release of a held task (merge: manual, or a protected path) that a reviewer approved: { "<task>": { at } } in
// .dispatcher/merge-release.json. `task merge <task>` writes it; the merge pass consumes it when it lands the task.
export const RELEASE_FILE = `${STATE}/merge-release.json`;
function loadReleases(): Record<string, { at: string }> {
  try {
    return JSON.parse(fs.readFileSync(RELEASE_FILE, 'utf8')) ?? {};
  } catch {
    return {};
  }
}
function saveReleases(all: Record<string, { at: string }>): void {
  fs.mkdirSync(STATE, { recursive: true });
  fs.writeFileSync(`${RELEASE_FILE}.tmp`, JSON.stringify(all));
  fs.renameSync(`${RELEASE_FILE}.tmp`, RELEASE_FILE);
}
export const isReleased = (task: string): boolean => task in loadReleases();
export function clearRelease(task: string): void {
  const all = loadReleases();
  if (!(task in all)) return;
  delete all[task];
  try {
    saveReleases(all);
  } catch {
    /* a stale entry is dropped by the next pass (pruneReleases) */
  }
}
// A release only lives while its task is in review with an approved verdict; rework, a block, a cancel or a retry ends it.
export function pruneReleases(): void {
  const all = loadReleases();
  const names = Object.keys(all);
  if (!names.length) return;
  const tasks = new Map(taskStore.list(WITH_GARDENER).map((t) => [t.name, t]));
  let changed = false;
  for (const n of names) {
    const t = tasks.get(n);
    if (t && t.fm.status === 'review' && t.fm.review_verdict === 'approved') continue;
    delete all[n];
    changed = true;
  }
  if (!changed) return;
  try {
    saveReleases(all);
  } catch {
    /* retried next pass */
  }
}

/** `task merge <task>`: queue an approved task whose PR is held for a human so the merge pass lands it. Never calls
 *  `gh pr merge` itself. Refuses a task without a PR, not approved at its tip, not held, or with a live agent. */
export async function releaseTask(ref: string | undefined, cfg: Config): Promise<string> {
  const t = taskStore.list(WITH_GARDENER).find((x) => x.name === ref);
  if (!t) throw new Error(`no task "${ref}"`);
  const { branch, pr } = t.fm as Record<string, string | undefined>;
  const repo = repoOf(t);
  if (t.fm.status !== 'review') throw new Error(`${t.name} is ${t.fm.status}, not review`);
  if (!pr || !branch || !repo) throw new Error(`${t.name} has no PR to merge`);
  const liveKinds = ['builders', 'reviewers', 'resolvers'].filter((k) => live(k, t.name));
  if (liveKinds.length) throw new Error(`${t.name} has a live agent (${liveKinds.join(', ')}); stop it first`);
  if (t.fm.review_verdict !== 'approved') throw new Error(`${t.name} is not approved by the reviewer`);
  if (!fs.existsSync(repo) || !(await gitOk(repo, 'rev-parse', '--verify', `refs/heads/${branch}`)))
    throw new Error(`${t.name} has no local branch ${branch}`);
  if (t.fm.reviewed_sha !== (await git(repo, 'rev-parse', branch)))
    throw new Error(`${t.name} is not approved at its current tip`);
  const manual = mergeModeOf(t, cfg) !== 'auto';
  const hits = manual ? [] : await protectedHits(t, cfg, repo, branch, await baseBranch(repo, cfg));
  if (!manual && !hits.length) throw new Error(`${t.name} is not held: the dispatcher merges it by itself`);
  if (isReleased(t.name)) return `${t.name}: already released; the dispatcher lands it on its next pass`;
  saveReleases({ ...loadReleases(), [t.name]: { at: ts() } });
  taskStore.appendLog(
    t.file,
    `merge released by a person (${manual ? 'merge: manual' : `protected path(s) ${logNames(hits)}`}); the dispatcher lands it on its next pass`,
  );
  return `${t.name}: released; the dispatcher lands PR ${pr} on its next pass`;
}

// Tell the log who heads each repo's queue and who waits, once per task (appendLogOnce skips a repeat of the last line).
function announceQueues(q: Queues, say: Say, act: Act): void {
  if (act.dry) return;
  const tasks = new Map(taskStore.list(WITH_GARDENER).map((t) => [t.name, t]));
  for (const order of q.byRepo.values()) {
    order.forEach((n, i) => {
      const t = tasks.get(n);
      if (!t) return;
      const msg = i === 0 ? `head of the landing queue (${order.length} approved)` : `queued behind ${order[0]}`;
      if (order.length === 1) return;
      taskStore.appendLogOnce(t.file, msg);
    });
  }
}

// Why an approved PR waits for a person: `merge: manual`, protected paths, or both (the text the views show).
export function holdReason(manual: boolean, hits: string[]): string {
  return [manual && 'merge: manual', hits.length && 'protected path'].filter(Boolean).join(', ');
}

// Take the human-merge label and fields off a task whose hold ended. A failed label call keeps `human_hold`, so a
// later pass retries; it never blocks anything.
async function releaseHold(t: Task, cfg: Config, repo: string, say: Say): Promise<void> {
  const label = cfg.merge.pr_label_human;
  const err = t.fm.pr ? await setApprovedLabel(repo, t.fm.pr as string, label, false) : '';
  if (err) {
    say(`${t.name}: could not remove the ${label} label: ${err}`);
    taskStore.appendLogOnce(
      t.file,
      `could not remove the ${label} label from the PR (retried on a later pass): ${err}`,
    );
    return;
  }
  taskStore.setFields(t.file, { human_merge: '', human_hold: '', updated: ts() });
}

// A task that is no longer an approved, open review (merged by hand, cancelled, sent back to rework) loses its label.
async function dropStaleHolds(cfg: Config, say: Say, act: Act): Promise<void> {
  if (act.dry) return;
  for (const t of taskStore.list(WITH_GARDENER)) {
    if (!t.fm.human_hold && !t.fm.human_merge) continue;
    if (t.fm.status === 'review' && t.fm.review_verdict === 'approved') continue;
    const repo = repoOf(t);
    if (repo) await releaseHold(t, cfg, repo, say);
  }
}

async function holdForHuman(
  t: Task,
  cfg: Config,
  repo: string,
  branch: string,
  base: string,
  manual: boolean,
  say: Say,
  act: Act,
): Promise<boolean> {
  let hits: string[];
  try {
    hits = await protectedHits(t, cfg, repo, branch, base);
  } catch (e) {
    say(`${t.name}: could not check the protected paths: ${String(errMessage(e)).split('\n')[0]}`);
    return true; // cannot tell: do not merge
  }
  const why = holdReason(manual, hits);
  const label = cfg.merge.pr_label_human;
  const list = logNames(hits);
  if (!why) {
    if ((t.fm.human_merge || t.fm.human_hold) && !act.dry) await releaseHold(t, cfg, repo, say);
    return false;
  }
  if (hits.length)
    say(`${t.name}: approved, held for a person (${why}${hits.length ? `: ${list}` : ''}): a person merges it`);
  if (act.dry) return true;
  const wasHold = String(t.fm.human_hold ?? (t.fm.human_merge ? 'protected path' : ''));
  if (wasHold === why && String(t.fm.human_merge ?? '') === (hits.length ? list : '')) return true;
  const err = t.fm.pr ? await setApprovedLabel(repo, t.fm.pr as string, label, true) : '';
  // a failed label call leaves human_hold unset, so the next pass tries again
  taskStore.setFields(t.file, { human_merge: hits.length ? list : '', human_hold: err ? '' : why, updated: ts() });
  const note = `${manual ? 'merge: manual' : ''}${manual && hits.length ? '; ' : ''}${hits.length ? `touches protected path(s) ${list}` : ''}; not merged by the dispatcher, a person must merge it${label && t.fm.pr ? ` (PR ${err ? 'not labeled' : 'labeled'} ${label}${err ? `: ${err}` : ''})` : ''}`;
  if (err) taskStore.appendLogOnce(t.file, note);
  else taskStore.appendLog(t.file, note);
  return true;
}

export async function mergeApproved(cfg: Config, say: Say, act: Act, budget: Budget): Promise<void> {
  const queues = await computeQueues(cfg, !act.dry);
  announceQueues(queues, say, act);
  if (!act.dry) pruneReleases();
  const handled = await prSignals(cfg, say, act, budget, queues);
  if (cfg.dispatcher.paused) return;
  await dropStaleHolds(cfg, say, act);
  for (const t of byPriority(taskStore.list(WITH_GARDENER))) {
    setCmdTask(t.name);
    if (handled.has(t.name)) continue;
    if (queues.isWaiting(t)) continue;
    const { branch } = t.fm as Record<string, string | undefined>;
    const repo = repoOf(t);
    const worktree = worktreeOf(t, cfg);
    if (t.fm.status !== 'review' || !runnable(t) || !repo || !branch) continue;
    if (
      t.fm.ci_signature &&
      t.fm.review_verdict === 'approved' &&
      fs.existsSync(repo) &&
      (await gitOk(repo, 'rev-parse', '--verify', `refs/heads/${branch}`))
    ) {
      const b = await baseBranch(repo, cfg);
      if (await gateFixPr(t, cfg, repo, branch, b, await git(repo, 'rev-parse', branch), say)) continue;
    }
    const released = isReleased(t.name);
    const manual = mergeModeOf(t, cfg) !== 'auto';
    if (t.fm.review_verdict !== 'approved') continue;
    if (!fs.existsSync(repo) || !(await gitOk(repo, 'rev-parse', '--verify', `refs/heads/${branch}`))) continue;
    const tip = await git(repo, 'rev-parse', branch);
    if (t.fm.reviewed_sha !== tip) continue;
    if (live('reviewers', t.name) || live('builders', t.name) || live('resolvers', t.name)) continue;

    const base = await baseBranch(repo, cfg);
    if (!released && (await holdForHuman(t, cfg, repo, branch, base, manual, say, act))) continue;
    if (!t.fm.pr) {
      const current = await git(repo, 'rev-parse', '--abbrev-ref', 'HEAD');
      if (current !== base) {
        say(`${t.name}: approved, waiting to merge: ${String(t.fm.repo)} is on ${current}, not ${base}`);
        continue;
      }
      const dirty = await git(repo, 'status', '--porcelain');
      if (dirty) {
        const files = logNames(dirty.split('\n').map((l) => l.trim()));
        say(`${t.name}: approved, waiting to merge: ${String(t.fm.repo)} has uncommitted changes (${files})`);
        continue;
      }
    }
    if (num(t.fm.merge_attempts) >= cfg.merge.max_attempts) {
      say(`${t.name}: merge failed ${t.fm.merge_attempts} times -> blocked`);
      act(() => {
        const what = t.fm.pr && forgeName(repo) !== 'GitHub' ? 'merge the PR into' : 'fast-forward';
        const why = `could not ${what} ${base} after ${t.fm.merge_attempts} attempts; needs a human`;
        taskStore.setFields(t.file, {
          status: 'blocked',
          blocked_reason: 'merge_attempts',
          blocked_detail: blockedDetail(why),
          updated: ts(),
        });
        taskStore.appendLog(t.file, why);
      });
      continue;
    }
    if (!worktree || !fs.existsSync(worktree)) {
      say(`${t.name}: approved, but its worktree is missing; merge it by hand`);
      continue;
    }

    const needsSync = !(await gitOk(repo, 'merge-base', '--is-ancestor', base, branch));
    if (needsSync && (await git(worktree, 'status', '--porcelain'))) {
      say(`${t.name}: approved, but its worktree has uncommitted changes`);
      continue;
    }
    say(`${t.name}: approved -> ${needsSync ? 'syncing with ' + base + ' and ' : ''}merging into ${base}`);
    if (act.dry) continue;

    try {
      if (needsSync) {
        const r = await syncBranch(t, cfg, base, `synced with ${base}`, say, budget);
        if (r.result === 'conflict' || r.result === 'rereview') continue;
        if (t.fm.pr) continue;
      }
      const before = await git(repo, 'rev-parse', base);
      try {
        if (t.fm.pr) {
          await landPr(t, cfg, repo, branch, base, tip);
          if (released && !act.dry) clearRelease(t.name);
          say(`${t.name}: PR merged -> done`);
          continue;
        }
        await heavyGit(cfg, repo, 'merge', '--ff-only', branch);
      } catch (e) {
        const n = num(t.fm.merge_attempts) + 1;
        taskStore.setFields(t.file, { merge_attempts: n, updated: ts() });
        taskStore.appendLog(
          t.file,
          `${t.fm.pr ? 'merging the PR' : `fast-forward of ${base}`} failed (${String(errMessage(e)).split('\n')[0]}; attempt ${n} of ${cfg.merge.max_attempts}); will sync again`,
        );
        say(`${t.name}: fast-forward failed (attempt ${n})`);
        continue;
      }
      taskStore.appendLog(
        t.file,
        `merged ${branch} into ${base} (${base} was ${before.slice(0, 7)}, now ${(await git(repo, 'rev-parse', base)).slice(0, 7)})`,
      );
      say(`${t.name}: merged into ${base} -> done`);
      await finish(t, cfg, `${branch} merged into ${base} by the dispatcher`, 'merged_by_dispatcher');
    } catch (e) {
      say(`${t.name}: merge step failed: ${String(errMessage(e)).split('\n')[0]}`);
      taskStore.appendLogOnce(t.file, `merge step failed: ${String(errMessage(e)).split('\n')[0]}`);
    }
  }
}
