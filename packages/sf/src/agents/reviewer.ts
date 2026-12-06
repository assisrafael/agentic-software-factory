// Reviewer stage of the dispatcher: starts read-only reviewers for tasks in
// `review`, and acts on their verdicts (approve, or send the task back for rework).

import fs from 'node:fs';
import path from 'node:path';
import {
  ROOT,
  CONTROL,
  CONFIG_FILE,
  ts,
  listTasks,
  runnable,
  setFields,
  appendLog,
  git,
  gitOk,
  gitAsync,
  gitOkAsync,
  isAlive,
  taskAgentAlive,
  readRecord,
  removeRecord,
  listRecords,
  event,
  setApprovedLabel,
  setApprovedLabelAsync,
  repoOf,
  worktreeOf,
  portablePath,
  mergeModeOf,
  blockedDetail,
  setCmdTask,
} from '../lib.ts';
import { classifyChecks, nextReviewRound, readView, readViewAsync } from '../ci.ts';
import { rulesLines } from './rules.ts';
import type { Task } from '../lib.ts';
import type { Config } from '@software-factory/core';
import {
  spawnClaude,
  endRun,
  readLimit,
  holdForLimit,
  hhmm,
  classifyRun,
  retryable,
  retriesLeft,
  breakerFailure,
} from './run.ts';

const KIND = 'reviewers';
const num = (v: unknown): number => Number(v) || 0;

type Say = (msg: string) => void;
type Act = (fn: () => void) => void;

// Runs an async step through `act` (skipped on a dry run) and waits for it.
async function inAct(act: Act, fn: () => Promise<void>): Promise<void> {
  let pending: Promise<void> | undefined;
  act(() => {
    pending = fn();
  });
  await pending;
}

export type ReviewOutcome = 'approved' | 'rework' | 'blocked' | 'failed';

// What a finished reviewer's verdict means for the task. A timed-out reviewer or one without
// a recognised verdict `failed` (left for a person); `changes_requested` is sent back for rework
// until `maxRounds` rework rounds are used, then `blocked`.
export function reviewOutcome(verdict: string, timedOut: boolean, round: number, maxRounds: number): ReviewOutcome {
  if (timedOut) return 'failed';
  if (verdict === 'approved') return 'approved';
  if (verdict === 'changes_requested') return round >= maxRounds ? 'blocked' : 'rework';
  return 'failed';
}

// The check names CI passed on `tip`, or null when there is no PR, the view is of another tip, or CI is not green with at least one check.
export function passedChecks(task: Task, tip: string): string[] | null {
  if (!task.fm.pr) return null;
  try {
    const v = readView(repoOf(task) as string, String(task.fm.pr));
    if (v.headRefOid !== tip || !v.statusCheckRollup?.length || classifyChecks(v.statusCheckRollup).state !== 'green')
      return null;
    return [...new Set(v.statusCheckRollup.map((c: any) => String(c.name ?? c.context ?? 'check')))];
  } catch {
    return null;
  }
}

/** Non-blocking twin of `passedChecks`. */
export async function passedChecksAsync(task: Task, tip: string): Promise<string[] | null> {
  if (!task.fm.pr) return null;
  try {
    const v = await readViewAsync(repoOf(task) as string, String(task.fm.pr));
    if (v.headRefOid !== tip || !v.statusCheckRollup?.length || classifyChecks(v.statusCheckRollup).state !== 'green')
      return null;
    return [...new Set(v.statusCheckRollup.map((c: any) => String(c.name ?? c.context ?? 'check')))];
  } catch {
    return null;
  }
}

export function checksLine(mode: Config['reviewer']['run_checks'], ciPassed: string[] | null): string {
  if (mode === 'never') return "2. Checks: do not run the repository's tests; judge from reading.";
  if (mode === 'when_no_ci' && ciPassed)
    return `2. Checks: CI already passed on this exact tip (${ciPassed.join(', ')}). Do not re-run those checks or the full suite; run a check only to reproduce something specific the diff makes doubtful, and report failures.`;
  return "2. Checks: run the repository's tests, typecheck and lint (whatever exists, see package.json scripts and the README) and report failures.";
}

export function reviewPrompt(task: Task, cfg: Config, tip: string, ciPassed: string[] | null = null): string {
  const round = nextReviewRound(task);
  return [
    'You are a code reviewer for the software factory task pool.',
    ...rulesLines('reviewer'),
    `Read ${CONFIG_FILE} (the settings) first.`,
    `The task file is ${task.file}. The implementation is on branch ${task.fm.branch} (tip ${tip}), checked out in the git worktree ${worktreeOf(task, cfg)}, which is your working directory. The branch started from ${task.fm.base_sha}; review everything in \`git diff ${task.fm.base_sha}..HEAD\`.`,
    `This is review round ${round}.`,
    '',
    'Review against all of these:',
    '1. Acceptance criteria: does the change meet the Goal, Details and acceptance criteria written in the task file?',
    checksLine(cfg.reviewer.run_checks, ciPassed),
    '3. Code quality: bugs, error handling at real boundaries, simplicity, consistency with the surrounding code, leftover debug code or dead code.',
    '4. Scope: changes unrelated to the task, or edits to areas that belong to other tasks.',
    '',
    'Rules:',
    '- Read-only. Do not modify tracked files, do not commit, stash, reset, checkout or merge, and do not create or remove worktrees or branches. Running checks is fine; remove any untracked files your checks created that are not gitignored, so `git status` is as you found it.',
    `- The task file is not yours to edit (a direct edit is reverted); the dispatcher writes it from what you report with \`sf-reviewer\` (on your PATH, bound to this task). One \`sf-reviewer finding --severity must-fix|nit|info [--file <path> --line <n>] --text "<what is wrong and why>"\` per finding (quote failing command output for failed checks; long text: \`--text -\` with a heredoc), \`sf-reviewer log "<note>"\` for free-form remarks, and last \`sf-reviewer verdict --verdict approved|changes_requested --sha ${tip}\`. The dispatcher groups them under \`### Round ${round}\` in \`## Review\`.`,
    '- Give the verdict `changes_requested` only if there is at least one must-fix: an unmet acceptance criterion, a failing test or check, a real bug, or out-of-scope changes. Otherwise `approved` (nits are listed but do not block).',
    '- Do not use the asf plugin. Do not write memories.',
  ].join('\n');
}

function startReviewer(task: Task, cfg: Config): void {
  const { branch } = task.fm as { branch: string };
  const repo = repoOf(task) as string;
  const worktree = worktreeOf(task, cfg);
  if (!fs.existsSync(worktree)) throw new Error('worktree missing: <worktree>');
  const tip = git(repo, 'rev-parse', branch);
  setFields(task.file, { review_verdict: 'pending', updated: ts() });
  appendLog(task.file, `dispatcher started reviewer for ${tip.slice(0, 7)}`);
  event('review_started', task.name, { round: nextReviewRound(task), sha: tip });
  spawnClaude({
    kind: KIND,
    name: task.name,
    cwd: worktree,
    cfg,
    model: cfg.reviewer.model ?? cfg.workers.model,
    effort: cfg.reviewer.effort ?? cfg.workers.effort,
    prompt: reviewPrompt(task, cfg, tip, cfg.reviewer.run_checks === 'when_no_ci' ? passedChecks(task, tip) : null),
    addDirs: [ROOT, CONTROL, repo],
    logName: `${task.name}.review.log`,
    meta: { sha: tip, round: nextReviewRound(task) },
    onError: (e: Error) => {
      setFields(task.file, { review_verdict: 'failed', reviewed_sha: tip, updated: ts() });
      appendLog(task.file, `reviewer failed to start: ${e.message}`);
    },
  });
}

/** Non-blocking twin of `startReviewer`. */
async function startReviewerAsync(task: Task, cfg: Config): Promise<void> {
  const { branch } = task.fm as { branch: string };
  const repo = repoOf(task) as string;
  const worktree = worktreeOf(task, cfg);
  if (!fs.existsSync(worktree)) throw new Error('worktree missing: <worktree>');
  const tip = await gitAsync(repo, 'rev-parse', branch);
  setFields(task.file, { review_verdict: 'pending', updated: ts() });
  appendLog(task.file, `dispatcher started reviewer for ${tip.slice(0, 7)}`);
  event('review_started', task.name, { round: nextReviewRound(task), sha: tip });
  const ciPassed = cfg.reviewer.run_checks === 'when_no_ci' ? await passedChecksAsync(task, tip) : null;
  spawnClaude({
    kind: KIND,
    name: task.name,
    cwd: worktree,
    cfg,
    model: cfg.reviewer.model ?? cfg.workers.model,
    effort: cfg.reviewer.effort ?? cfg.workers.effort,
    prompt: reviewPrompt(task, cfg, tip, ciPassed),
    addDirs: [ROOT, CONTROL, repo],
    logName: `${task.name}.review.log`,
    meta: { sha: tip, round: nextReviewRound(task) },
    onError: (e: Error) => {
      setFields(task.file, { review_verdict: 'failed', reviewed_sha: tip, updated: ts() });
      appendLog(task.file, `reviewer failed to start: ${e.message}`);
    },
  });
}

// Reviewers that finished (or ran too long): act on their verdict.
export function collectReviews(cfg: Config, say: Say, act: Act): void {
  const byName = new Map(listTasks().map((t) => [t.name, t]));
  for (const name of listRecords(KIND)) {
    const rec = readRecord(KIND, name);
    const t = byName.get(name);
    if (!rec || !t) {
      act(() => removeRecord(KIND, name));
      continue;
    }
    let timedOut = false;
    if (isAlive(rec)) {
      if (Date.now() - rec.started <= cfg.reviewer.max_review_minutes * 60e3) continue;
      timedOut = true;
      act(() => {
        try {
          process.kill(-rec.pid, 'SIGTERM');
        } catch {
          /* gone */
        }
      });
    }
    act(() => endRun(KIND, name, rec, { verdict: String(t.fm.review_verdict ?? ''), timed_out: timedOut }));
    if (t.fm.status !== 'review') continue; // merged or changed meanwhile: nothing to do
    const verdict = String(t.fm.review_verdict ?? '');
    const noVerdict = verdict === '' || verdict === 'pending'; // a reviewer sets `pending` when it starts
    const limit = !timedOut && noVerdict && rec.out ? readLimit(rec.out) : null;
    if (limit) {
      say(`${name}: reviewer hit the usage limit; reviewed again after the reset`);
      act(() => {
        const until = holdForLimit(limit);
        setFields(t.file, { review_verdict: '', updated: ts() });
        appendLog(t.file, `reviewer hit the usage limit (${limit}); new agents wait until ${hhmm(until)}`);
      });
      continue;
    }
    const cls = !timedOut && noVerdict && rec.out ? classifyRun(rec.out) : null;
    if (cls && retryable(cls) && retriesLeft(cfg, t, 'review_retries')) {
      const r = (Number(t.fm.review_retries) || 0) + 1;
      say(
        `${name}: reviewer ended on a ${cls.kind} failure; reviewed again (retry ${r} of ${cfg.recovery.max_retries})`,
      );
      act(() => {
        breakerFailure(cfg, `${cls.kind}: ${cls.message}`);
        setFields(t.file, { review_retries: r, review_verdict: '', updated: ts() });
        appendLog(
          t.file,
          `reviewer ended on a ${cls.kind} failure (${cls.message}); reviewed again, retry ${r} of ${cfg.recovery.max_retries}`,
        );
      });
      continue;
    }
    const round = num(t.fm.rework_round);
    const outcome = reviewOutcome(verdict, timedOut, round, cfg.reviewer.max_rework_rounds);
    if (outcome === 'approved') {
      say(`${name}: review approved`);
      act(() => {
        setFields(t.file, { reviewed_sha: rec.sha, updated: ts() });
        appendLog(
          t.file,
          `review approved (round ${round + 1}), ${mergeModeOf(t, cfg) === 'auto' ? 'merging' : 'held for your merge'}`,
        );
        // the reviewer marks the PR approved, whoever merges it later
        if (t.fm.pr && t.fm.repo) {
          const err = setApprovedLabel(repoOf(t) as string, String(t.fm.pr), cfg.merge.pr_label, true);
          appendLog(
            t.file,
            err
              ? `could not label PR ${t.fm.pr} ${cfg.merge.pr_label}: ${err}`
              : `PR ${t.fm.pr} labeled ${cfg.merge.pr_label}`,
          );
        }
      });
    } else if (outcome === 'blocked' || outcome === 'rework') {
      if (t.fm.pr && t.fm.repo)
        act(() => {
          const err = setApprovedLabel(repoOf(t) as string, String(t.fm.pr), cfg.merge.pr_label, false);
          if (err) appendLog(t.file, `could not remove the ${cfg.merge.pr_label} label from PR ${t.fm.pr}: ${err}`);
        });
      if (outcome === 'blocked') {
        say(`${name}: review requested changes after ${round} rework round(s) -> blocked`);
        act(() => {
          const why = `review still requests changes after ${round} rework round(s); see ## Review, needs a human`;
          setFields(t.file, {
            status: 'blocked',
            blocked_reason: 'rework_limit',
            blocked_detail: blockedDetail(why),
            reviewed_sha: rec.sha,
            updated: ts(),
          });
          appendLog(t.file, why);
        });
      } else {
        say(`${name}: review requested changes -> todo (rework round ${round + 1})`);
        act(() => {
          event('sent_back', name, { reason: 'review', round: round + 1 });
          setFields(t.file, {
            status: 'todo',
            review_verdict: 'sent_back',
            reviewed_sha: rec.sha,
            rework_round: round + 1,
            rework_reason: 'review',
            updated: ts(),
          });
          appendLog(
            t.file,
            `review requested changes, sent back for rework round ${round + 1} of ${cfg.reviewer.max_rework_rounds}`,
          );
        });
      }
    } else {
      say(`${name}: reviewer ${timedOut ? 'timed out' : 'ended without a verdict'}; leaving in review`);
      act(() => {
        setFields(t.file, { review_verdict: 'failed', reviewed_sha: rec.sha, updated: ts() });
        appendLog(
          t.file,
          `reviewer ${timedOut ? `stopped after ${cfg.reviewer.max_review_minutes} min` : 'ended without a verdict'} (log: ${portablePath(rec.log)}); not retrying, you decide`,
        );
      });
    }
  }
}

/** Non-blocking twin of `collectReviews`: labelling the PR no longer blocks the dispatcher. */
export async function collectReviewsAsync(cfg: Config, say: Say, act: Act): Promise<void> {
  const byName = new Map(listTasks().map((t) => [t.name, t]));
  for (const name of listRecords(KIND)) {
    const rec = readRecord(KIND, name);
    const t = byName.get(name);
    if (!rec || !t) {
      act(() => removeRecord(KIND, name));
      continue;
    }
    let timedOut = false;
    if (isAlive(rec)) {
      if (Date.now() - rec.started <= cfg.reviewer.max_review_minutes * 60e3) continue;
      timedOut = true;
      act(() => {
        try {
          process.kill(-rec.pid, 'SIGTERM');
        } catch {
          /* gone */
        }
      });
    }
    act(() => endRun(KIND, name, rec, { verdict: String(t.fm.review_verdict ?? ''), timed_out: timedOut }));
    if (t.fm.status !== 'review') continue; // merged or changed meanwhile: nothing to do
    const verdict = String(t.fm.review_verdict ?? '');
    const noVerdict = verdict === '' || verdict === 'pending'; // a reviewer sets `pending` when it starts
    const limit = !timedOut && noVerdict && rec.out ? readLimit(rec.out) : null;
    if (limit) {
      say(`${name}: reviewer hit the usage limit; reviewed again after the reset`);
      act(() => {
        const until = holdForLimit(limit);
        setFields(t.file, { review_verdict: '', updated: ts() });
        appendLog(t.file, `reviewer hit the usage limit (${limit}); new agents wait until ${hhmm(until)}`);
      });
      continue;
    }
    const cls = !timedOut && noVerdict && rec.out ? classifyRun(rec.out) : null;
    if (cls && retryable(cls) && retriesLeft(cfg, t, 'review_retries')) {
      const r = (Number(t.fm.review_retries) || 0) + 1;
      say(
        `${name}: reviewer ended on a ${cls.kind} failure; reviewed again (retry ${r} of ${cfg.recovery.max_retries})`,
      );
      act(() => {
        breakerFailure(cfg, `${cls.kind}: ${cls.message}`);
        setFields(t.file, { review_retries: r, review_verdict: '', updated: ts() });
        appendLog(
          t.file,
          `reviewer ended on a ${cls.kind} failure (${cls.message}); reviewed again, retry ${r} of ${cfg.recovery.max_retries}`,
        );
      });
      continue;
    }
    const round = num(t.fm.rework_round);
    const outcome = reviewOutcome(verdict, timedOut, round, cfg.reviewer.max_rework_rounds);
    if (outcome === 'approved') {
      say(`${name}: review approved`);
      await inAct(act, async () => {
        setFields(t.file, { reviewed_sha: rec.sha, updated: ts() });
        appendLog(
          t.file,
          `review approved (round ${round + 1}), ${mergeModeOf(t, cfg) === 'auto' ? 'merging' : 'held for your merge'}`,
        );
        // the reviewer marks the PR approved, whoever merges it later
        if (t.fm.pr && t.fm.repo) {
          const err = await setApprovedLabelAsync(repoOf(t) as string, String(t.fm.pr), cfg.merge.pr_label, true);
          appendLog(
            t.file,
            err
              ? `could not label PR ${t.fm.pr} ${cfg.merge.pr_label}: ${err}`
              : `PR ${t.fm.pr} labeled ${cfg.merge.pr_label}`,
          );
        }
      });
    } else if (outcome === 'blocked' || outcome === 'rework') {
      if (t.fm.pr && t.fm.repo)
        await inAct(act, async () => {
          const err = await setApprovedLabelAsync(repoOf(t) as string, String(t.fm.pr), cfg.merge.pr_label, false);
          if (err) appendLog(t.file, `could not remove the ${cfg.merge.pr_label} label from PR ${t.fm.pr}: ${err}`);
        });
      if (outcome === 'blocked') {
        say(`${name}: review requested changes after ${round} rework round(s) -> blocked`);
        act(() => {
          const why = `review still requests changes after ${round} rework round(s); see ## Review, needs a human`;
          setFields(t.file, {
            status: 'blocked',
            blocked_reason: 'rework_limit',
            blocked_detail: blockedDetail(why),
            reviewed_sha: rec.sha,
            updated: ts(),
          });
          appendLog(t.file, why);
        });
      } else {
        say(`${name}: review requested changes -> todo (rework round ${round + 1})`);
        act(() => {
          event('sent_back', name, { reason: 'review', round: round + 1 });
          setFields(t.file, {
            status: 'todo',
            review_verdict: 'sent_back',
            reviewed_sha: rec.sha,
            rework_round: round + 1,
            rework_reason: 'review',
            updated: ts(),
          });
          appendLog(
            t.file,
            `review requested changes, sent back for rework round ${round + 1} of ${cfg.reviewer.max_rework_rounds}`,
          );
        });
      }
    } else {
      say(`${name}: reviewer ${timedOut ? 'timed out' : 'ended without a verdict'}; leaving in review`);
      act(() => {
        setFields(t.file, { review_verdict: 'failed', reviewed_sha: rec.sha, updated: ts() });
        appendLog(
          t.file,
          `reviewer ${timedOut ? `stopped after ${cfg.reviewer.max_review_minutes} min` : 'ended without a verdict'} (log: ${portablePath(rec.log)}); not retrying, you decide`,
        );
      });
    }
  }
}

// Start reviewers for `review` tasks whose branch tip has not been reviewed yet.
export function startReviews(cfg: Config, say: Say, act: Act, dry: boolean, budget: { left: number }): void {
  if (!cfg.reviewer.enabled || cfg.dispatcher.paused) return;
  const live = listRecords(KIND).filter((n) => {
    const r = readRecord(KIND, n);
    return r && isAlive(r);
  }).length;
  let slots = Math.max(0, cfg.reviewer.max_parallel_reviewers - live);
  for (const t of listTasks()) {
    setCmdTask(t.name);
    if (t.fm.status !== 'review' || !t.fm.repo || !t.fm.branch || !runnable(t)) continue;
    const repo = repoOf(t) as string;
    const branch = String(t.fm.branch);
    if (!gitOk(repo, 'rev-parse', '--verify', `refs/heads/${branch}`)) continue;
    if (readRecord(KIND, t.name) || taskAgentAlive(t.name)) continue;
    // a finished builder's record stays until the engine has published its branch: do not review (or merge) before that
    if (readRecord('builders', t.name)) continue;
    if (readRecord('resolvers', t.name)) continue;
    // a PR is reviewed only once its CI is green; an unset `ci_state` waits too (the PR pass sets it for the current tip)
    if (t.fm.pr && t.fm.ci_state !== 'green') continue;
    const tip = git(repo, 'rev-parse', branch);
    if (t.fm.reviewed_sha === tip) {
      if (t.fm.review_verdict === 'sent_back') {
        say(`${t.name}: rework made no new commits -> blocked`);
        act(() => {
          const why = 'rework finished without new commits; see ## Review';
          setFields(t.file, {
            status: 'blocked',
            blocked_reason: 'no_commits',
            blocked_detail: blockedDetail(why),
            updated: ts(),
          });
          appendLog(t.file, why);
        });
      }
      continue;
    }
    if (slots <= 0 || budget.left <= 0) {
      say(`${t.name}: needs review, no free ${slots <= 0 ? 'reviewer' : 'agent'} slot`);
      continue;
    }
    slots--;
    budget.left--;
    say(`${t.name}: ${dry ? 'would start' : 'starting'} reviewer`);
    act(() => {
      try {
        startReviewer(t, cfg);
      } catch (e: any) {
        setFields(t.file, { review_verdict: 'failed', reviewed_sha: tip, updated: ts() });
        appendLog(t.file, `dispatcher could not start the reviewer: ${e.message}`);
        say(`${t.name}: could not start reviewer (${e.message})`);
      }
    });
  }
}

/** Non-blocking twin of `startReviews`. */
export async function startReviewsAsync(
  cfg: Config,
  say: Say,
  act: Act,
  dry: boolean,
  budget: { left: number },
): Promise<void> {
  if (!cfg.reviewer.enabled || cfg.dispatcher.paused) return;
  const live = listRecords(KIND).filter((n) => {
    const r = readRecord(KIND, n);
    return r && isAlive(r);
  }).length;
  let slots = Math.max(0, cfg.reviewer.max_parallel_reviewers - live);
  for (const t of listTasks()) {
    setCmdTask(t.name);
    if (t.fm.status !== 'review' || !t.fm.repo || !t.fm.branch || !runnable(t)) continue;
    const repo = repoOf(t) as string;
    const branch = String(t.fm.branch);
    if (!(await gitOkAsync(repo, 'rev-parse', '--verify', `refs/heads/${branch}`))) continue;
    if (readRecord(KIND, t.name) || taskAgentAlive(t.name)) continue;
    // a finished builder's record stays until the engine has published its branch: do not review (or merge) before that
    if (readRecord('builders', t.name)) continue;
    if (readRecord('resolvers', t.name)) continue;
    // a PR is reviewed only once its CI is green; an unset `ci_state` waits too (the PR pass sets it for the current tip)
    if (t.fm.pr && t.fm.ci_state !== 'green') continue;
    const tip = await gitAsync(repo, 'rev-parse', branch);
    if (t.fm.reviewed_sha === tip) {
      if (t.fm.review_verdict === 'sent_back') {
        say(`${t.name}: rework made no new commits -> blocked`);
        act(() => {
          const why = 'rework finished without new commits; see ## Review';
          setFields(t.file, {
            status: 'blocked',
            blocked_reason: 'no_commits',
            blocked_detail: blockedDetail(why),
            updated: ts(),
          });
          appendLog(t.file, why);
        });
      }
      continue;
    }
    if (slots <= 0 || budget.left <= 0) {
      say(`${t.name}: needs review, no free ${slots <= 0 ? 'reviewer' : 'agent'} slot`);
      continue;
    }
    slots--;
    budget.left--;
    say(`${t.name}: ${dry ? 'would start' : 'starting'} reviewer`);
    await inAct(act, async () => {
      try {
        await startReviewerAsync(t, cfg);
      } catch (e: any) {
        setFields(t.file, { review_verdict: 'failed', reviewed_sha: tip, updated: ts() });
        appendLog(t.file, `dispatcher could not start the reviewer: ${e.message}`);
        say(`${t.name}: could not start reviewer (${e.message})`);
      }
    });
  }
}
