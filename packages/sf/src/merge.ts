// Merge stage of the dispatcher: lands approved branches on the base branch.
// For a task in `review` that a reviewer approved at its current tip:
//   1. merge the base branch into the task branch (in its worktree);
//   2. on conflict, keep the merge in progress and start a resolver (resolve.mjs);
//      its result is a new tip, which gets reviewed again;
//   3. if the sync touched files changed on both sides, keep the task in review so
//      the reviewer looks at the new tip; otherwise carry the approval over;
//   4. fast-forward the base branch to the task branch and mark the task done.

import fs from 'node:fs';
import { startResolver, abortMerge } from './agents/resolver.ts';
import { classifyChecks, readView, rerunFailed, ciEntry, nextReviewRound } from './ci.ts';
import type { Ci, PrView } from './ci.ts';
import { classifyRed, describeVerdict, healWithFixTask, evaluateFixPr, readEvidence, unreadable } from './ci-heal.ts';
import type { Classified, RedEvidence } from './ci-heal.ts';
import { fanOut } from './fanout.ts';
import { breakerFailure } from './agents/run.ts';
import { feedbackFor, closeThreads, appendReview } from './feedback.ts';
import { logNames } from '@software-factory/core';
import type { Config } from '@software-factory/core';
import { globRe, dropGenerated } from './overlap.ts';
import { computeQueues, carryApproval } from './queue.ts';
import type { Queues } from './queue.ts';
import type { Act, Budget, Say, Task } from './lib.ts';
import { runHeavy, setHeavyCap } from './lanes.ts';
import {
  STATE,
  ts,
  listTasks,
  runnable,
  setFields,
  appendLog,
  appendLogOnce,
  git,
  gitOk,
  run,
  baseBranch,
  syncBaseFromRemote,
  pushBranch,
  setApprovedLabel,
  setHoldState,
  isAlive,
  readRecord,
  finish,
  event,
  repoOf,
  worktreeOf,
  mergeModeOf,
  blockedDetail,
  setCmdTask,
} from './lib.ts';

const errMessage = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const errStderr = (e: unknown): string => String((e as { stderr?: unknown } | null)?.stderr ?? '');
const num = (v: unknown): number => Number(v) || 0;
const names = (out: string): string[] => out.split('\n').filter(Boolean);
const live = (kind: string, name: string): boolean => {
  const r = readRecord(kind, name);
  return !!r && isAlive(r);
};

// What the conflict pass last saw on GitHub for each approved task's PR, so the sidebar can show it without asking GitHub
// itself: { "<task>": { state, sha, at } } in .dispatcher/pr-state.json (state = MERGEABLE, CONFLICTING or UNKNOWN).
export const PR_STATE_FILE = `${STATE}/pr-state.json`;
function recordPrState(task: string, state: string, sha: unknown): void {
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
function clearRelease(task: string): void {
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
function pruneReleases(): void {
  const all = loadReleases();
  const names = Object.keys(all);
  if (!names.length) return;
  const tasks = new Map(listTasks().map((t) => [t.name, t]));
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
  const t = listTasks().find((x) => x.name === ref);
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
  appendLog(
    t.file,
    `merge released by a person (${manual ? 'merge: manual' : `protected path(s) ${logNames(hits)}`}); the dispatcher lands it on its next pass`,
  );
  return `${t.name}: released; the dispatcher lands PR ${pr} on its next pass`;
}

// The command that rebuilds generated files after an automatic conflict resolution, run in the task's worktree
// (the repo's own hooks run the same `pnpm build`). Exported so a test can point it at something cheaper.
export const rebuild = { command: 'pnpm build', timeoutMs: 600000 };

// The one place the base is merged into a task branch (the PR pass and the merge stage both use it). A conflict goes to a
// resolver ('conflict'); a clean merge is pushed when the task has a PR, then `merge.rereview` decides whether the approval
// carries over or the new tip needs a new review. Returns what happened: 'carried' | 'rereview' | 'conflict'; `pushed`
// is false when the push failed (the tip is then pushed by the PR pass, which sees the PR head behind the branch).
type SyncResult = {
  result: 'carried' | 'rereview' | 'conflict';
  pushed: boolean;
};

// Log-only verdict on a red PR at the CI round limit: the verdict and its evidence go to a log line and an event. Nothing
// acts on it, and a failed read gives `real`.
function recordVerdict(t: Task, ci: Ci, ev: RedEvidence): void {
  const c: Classified = classifyRed(ev);
  appendLog(t.file, describeVerdict(c, ci.failed));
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
  setFields(t.file, { ci_heal_reruns: k, ci_rerun_at: Date.now(), updated: ts() });
  appendLog(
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
    setFields(t.file, {
      status: 'blocked',
      blocked_reason: 'needs_human',
      blocked_detail: blockedDetail(why),
      review_verdict: 'changes_requested',
      ci_heal_scan_sha: tip,
      updated: ts(),
    });
    appendLog(t.file, why);
    event('ci_heal_fix_refused', t.name, { refusals: g.refusals });
    say(`${t.name}: ${why}`);
    return true;
  }
  setFields(t.file, { ci_heal_scan_sha: tip, ci_heal_manual: g.manual, updated: ts() });
  t.fm.ci_heal_manual = g.manual;
  if (g.manual) appendLog(t.file, 'fix task changes engine or core source: merge mode is manual, a person merges it');
  return false;
}

async function gateFixPr(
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
    const files = names(await git(repo, 'diff', '--name-only', `${base}...${branch}`));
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

// The files of the PR that sit on a protected path: `merge.protected_paths` plus the project's and the task's own
// `protected_paths:`. What the branch changed against the base (generated files ignored) is matched against the globs.
const asGlobs = (v: unknown): string[] =>
  (Array.isArray(v) ? v : v ? [v] : []).map((s) => String(s).trim().replace(/^\.\//, '')).filter(Boolean);

// Tell the log who heads each repo's queue and who waits, once per task (appendLogOnce skips a repeat of the last line).
function announceQueues(q: Queues, say: Say, act: Act): void {
  if (act.dry) return;
  const tasks = new Map(listTasks().map((t) => [t.name, t]));
  for (const order of q.byRepo.values()) {
    order.forEach((n, i) => {
      const t = tasks.get(n);
      if (!t) return;
      const msg = i === 0 ? `head of the landing queue (${order.length} approved)` : `queued behind ${order[0]}`;
      if (order.length === 1) return;
      appendLogOnce(t.file, msg);
    });
  }
}

// ---- Landing, syncing and the conflict path ---------------------------------------------------------------------
// Every external command is awaited, so the event loop keeps serving timers (and the heartbeat) while a command runs.
// Task-file writes stay synchronous. A unit of work (a merge with its commit, a sync with its push) is never left
// half-written: whatever stops a step (a failed or timed-out command) goes through the abort/restore.

export async function landPr(t: Task, cfg: Config, repo: string, branch: string, base: string): Promise<void> {
  const gh = async (...a: string[]) => (await run('gh', a, { cwd: repo, long: a[1] === 'merge' })).trim();
  const label = cfg.merge.pr_label;
  await pushBranch(repo, branch);
  const labelErr = await setApprovedLabel(repo, t.fm.pr as string | number, label, true);
  if (labelErr) throw new Error(`could not label PR ${t.fm.pr} ${label}: ${labelErr}`);
  await gh('pr', 'merge', String(t.fm.pr), `--${cfg.merge.pr_method}`);
  const err = await syncBaseFromRemote(repo, cfg);
  const before = `PR ${t.fm.pr} (${label || 'no label'}) merged into ${base} on GitHub`;
  appendLog(t.file, err ? `${before}; the local ${base} could not be updated: ${err}` : before);
  await finish(t, cfg, `PR merged by the dispatcher`, 'merged_by_dispatcher');
}

export async function resolveConflict(t: Task, cfg: Config, files: string[], say: Say, budget: Budget): Promise<void> {
  const worktree = worktreeOf(t, cfg);
  const n = num(t.fm.conflict_round);
  const list = logNames(files) || '(see git)';
  if (n >= cfg.merge.max_conflict_rounds) {
    await git(worktree, 'merge', '--abort');
    say(`${t.name}: merge conflict after ${n} resolver round(s) -> blocked`);
    const why = `merging the base branch conflicted in ${list}, and the conflict limit (merge.max_conflict_rounds) is reached; needs a human`;
    setFields(t.file, {
      status: 'blocked',
      blocked_reason: 'conflict_limit',
      blocked_detail: blockedDetail(why),
      updated: ts(),
    });
    appendLog(t.file, why);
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
  setFields(t.file, { conflict_round: n + 1, updated: ts() });
  appendLog(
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
  const tasks = listTasks();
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
    setFields(t.file, { conflict_round: n, updated: ts() });
    appendLog(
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
  appendLog(
    t.file,
    `resolve requested by hand: merged ${target} cleanly into the branch (${after.slice(0, 7)}); the new tip gets a new review`,
  );
  let pushed = 'not pushed (no PR)';
  if (pr) {
    await pushBranch(worktree, branch);
    await setApprovedLabel(repo, pr, cfg.merge.pr_label, false);
    pushed = `pushed to PR ${pr}`;
    appendLog(t.file, `pushed ${branch}; the ${cfg.merge.pr_label} label is off until the new tip is approved`);
  }
  return `${t.name}: merged ${target} cleanly (${after.slice(0, 7)}), ${pushed}; the new tip gets a new review`;
}

export async function pushTip(t: Task, worktree: string, branch: string): Promise<string> {
  try {
    await pushBranch(worktree, branch);
    return '';
  } catch (e) {
    const err = (errStderr(e) || errMessage(e)).trim().split('\n')[0];
    appendLogOnce(t.file, `could not push ${branch} to PR ${t.fm.pr}: ${err}; will retry`);
    return err || 'push failed';
  }
}

/** A git command that runs repository hooks (merge): one at a time per `dispatcher.max_heavy_commands`, on the heavy lane. */
function heavyGit(cfg: Config, dir: string, ...args: string[]): Promise<string> {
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
  const baseChanged = await dropGenerated(t, cfg, names(await git(repo, 'diff', '--name-only', mb, target)));
  const overlap = baseChanged.filter((f) => onBranch.has(f));
  const sensitiveRes = (cfg.merge.rereview_paths ?? []).map(globRe);
  const sensitive = baseChanged.filter((f) => sensitiveRes.some((re) => re.test(f)));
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
        appendLog(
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
    setFields(t.file, { reviewed_sha: tip, updated: ts() });
    carryApproval(t.name, tip);
    appendLog(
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
  setFields(t.file, { updated: ts() });
  appendLog(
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
    appendLog(t.file, `PR ${pr} is ${why} (GitHub says so); merging ${target} into the branch`);
    await syncBranch(t, cfg, target, `PR ${pr} ${why}`, say, budget);
  } catch (e) {
    say(`${t.name}: PR pass failed: ${String(errMessage(e)).split('\n')[0]}`);
    appendLogOnce(t.file, `PR pass failed: ${String(errMessage(e)).split('\n')[0]}`);
  }
}

// ---- Guards, signals and the merge entry point -----------------------------------------------------------------
// Every external command is awaited. Task-file writes stay synchronous. `recordPrState` is a plain file write.

async function sendBackRed(t: Task, cfg: Config, ci: Ci, tip: string, say: Say): Promise<void> {
  const repo = repoOf(t) as string;
  const pr = String(t.fm.pr);
  if (t.fm.ci_rerun_sha !== tip) fixPrRed(t, cfg, ci);
  if (t.fm.ci_rerun_sha !== tip) {
    const n = await rerunFailed(repo, ci.failed);
    setFields(t.file, {
      ci_rerun_sha: tip,
      ci_rerun_at: Date.now(),
      ci_heal_reruns: 0,
      updated: ts(),
    });
    if (n) {
      appendLog(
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
  if (heal.enabled && (num(t.fm.ci_heal_reruns) < heal.max_reruns || heal.daily_limit > 0)) {
    let ev: RedEvidence | null = null;
    try {
      ev = await readEvidence(repo, pr, await baseBranch(repo, cfg), ci.failed);
    } catch {
      /* unreadable: counts as real */
    }
    const c = classifyOrReal(ci, ev);
    if (healsFree(cfg, t, c) && (await rerunFailed(repo, ci.failed))) {
      recordHeal(t, cfg, ci, c, pr, say);
      return;
    }
    if (healWithFixTask(cfg, t, c, ev, ci.failed, pr, say)) {
      const lerr = await setApprovedLabel(repo, pr, cfg.merge.pr_label, false);
      if (lerr) appendLogOnce(t.file, `could not remove the ${cfg.merge.pr_label} label from PR ${pr}: ${lerr}`);
      return;
    }
  }
  const round = num(t.fm.ci_round);
  const err = await setApprovedLabel(repo, pr, cfg.merge.pr_label, false);
  if (err) appendLogOnce(t.file, `could not remove the ${cfg.merge.pr_label} label from PR ${pr}: ${err}`);
  const names = ci.failed.map((f) => f.name).join(', ');
  if (round >= cfg.ci.max_rounds) {
    say(`${t.name}: CI red on PR ${pr} after ${round} CI round(s) -> blocked`);
    const why = `CI is red on PR ${pr} (${names}), but the limit (ci.max_rounds = ${cfg.ci.max_rounds}) is reached; needs a human`;
    setFields(t.file, {
      status: 'blocked',
      blocked_reason: 'ci_limit',
      blocked_detail: blockedDetail(why),
      review_verdict: 'changes_requested',
      updated: ts(),
    });
    appendLog(t.file, why);
    await logVerdict(t, ci, async () => readEvidence(repo, pr, await baseBranch(repo, cfg), ci.failed));
    return;
  }
  appendReview(t.file, await ciEntry(repo, pr, ci, nextReviewRound(t)));
  say(`${t.name}: CI red on PR ${pr} -> todo (CI round ${round + 1})`);
  event('sent_back', t.name, { reason: 'ci', round: round + 1 });
  setFields(t.file, {
    status: 'todo',
    review_verdict: 'sent_back',
    ci_round: round + 1,
    rework_reason: 'ci',
    ci_state: 'red',
    updated: ts(),
  });
  appendLog(
    t.file,
    `CI is red on PR ${pr} (${names}); sent back for CI round ${round + 1} of ${cfg.ci.max_rounds}, no review`,
  );
}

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
      appendLogOnce(
        t.file,
        `PR ${t.fm.pr} head ${head.slice(0, 7)} is not an ancestor of ${branch} (${tip.slice(0, 7)}) and was not written by the factory; not pushed, needs a person: run \`task push ${t.name} --lease\``,
      );
      return v;
    }
  }
  if (await pushTip(t, repo, branch)) return v;
  appendLog(t.file, `pushed ${branch}: GitHub had ${head.slice(0, 7)}, the tip is ${tip.slice(0, 7)}`);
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
  if (errs.length) appendLogOnce(t.file, `PR ${t.fm.pr} do-not-merge guard: ${errs.join('; ')}`);
}

async function guardIdle(cfg: Config, say: Say, act: Act): Promise<void> {
  const idle = listTasks().filter((t) => {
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
  const candidates = listTasks().filter((t) => {
    const { branch, pr } = t.fm as Record<string, string | undefined>;
    return t.fm.status === 'review' && runnable(t) && repoOf(t) && branch && pr;
  });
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
          error: `${t.name}: could not ask GitHub about PR ${pr}: ${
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
      if (t.fm.ci_state !== state && !act.dry) setFields(t.file, { ci_state: state });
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
      if (act.dry) say(`${t.name}: PR ${pr} is ${why} -> would merge the base`);
      else await syncPr(t, cfg, why, say, budget);
      continue;
    }

    // 2. CI at the branch's current tip (a result for another commit is ignored: wait for the right one)
    let ci: Ci = v.headRefOid === tip ? classifyChecks(v.statusCheckRollup) : { state: 'pending', failed: [] };
    if (ci.state === 'green' && !v.statusCheckRollup?.length && t.fm.ci_seen !== tip) {
      if (!act.dry) setFields(t.file, { ci_seen: tip });
      ci = { state: 'pending', failed: [] };
    }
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

export async function protectedHits(
  t: Task,
  cfg: Config,
  repo: string,
  branch: string,
  base: string,
): Promise<string[]> {
  const globs = [
    ...(cfg.merge.protected_paths ?? []),
    ...asGlobs(t.project?.fm.protected_paths),
    ...asGlobs(t.fm.protected_paths),
  ];
  if (!globs.length) return [];
  const res = globs.map(globRe);
  const changed = names(await git(repo, 'diff', '--name-only', `${base}...${branch}`));
  return (await dropGenerated(t, cfg, changed)).filter((f) => res.some((r) => r.test(f)));
}

async function holdForHuman(
  t: Task,
  cfg: Config,
  repo: string,
  branch: string,
  base: string,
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
  const was = String(t.fm.human_merge ?? '');
  const label = cfg.merge.pr_label_human;
  if (!hits.length) {
    if (was && !act.dry) {
      setFields(t.file, { human_merge: '', updated: ts() });
      if (t.fm.pr) await setApprovedLabel(repo, t.fm.pr as string, label, false);
    }
    return false;
  }
  const list = logNames(hits);
  say(`${t.name}: approved, but touches protected path(s) ${list}: a person merges it`);
  if (act.dry || was === list) return true;
  const err = t.fm.pr ? await setApprovedLabel(repo, t.fm.pr as string, label, true) : '';
  setFields(t.file, { human_merge: list, updated: ts() });
  appendLog(
    t.file,
    `touches protected path(s) ${list}; not merged by the dispatcher, a person must merge it${label && t.fm.pr ? ` (PR labeled ${label}${err ? `, but: ${err}` : ''})` : ''}`,
  );
  return true;
}

export async function mergeApproved(cfg: Config, say: Say, act: Act, budget: Budget): Promise<void> {
  const queues = await computeQueues(cfg, !act.dry);
  announceQueues(queues, say, act);
  if (!act.dry) pruneReleases();
  const handled = await prSignals(cfg, say, act, budget, queues);
  if (cfg.dispatcher.paused) return;
  for (const t of listTasks()) {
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
    if (mergeModeOf(t, cfg) !== 'auto' && !released) continue;
    if (t.fm.review_verdict !== 'approved') continue;
    if (!fs.existsSync(repo) || !(await gitOk(repo, 'rev-parse', '--verify', `refs/heads/${branch}`))) continue;
    const tip = await git(repo, 'rev-parse', branch);
    if (t.fm.reviewed_sha !== tip) continue;
    if (live('reviewers', t.name) || live('builders', t.name) || live('resolvers', t.name)) continue;

    const base = await baseBranch(repo, cfg);
    if (!released && (await holdForHuman(t, cfg, repo, branch, base, say, act))) continue;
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
        const why = `could not fast-forward ${base} after ${t.fm.merge_attempts} attempts; needs a human`;
        setFields(t.file, {
          status: 'blocked',
          blocked_reason: 'merge_attempts',
          blocked_detail: blockedDetail(why),
          updated: ts(),
        });
        appendLog(t.file, why);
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
          await landPr(t, cfg, repo, branch, base);
          if (released && !act.dry) clearRelease(t.name);
          say(`${t.name}: PR merged -> done`);
          continue;
        }
        await heavyGit(cfg, repo, 'merge', '--ff-only', branch);
      } catch (e) {
        const n = num(t.fm.merge_attempts) + 1;
        setFields(t.file, { merge_attempts: n, updated: ts() });
        appendLog(
          t.file,
          `${t.fm.pr ? 'merging the PR' : `fast-forward of ${base}`} failed (${String(errMessage(e)).split('\n')[0]}; attempt ${n} of ${cfg.merge.max_attempts}); will sync again`,
        );
        say(`${t.name}: fast-forward failed (attempt ${n})`);
        continue;
      }
      appendLog(
        t.file,
        `merged ${branch} into ${base} (${base} was ${before.slice(0, 7)}, now ${(await git(repo, 'rev-parse', base)).slice(0, 7)})`,
      );
      say(`${t.name}: merged into ${base} -> done`);
      await finish(t, cfg, `${branch} merged into ${base} by the dispatcher`, 'merged_by_dispatcher');
    } catch (e) {
      say(`${t.name}: merge step failed: ${String(errMessage(e)).split('\n')[0]}`);
      appendLogOnce(t.file, `merge step failed: ${String(errMessage(e)).split('\n')[0]}`);
    }
  }
}
