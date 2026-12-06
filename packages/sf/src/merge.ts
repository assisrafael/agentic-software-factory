// Merge stage of the dispatcher: lands approved branches on the base branch.
// For a task in `review` that a reviewer approved at its current tip:
//   1. merge the base branch into the task branch (in its worktree);
//   2. on conflict, keep the merge in progress and start a resolver (resolve.mjs);
//      its result is a new tip, which gets reviewed again;
//   3. if the sync touched files changed on both sides, keep the task in review so
//      the reviewer looks at the new tip; otherwise carry the approval over;
//   4. fast-forward the base branch to the task branch and mark the task done.

import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { startResolver, startResolverAsync, abortMergeAsync } from './agents/resolver.ts';
import {
  classifyChecks,
  readView,
  readViewAsync,
  rerunFailed,
  rerunFailedAsync,
  ciEntry,
  ciEntryAsync,
  nextReviewRound,
} from './ci.ts';
import type { Ci, PrView } from './ci.ts';
import {
  classifyRed,
  describeVerdict,
  healWithFixTask,
  evaluateFixPr,
  readEvidence,
  readEvidenceAsync,
  unreadable,
} from './ci-heal.ts';
import type { Classified, RedEvidence } from './ci-heal.ts';
import { breakerFailure } from './agents/run.ts';
import { feedbackFor, closeThreads, appendReview } from './feedback.ts';
import { logNames } from '@software-factory/core';
import type { Config } from '@software-factory/core';
import { globRe, dropGenerated } from './overlap.ts';
import { computeQueues, carryApproval } from './queue.ts';
import type { Queues } from './queue.ts';
import type { Act, Budget, Say, Task } from './lib.ts';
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
  gitAsync,
  gitOkAsync,
  runAsync,
  baseBranch,
  baseBranchAsync,
  syncBaseFromRemote,
  syncBaseFromRemoteAsync,
  pushBranchAsync,
  setApprovedLabelAsync,
  setHoldStateAsync,
  isAlive,
  readRecord,
  finish,
  event,
  setApprovedLabel,
  pushBranch,
  setHoldState,
  repoOf,
  worktreeOf,
  mergeModeOf,
  run,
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

// Land a task that has a pull request: push the reviewed tip, make sure the PR carries the approved label (the reviewer
// puts it there; a repository can require it), merge it on GitHub, then bring the local base up to date.
function landPr(t: Task, cfg: Config, repo: string, branch: string, base: string): void {
  const gh = (...a: string[]) => run('gh', a, { cwd: repo, long: a[1] === 'merge' }).trim();
  const label = cfg.merge.pr_label;
  pushBranch(repo, branch);
  // the reviewer already labeled the PR when it approved; this is a safety net if that failed
  const labelErr = setApprovedLabel(repo, t.fm.pr as string | number, label, true);
  if (labelErr) throw new Error(`could not label PR ${t.fm.pr} ${label}: ${labelErr}`);
  gh('pr', 'merge', String(t.fm.pr), `--${cfg.merge.pr_method}`);
  const err = syncBaseFromRemote(repo, cfg);
  const before = `PR ${t.fm.pr} (${label || 'no label'}) merged into ${base} on GitHub`;
  appendLog(t.file, err ? `${before}; the local ${base} could not be updated: ${err}` : before);
  finish(t, cfg, `PR merged by the dispatcher`, 'merged_by_dispatcher');
}

// The merge of the base into the task branch conflicted: keep it in progress in the
// worktree and hand it to a resolver, up to merge.max_conflict_rounds times.
function resolveConflict(t: Task, cfg: Config, files: string[], say: Say, budget: Budget): void {
  const worktree = worktreeOf(t, cfg);
  const n = num(t.fm.conflict_round);
  const list = logNames(files) || '(see git)';
  if (n >= cfg.merge.max_conflict_rounds) {
    git(worktree, 'merge', '--abort');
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
    git(worktree, 'merge', '--abort');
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
    startResolver(t, cfg, files);
  } catch (e) {
    git(worktree, 'merge', '--abort');
    throw e;
  }
}

// `resolve <task>` (and /sf:task:resolve): bring the base branch into a task's branch now, whatever the merge mode.
// A clean merge is pushed (when the task has a PR); a conflict is handed to a resolver, which the dispatcher
// collects and pushes. Either way the new tip differs from `reviewed_sha`, so it is reviewed again.
export function resolveNow(ref: string | undefined, cfg: Config): string {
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
  if (gitOk(worktree, 'rev-parse', '-q', '--verify', 'MERGE_HEAD'))
    throw new Error(`${t.name} has a merge in progress in <worktree>; finish or abort it first`);
  if (git(worktree, 'status', '--porcelain', '--untracked-files=no'))
    throw new Error(`<worktree> has uncommitted changes; commit or discard them first`);
  const base = baseBranch(repo, cfg);
  try {
    git(worktree, 'fetch', 'origin', base);
  } catch {
    /* no remote: use the local base */
  }
  const target = gitOk(worktree, 'rev-parse', '--verify', `refs/remotes/origin/${base}`) ? `origin/${base}` : base;
  const before = git(worktree, 'rev-parse', 'HEAD');
  try {
    git(worktree, 'merge', '--no-edit', target);
  } catch {
    const files = names(git(worktree, 'diff', '--name-only', '--diff-filter=U'));
    if (!files.length) {
      try {
        git(worktree, 'merge', '--abort');
      } catch {
        /* nothing */
      }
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
      startResolver(t, cfg, files);
    } catch (e) {
      try {
        git(worktree, 'merge', '--abort');
      } catch {
        /* nothing */
      }
      throw e;
    }
    return `${t.name}: conflicts in ${logNames(files)}; resolver started (output: .dispatcher/logs/${t.name}.resolve.out.json). The running dispatcher collects it, pushes the branch and queues a new review.`;
  }
  const after = git(worktree, 'rev-parse', 'HEAD');
  if (after === before) return `${t.name}: already up to date with ${target}; nothing to resolve`;
  appendLog(
    t.file,
    `resolve requested by hand: merged ${target} cleanly into the branch (${after.slice(0, 7)}); the new tip gets a new review`,
  );
  let pushed = 'not pushed (no PR)';
  if (pr) {
    pushBranch(worktree, branch);
    setApprovedLabel(repo, pr, cfg.merge.pr_label, false);
    pushed = `pushed to PR ${pr}`;
    appendLog(t.file, `pushed ${branch}; the ${cfg.merge.pr_label} label is off until the new tip is approved`);
  }
  return `${t.name}: merged ${target} cleanly (${after.slice(0, 7)}), ${pushed}; the new tip gets a new review`;
}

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
export function releaseTask(ref: string | undefined, cfg: Config): string {
  const t = listTasks().find((x) => x.name === ref);
  if (!t) throw new Error(`no task "${ref}"`);
  const { branch, pr } = t.fm as Record<string, string | undefined>;
  const repo = repoOf(t);
  if (t.fm.status !== 'review') throw new Error(`${t.name} is ${t.fm.status}, not review`);
  if (!pr || !branch || !repo) throw new Error(`${t.name} has no PR to merge`);
  const liveKinds = ['builders', 'reviewers', 'resolvers'].filter((k) => live(k, t.name));
  if (liveKinds.length) throw new Error(`${t.name} has a live agent (${liveKinds.join(', ')}); stop it first`);
  if (t.fm.review_verdict !== 'approved') throw new Error(`${t.name} is not approved by the reviewer`);
  if (!fs.existsSync(repo) || !gitOk(repo, 'rev-parse', '--verify', `refs/heads/${branch}`))
    throw new Error(`${t.name} has no local branch ${branch}`);
  if (t.fm.reviewed_sha !== git(repo, 'rev-parse', branch))
    throw new Error(`${t.name} is not approved at its current tip`);
  const manual = mergeModeOf(t, cfg) !== 'auto';
  const hits = manual ? [] : protectedHits(t, cfg, repo, branch, baseBranch(repo, cfg));
  if (!manual && !hits.length) throw new Error(`${t.name} is not held: the dispatcher merges it by itself`);
  if (isReleased(t.name)) return `${t.name}: already released; the dispatcher lands it on its next pass`;
  saveReleases({ ...loadReleases(), [t.name]: { at: ts() } });
  appendLog(
    t.file,
    `merge released by a person (${manual ? 'merge: manual' : `protected path(s) ${logNames(hits)}`}); the dispatcher lands it on its next pass`,
  );
  return `${t.name}: released; the dispatcher lands PR ${pr} on its next pass`;
}

// Push the task branch to its PR. A failure is logged once (it is retried by the next pass) and returned.
function pushTip(t: Task, worktree: string, branch: string): string {
  try {
    pushBranch(worktree, branch);
    return '';
  } catch (e) {
    const err = (errStderr(e) || errMessage(e)).trim().split('\n')[0];
    appendLogOnce(t.file, `could not push ${branch} to PR ${t.fm.pr}: ${err}; will retry`);
    return err || 'push failed';
  }
}

// The command that rebuilds generated files after an automatic conflict resolution, run in the task's worktree
// (the repo's own hooks run the same `pnpm build`). Exported so a test can point it at something cheaper.
export const rebuild = { command: 'pnpm build', timeoutMs: 600000 };

// A merge whose only conflicted files are generated ones (`scheduler.ignore`, `linguist-generated`): take the base's
// version of each, rebuild in the worktree and commit the merge. Returns '' when done, or why it could not be: the merge
// is then put back in its conflicted state for a resolver.
function autoResolveGenerated(t: Task, cfg: Config, target: string, files: string[]): string {
  const worktree = worktreeOf(t, cfg);
  if (!files.length || dropGenerated(t, cfg, files).length) return 'not only generated files';
  const restore = (why: string): string => {
    try {
      git(worktree, 'merge', '--abort');
    } catch {
      /* nothing */
    }
    try {
      git(worktree, 'merge', '--no-edit', target);
    } catch {
      /* conflicts again, as before */
    }
    return why;
  };
  try {
    git(worktree, 'checkout', '--theirs', '--', ...files);
    git(worktree, 'add', '--', ...files);
    execFileSync('sh', ['-c', rebuild.command], { cwd: worktree, stdio: 'pipe', timeout: 600000 });
    git(worktree, 'add', '-u');
    git(worktree, 'commit', '--no-edit');
    if (gitOk(worktree, 'rev-parse', '-q', '--verify', 'MERGE_HEAD')) return restore('merge still in progress');
    return '';
  } catch (e) {
    const out = `${errStderr(e)}${String((e as { stdout?: unknown } | null)?.stdout ?? '')}`.trim().split('\n');
    return restore(`${rebuild.command} failed: ${(out.filter(Boolean).pop() ?? errMessage(e)).slice(0, 200)}`);
  }
}

// The one place the base is merged into a task branch (the PR pass and the merge stage both use it). A conflict goes to a
// resolver ('conflict'); a clean merge is pushed when the task has a PR, then `merge.rereview` decides whether the approval
// carries over or the new tip needs a new review. Returns what happened: 'carried' | 'rereview' | 'conflict'; `pushed`
// is false when the push failed (the tip is then pushed by the PR pass, which sees the PR head behind the branch).
type SyncResult = {
  result: 'carried' | 'rereview' | 'conflict';
  pushed: boolean;
};
export function syncBranch(t: Task, cfg: Config, target: string, why: string, say: Say, budget: Budget): SyncResult {
  const { branch, pr } = t.fm as Record<string, string | undefined>;
  const repo = repoOf(t) as string;
  const worktree = worktreeOf(t, cfg);
  const mb = git(repo, 'merge-base', target, branch as string);
  // generated files (`scheduler.ignore`, `linguist-generated`) never count, as in the scheduler's overlap
  const onBranch = new Set(dropGenerated(t, cfg, names(git(repo, 'diff', '--name-only', mb, branch as string))));
  const baseChanged = dropGenerated(t, cfg, names(git(repo, 'diff', '--name-only', mb, target)));
  const overlap = baseChanged.filter((f) => onBranch.has(f));
  // `merge.rereview_paths`: a base-side change to one of these forces a new review even without an overlap
  const sensitiveRes = (cfg.merge.rereview_paths ?? []).map(globRe);
  const sensitive = baseChanged.filter((f) => sensitiveRes.some((re) => re.test(f)));
  let autoNote = '';
  try {
    git(worktree, 'merge', '--no-edit', target);
  } catch {
    const files = names(git(worktree, 'diff', '--name-only', '--diff-filter=U'));
    if (!files.length) {
      try {
        git(worktree, 'merge', '--abort');
      } catch {
        /* nothing */
      }
      throw new Error(`merging ${target} failed without conflicts`);
    }
    const failed = autoResolveGenerated(t, cfg, target, files);
    if (failed) {
      if (failed !== 'not only generated files')
        appendLog(
          t.file,
          `merge conflict only in generated files (${logNames(files)}) could not be resolved automatically: ${failed}; handing it to a resolver`,
        );
      resolveConflict(t, cfg, files, say, budget);
      return { result: 'conflict', pushed: false };
    }
    // counted in the conflict statistics, but not in conflict_round (the resolver limit)
    event('conflict', t.name, { round: num(t.fm.conflict_round), files, auto: true });
    autoNote = `the conflict in ${logNames(files)} (generated files only) was resolved by taking the base version and rebuilding; `;
  }
  const tip = git(repo, 'rev-parse', branch as string);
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
    pushed = !pushTip(t, worktree, branch as string);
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
    const err = setApprovedLabel(repo, pr, cfg.merge.pr_label, false);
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

// Bring the base into an approved task's branch because GitHub says the PR conflicts or is behind (strict checks): a clean
// merge is pushed here, a conflicting one goes to a resolver (collectResolvers pushes it).
function syncPr(t: Task, cfg: Config, why: string, say: Say, budget: Budget): void {
  const { branch, pr } = t.fm as Record<string, string | undefined>;
  const repo = repoOf(t) as string;
  const worktree = worktreeOf(t, cfg);
  if (
    !worktree ||
    !fs.existsSync(worktree) ||
    gitOk(worktree, 'rev-parse', '-q', '--verify', 'MERGE_HEAD') ||
    git(worktree, 'status', '--porcelain', '--untracked-files=no')
  ) {
    say(`${t.name}: PR ${pr} is ${why}, but its worktree is missing, has a merge in progress or uncommitted changes`);
    return;
  }
  try {
    const base = baseBranch(repo, cfg);
    try {
      git(worktree, 'fetch', 'origin', base);
    } catch {
      /* no remote: use the local base */
    }
    const target = gitOk(worktree, 'rev-parse', '--verify', `refs/remotes/origin/${base}`) ? `origin/${base}` : base;
    appendLog(t.file, `PR ${pr} is ${why} (GitHub says so); merging ${target} into the branch`);
    syncBranch(t, cfg, target, `PR ${pr} ${why}`, say, budget);
  } catch (e) {
    say(`${t.name}: PR pass failed: ${String(errMessage(e)).split('\n')[0]}`);
    appendLogOnce(t.file, `PR pass failed: ${String(errMessage(e)).split('\n')[0]}`);
  }
}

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
function logVerdict(t: Task, ci: Ci, read: () => RedEvidence): void {
  let ev: RedEvidence;
  try {
    ev = read();
  } catch {
    ev = unreadable(ci.failed);
  }
  recordVerdict(t, ci, ev);
}
async function logVerdictAsync(t: Task, ci: Ci, read: () => Promise<RedEvidence>): Promise<void> {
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

/** True when the task must be skipped this pass: refused (blocked) or not scannable. */
function gateFixPr(t: Task, cfg: Config, repo: string, branch: string, base: string, tip: string, say: Say): boolean {
  if (!wantsFixGate(t, tip)) return false;
  try {
    const files = names(git(repo, 'diff', '--name-only', `${base}...${branch}`));
    const patch = git(repo, 'diff', `${base}...${branch}`);
    return applyFixGate(t, evaluateFixPr(files, patch, protectedHits(t, cfg, repo, branch, base)), tip, say);
  } catch (e) {
    // cannot tell: do not merge this pass; ci_heal_scan_sha stays unset so the next pass scans again
    say(`${t.name}: could not scan the fix pull request, holding it: ${String(errMessage(e)).split('\n')[0]}`);
    return true;
  }
}

async function gateFixPrAsync(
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
    const files = names(await gitAsync(repo, 'diff', '--name-only', `${base}...${branch}`));
    const patch = await gitAsync(repo, 'diff', `${base}...${branch}`);
    const hits = await protectedHitsAsync(t, cfg, repo, branch, base);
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
function sendBackRed(t: Task, cfg: Config, ci: Ci, tip: string, say: Say): void {
  const repo = repoOf(t) as string;
  const pr = String(t.fm.pr);
  if (t.fm.ci_rerun_sha !== tip) fixPrRed(t, cfg, ci);
  if (t.fm.ci_rerun_sha !== tip) {
    const n = rerunFailed(repo, ci.failed);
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
      ev = readEvidence(repo, pr, baseBranch(repo, cfg), ci.failed);
    } catch {
      /* unreadable: counts as real */
    }
    const c = classifyOrReal(ci, ev);
    if (healsFree(cfg, t, c) && rerunFailed(repo, ci.failed)) {
      recordHeal(t, cfg, ci, c, pr, say);
      return;
    }
    if (healWithFixTask(cfg, t, c, ev, ci.failed, pr, say)) {
      const lerr = setApprovedLabel(repo, pr, cfg.merge.pr_label, false);
      if (lerr) appendLogOnce(t.file, `could not remove the ${cfg.merge.pr_label} label from PR ${pr}: ${lerr}`);
      return;
    }
  }
  const round = num(t.fm.ci_round);
  const err = setApprovedLabel(repo, pr, cfg.merge.pr_label, false);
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
    logVerdict(t, ci, () => readEvidence(repo, pr, baseBranch(repo, cfg), ci.failed));
    return;
  }
  appendReview(t.file, ciEntry(repo, pr, ci, nextReviewRound(t)));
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

// True when the commit at the PR head carries this task's `Factory-Task` trailer, i.e. the factory wrote it. The object is
// fetched first (a diverged head may not be local yet); a failed fetch or read counts as "not the factory's".
function factoryWrote(repo: string, branch: string, head: string, task: string): boolean {
  try {
    if (!gitOk(repo, 'cat-file', '-e', `${head}^{commit}`)) git(repo, 'fetch', '-q', 'origin', branch);
    return git(repo, 'log', '-1', '--format=%(trailers:key=Factory-Task,valueonly,separator=%x2c)', head)
      .split(',')
      .some((v) => v.trim() === task);
  } catch {
    return false;
  }
}

// A local tip GitHub does not have, approved or not (a review needs CI on the tip first, and CI cannot run on a commit
// that was never pushed). One policy for a diverged PR head, the same as `pushBranch`: a `task/*` branch whose remote head
// the factory wrote (its Factory-Task trailer) is pushed with the lease pinned to that head (`pushBranch`; no bare force);
// any other head is not pushed and waits for a person (`task push <task> --lease`, listed under NEEDS YOU). A failed push
// is logged once and retried next pass. Returns the refreshed view.
function pushUnseenTip(t: Task, repo: string, branch: string, tip: string, v: PrView): PrView {
  const head = v.headRefOid;
  if (!head || head === tip) return v;
  if (!gitOk(repo, 'merge-base', '--is-ancestor', head, tip)) {
    if (!branch.startsWith('task/') || !factoryWrote(repo, branch, head, t.name)) {
      appendLogOnce(
        t.file,
        `PR ${t.fm.pr} head ${head.slice(0, 7)} is not an ancestor of ${branch} (${tip.slice(0, 7)}) and was not written by the factory; not pushed, needs a person: run \`task push ${t.name} --lease\``,
      );
      return v;
    }
  }
  if (pushTip(t, repo, branch)) return v;
  appendLog(t.file, `pushed ${branch}: GitHub had ${head.slice(0, 7)}, the tip is ${tip.slice(0, 7)}`);
  try {
    return readView(repo, String(t.fm.pr), true);
  } catch {
    return v;
  }
}

// The PR signals pass, for every merge mode: one `gh pr view` per task in `review` with a PR and no agent running.
// In order: conflicts or behind the base (approved tip: merge the base), CI red (back to the builder), CI pending (wait),
// human feedback (back to the builder). What is left is green and up to date, and may be reviewed and merged.
// `ci_state` in the task is what startReviews reads. Returns the names of the tasks that must not merge this cycle.
export function prSignals(cfg: Config, say: Say, act: Act, budget: Budget, queues?: Queues): Set<string> {
  const handled = new Set<string>();
  for (const t of listTasks()) {
    setCmdTask(t.name);
    const { branch, pr } = t.fm as Record<string, string | undefined>;
    const repo = repoOf(t);
    if (t.fm.status !== 'review' || !runnable(t) || !repo || !branch || !pr) continue;
    if (!fs.existsSync(repo) || !gitOk(repo, 'rev-parse', '--verify', `refs/heads/${branch}`)) continue;
    if (live('reviewers', t.name) || readRecord('builders', t.name) || live('resolvers', t.name)) continue;
    let v: PrView;
    const tip = git(repo, 'rev-parse', branch);
    try {
      v = readView(repo, pr);
    } catch (e) {
      say(
        `${t.name}: could not ask GitHub about PR ${pr}: ${
          String(errStderr(e) || errMessage(e))
            .trim()
            .split('\n')[0]
        }`,
      );
      handled.add(t.name);
      continue;
    }
    if (!act.dry && !cfg.dispatcher.paused) v = pushUnseenTip(t, repo, branch, tip, v);
    const approved = t.fm.review_verdict === 'approved' && t.fm.reviewed_sha === tip;
    guardPr(t, cfg, repo, tip, v, act);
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
      else syncPr(t, cfg, why, say, budget);
      continue;
    }

    // 2. CI at the branch's current tip (a result for another commit is ignored: wait for the right one)
    let ci: Ci = v.headRefOid === tip ? classifyChecks(v.statusCheckRollup) : { state: 'pending', failed: [] };
    if (ci.state === 'green' && !v.statusCheckRollup?.length && t.fm.ci_seen !== tip) {
      // nothing reported yet right after a push: give the checks one cycle to appear
      if (!act.dry) setFields(t.file, { ci_seen: tip });
      ci = { state: 'pending', failed: [] };
    }
    if (ci.state === 'red') {
      handled.add(t.name);
      if (act.dry) say(`${t.name}: CI is red on PR ${pr} -> would send back`);
      else {
        mark('red');
        act(() => sendBackRed(t, cfg, ci, tip, say));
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
    if ((v.reviews?.length || v.comments?.length) && feedbackFor(cfg, t, say, act)) handled.add(t.name);
  }
  guardIdle(cfg, say, act);
  closeThreads(say, act);
  return handled;
}

// Do-not-merge guard: a PR whose tip is not approved, or whose task is blocked, is a draft with the hold label;
// an approved tip makes it ready again. Acts only when the PR differs; a failed `gh` call is logged, never blocks.
function guardPr(t: Task, cfg: Config, repo: string, tip: string, v: PrView, act: Act): void {
  if (v.state && v.state !== 'OPEN') return;
  const approved = t.fm.status !== 'blocked' && t.fm.review_verdict === 'approved' && t.fm.reviewed_sha === tip;
  const draftOk = v.isDraft === !approved;
  const label = cfg.merge.pr_label_hold;
  const labelOk = !label || !!v.labels?.some((l) => l.name === label) === !approved;
  if (draftOk && labelOk) return;
  if (act.dry) return;
  // One line per pass (all errors together), so the repeat check against the latest Log line works.
  const errs = setHoldState(repo, String(t.fm.pr), label, !approved, v);
  if (errs.length) appendLogOnce(t.file, `PR ${t.fm.pr} do-not-merge guard: ${errs.join('; ')}`);
}

// The guard for tasks the signals loop does not read: `todo` (rework) and `blocked` tasks with a PR.
function guardIdle(cfg: Config, say: Say, act: Act): void {
  for (const t of listTasks()) {
    setCmdTask(t.name);
    const { branch, pr } = t.fm as Record<string, string | undefined>;
    const repo = repoOf(t);
    if ((t.fm.status !== 'todo' && t.fm.status !== 'blocked') || !repo || !branch || !pr) continue;
    if (!fs.existsSync(repo) || !gitOk(repo, 'rev-parse', '--verify', `refs/heads/${branch}`)) continue;
    try {
      guardPr(t, cfg, repo, git(repo, 'rev-parse', branch), readView(repo, pr), act);
    } catch (e) {
      say(`${t.name}: could not read PR ${pr} for the do-not-merge guard: ${String(errMessage(e)).split('\n')[0]}`);
    }
  }
}

// The files of the PR that sit on a protected path: `merge.protected_paths` plus the project's and the task's own
// `protected_paths:`. What the branch changed against the base (generated files ignored) is matched against the globs.
const asGlobs = (v: unknown): string[] =>
  (Array.isArray(v) ? v : v ? [v] : []).map((s) => String(s).trim().replace(/^\.\//, '')).filter(Boolean);
export function protectedHits(t: Task, cfg: Config, repo: string, branch: string, base: string): string[] {
  const globs = [
    ...(cfg.merge.protected_paths ?? []),
    ...asGlobs(t.project?.fm.protected_paths),
    ...asGlobs(t.fm.protected_paths),
  ];
  if (!globs.length) return [];
  const res = globs.map(globRe);
  const changed = names(git(repo, 'diff', '--name-only', `${base}...${branch}`));
  return dropGenerated(t, cfg, changed).filter((f) => res.some((r) => r.test(f)));
}

// A PR that touches a protected path is not merged by the dispatcher: it stays approved in `review`, carries the
// `merge.pr_label_human` label and is listed under NEEDS YOU (`human_merge` in the task holds the files). Returns true if held.
function holdForHuman(t: Task, cfg: Config, repo: string, branch: string, base: string, say: Say, act: Act): boolean {
  let hits: string[];
  try {
    hits = protectedHits(t, cfg, repo, branch, base);
  } catch (e) {
    say(`${t.name}: could not check the protected paths: ${String(errMessage(e)).split('\n')[0]}`);
    return true; // cannot tell: do not merge
  }
  const was = String(t.fm.human_merge ?? '');
  const label = cfg.merge.pr_label_human;
  if (!hits.length) {
    if (was && !act.dry) {
      setFields(t.file, { human_merge: '', updated: ts() });
      if (t.fm.pr) setApprovedLabel(repo, t.fm.pr as string, label, false);
    }
    return false;
  }
  const list = logNames(hits);
  say(`${t.name}: approved, but touches protected path(s) ${list}: a person merges it`);
  if (act.dry || was === list) return true;
  const err = t.fm.pr ? setApprovedLabel(repo, t.fm.pr as string, label, true) : '';
  setFields(t.file, { human_merge: list, updated: ts() });
  appendLog(
    t.file,
    `touches protected path(s) ${list}; not merged by the dispatcher, a person must merge it${label && t.fm.pr ? ` (PR labeled ${label}${err ? `, but: ${err}` : ''})` : ''}`,
  );
  return true;
}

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

export function mergeApproved(cfg: Config, say: Say, act: Act, budget: Budget): void {
  const queues = computeQueues(cfg, !act.dry);
  announceQueues(queues, say, act);
  if (!act.dry) pruneReleases();
  const handled = prSignals(cfg, say, act, budget, queues);
  if (cfg.dispatcher.paused) return;
  for (const t of listTasks()) {
    setCmdTask(t.name);
    if (handled.has(t.name)) continue; // the PR pass dealt with it (or CI is not green) this cycle
    if (queues.isWaiting(t)) continue; // queued behind the head of its repo: nothing happens until its turn
    const { branch } = t.fm as Record<string, string | undefined>;
    const repo = repoOf(t);
    const worktree = worktreeOf(t, cfg);
    if (t.fm.status !== 'review' || !runnable(t) || !repo || !branch) continue;
    // merge mode: the task's `merge:`, else its project's, else `merge.mode` in config.yml
    if (
      t.fm.ci_signature &&
      t.fm.review_verdict === 'approved' &&
      fs.existsSync(repo) &&
      gitOk(repo, 'rev-parse', '--verify', `refs/heads/${branch}`)
    ) {
      if (gateFixPr(t, cfg, repo, branch, baseBranch(repo, cfg), git(repo, 'rev-parse', branch), say)) continue;
    }
    const released = isReleased(t.name);
    if (mergeModeOf(t, cfg) !== 'auto' && !released) continue;
    if (t.fm.review_verdict !== 'approved') continue;
    if (!fs.existsSync(repo) || !gitOk(repo, 'rev-parse', '--verify', `refs/heads/${branch}`)) continue;
    const tip = git(repo, 'rev-parse', branch);
    if (t.fm.reviewed_sha !== tip) continue; // not reviewed at this tip
    if (live('reviewers', t.name) || live('builders', t.name) || live('resolvers', t.name)) continue;

    const base = baseBranch(repo, cfg);
    if (!released && holdForHuman(t, cfg, repo, branch, base, say, act)) continue;
    // A PR is merged on GitHub, so the main checkout may be on any branch and dirty (the dispatcher's own task files make it
    // so). Only the local fast-forward of a task without a PR needs the base branch checked out and clean.
    if (!t.fm.pr) {
      const current = git(repo, 'rev-parse', '--abbrev-ref', 'HEAD');
      if (current !== base) {
        say(`${t.name}: approved, waiting to merge: ${String(t.fm.repo)} is on ${current}, not ${base}`);
        continue;
      }
      const dirty = git(repo, 'status', '--porcelain');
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

    const needsSync = !gitOk(repo, 'merge-base', '--is-ancestor', base, branch);
    if (needsSync && git(worktree, 'status', '--porcelain')) {
      say(`${t.name}: approved, but its worktree has uncommitted changes`);
      continue;
    }
    say(`${t.name}: approved -> ${needsSync ? 'syncing with ' + base + ' and ' : ''}merging into ${base}`);
    if (act.dry) continue;

    try {
      if (needsSync) {
        const r = syncBranch(t, cfg, base, `synced with ${base}`, say, budget);
        if (r.result === 'conflict' || r.result === 'rereview') continue;
        // A PR was just pushed: GitHub's required checks have not run on the new tip, so wait for the PR pass to see them
        // green (and the tip up to date) instead of asking GitHub to merge at once.
        if (t.fm.pr) continue;
      }
      const before = git(repo, 'rev-parse', base);
      try {
        if (t.fm.pr) {
          landPr(t, cfg, repo, branch, base);
          if (released && !act.dry) clearRelease(t.name);
          say(`${t.name}: PR merged -> done`);
          continue;
        }
        git(repo, 'merge', '--ff-only', branch);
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
        `merged ${branch} into ${base} (${base} was ${before.slice(0, 7)}, now ${git(repo, 'rev-parse', base).slice(0, 7)})`,
      );
      say(`${t.name}: merged into ${base} -> done`);
      finish(t, cfg, `${branch} merged into ${base} by the dispatcher`, 'merged_by_dispatcher');
    } catch (e) {
      say(`${t.name}: merge step failed: ${String(errMessage(e)).split('\n')[0]}`);
      appendLogOnce(t.file, `merge step failed: ${String(errMessage(e)).split('\n')[0]}`);
    }
  }
}

// ---- Non-blocking twins of the landing, syncing and conflict path ----------------------------------------------
// The same commands in the same order as the blocking functions above, but the event loop keeps serving timers (and the
// heartbeat) while a command runs. Task-file writes stay synchronous. A unit of work (a merge with its commit, a sync with
// its push) is never left half-written: whatever stops a step (a failed or timed-out command) goes through the same
// abort/restore the blocking code uses. The callers are converted in the next task; until then they use the blocking ones.

/** Non-blocking twin of `landPr`. */
export async function landPrAsync(t: Task, cfg: Config, repo: string, branch: string, base: string): Promise<void> {
  const gh = async (...a: string[]) => (await runAsync('gh', a, { cwd: repo, long: a[1] === 'merge' })).trim();
  const label = cfg.merge.pr_label;
  await pushBranchAsync(repo, branch);
  const labelErr = await setApprovedLabelAsync(repo, t.fm.pr as string | number, label, true);
  if (labelErr) throw new Error(`could not label PR ${t.fm.pr} ${label}: ${labelErr}`);
  await gh('pr', 'merge', String(t.fm.pr), `--${cfg.merge.pr_method}`);
  const err = await syncBaseFromRemoteAsync(repo, cfg);
  const before = `PR ${t.fm.pr} (${label || 'no label'}) merged into ${base} on GitHub`;
  appendLog(t.file, err ? `${before}; the local ${base} could not be updated: ${err}` : before);
  finish(t, cfg, `PR merged by the dispatcher`, 'merged_by_dispatcher');
}

/** Non-blocking twin of `resolveConflict`. */
export async function resolveConflictAsync(
  t: Task,
  cfg: Config,
  files: string[],
  say: Say,
  budget: Budget,
): Promise<void> {
  const worktree = worktreeOf(t, cfg);
  const n = num(t.fm.conflict_round);
  const list = logNames(files) || '(see git)';
  if (n >= cfg.merge.max_conflict_rounds) {
    await gitAsync(worktree, 'merge', '--abort');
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
    await gitAsync(worktree, 'merge', '--abort');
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
    await startResolverAsync(t, cfg, files);
  } catch (e) {
    await gitAsync(worktree, 'merge', '--abort');
    throw e;
  }
}

/** Non-blocking twin of `resolveNow`. */
export async function resolveNowAsync(ref: string | undefined, cfg: Config): Promise<string> {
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
  if (await gitOkAsync(worktree, 'rev-parse', '-q', '--verify', 'MERGE_HEAD'))
    throw new Error(`${t.name} has a merge in progress in <worktree>; finish or abort it first`);
  if (await gitAsync(worktree, 'status', '--porcelain', '--untracked-files=no'))
    throw new Error(`<worktree> has uncommitted changes; commit or discard them first`);
  const base = await baseBranchAsync(repo, cfg);
  try {
    await gitAsync(worktree, 'fetch', 'origin', base);
  } catch {
    /* no remote: use the local base */
  }
  const target = (await gitOkAsync(worktree, 'rev-parse', '--verify', `refs/remotes/origin/${base}`))
    ? `origin/${base}`
    : base;
  const before = await gitAsync(worktree, 'rev-parse', 'HEAD');
  try {
    await gitAsync(worktree, 'merge', '--no-edit', target);
  } catch {
    const files = names(await gitAsync(worktree, 'diff', '--name-only', '--diff-filter=U'));
    if (!files.length) {
      await abortMergeAsync(worktree);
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
      await startResolverAsync(t, cfg, files);
    } catch (e) {
      await abortMergeAsync(worktree);
      throw e;
    }
    return `${t.name}: conflicts in ${logNames(files)}; resolver started (output: .dispatcher/logs/${t.name}.resolve.out.json). The running dispatcher collects it, pushes the branch and queues a new review.`;
  }
  const after = await gitAsync(worktree, 'rev-parse', 'HEAD');
  if (after === before) return `${t.name}: already up to date with ${target}; nothing to resolve`;
  appendLog(
    t.file,
    `resolve requested by hand: merged ${target} cleanly into the branch (${after.slice(0, 7)}); the new tip gets a new review`,
  );
  let pushed = 'not pushed (no PR)';
  if (pr) {
    await pushBranchAsync(worktree, branch);
    await setApprovedLabelAsync(repo, pr, cfg.merge.pr_label, false);
    pushed = `pushed to PR ${pr}`;
    appendLog(t.file, `pushed ${branch}; the ${cfg.merge.pr_label} label is off until the new tip is approved`);
  }
  return `${t.name}: merged ${target} cleanly (${after.slice(0, 7)}), ${pushed}; the new tip gets a new review`;
}

/** Non-blocking twin of `pushTip`. */
export async function pushTipAsync(t: Task, worktree: string, branch: string): Promise<string> {
  try {
    await pushBranchAsync(worktree, branch);
    return '';
  } catch (e) {
    const err = (errStderr(e) || errMessage(e)).trim().split('\n')[0];
    appendLogOnce(t.file, `could not push ${branch} to PR ${t.fm.pr}: ${err}; will retry`);
    return err || 'push failed';
  }
}

/** Non-blocking twin of `autoResolveGenerated` (the rebuild runs through the async runner). */
export async function autoResolveGeneratedAsync(
  t: Task,
  cfg: Config,
  target: string,
  files: string[],
): Promise<string> {
  const worktree = worktreeOf(t, cfg);
  if (!files.length || dropGenerated(t, cfg, files).length) return 'not only generated files';
  const restore = async (why: string): Promise<string> => {
    await abortMergeAsync(worktree);
    try {
      await gitAsync(worktree, 'merge', '--no-edit', target);
    } catch {
      /* conflicts again, as before */
    }
    return why;
  };
  try {
    await gitAsync(worktree, 'checkout', '--theirs', '--', ...files);
    await gitAsync(worktree, 'add', '--', ...files);
    await runAsync('sh', ['-c', rebuild.command], { cwd: worktree, timeoutMs: rebuild.timeoutMs, kind: 'rebuild' });
    await gitAsync(worktree, 'add', '-u');
    await gitAsync(worktree, 'commit', '--no-edit');
    if (await gitOkAsync(worktree, 'rev-parse', '-q', '--verify', 'MERGE_HEAD'))
      return await restore('merge still in progress');
    return '';
  } catch (e) {
    const out = `${errStderr(e)}${String((e as { stdout?: unknown } | null)?.stdout ?? '')}`.trim().split('\n');
    return await restore(`${rebuild.command} failed: ${(out.filter(Boolean).pop() ?? errMessage(e)).slice(0, 200)}`);
  }
}

/** Non-blocking twin of `syncBranch`. */
export async function syncBranchAsync(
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
  const mb = await gitAsync(repo, 'merge-base', target, branch as string);
  const onBranch = new Set(
    dropGenerated(t, cfg, names(await gitAsync(repo, 'diff', '--name-only', mb, branch as string))),
  );
  const baseChanged = dropGenerated(t, cfg, names(await gitAsync(repo, 'diff', '--name-only', mb, target)));
  const overlap = baseChanged.filter((f) => onBranch.has(f));
  const sensitiveRes = (cfg.merge.rereview_paths ?? []).map(globRe);
  const sensitive = baseChanged.filter((f) => sensitiveRes.some((re) => re.test(f)));
  let autoNote = '';
  try {
    await gitAsync(worktree, 'merge', '--no-edit', target);
  } catch {
    const files = names(await gitAsync(worktree, 'diff', '--name-only', '--diff-filter=U'));
    if (!files.length) {
      await abortMergeAsync(worktree);
      throw new Error(`merging ${target} failed without conflicts`);
    }
    const failed = await autoResolveGeneratedAsync(t, cfg, target, files);
    if (failed) {
      if (failed !== 'not only generated files')
        appendLog(
          t.file,
          `merge conflict only in generated files (${logNames(files)}) could not be resolved automatically: ${failed}; handing it to a resolver`,
        );
      await resolveConflictAsync(t, cfg, files, say, budget);
      return { result: 'conflict', pushed: false };
    }
    event('conflict', t.name, { round: num(t.fm.conflict_round), files, auto: true });
    autoNote = `the conflict in ${logNames(files)} (generated files only) was resolved by taking the base version and rebuilding; `;
  }
  const tip = await gitAsync(repo, 'rev-parse', branch as string);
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
    pushed = !(await pushTipAsync(t, worktree, branch as string));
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
    const err = await setApprovedLabelAsync(repo, pr, cfg.merge.pr_label, false);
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

/** Non-blocking twin of `syncPr`. */
export async function syncPrAsync(t: Task, cfg: Config, why: string, say: Say, budget: Budget): Promise<void> {
  const { pr } = t.fm as Record<string, string | undefined>;
  const repo = repoOf(t) as string;
  const worktree = worktreeOf(t, cfg);
  if (
    !worktree ||
    !fs.existsSync(worktree) ||
    (await gitOkAsync(worktree, 'rev-parse', '-q', '--verify', 'MERGE_HEAD')) ||
    (await gitAsync(worktree, 'status', '--porcelain', '--untracked-files=no'))
  ) {
    say(`${t.name}: PR ${pr} is ${why}, but its worktree is missing, has a merge in progress or uncommitted changes`);
    return;
  }
  try {
    const base = await baseBranchAsync(repo, cfg);
    try {
      await gitAsync(worktree, 'fetch', 'origin', base);
    } catch {
      /* no remote: use the local base */
    }
    const target = (await gitOkAsync(worktree, 'rev-parse', '--verify', `refs/remotes/origin/${base}`))
      ? `origin/${base}`
      : base;
    appendLog(t.file, `PR ${pr} is ${why} (GitHub says so); merging ${target} into the branch`);
    await syncBranchAsync(t, cfg, target, `PR ${pr} ${why}`, say, budget);
  } catch (e) {
    say(`${t.name}: PR pass failed: ${String(errMessage(e)).split('\n')[0]}`);
    appendLogOnce(t.file, `PR pass failed: ${String(errMessage(e)).split('\n')[0]}`);
  }
}

// ---- Non-blocking twins of the guards, signals and the merge entry point ---------------------------------------
// Same decisions, same order of commands as the blocking functions above; every external command is awaited. Task-file
// writes stay synchronous. `feedbackFor` and `closeThreads` (feedback.ts) are still the blocking ones and are called as
// before; `recordPrState` is a plain file write and has no twin.

/** Non-blocking twin of `sendBackRed`. */
async function sendBackRedAsync(t: Task, cfg: Config, ci: Ci, tip: string, say: Say): Promise<void> {
  const repo = repoOf(t) as string;
  const pr = String(t.fm.pr);
  if (t.fm.ci_rerun_sha !== tip) fixPrRed(t, cfg, ci);
  if (t.fm.ci_rerun_sha !== tip) {
    const n = await rerunFailedAsync(repo, ci.failed);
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
      ev = await readEvidenceAsync(repo, pr, await baseBranchAsync(repo, cfg), ci.failed);
    } catch {
      /* unreadable: counts as real */
    }
    const c = classifyOrReal(ci, ev);
    if (healsFree(cfg, t, c) && (await rerunFailedAsync(repo, ci.failed))) {
      recordHeal(t, cfg, ci, c, pr, say);
      return;
    }
    if (healWithFixTask(cfg, t, c, ev, ci.failed, pr, say)) {
      const lerr = await setApprovedLabelAsync(repo, pr, cfg.merge.pr_label, false);
      if (lerr) appendLogOnce(t.file, `could not remove the ${cfg.merge.pr_label} label from PR ${pr}: ${lerr}`);
      return;
    }
  }
  const round = num(t.fm.ci_round);
  const err = await setApprovedLabelAsync(repo, pr, cfg.merge.pr_label, false);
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
    await logVerdictAsync(t, ci, async () => readEvidenceAsync(repo, pr, await baseBranchAsync(repo, cfg), ci.failed));
    return;
  }
  appendReview(t.file, await ciEntryAsync(repo, pr, ci, nextReviewRound(t)));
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

/** Non-blocking twin of `factoryWrote`. */
async function factoryWroteAsync(repo: string, branch: string, head: string, task: string): Promise<boolean> {
  try {
    if (!(await gitOkAsync(repo, 'cat-file', '-e', `${head}^{commit}`)))
      await gitAsync(repo, 'fetch', '-q', 'origin', branch);
    return (await gitAsync(repo, 'log', '-1', '--format=%(trailers:key=Factory-Task,valueonly,separator=%x2c)', head))
      .split(',')
      .some((v) => v.trim() === task);
  } catch {
    return false;
  }
}

/** Non-blocking twin of `pushUnseenTip`. */
async function pushUnseenTipAsync(t: Task, repo: string, branch: string, tip: string, v: PrView): Promise<PrView> {
  const head = v.headRefOid;
  if (!head || head === tip) return v;
  if (!(await gitOkAsync(repo, 'merge-base', '--is-ancestor', head, tip))) {
    if (!branch.startsWith('task/') || !(await factoryWroteAsync(repo, branch, head, t.name))) {
      appendLogOnce(
        t.file,
        `PR ${t.fm.pr} head ${head.slice(0, 7)} is not an ancestor of ${branch} (${tip.slice(0, 7)}) and was not written by the factory; not pushed, needs a person: run \`task push ${t.name} --lease\``,
      );
      return v;
    }
  }
  if (await pushTipAsync(t, repo, branch)) return v;
  appendLog(t.file, `pushed ${branch}: GitHub had ${head.slice(0, 7)}, the tip is ${tip.slice(0, 7)}`);
  try {
    return await readViewAsync(repo, String(t.fm.pr), true);
  } catch {
    return v;
  }
}

/** Non-blocking twin of `guardPr`. */
async function guardPrAsync(t: Task, cfg: Config, repo: string, tip: string, v: PrView, act: Act): Promise<void> {
  if (v.state && v.state !== 'OPEN') return;
  const approved = t.fm.status !== 'blocked' && t.fm.review_verdict === 'approved' && t.fm.reviewed_sha === tip;
  const draftOk = v.isDraft === !approved;
  const label = cfg.merge.pr_label_hold;
  const labelOk = !label || !!v.labels?.some((l) => l.name === label) === !approved;
  if (draftOk && labelOk) return;
  if (act.dry) return;
  const errs = await setHoldStateAsync(repo, String(t.fm.pr), label, !approved, v);
  if (errs.length) appendLogOnce(t.file, `PR ${t.fm.pr} do-not-merge guard: ${errs.join('; ')}`);
}

/** Non-blocking twin of `guardIdle`. */
async function guardIdleAsync(cfg: Config, say: Say, act: Act): Promise<void> {
  for (const t of listTasks()) {
    setCmdTask(t.name);
    const { branch, pr } = t.fm as Record<string, string | undefined>;
    const repo = repoOf(t);
    if ((t.fm.status !== 'todo' && t.fm.status !== 'blocked') || !repo || !branch || !pr) continue;
    if (!fs.existsSync(repo) || !(await gitOkAsync(repo, 'rev-parse', '--verify', `refs/heads/${branch}`))) continue;
    try {
      await guardPrAsync(t, cfg, repo, await gitAsync(repo, 'rev-parse', branch), await readViewAsync(repo, pr), act);
    } catch (e) {
      say(`${t.name}: could not read PR ${pr} for the do-not-merge guard: ${String(errMessage(e)).split('\n')[0]}`);
    }
  }
}

/** Non-blocking twin of `prSignals`. */
export async function prSignalsAsync(
  cfg: Config,
  say: Say,
  act: Act,
  budget: Budget,
  queues?: Queues,
): Promise<Set<string>> {
  const handled = new Set<string>();
  for (const t of listTasks()) {
    setCmdTask(t.name);
    const { branch, pr } = t.fm as Record<string, string | undefined>;
    const repo = repoOf(t);
    if (t.fm.status !== 'review' || !runnable(t) || !repo || !branch || !pr) continue;
    if (!fs.existsSync(repo) || !(await gitOkAsync(repo, 'rev-parse', '--verify', `refs/heads/${branch}`))) continue;
    if (live('reviewers', t.name) || readRecord('builders', t.name) || live('resolvers', t.name)) continue;
    let v: PrView;
    const tip = await gitAsync(repo, 'rev-parse', branch);
    try {
      v = await readViewAsync(repo, pr);
    } catch (e) {
      say(
        `${t.name}: could not ask GitHub about PR ${pr}: ${
          String(errStderr(e) || errMessage(e))
            .trim()
            .split('\n')[0]
        }`,
      );
      handled.add(t.name);
      continue;
    }
    if (!act.dry && !cfg.dispatcher.paused) v = await pushUnseenTipAsync(t, repo, branch, tip, v);
    const approved = t.fm.review_verdict === 'approved' && t.fm.reviewed_sha === tip;
    await guardPrAsync(t, cfg, repo, tip, v, act);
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
      else await syncPrAsync(t, cfg, why, say, budget);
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
        await sendBackRedAsync(t, cfg, ci, tip, say);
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
    if ((v.reviews?.length || v.comments?.length) && feedbackFor(cfg, t, say, act)) handled.add(t.name);
  }
  await guardIdleAsync(cfg, say, act);
  closeThreads(say, act);
  return handled;
}

/** Non-blocking twin of `protectedHits`. */
export async function protectedHitsAsync(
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
  const changed = names(await gitAsync(repo, 'diff', '--name-only', `${base}...${branch}`));
  return dropGenerated(t, cfg, changed).filter((f) => res.some((r) => r.test(f)));
}

/** Non-blocking twin of `holdForHuman`. */
async function holdForHumanAsync(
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
    hits = await protectedHitsAsync(t, cfg, repo, branch, base);
  } catch (e) {
    say(`${t.name}: could not check the protected paths: ${String(errMessage(e)).split('\n')[0]}`);
    return true; // cannot tell: do not merge
  }
  const was = String(t.fm.human_merge ?? '');
  const label = cfg.merge.pr_label_human;
  if (!hits.length) {
    if (was && !act.dry) {
      setFields(t.file, { human_merge: '', updated: ts() });
      if (t.fm.pr) await setApprovedLabelAsync(repo, t.fm.pr as string, label, false);
    }
    return false;
  }
  const list = logNames(hits);
  say(`${t.name}: approved, but touches protected path(s) ${list}: a person merges it`);
  if (act.dry || was === list) return true;
  const err = t.fm.pr ? await setApprovedLabelAsync(repo, t.fm.pr as string, label, true) : '';
  setFields(t.file, { human_merge: list, updated: ts() });
  appendLog(
    t.file,
    `touches protected path(s) ${list}; not merged by the dispatcher, a person must merge it${label && t.fm.pr ? ` (PR labeled ${label}${err ? `, but: ${err}` : ''})` : ''}`,
  );
  return true;
}

/** Non-blocking twin of `mergeApproved`. */
export async function mergeApprovedAsync(cfg: Config, say: Say, act: Act, budget: Budget): Promise<void> {
  const queues = computeQueues(cfg, !act.dry);
  announceQueues(queues, say, act);
  if (!act.dry) pruneReleases();
  const handled = await prSignalsAsync(cfg, say, act, budget, queues);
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
      (await gitOkAsync(repo, 'rev-parse', '--verify', `refs/heads/${branch}`))
    ) {
      const b = await baseBranchAsync(repo, cfg);
      if (await gateFixPrAsync(t, cfg, repo, branch, b, await gitAsync(repo, 'rev-parse', branch), say)) continue;
    }
    const released = isReleased(t.name);
    if (mergeModeOf(t, cfg) !== 'auto' && !released) continue;
    if (t.fm.review_verdict !== 'approved') continue;
    if (!fs.existsSync(repo) || !(await gitOkAsync(repo, 'rev-parse', '--verify', `refs/heads/${branch}`))) continue;
    const tip = await gitAsync(repo, 'rev-parse', branch);
    if (t.fm.reviewed_sha !== tip) continue;
    if (live('reviewers', t.name) || live('builders', t.name) || live('resolvers', t.name)) continue;

    const base = await baseBranchAsync(repo, cfg);
    if (!released && (await holdForHumanAsync(t, cfg, repo, branch, base, say, act))) continue;
    if (!t.fm.pr) {
      const current = await gitAsync(repo, 'rev-parse', '--abbrev-ref', 'HEAD');
      if (current !== base) {
        say(`${t.name}: approved, waiting to merge: ${String(t.fm.repo)} is on ${current}, not ${base}`);
        continue;
      }
      const dirty = await gitAsync(repo, 'status', '--porcelain');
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

    const needsSync = !(await gitOkAsync(repo, 'merge-base', '--is-ancestor', base, branch));
    if (needsSync && (await gitAsync(worktree, 'status', '--porcelain'))) {
      say(`${t.name}: approved, but its worktree has uncommitted changes`);
      continue;
    }
    say(`${t.name}: approved -> ${needsSync ? 'syncing with ' + base + ' and ' : ''}merging into ${base}`);
    if (act.dry) continue;

    try {
      if (needsSync) {
        const r = await syncBranchAsync(t, cfg, base, `synced with ${base}`, say, budget);
        if (r.result === 'conflict' || r.result === 'rereview') continue;
        if (t.fm.pr) continue;
      }
      const before = await gitAsync(repo, 'rev-parse', base);
      try {
        if (t.fm.pr) {
          await landPrAsync(t, cfg, repo, branch, base);
          if (released && !act.dry) clearRelease(t.name);
          say(`${t.name}: PR merged -> done`);
          continue;
        }
        await gitAsync(repo, 'merge', '--ff-only', branch);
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
        `merged ${branch} into ${base} (${base} was ${before.slice(0, 7)}, now ${(await gitAsync(repo, 'rev-parse', base)).slice(0, 7)})`,
      );
      say(`${t.name}: merged into ${base} -> done`);
      finish(t, cfg, `${branch} merged into ${base} by the dispatcher`, 'merged_by_dispatcher');
    } catch (e) {
      say(`${t.name}: merge step failed: ${String(errMessage(e)).split('\n')[0]}`);
      appendLogOnce(t.file, `merge step failed: ${String(errMessage(e)).split('\n')[0]}`);
    }
  }
}
