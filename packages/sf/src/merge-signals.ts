// The PR pass: what the forge says about each approved or reviewed PR (conflicts, CI, feedback) and the do-not-merge guard.

import fs from 'node:fs';
import { classifyChecks, readView } from './ci.ts';
import type { Ci, PrView } from './ci.ts';
import { fanOut } from './fanout.ts';
import { feedbackFor, closeThreads } from './feedback.ts';
import { forgeFor } from './forge/index.ts';
import type { Config } from '@software-factory/core';
import type { Queues } from './queue.ts';
import type { Act, Budget, Say, Task } from './lib.ts';
import {
  STATE,
  WITH_GARDENER,
  runnable,
  git,
  gitOk,
  setHoldState,
  readRecord,
  repoOf,
  priorityOf,
  setCmdTask,
  taskStore,
} from './lib.ts';
import { syncPr } from './merge-land.ts';
import { sendBackRed } from './merge-ci.ts';
import { errMessage, errStderr, live, pushTip } from './merge-util.ts';

// What the conflict pass last saw on GitHub for each approved task's PR, so the sidebar can show it without asking GitHub
// itself: { "<task>": { state, sha, at } } in .dispatcher/pr-state.json (state = MERGEABLE, CONFLICTING or UNKNOWN).
export const PR_STATE_FILE = `${STATE}/pr-state.json`;
export function recordPrState(task: string, state: string, sha: unknown): void {
  try {
    let all: Record<string, { state: string; sha: unknown; at: number }> = {};
    try {
      all = JSON.parse(fs.readFileSync(PR_STATE_FILE, 'utf8'));
    } catch {
      /* none yet */
    }
    const prev = all[task];
    if (prev && prev.state === state && prev.sha === sha && Date.now() - prev.at < 30000) return;
    all[task] = { state, sha, at: Date.now() };
    fs.mkdirSync(STATE, { recursive: true });
    fs.writeFileSync(`${PR_STATE_FILE}.tmp`, JSON.stringify(all));
    fs.renameSync(`${PR_STATE_FILE}.tmp`, PR_STATE_FILE);
  } catch {
    /* the sidebar just shows nothing */
  }
}

const forgeName = (repo: string): string => (forgeFor(repo).tool === 'gh' ? 'GitHub' : 'Forgejo');

async function factoryWrote(repo: string, branch: string, head: string, task: string): Promise<boolean> {
  try {
    if (!(await gitOk(repo, 'cat-file', '-e', `${head}^{commit}`))) await git(repo, 'fetch', '-q', 'origin', branch);
    return (await git(repo, 'log', '-1', '--format=%(trailers:key=Factory-Task,valueonly,separator=%x2c)', head))
      .split(',')
      .some((v) => v.trim() === task);
  } catch {
    return false;
  }
}

async function pushUnseenTip(t: Task, repo: string, branch: string, tip: string, v: PrView): Promise<PrView> {
  const head = v.headRefOid;
  if (!head || head === tip) return v;
  if (!(await gitOk(repo, 'merge-base', '--is-ancestor', head, tip))) {
    if (!branch.startsWith('task/') || !(await factoryWrote(repo, branch, head, t.name))) {
      taskStore.appendLogOnce(
        t.file,
        `PR ${t.fm.pr} head ${head.slice(0, 7)} is not an ancestor of ${branch} (${tip.slice(0, 7)}) and was not written by the factory; not pushed, needs a person: run \`task push ${t.name} --lease\``,
      );
      return v;
    }
  }
  if (await pushTip(t, repo, branch)) return v;
  taskStore.appendLog(
    t.file,
    `pushed ${branch}: ${forgeName(repo)} had ${head.slice(0, 7)}, the tip is ${tip.slice(0, 7)}`,
  );
  try {
    return await readView(repo, String(t.fm.pr), true);
  } catch {
    return v;
  }
}

async function guardPr(t: Task, cfg: Config, repo: string, tip: string, v: PrView, act: Act): Promise<void> {
  if (v.state && v.state !== 'OPEN') return;
  const approved = t.fm.status !== 'blocked' && t.fm.review_verdict === 'approved' && t.fm.reviewed_sha === tip;
  const draftOk = v.isDraft === !approved;
  const label = cfg.merge.pr_label_hold;
  const labelOk = !label || !!v.labels?.some((l) => l.name === label) === !approved;
  if (draftOk && labelOk) return;
  if (act.dry) return;
  const errs = await setHoldState(repo, String(t.fm.pr), label, !approved, v);
  if (errs.length) taskStore.appendLogOnce(t.file, `PR ${t.fm.pr} do-not-merge guard: ${errs.join('; ')}`);
}

// CI that did not run (a startup failure, or a required check still absent) is not the task's failure: the PR stays
// pending. The wait starts when it is first seen at this tip; after `ci.start_wait_minutes` the task says "CI did not
// run" (Log line, `ci_no_run`, a NEEDS YOU entry). Checks appearing later clear it and the normal flow goes on.
export function noteNoRun(t: Task, cfg: Config, tip: string, ci: Ci, say: Say, now = Date.now()): void {
  if (!ci.infra?.length) {
    if (t.fm.ci_no_run && t.fm.ci_no_run !== 'none') taskStore.setFields(t.file, { ci_no_run: 'none' });
    return;
  }
  if (t.fm.ci_wait_sha !== tip) {
    taskStore.setFields(t.file, { ci_wait_sha: tip, ci_wait_at: now });
    return;
  }
  const waited = now - (Number(t.fm.ci_wait_at) || now);
  if (waited < cfg.ci.start_wait_minutes * 60_000 || t.fm.ci_no_run === tip) return;
  taskStore.setFields(t.file, { ci_no_run: tip });
  const msg = `CI did not run on ${tip.slice(0, 7)} after ${cfg.ci.start_wait_minutes} min: ${ci.infra.join(', ')}; waiting, no rework round used`;
  taskStore.appendLog(t.file, msg);
  say(`${t.name}: ${msg}`);
}

async function guardIdle(cfg: Config, say: Say, act: Act): Promise<void> {
  const idle = taskStore.list(WITH_GARDENER).filter((t) => {
    const { branch, pr } = t.fm as Record<string, string | undefined>;
    return (t.fm.status === 'todo' || t.fm.status === 'blocked') && repoOf(t) && branch && pr;
  });
  // Reads of different tasks run together on the network lane; the results are applied in task order.
  const read = fanOut(
    cfg,
    idle,
    (t) => t.name,
    async (t) => {
      const { branch, pr } = t.fm as Record<string, string | undefined>;
      const repo = repoOf(t) as string;
      if (!fs.existsSync(repo) || !(await gitOk(repo, 'rev-parse', '--verify', `refs/heads/${branch}`))) return null;
      try {
        await guardPr(
          t,
          cfg,
          repo,
          await git(repo, 'rev-parse', branch as string),
          await readView(repo, pr as string),
          act,
        );
      } catch (e) {
        return `${t.name}: could not read PR ${pr} for the do-not-merge guard: ${String(errMessage(e)).split('\n')[0]}`;
      }
      return null;
    },
  );
  for (let i = 0; i < idle.length; i++) {
    const msg = await read(i);
    if (msg) say(msg);
  }
}

export async function prSignals(
  cfg: Config,
  say: Say,
  act: Act,
  budget: Budget,
  queues?: Queues,
): Promise<Set<string>> {
  const handled = new Set<string>();
  const candidates = taskStore
    .list(WITH_GARDENER)
    .filter((t) => {
      const { branch, pr } = t.fm as Record<string, string | undefined>;
      return t.fm.status === 'review' && runnable(t) && repoOf(t) && branch && pr;
    })
    // Who gets the repo's one sync slot (below): the head of the landing queue, then higher priority, then task order.
    .sort(
      (a, b) =>
        Number(queues?.headOf(b) === b.name) - Number(queues?.headOf(a) === a.name) || priorityOf(b) - priorityOf(a),
    );
  // One sync per repo at a time, queued or not: a PR the queue leaves out (merge mode manual, protected path) is
  // synced by this pass too, and several at once would each cost a resolver, a re-review and a CI run.
  const syncing = new Map<string, string>();
  for (const t of taskStore.list(WITH_GARDENER)) {
    const repo = repoOf(t);
    if (repo && live('resolvers', t.name)) syncing.set(repo, t.name);
  }
  // Per-task reads and the updates that follow them (PR view, tip push, do-not-merge guard) have no order between
  // tasks: they run together on the network lane. Task-file decisions below stay serial, in task order.
  type Read = { tip: string; v: PrView } | { error: string } | null;
  const read = fanOut(
    cfg,
    candidates,
    (t) => t.name,
    async (t): Promise<Read> => {
      const { branch, pr } = t.fm as Record<string, string | undefined>;
      const repo = repoOf(t) as string;
      if (!fs.existsSync(repo) || !(await gitOk(repo, 'rev-parse', '--verify', `refs/heads/${branch}`))) return null;
      if (live('reviewers', t.name) || readRecord('builders', t.name) || live('resolvers', t.name)) return null;
      let v: PrView;
      const tip = await git(repo, 'rev-parse', branch as string);
      try {
        v = await readView(repo, pr as string);
      } catch (e) {
        return {
          error: `${t.name}: could not ask ${forgeName(repo)} about PR ${pr}: ${
            String(errStderr(e) || errMessage(e))
              .trim()
              .split('\n')[0]
          }`,
        };
      }
      if (!act.dry && !cfg.dispatcher.paused) v = await pushUnseenTip(t, repo, branch as string, tip, v);
      await guardPr(t, cfg, repo, tip, v, act);
      return { tip, v };
    },
  );
  for (let i = 0; i < candidates.length; i++) {
    const t = candidates[i] as Task;
    setCmdTask(t.name);
    const { pr } = t.fm as Record<string, string | undefined>;
    const repo = repoOf(t) as string;
    const r = await read(i);
    if (!r) continue;
    if ('error' in r) {
      say(r.error);
      handled.add(t.name);
      continue;
    }
    const { tip, v } = r;
    const approved = t.fm.review_verdict === 'approved' && t.fm.reviewed_sha === tip;
    if (approved && !act.dry) recordPrState(t.name, String(v.mergeable ?? ''), t.fm.reviewed_sha);
    const mark = (state: string): void => {
      if (t.fm.ci_state !== state && !act.dry) taskStore.setFields(t.file, { ci_state: state });
    };

    // 1. conflicts, or behind the base with strict required checks
    const why =
      v.mergeable === 'CONFLICTING' ? 'conflicting' : v.mergeStateStatus === 'BEHIND' ? 'behind the base' : '';
    if (approved && why) {
      handled.add(t.name);
      if (cfg.dispatcher.paused) continue;
      if (queues?.isWaiting(t)) {
        say(`${t.name}: PR ${pr} is ${why}, queued behind ${queues.headOf(t)}; left alone`);
        continue;
      }
      const other = syncing.get(repo);
      if (other && other !== t.name) {
        say(`${t.name}: PR ${pr} is ${why}, but ${other} is syncing in this repo; left alone for now`);
        continue;
      }
      syncing.set(repo, t.name);
      if (act.dry) say(`${t.name}: PR ${pr} is ${why} -> would merge the base`);
      else await syncPr(t, cfg, why, say, budget);
      continue;
    }

    // 2. CI at the branch's current tip (a result for another commit is ignored: wait for the right one)
    let ci: Ci =
      v.headRefOid === tip
        ? classifyChecks(v.statusCheckRollup, cfg.ci.required_checks)
        : { state: 'pending', failed: [] };
    if (ci.state === 'green' && !v.statusCheckRollup?.length && t.fm.ci_seen !== tip) {
      if (!act.dry) taskStore.setFields(t.file, { ci_seen: tip });
      ci = { state: 'pending', failed: [] };
    }
    if (v.headRefOid === tip && !act.dry) noteNoRun(t, cfg, tip, ci, say);
    if (ci.state === 'red') {
      handled.add(t.name);
      if (act.dry) say(`${t.name}: CI is red on PR ${pr} -> would send back`);
      else {
        mark('red');
        await sendBackRed(t, cfg, ci, tip, say);
      }
      continue;
    }
    mark(ci.state);
    if (ci.state === 'pending') {
      handled.add(t.name);
      say(`${t.name}: CI on PR ${pr} is ${v.headRefOid === tip ? 'pending' : 'not for the current tip yet'}; waiting`);
      continue;
    }

    // 3. human feedback
    if ((v.reviews?.length || v.comments?.length) && (await feedbackFor(cfg, t, say, act))) handled.add(t.name);
  }
  await guardIdle(cfg, say, act);
  await closeThreads(say, act);
  return handled;
}
