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
import { startResolver } from './agents/resolver.ts';
import type { Config } from '@software-factory/core';
import type { Act, Budget, Say, Task } from './lib.ts';
import {
  STATE,
  ts,
  listTasks,
  runnable,
  setFields,
  appendLog,
  git,
  gitOk,
  baseBranch,
  syncBaseFromRemote,
  isAlive,
  readRecord,
  finish,
  event,
  setApprovedLabel,
  repoOf,
} from './lib.ts';

const errMessage = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const errStderr = (e: unknown): string => String((e as { stderr?: unknown } | null)?.stderr ?? '');
const num = (v: unknown): number => Number(v) || 0;
const sleepSync = (ms: number): unknown => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const names = (out: string): string[] => out.split('\n').filter(Boolean);
const live = (kind: string, name: string): boolean => {
  const r = readRecord(kind, name);
  return !!r && isAlive(r.pid);
};

// Land a task that has a pull request: push the reviewed tip, make sure the PR carries the approved label (the reviewer
// puts it there; a repository can require it), merge it on GitHub, then bring the local base up to date.
function landPr(t: Task, cfg: Config, repo: string, branch: string, base: string): void {
  const gh = (...a: string[]) =>
    execFileSync('gh', a, { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const label = cfg.merge.pr_label;
  git(repo, 'push', 'origin', branch);
  // the reviewer already labeled the PR when it approved; this is a safety net if that failed
  const labelErr = setApprovedLabel(repo, t.fm.pr as string | number, label, true);
  if (labelErr) throw new Error(`could not label PR ${t.fm.pr} ${label}: ${labelErr}`);
  gh('pr', 'merge', String(t.fm.pr), `--${cfg.merge.pr_method}`);
  const err = syncBaseFromRemote(repo, cfg);
  const before = `PR ${t.fm.pr} (${label || 'no label'}) merged into ${base} on GitHub`;
  appendLog(t.file, err ? `${before}; the local ${base} could not be updated: ${err}` : before);
  finish(t, cfg, `PR merged by the dispatcher`);
}

// The merge of the base into the task branch conflicted: keep it in progress in the
// worktree and hand it to a resolver, up to merge.max_conflict_rounds times.
function resolveConflict(t: Task, cfg: Config, files: string[], say: Say, budget: Budget): void {
  const worktree = t.fm.worktree as string;
  const n = num(t.fm.conflict_round);
  const list = files.join(', ') || '(see git)';
  if (n >= cfg.merge.max_conflict_rounds) {
    git(worktree, 'merge', '--abort');
    say(`${t.name}: merge conflict after ${n} resolver round(s) -> blocked`);
    setFields(t.file, { status: 'blocked', updated: ts() });
    appendLog(
      t.file,
      `merging the base branch conflicted in ${list}, and the conflict limit (merge.max_conflict_rounds) is reached; needs a human`,
    );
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
  const { branch, worktree, pr } = t.fm as Record<string, string | undefined>;
  const repo = repoOf(t);
  if (t.fm.status !== 'review') throw new Error(`${t.name} is ${t.fm.status}; only a task in review can be resolved`);
  if (!repo || !branch || !worktree || !fs.existsSync(worktree))
    throw new Error(`${t.name} has no worktree to merge in`);
  if (live('resolvers', t.name)) throw new Error(`${t.name} already has a resolver running`);
  if (live('reviewers', t.name)) throw new Error(`${t.name} is being reviewed; wait for the review to finish`);
  if (gitOk(worktree, 'rev-parse', '-q', '--verify', 'MERGE_HEAD'))
    throw new Error(`${t.name} has a merge in progress in ${worktree}; finish or abort it first`);
  if (git(worktree, 'status', '--porcelain', '--untracked-files=no'))
    throw new Error(`${worktree} has uncommitted changes; commit or discard them first`);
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
      throw new Error(`merging ${target} failed without conflicts; see git in ${worktree}`);
    }
    const n = num(t.fm.conflict_round) + 1;
    setFields(t.file, { conflict_round: n, updated: ts() });
    appendLog(
      t.file,
      `resolve requested by hand: merging ${target} conflicted in ${files.join(', ')}; started a resolver (round ${n})`,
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
    return `${t.name}: conflicts in ${files.join(', ')}; resolver started (log: .dispatcher/logs/${t.name}.resolve.log). The running dispatcher collects it, pushes the branch and queues a new review.`;
  }
  const after = git(worktree, 'rev-parse', 'HEAD');
  if (after === before) return `${t.name}: already up to date with ${target}; nothing to resolve`;
  appendLog(
    t.file,
    `resolve requested by hand: merged ${target} cleanly into the branch (${after.slice(0, 7)}); the new tip gets a new review`,
  );
  let pushed = 'not pushed (no PR)';
  if (pr) {
    git(worktree, 'push', 'origin', branch);
    setApprovedLabel(repo, pr, cfg.merge.pr_label, false);
    pushed = `pushed to PR ${pr}`;
    appendLog(t.file, `pushed ${branch}; the ${cfg.merge.pr_label} label is off until the new tip is approved`);
  }
  return `${t.name}: merged ${target} cleanly (${after.slice(0, 7)}), ${pushed}; the new tip gets a new review`;
}

// What GitHub says about a PR's mergeability: MERGEABLE, CONFLICTING or UNKNOWN (right after a push). null if gh fails.
function prMergeable(repo: string, pr: string | number): string | { error: string } {
  try {
    return execFileSync('gh', ['pr', 'view', String(pr), '--json', 'mergeable', '--jq', '.mergeable'], {
      cwd: repo,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  } catch (e) {
    return {
      error:
        String(errStderr(e) || errMessage(e))
          .trim()
          .split('\n')[0] ?? '',
    };
  }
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

// Conflict pass, for every merge mode: an approved task whose PR GitHub reports as CONFLICTING gets the base merged
// into its branch (a resolver finishes a conflicting merge, collectResolvers pushes it), and a clean merge is pushed here.
// Only tasks approved at their current tip are touched. Returns the names of the tasks it acted on.
export function resolvePrConflicts(cfg: Config, say: Say, act: Act, budget: Budget): Set<string> {
  const handled = new Set<string>();
  if (cfg.dispatcher.paused) return handled;
  for (const t of listTasks()) {
    const { branch, worktree, pr } = t.fm as Record<string, string | undefined>;
    const repo = repoOf(t);
    if (t.fm.status !== 'review' || !runnable(t) || !repo || !branch || !pr) continue;
    if (t.fm.review_verdict !== 'approved') continue;
    if (!fs.existsSync(repo) || !gitOk(repo, 'rev-parse', '--verify', `refs/heads/${branch}`)) continue;
    if (t.fm.reviewed_sha !== git(repo, 'rev-parse', branch)) continue;
    if (live('reviewers', t.name) || live('builders', t.name) || live('resolvers', t.name)) continue;
    if (!worktree || !fs.existsSync(worktree)) continue;
    const state = prMergeable(repo, pr);
    if (typeof state === 'object') {
      say(`${t.name}: could not ask GitHub about PR ${pr}: ${state.error}`);
      continue;
    }
    recordPrState(t.name, state, t.fm.reviewed_sha);
    if (state !== 'CONFLICTING') continue;
    handled.add(t.name);
    if (
      gitOk(worktree, 'rev-parse', '-q', '--verify', 'MERGE_HEAD') ||
      git(worktree, 'status', '--porcelain', '--untracked-files=no')
    ) {
      say(`${t.name}: PR ${pr} conflicts, but its worktree has a merge in progress or uncommitted changes`);
      continue;
    }
    if (act.dry) {
      say(`${t.name}: PR ${pr} conflicts with the base -> would merge the base and resolve`);
      continue;
    }
    try {
      const base = baseBranch(repo, cfg);
      try {
        git(worktree, 'fetch', 'origin', base);
      } catch {
        /* no remote: use the local base */
      }
      const target = gitOk(worktree, 'rev-parse', '--verify', `refs/remotes/origin/${base}`) ? `origin/${base}` : base;
      appendLog(
        t.file,
        `PR ${pr} has merge conflicts with ${base} (GitHub says CONFLICTING); merging ${target} into the branch`,
      );
      const mb = git(repo, 'merge-base', target, branch);
      const onBranch = new Set(names(git(repo, 'diff', '--name-only', mb, branch)));
      const overlap = names(git(repo, 'diff', '--name-only', mb, target)).filter((f) => onBranch.has(f));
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
        resolveConflict(t, cfg, files, say, budget);
        continue;
      }
      const tip = git(repo, 'rev-parse', branch);
      git(worktree, 'push', 'origin', branch);
      const carry = cfg.merge.rereview === 'never' || (cfg.merge.rereview === 'overlap' && overlap.length === 0);
      event('synced', t.name, { overlap: overlap.length, carried: carry, pr: true });
      if (carry) {
        setFields(t.file, { reviewed_sha: tip, updated: ts() });
        appendLog(
          t.file,
          `merged ${target} cleanly and pushed ${branch} to PR ${pr}; no file changed on both sides, so the approval carries over`,
        );
        say(`${t.name}: PR ${pr} conflicts fixed by a clean merge, pushed; approval carried over`);
      } else {
        const err = setApprovedLabel(repo, pr, cfg.merge.pr_label, false);
        setFields(t.file, { updated: ts() });
        appendLog(
          t.file,
          `merged ${target} cleanly and pushed ${branch} to PR ${pr}; ${overlap.length ? `${overlap.join(', ')} changed on both sides` : 're-review is required by merge.rereview'}, so the new tip gets a new review${err ? ` (could not remove the ${cfg.merge.pr_label} label: ${err})` : ''}`,
        );
        say(`${t.name}: PR ${pr} conflicts fixed by a clean merge, pushed -> needs a new review`);
      }
    } catch (e) {
      say(`${t.name}: conflict pass failed: ${String(errMessage(e)).split('\n')[0]}`);
      appendLog(t.file, `conflict pass failed: ${String(errMessage(e)).split('\n')[0]}`);
    }
  }
  return handled;
}

export function mergeApproved(cfg: Config, say: Say, act: Act, budget: Budget): void {
  if (cfg.dispatcher.paused) return;
  const handled = resolvePrConflicts(cfg, say, act, budget);
  for (const t of listTasks()) {
    if (handled.has(t.name)) continue; // the conflict pass already dealt with it this cycle
    const { branch, worktree } = t.fm as Record<string, string | undefined>;
    const repo = repoOf(t);
    if (t.fm.status !== 'review' || !runnable(t) || !repo || !branch) continue;
    // merge mode: the task's `merge:`, else its project's, else `merge.mode` in config.yml
    if (String(t.fm.merge ?? t.project?.fm.merge ?? cfg.merge.mode) !== 'auto') continue;
    if (t.fm.review_verdict !== 'approved') continue;
    if (!fs.existsSync(repo) || !gitOk(repo, 'rev-parse', '--verify', `refs/heads/${branch}`)) continue;
    let tip = git(repo, 'rev-parse', branch);
    if (t.fm.reviewed_sha !== tip) continue; // not reviewed at this tip
    if (live('reviewers', t.name) || live('builders', t.name) || live('resolvers', t.name)) continue;

    const base = baseBranch(repo, cfg);
    const current = git(repo, 'rev-parse', '--abbrev-ref', 'HEAD');
    if (current !== base) {
      say(`${t.name}: approved, waiting to merge: ${repo} is on ${current}, not ${base}`);
      continue;
    }
    // A dirty-looking checkout has cleared itself before (right after our own merge): look again a few times.
    let dirty = git(repo, 'status', '--porcelain');
    for (let i = 0; dirty && i < 3 && !act.dry; i++) {
      sleepSync(2000);
      dirty = git(repo, 'status', '--porcelain');
    }
    if (dirty) {
      const files = dirty
        .split('\n')
        .slice(0, 3)
        .map((l) => l.trim())
        .join(', ');
      say(
        `${t.name}: approved, waiting to merge: ${repo} has uncommitted changes (${files}${dirty.split('\n').length > 3 ? ', ...' : ''})`,
      );
      continue;
    }
    if (num(t.fm.merge_attempts) >= cfg.merge.max_attempts) {
      say(`${t.name}: merge failed ${t.fm.merge_attempts} times -> blocked`);
      act(() => {
        setFields(t.file, { status: 'blocked', updated: ts() });
        appendLog(t.file, `could not fast-forward ${base} after ${t.fm.merge_attempts} attempts; needs a human`);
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
        const mb = git(repo, 'merge-base', base, branch);
        const onBranch = new Set(names(git(repo, 'diff', '--name-only', mb, branch)));
        const overlap = names(git(repo, 'diff', '--name-only', mb, base)).filter((f) => onBranch.has(f));
        try {
          git(worktree, 'merge', '--no-edit', base);
        } catch {
          resolveConflict(t, cfg, names(git(worktree, 'diff', '--name-only', '--diff-filter=U')), say, budget);
          continue;
        }
        tip = git(repo, 'rev-parse', branch);
        const carry = cfg.merge.rereview === 'never' || (cfg.merge.rereview === 'overlap' && overlap.length === 0);
        event('synced', t.name, { overlap: overlap.length, carried: carry });
        if (!carry) {
          say(
            `${t.name}: synced with ${base}; ${overlap.length ? overlap.join(', ') + ' changed on both sides' : 'policy says always'} -> needs a new review`,
          );
          appendLog(
            t.file,
            `synced with ${base}; ${overlap.length ? `${overlap.join(', ')} changed on both sides` : 're-review is required by merge.rereview'}, so the new tip gets a new review`,
          );
          continue;
        }
        setFields(t.file, { reviewed_sha: tip, updated: ts() });
        appendLog(t.file, `synced with ${base} cleanly; no file changed on both sides, so the approval carries over`);
      }
      const before = git(repo, 'rev-parse', base);
      try {
        if (t.fm.pr) {
          landPr(t, cfg, repo, branch, base);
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
      finish(t, cfg, `${branch} merged into ${base} by the dispatcher`);
    } catch (e) {
      say(`${t.name}: merge step failed: ${String(errMessage(e)).split('\n')[0]}`);
      appendLog(t.file, `merge step failed: ${String(errMessage(e)).split('\n')[0]}`);
    }
  }
}
