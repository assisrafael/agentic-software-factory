// CI verdict handling: verdict log lines, free re-runs, the fix-task pull request gate, and sending a red PR back.

import { classifyChecks, rerunFailed, ciEntry, nextReviewRound } from './ci.ts';
import type { Ci } from './ci.ts';
import { classifyRed, describeVerdict, healWithFixTask, evaluateFixPr, readEvidence, unreadable } from './ci-heal.ts';
import type { Classified, RedEvidence } from './ci-heal.ts';
import { forgeFor } from './forge/index.ts';
import { breakerFailure } from './agents/run.ts';
import { appendReview } from './feedback.ts';
import type { Config } from '@software-factory/core';
import type { Say, Task } from './lib.ts';
import { ts, git, setApprovedLabel, event, repoOf, baseBranch, blockedDetail, taskStore } from './lib.ts';
import { errMessage, num, rawChanged, protectedHits } from './merge-util.ts';

// Log-only verdict on a red PR at the CI round limit: the verdict and its evidence go to a log line and an event. Nothing
// acts on it, and a failed read gives `real`.
function recordVerdict(t: Task, ci: Ci, ev: RedEvidence): void {
  const c: Classified = classifyRed(ev);
  taskStore.appendLog(t.file, describeVerdict(c, ci.failed));
  event('ci_verdict', t.name, {
    verdict: c.verdict,
    why: c.why,
    checks: ci.failed.map((f) => f.name),
    signatures: c.signatures.map((s) => `${s.check} :: ${s.test}`),
    base: c.baseResult,
    other_prs: c.otherPrs,
    file_in_diff: c.fileInDiff,
    flipped: c.flipped,
  });
}
async function logVerdict(t: Task, ci: Ci, read: () => Promise<RedEvidence>): Promise<void> {
  let ev: RedEvidence;
  try {
    ev = await read();
  } catch {
    ev = unreadable(ci.failed);
  }
  recordVerdict(t, ci, ev);
}

// Free re-run of a red PR whose verdict is infra or flaky (`recovery.ci_heal`): the failed jobs run again without counting a
// CI round, up to `max_reruns` per commit (`ci_heal_reruns`, reset when the tip changes). Real and main-red verdicts, and an
// unreadable log (verdict real), count as before. The classifier never gives `flaky` to a security check, so a security
// finding is only ever re-run on an infra verdict.
function healsFree(cfg: Config, t: Task, c: Classified): boolean {
  const h = cfg.recovery.ci_heal;
  return h.enabled && (c.verdict === 'infra' || c.verdict === 'flaky') && num(t.fm.ci_heal_reruns) < h.max_reruns;
}
function recordHeal(t: Task, cfg: Config, ci: Ci, c: Classified, pr: string, say: Say): void {
  const k = num(t.fm.ci_heal_reruns) + 1;
  taskStore.setFields(t.file, { ci_heal_reruns: k, ci_rerun_at: Date.now(), updated: ts() });
  taskStore.appendLog(
    t.file,
    `CI is red on PR ${pr} (${ci.failed.map((f) => f.name).join(', ')}); verdict ${c.verdict} (${c.why}): reran the failed jobs for free (${k} of ${cfg.recovery.ci_heal.max_reruns}), no CI round counted`,
  );
  event('ci_heal_rerun', t.name, { verdict: c.verdict, why: c.why, checks: ci.failed.map((f) => f.name), rerun: k });
  say(`${t.name}: CI red on PR ${pr} (${c.verdict}) -> free rerun ${k} of ${cfg.recovery.ci_heal.max_reruns}`);
}
function classifyOrReal(ci: Ci, ev: RedEvidence | null): Classified {
  return classifyRed(ev ?? unreadable(ci.failed));
}

// ---- Fix task pull requests: diff scan and path limits (ci-heal.ts has the rules) -----------------------------------
// Runs once per branch tip for a task carrying `ci_signature`. A refusal blocks the task (needs a person); an engine or core
// source change sets `ci_heal_manual`, which makes the merge mode manual. Normal tasks are never looked at.
const wantsFixGate = (t: Task, tip: string): boolean => !!t.fm.ci_signature && t.fm.ci_heal_scan_sha !== tip;

export function applyFixGate(t: Task, g: { refusals: string[]; manual: boolean }, tip: string, say: Say): boolean {
  if (g.refusals.length) {
    const why = `fix task pull request refused: ${g.refusals.join('; ')}. Fix only the failure within its scope, or block and say a change outside it is needed`;
    taskStore.setFields(t.file, {
      status: 'blocked',
      blocked_reason: 'needs_human',
      blocked_detail: blockedDetail(why),
      review_verdict: 'changes_requested',
      ci_heal_scan_sha: tip,
      updated: ts(),
    });
    taskStore.appendLog(t.file, why);
    event('ci_heal_fix_refused', t.name, { refusals: g.refusals });
    say(`${t.name}: ${why}`);
    return true;
  }
  taskStore.setFields(t.file, { ci_heal_scan_sha: tip, ci_heal_manual: g.manual, updated: ts() });
  t.fm.ci_heal_manual = g.manual;
  if (g.manual)
    taskStore.appendLog(t.file, 'fix task changes engine or core source: merge mode is manual, a person merges it');
  return false;
}

export async function gateFixPr(
  t: Task,
  cfg: Config,
  repo: string,
  branch: string,
  base: string,
  tip: string,
  say: Say,
): Promise<boolean> {
  if (!wantsFixGate(t, tip)) return false;
  try {
    const files = await rawChanged(repo, `${base}...${branch}`);
    const patch = await git(repo, 'diff', `${base}...${branch}`);
    const hits = await protectedHits(t, cfg, repo, branch, base);
    return applyFixGate(t, evaluateFixPr(files, patch, hits), tip, say);
  } catch (e) {
    // cannot tell: do not merge this pass; ci_heal_scan_sha stays unset so the next pass scans again
    say(`${t.name}: could not scan the fix pull request, holding it: ${String(errMessage(e)).split('\n')[0]}`);
    return true;
  }
}

// A fix task's own red pull request opens the circuit breaker (once per CI round count it adds), then goes through the normal rounds.
export function fixPrRed(t: Task, cfg: Config, ci: Ci): void {
  if (!t.fm.ci_signature) return;
  breakerFailure(cfg, `${t.name}: the fix pull request is red (${ci.failed.map((f) => f.name).join(', ')})`);
}

// A red PR goes back to the builder (no reviewer). The first red result at a tip reruns the failed jobs once; only a failure
// that survives the rerun counts as a CI round (`ci.max_rounds`, then `blocked`).
const RERUN_WAIT_MS = 2 * 60 * 1000;

export async function sendBackRed(t: Task, cfg: Config, ci: Ci, tip: string, say: Say): Promise<void> {
  const repo = repoOf(t) as string;
  const pr = String(t.fm.pr);
  if (t.fm.ci_rerun_sha !== tip) fixPrRed(t, cfg, ci);
  if (t.fm.ci_rerun_sha !== tip) {
    const n = await rerunFailed(repo, ci.failed);
    taskStore.setFields(t.file, {
      ci_rerun_sha: tip,
      ci_rerun_at: Date.now(),
      ci_heal_reruns: 0,
      updated: ts(),
    });
    if (n) {
      taskStore.appendLog(
        t.file,
        `CI is red on PR ${pr} (${ci.failed.map((f) => f.name).join(', ')}); reran the failed jobs once before counting it`,
      );
      say(`${t.name}: CI red on PR ${pr} -> rerunning failed jobs`);
      return;
    }
  } else if (Date.now() - num(t.fm.ci_rerun_at) < RERUN_WAIT_MS) {
    say(`${t.name}: CI on PR ${pr} was rerun a moment ago, waiting`);
    return;
  }
  const heal = cfg.recovery.ci_heal;
  const { healing } = forgeFor(repo);
  let format: string | null = null;
  if (healing && heal.enabled) {
    let ev: RedEvidence | null = null;
    try {
      ev = await readEvidence(repo, pr, await baseBranch(repo, cfg), ci.failed, cfg);
    } catch {
      /* unreadable: counts as real */
    }
    const c = classifyOrReal(ci, ev);
    if (c.verdict === 'format') format = c.diff ?? null;
    if (num(t.fm.ci_heal_reruns) < heal.max_reruns || heal.daily_limit > 0) {
      if (healsFree(cfg, t, c) && (await rerunFailed(repo, ci.failed))) {
        recordHeal(t, cfg, ci, c, pr, say);
        return;
      }
      if (healWithFixTask(cfg, t, c, ev, ci.failed, pr, say)) {
        const lerr = await setApprovedLabel(repo, pr, cfg.merge.pr_label, false);
        if (lerr)
          taskStore.appendLogOnce(t.file, `could not remove the ${cfg.merge.pr_label} label from PR ${pr}: ${lerr}`);
        return;
      }
    }
  }
  // The first format-only failure of a task is a free round: it goes back with the formatter diff and no CI round counted.
  const freeFormat = format !== null && num(t.fm.ci_format_free) < 1;
  const round = num(t.fm.ci_round);
  const err = await setApprovedLabel(repo, pr, cfg.merge.pr_label, false);
  if (err) taskStore.appendLogOnce(t.file, `could not remove the ${cfg.merge.pr_label} label from PR ${pr}: ${err}`);
  const names = ci.failed.map((f) => f.name).join(', ');
  if (round >= cfg.ci.max_rounds && !freeFormat) {
    say(`${t.name}: CI red on PR ${pr} after ${round} CI round(s) -> blocked`);
    const why = `CI is red on PR ${pr} (${names}), but the limit (ci.max_rounds = ${cfg.ci.max_rounds}) is reached; needs a human`;
    taskStore.setFields(t.file, {
      status: 'blocked',
      blocked_reason: 'ci_limit',
      blocked_detail: blockedDetail(why),
      review_verdict: 'changes_requested',
      updated: ts(),
    });
    taskStore.appendLog(t.file, why);
    if (healing)
      await logVerdict(t, ci, async () => readEvidence(repo, pr, await baseBranch(repo, cfg), ci.failed, cfg));
    return;
  }
  appendReview(t.file, await ciEntry(repo, pr, ci, nextReviewRound(t), format ?? undefined));
  say(
    `${t.name}: CI red on PR ${pr} -> todo (CI round ${freeFormat ? round : round + 1}${freeFormat ? ', free format round' : ''})`,
  );
  const next = freeFormat ? round : round + 1;
  event('sent_back', t.name, { reason: 'ci', round: next });
  if (format !== null) event('ci_format_round', t.name, { free: freeFormat ? 1 : 0, round: next });
  taskStore.setFields(t.file, {
    status: 'todo',
    review_verdict: 'sent_back',
    ci_round: next,
    ...(freeFormat ? { ci_format_free: num(t.fm.ci_format_free) + 1 } : {}),
    rework_reason: 'ci',
    ci_state: 'red',
    updated: ts(),
  });
  taskStore.appendLog(
    t.file,
    freeFormat
      ? `CI is red on PR ${pr} (${names}) only for formatting; sent back with the formatter diff as a free round, CI round stays ${round} of ${cfg.ci.max_rounds}, no review`
      : `CI is red on PR ${pr} (${names}); sent back for CI round ${round + 1} of ${cfg.ci.max_rounds}, no review`,
  );
}
