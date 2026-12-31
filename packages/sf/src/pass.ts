// One scheduling pass of the dispatcher: collect finished agents, detect merges, land
// approved branches, then start reviewers, scouts and builders for what is ready.

import fs from 'node:fs';
import { logNames } from '@software-factory/core';
import type { Config } from '@software-factory/core';
import type { Act, Say, Task } from './lib.ts';
import { fanOut } from './fanout.ts';
import {
  agentBudget,
  ts,
  git,
  gitOk,
  baseBranch,
  syncBaseFromRemote,
  runnable,
  priorityOf,
  depRefs,
  resolveDep,
  readRecord,
  finish,
  event,
  markEligible,
  repoOf,
  repoProblem,
  run,
  consolidateJournals,
  setSnapshotSay,
  restoreAgentEdits,
  unlockIdleTasks,
  blockedDetail,
  beginPass,
  endPass,
  notePassSlots,
  noteFreeze,
  notePassEligible,
  setCmdTask,
  taskStore,
} from './lib.ts';
import { collectBuilders, startBuilder, liveBuilders, recoverFailures } from './agents/builder.ts';
import { collectAuditors, isAuditTask, startAuditor, auditorSlots } from './agents/auditor.ts';
import { collectReviews, recoverRejectedReviews, startReviews } from './agents/reviewer.ts';
import { collectResolvers } from './agents/resolver.ts';
import { syncBaseBeforeRework } from './rework-sync.ts';
import { needsScout, startScout, collectScouts, liveScouts } from './agents/scout.ts';
import { collectPlanners, planningWaiting, startPlanner } from './agents/planner.ts';
import { isHuman, collectHumanChecks } from './human.ts';
import { mergeApproved } from './merge.ts';
import { releaseWaiting } from './ci-heal.ts';
import { readView, startViewCache, stopViewCache } from './ci.ts';
import { forgeFor } from './forge/index.ts';
import { inflightFootprints, writeFootprints, footprint, blockedBy, overlapMode } from './overlap.ts';
import { writeMetricsFile } from './metrics.ts';
import { writeGraphFile } from './graph.ts';
import { syncControl } from './control-sync.ts';
import { CONTROL } from './lib-config.ts';
import { importIssues } from './tracker/import.ts';
import { mirrorStatuses } from './tracker/mirror.ts';
import { postIssueComments } from './tracker/comments.ts';
import { enforceTokenBudgets } from './projects.ts';
import { readUsage } from './view-format.ts';
import { weeklyGuardUsage, heldByGuard, guardChange } from './usage-guard.ts';
import { gardenerStep } from './gardener-pass.ts';
import { activeHold, breakerFailure, hhmm, memoryHold } from './agents/run.ts';

const errMessage = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export interface PassOptions {
  /** Asked between units of work (never inside one); true ends the pass there. Ignored in a dry run. */
  shouldStop?: () => boolean;
}

export async function pass(cfg: Config, dry: boolean, opts: PassOptions = {}): Promise<string[]> {
  startViewCache();
  if (!dry) beginPass();
  try {
    return await passBody(cfg, dry, opts);
  } finally {
    stopViewCache();
    if (!dry) endPass();
  }
}

async function passBody(cfg: Config, dry: boolean, opts: PassOptions): Promise<string[]> {
  const report: string[] = [...(cfg.warnings || [])];
  const say: Say = (s) => {
    report.push(s);
  };
  const act: Act = (fn) => {
    if (!dry) fn();
  };
  act.dry = dry;
  // A stop request is honoured only here, between units: a field update and its log line, or a merge left in
  // progress and the resolver start, are inside one unit and never split.
  const stopped = (): boolean => {
    if (dry || !opts.shouldStop?.()) return false;
    say('stop requested: the pass ends here');
    return true;
  };
  if (!dry) {
    const gap = noteFreeze(cfg);
    if (gap) {
      const min = Math.round(gap / 60e3);
      say(
        `box frozen for ${min >= 120 ? `${(min / 60).toFixed(1)} h` : `${min} min`}: the time limit of every running agent is extended by that gap`,
      );
    }
  }
  let tasks = taskStore.list();

  // 0. agent journals: apply what agents reported (also the final sweep of agents that just ended)
  setSnapshotSay(say);
  act(() => restoreAgentEdits(say));
  act(() => unlockIdleTasks());
  act(() => consolidateJournals(say));
  tasks = taskStore.list();

  // 0b. labelled issues become task files (once each; never rewritten)
  if (cfg.tracker.enabled) {
    await importIssues(cfg, { control: CONTROL, cwd: CONTROL, store: taskStore, say, dry });
    tasks = taskStore.list();
    // 0c. the status of imported tasks shows on their issue as a label (only when it changed)
    await mirrorStatuses(cfg, { cwd: CONTROL, tasks, say, dry });
    // 0d. the pull request link and the result are posted once on the issue
    await postIssueComments(cfg, { cwd: CONTROL, tasks, say, dry });
  }

  // 1. builders that ended (or ran too long)
  await collectBuilders(tasks, cfg, say, act);
  await recoverFailures(tasks, cfg, say, act);
  await collectAuditors(tasks, cfg, say, act);
  if (stopped()) return report;
  tasks = taskStore.list();

  setCmdTask(null);

  // 2. tasks in review: detect merges
  // The PR state of every review task is read together on the network lane; what follows is applied in task order.
  const inReview = tasks.filter((t) => t.fm.status === 'review');
  const readState = fanOut(
    cfg,
    inReview,
    (t) => t.name,
    async (t): Promise<string | null> => {
      if (!t.fm.pr) return null;
      const prRepo = repoOf(t);
      try {
        if (prRepo && fs.existsSync(prRepo)) return (await readView(prRepo, t.fm.pr as string)).state ?? null;
        return await forgeFor(undefined).state(String(t.fm.pr));
      } catch {
        return null; /* the forge is unavailable */
      }
    },
  );
  for (let i = 0; i < inReview.length; i++) {
    const t = inReview[i] as Task;
    if (stopped()) return report;
    setCmdTask(t.name);
    if (t.fm.pr) {
      const state = await readState(i);
      if (state === 'MERGED') {
        say(`${t.name}: PR merged -> done`);
        if (!dry) {
          const err = t.fm.repo ? await syncBaseFromRemote(repoOf(t) as string, cfg) : null;
          if (err) taskStore.appendLog(t.file, `PR merged, but the local base branch could not be updated: ${err}`);
          await finish(t, cfg, 'PR merged', 'merged_by_person'); // the dispatcher finishes its own merges at once
        }
      } else if (state === 'CLOSED') {
        say(`${t.name}: PR closed unmerged -> blocked`);
        act(() => {
          const why = 'PR closed without merging';
          taskStore.setFields(t.file, {
            status: 'blocked',
            blocked_reason: 'pr_closed',
            blocked_detail: blockedDetail(why),
            updated: ts(),
          });
          taskStore.appendLog(t.file, why);
        });
      }
      continue;
    }
    const repo = repoOf(t);
    const branch = t.fm.branch as string | undefined;
    if (!repo || !branch || !fs.existsSync(repo)) continue;
    const base = await baseBranch(repo, cfg);
    if (!(await gitOk(repo, 'rev-parse', '--verify', `refs/heads/${branch}`))) {
      say(`${t.name}: branch ${branch} is gone -> blocked`);
      act(() => {
        const why = `branch ${branch} no longer exists and was not recorded as merged`;
        taskStore.setFields(t.file, {
          status: 'blocked',
          blocked_reason: 'branch_gone',
          blocked_detail: blockedDetail(why),
          updated: ts(),
        });
        taskStore.appendLog(t.file, why);
      });
      continue;
    }
    const tip = await git(repo, 'rev-parse', branch);
    if (tip === t.fm.base_sha) {
      say(`${t.name}: branch has no commits -> blocked`);
      act(() => {
        const why = 'builder finished but the branch has no commits';
        taskStore.setFields(t.file, {
          status: 'blocked',
          blocked_reason: 'no_commits',
          blocked_detail: blockedDetail(why),
          updated: ts(),
        });
        taskStore.appendLog(t.file, why);
      });
    } else if (await gitOk(repo, 'merge-base', '--is-ancestor', branch, base)) {
      say(`${t.name}: ${branch} merged into ${base} -> done`);
      if (!dry) await finish(t, cfg, `${branch} merged into ${base}`, 'merged_by_person');
    }
  }

  setCmdTask(null);

  // 2b. reviewers that finished: approve, or send the task back for rework
  if (stopped()) return report;
  await collectReviews(cfg, say, act);
  await recoverRejectedReviews(cfg, say, act);

  // 2c. resolvers that finished: check the merge they were asked to complete
  if (stopped()) return report;
  await collectResolvers(cfg, say, act);

  // 2d0. human tasks whose check: passes are done
  if (stopped()) return report;
  await collectHumanChecks(cfg, say, act);

  // 2d. scouts that finished: record the files they expect each task to touch
  if (stopped()) return report;
  collectScouts(cfg, say, act);

  setCmdTask(null);

  // 2d'. planners that finished: check the tasks they wrote, pause the project for review
  if (stopped()) return report;
  collectPlanners(cfg, say, act);

  // Projects that used up their token budget are paused before anything new starts.
  enforceTokenBudgets(cfg, say, act);

  // A usage limit or an open circuit breaker holds every new agent, like `paused`.
  const hold = activeHold(cfg);
  if (hold) {
    say(`${hold.why}: no new agents until ${hhmm(hold.until as number)} (${hold.message})`);
    cfg = { ...cfg, dispatcher: { ...cfg.dispatcher, paused: true } };
  }
  const lowMem = hold ? null : memoryHold(cfg);
  if (lowMem) {
    say(`${lowMem}: no new agents until it recovers`);
    cfg = { ...cfg, dispatcher: { ...cfg.dispatcher, paused: true } };
  }

  // Optional weekly usage guard: tasks below high priority wait while weekly usage is at or above the limit.
  const guardUsage = weeklyGuardUsage(cfg, cfg.budget.weekly_usage_guard_pct == null ? [] : readUsage());
  const guardLine = guardChange(cfg, guardUsage);
  if (guardLine) say(guardLine);

  // Agent slots left under dispatcher.max_parallel_workers, shared by every kind of agent.
  // Spent in priority order: resolvers, reviewers, scouts, builders.
  const budget = agentBudget(cfg);
  notePassSlots(budget.left, cfg.dispatcher.max_parallel_workers);

  setCmdTask(null);

  // 2e. approved reviews: sync with the base branch and merge (README, "Merging")
  if (stopped()) return report;
  await mergeApproved(cfg, say, act, budget);
  if (stopped()) return report;

  // 2f. planners for approved projects (after merges and reviews, before scouts and builders)
  for (const p of planningWaiting()) {
    if (cfg.dispatcher.paused) {
      say(`${p.name}: approved, waiting for a planner (dispatcher is paused or held)`);
      continue;
    }
    if (budget.left <= 0) {
      say(`${p.name}: approved, no free agent slot for the planner`);
      continue;
    }
    budget.left--;
    say(`${p.name}: ${dry ? 'would start' : 'starting'} planner`);
    act(() => {
      try {
        startPlanner(p, cfg);
      } catch (e) {
        say(`${p.name}: could not start the planner: ${errMessage(e)}`);
      }
    });
  }

  setCmdTask(null);

  // 3. reviewers for tasks in review whose branch has not been reviewed yet
  await startReviews(cfg, say, act, dry, budget);
  if (stopped()) return report;

  setCmdTask(null);

  // 4. scouts and builders for eligible tasks
  tasks = taskStore.list();
  const waiting: string[] = [];
  let readyTodo = 0;
  const heldNames: string[] = [];
  const guardHeld: string[] = [];
  const inflight = await inflightFootprints(tasks, cfg);
  if (!dry) writeFootprints(inflight);
  // a started auditor already counts through its record; only a dry run has to count its own would-starts
  let auditorsStarted = 0;
  const auditorFree = (): number => auditorSlots(cfg) - (dry ? auditorsStarted : 0);
  let scoutSlots = Math.max(0, cfg.scheduler.max_parallel_scouts - liveScouts());
  // builders may have their own cap (workers.max_parallel_builders); null = only the shared budget limits them
  let builderSlots =
    cfg.workers.max_parallel_builders == null
      ? Infinity
      : Math.max(0, cfg.workers.max_parallel_builders - liveBuilders());

  // Dependents of a cancelled task need a human re-plan: block them (and name the cancelled task);
  // they go back to todo by themselves once their depends_on no longer names it.
  for (const t of tasks) {
    if (t.fm.status === 'todo') {
      const gone = depRefs(t)
        .map((d) => resolveDep(tasks, d))
        .find((d) => d && d.fm.status === 'cancelled');
      if (gone) {
        say(`${t.name}: depends on ${gone.name}, which was cancelled -> blocked`);
        act(() => {
          const why = `blocked: it depends on ${gone.name}, which was cancelled; change depends_on or cancel this task, it resumes by itself once it no longer depends on it`;
          taskStore.setFields(t.file, {
            status: 'blocked',
            blocked_reason: 'dep_cancelled',
            blocked_detail: blockedDetail(why),
            blocked_dep: gone.name,
            updated: ts(),
          });
          taskStore.appendLog(t.file, why);
        });
      }
    } else if (
      t.fm.status === 'blocked' &&
      t.fm.blocked_dep &&
      !(t.fm.blocked_reason === 'dep_ci_fix' && t.fm.ci_heal_fix)
    ) {
      const still = depRefs(t)
        .map((d) => resolveDep(tasks, d))
        .some((d) => d && d.name === t.fm.blocked_dep);
      if (!still) {
        say(`${t.name}: no longer depends on ${t.fm.blocked_dep} -> todo`);
        act(() => {
          taskStore.setFields(t.file, { status: 'todo', blocked_dep: '', updated: ts() });
          taskStore.appendLog(t.file, `depends_on no longer names ${t.fm.blocked_dep}; back to todo`);
        });
      }
    }
  }
  // A task blocked because its repo was unusable returns to todo once the repo is usable (no counter changes).
  for (const t of tasks) {
    if (t.fm.status !== 'blocked' || t.fm.blocked_reason !== 'repo_unusable') continue;
    if (repoProblem(t)) continue;
    say(`${t.name}: its repo is usable again -> todo`);
    act(() => {
      taskStore.setFields(t.file, { status: 'todo', blocked_reason: '', blocked_detail: '', updated: ts() });
      taskStore.appendLog(t.file, 'its repo is usable again; back to todo');
    });
  }
  // Tasks waiting on a CI fix task go back to todo, once, when it is done.
  releaseWaiting(say, act);
  tasks = taskStore.list();

  // Highest project priority first (critical > high > medium > low), then the filename order.
  const order = tasks
    .map((t, i) => ({ t, i }))
    .sort((a, b) => priorityOf(b.t) - priorityOf(a.t) || a.i - b.i)
    .map((x) => x.t);
  for (const t of order) {
    if (t.fm.status !== 'todo') continue;
    if (stopped()) return report;
    setCmdTask(t.name);
    const missing = depRefs(t).filter((d) => resolveDep(tasks, d)?.fm.status !== 'done');
    if (isHuman(t)) {
      // a person's step: no agent, no slot, no footprint; it stays todo until closed (wait time starts here)
      if (!missing.length) act(() => markEligible(t.name));
      continue;
    }
    if (missing.length) {
      waiting.push(`${t.name} (waiting for ${missing.join(', ')})`);
      continue;
    }
    if (!runnable(t)) {
      const why = t.unplanned ? 'is still being planned' : `is ${t.project?.status}`;
      say(`${t.name}: ready, but project ${t.project?.name} ${why}`);
      continue;
    }
    const repoErr = repoProblem(t);
    if (repoErr) {
      say(`${t.name}: ${repoErr} -> blocked`);
      act(() => {
        const why = repoErr;
        taskStore.setFields(t.file, {
          status: 'blocked',
          blocked_reason: 'repo_unusable',
          blocked_detail: blockedDetail(why),
          updated: ts(),
        });
        taskStore.appendLogOnce(t.file, why);
      });
      continue;
    }
    if (Number(t.fm.retry_after) > Date.now()) {
      say(
        `${t.name}: retry ${t.fm.retries} waits until ${new Date(Number(t.fm.retry_after)).toISOString().slice(11, 16)} UTC`,
      );
      continue;
    }
    act(() => markEligible(t.name));
    readyTodo++;
    if (guardUsage != null && heldByGuard(priorityOf(t))) {
      guardHeld.push(t.name);
      continue;
    }
    if (cfg.dispatcher.paused) {
      heldNames.push(t.name);
      continue;
    }
    if (needsScout(t, cfg)) {
      if (readRecord('scouts', t.name)) {
        say(`${t.name}: eligible, scout is guessing its files`);
        continue;
      }
      notePassEligible(t.name);
      if (scoutSlots <= 0 || budget.left <= 0) {
        say(`${t.name}: eligible, waiting for a ${scoutSlots <= 0 ? 'scout' : 'free agent'} slot`);
        continue;
      }
      scoutSlots--;
      budget.left--;
      say(`${t.name}: ${dry ? 'would start' : 'starting'} scout`);
      act(() => {
        try {
          startScout(t, cfg);
        } catch (e) {
          taskStore.setFields(t.file, { scouted: true, updated: ts() });
          taskStore.appendLogOnce(t.file, `dispatcher could not start the scout: ${errMessage(e)}`);
        }
      });
      continue;
    }
    if (isAuditTask(t)) {
      // read-only: no branch, no footprint, no overlap hold; its own parallelism limit and a shared agent slot
      notePassEligible(t.name);
      if (auditorFree() <= 0 || budget.left <= 0) {
        say(`${t.name}: eligible, waiting for ${auditorFree() <= 0 ? 'an auditor' : 'a free agent'} slot`);
        continue;
      }
      auditorsStarted++;
      budget.left--;
      say(`${t.name}: ${dry ? 'would start' : 'starting'} auditor`);
      act(() => event('auditor_started', t.name, { lens: String(t.fm.audit) }));
      if (!dry) {
        try {
          await startAuditor(t, cfg);
        } catch (e) {
          breakerFailure(cfg, `could not start ${t.name}: ${errMessage(e)}`);
          const why = `dispatcher could not start the task: ${errMessage(e)}`;
          taskStore.setFields(t.file, {
            status: 'blocked',
            blocked_reason: 'start_failed',
            blocked_detail: blockedDetail(why),
            updated: ts(),
          });
          taskStore.appendLogOnce(t.file, why);
          say(`${t.name}: could not start -> blocked (${errMessage(e)})`);
        }
      }
      continue;
    }
    const alongside: { by: string; on: string }[] = [];
    const held = await blockedBy(t, inflight, cfg, alongside);
    if (held) {
      say(`${t.name}: held, overlaps ${held.by} (${logNames([held.on])})`);
      continue;
    }
    notePassEligible(t.name);
    if (builderSlots <= 0) {
      say(`${t.name}: eligible, waiting for a builder slot`);
      continue;
    }
    if (budget.left <= 0) {
      say(`${t.name}: eligible, no free agent slot`);
      continue;
    }
    builderSlots--;
    for (const a of alongside)
      say(`${t.name}: critical, starting alongside ${a.by} in review (overlaps ${logNames([a.on])})`);
    budget.left--;
    if (t.fm.repo && overlapMode(t, cfg) !== 'off')
      inflight.push({
        name: t.name,
        repo: repoOf(t) as string,
        files: await footprint(t, cfg),
        status: 'doing',
      });
    // a rework builder starts on a branch that holds the base tip; a conflict goes to a resolver first
    if (!dry && (await syncBaseBeforeRework(t, cfg, say)) === 'wait') {
      say(`${t.name}: waiting for the resolver before the rework builder starts`);
      continue;
    }
    say(`${t.name}: ${dry ? 'would start' : 'starting'} builder`);
    act(() =>
      event('builder_started', t.name, {
        round: Number(t.fm.rework_round) || 0,
        reason: t.fm.rework_reason ?? null,
      }),
    );
    if (!dry) {
      try {
        await startBuilder(t, cfg);
      } catch (e) {
        breakerFailure(cfg, `could not start ${t.name}: ${errMessage(e)}`);
        const why = `dispatcher could not start the task: ${errMessage(e)}`;
        taskStore.setFields(t.file, {
          status: 'blocked',
          blocked_reason: 'start_failed',
          blocked_detail: blockedDetail(why),
          updated: ts(),
        });
        taskStore.appendLogOnce(t.file, why);
        say(`${t.name}: could not start -> blocked (${errMessage(e)})`);
      }
    }
  }
  if (heldNames.length)
    say(
      `${heldNames.length} task(s) eligible, but ${hold ? `${hold.why} holds new agents` : lowMem ? 'low memory holds new agents' : 'dispatcher is paused'}: ${logNames(heldNames)}`,
    );
  if (waiting.length) say(`${waiting.length} task(s) waiting on dependencies (see status)`);

  // 5. the gardener, on spare capacity only (README, "The gardener"); a started run is never cut short
  await gardenerStep(cfg, { say, dry, freeSlots: budget.left, readyTodo });

  act(() => writeMetricsFile(cfg.budget.default_max_tokens, cfg.budget.default_max_usd));
  if (!dry) await writeGraphFile(cfg);
  if (!dry && cfg.control_sync.mode !== 'off') for (const l of await syncControl(CONTROL, cfg.control_sync)) say(l);
  return report;
}
