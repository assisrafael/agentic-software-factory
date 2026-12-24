// Conflict resolver stage: when merging the base branch into an approved task branch
// conflicts, the dispatcher leaves that merge in progress in the task's worktree and
// starts a resolver, a focused `claude -p` whose only job is to finish the merge
// without losing either side's intent. The task stays in `review`; the resolved tip
// differs from `reviewed_sha`, so it is reviewed again before it lands.

import fs from 'node:fs';
import path from 'node:path';
import {
  ROOT,
  CONTROL,
  WITH_GARDENER,
  git,
  gitOk,
  baseBranch,
  pushBranch,
  setApprovedLabel,
  isAlive,
  taskAgentAlive,
  readRecord,
  removeRecord,
  listRecords,
  event,
  repoOf,
  worktreeOf,
  portablePath,
  taskStore,
} from '../lib.ts';
import type { TaskStore } from '@software-factory/core';
import { rulesLines, provenanceLine, provenanceTrailers } from './rules.ts';
import { installTrailerHook } from './trailerhook.ts';
import { checkProvenance } from './builder.ts';
import { ranMs } from '../lib-procs.ts';
import type { Task, Act } from '../lib.ts';
import type { Config } from '@software-factory/core';
import { spawnClaude, endRun, readLimit, holdForLimit, hhmm } from './run.ts';

type Say = (msg: string) => void;

const KIND = 'resolvers';

export async function incoming(repo: string, base: string, branch: string): Promise<{ mb: string; log: string }> {
  try {
    const mb = await git(repo, 'merge-base', base, branch);
    const log = await git(repo, 'log', '--format=%h %an: %s', '--max-count=40', `${mb}..${base}`);
    return { mb, log: log || '(none)' };
  } catch {
    return { mb: '?', log: '(unavailable)' };
  }
}

export function resolverPrompt(
  task: Task,
  cfg: Config,
  base: string,
  files: string[],
  tip: string,
  inc: { mb: string; log: string },
): string {
  const { branch } = task.fm;
  const worktree = worktreeOf(task, cfg);
  return [
    'You are a merge conflict resolver for the software factory task pool. You do one thing: finish a merge that has conflicts, so that both sides keep their intent.',
    ...rulesLines('resolver'),
    '',
    'Situation:',
    `- Your working directory is the git worktree ${worktree} on branch ${branch} (its tip before the merge: ${tip}).`,
    `- The dispatcher already ran \`git merge ${base}\` there. It stopped with conflicts and the merge is in progress (MERGE_HEAD is set). Do not start the merge again.`,
    `- Conflicted files: ${files.join(', ') || '(run `git diff --name-only --diff-filter=U`)'}.`,
    `- "Ours" is this task's work. Read its intent in the task file ${task.file} (Goal, Details, acceptance criteria).`,
    `- "Theirs" is what landed on \`${base}\` since this branch started (merge base ${inc.mb.slice(0, 7)}). Other people and other tasks wrote it, and it is authoritative: it is already part of the product. Commits:`,
    ...inc.log.split('\n').map((l) => `    ${l}`),
    `  To understand a conflicted file's other side use \`git log -p ${inc.mb.slice(0, 7)}..${base} -- <file>\`. Tasks of this pool that landed there have their Goal and Details in ${path.join(ROOT, 'tasks')}/*.md.`,
    '',
    'How to resolve:',
    "1. For each conflicted file, understand what each side was trying to do, then write the version that does both. Never resolve by simply taking one side unless the other side's change is truly obsolete or identical in effect.",
    "2. Do not remove, revert or rewrite what the other side added, and do not drop this task's behavior. If both sides changed the same lines for different reasons, combine them.",
    `   Exception, generated files: a conflicted file is generated when ${cfg.scheduler.ignore?.length ? `it matches one of these globs: ${cfg.scheduler.ignore.join(', ')}, or when ` : ''}git reports \`linguist-generated\` for it (\`git check-attr linguist-generated -- <file>\`). Do not merge such a file by hand: take either side (\`git checkout --ours -- <file>\`), then regenerate it with the repository's own documented command (its README or CLAUDE.md says how; the factory knows no build command) and \`git add\` the result. If there is no documented command, or it fails, run \`git merge --abort\` and stop, as for any conflict you cannot resolve.`,
    '3. Beyond the conflict markers, change only what is needed to make the combined code consistent (for example a call site that the other side renamed). No refactors, no unrelated cleanup, no formatting churn.',
    cfg.workers.run_tests
      ? "4. Run the repository's tests, typecheck and lint (see package.json scripts and the README) and fix integration problems the merge caused. If a failure also happens on the base branch without your change, say so and leave it."
      : "4. Do not run the repository's tests; check by reading that the combined code is consistent.",
    '5. Finish the merge: `git add` the resolved files and run `git commit --no-edit` (the trailers are added automatically).',
    provenanceLine(
      'resolver',
      task.name,
      cfg.resolver.model ?? cfg.workers.model,
      cfg.resolver.effort ?? cfg.workers.effort,
    ),
    '',
    'Rules:',
    `- Allowed: read and edit files in ${worktree}, run read-only git commands, \`git add\`, \`git commit\`, and the repository's own test, typecheck and lint commands.`,
    `- Not allowed: \`git push\`, \`git rebase\`, \`git reset --hard\`, \`git checkout\` or \`git switch\` to another branch, merging any other branch, editing files outside ${worktree} except the task file, or touching the main checkout of ${repoOf(task)}.`,
    '- The task file is not yours to edit (a direct edit is reverted). Report with `sf-resolver` (on your PATH, bound to this task): one `sf-resolver log "<how you resolved the conflicts: which files, which choices>"` when done.',
    `- If you cannot resolve a conflict with confidence (for example the two sides contradict each other), run \`git merge --abort\`, run \`sf-resolver blocked --reason "<the contradiction>"\`, and stop. A human will decide.`,
    '- Do not use the asf plugin. Do not write memories.',
  ].join('\n');
}

/**
 * The git part of `startResolver`: base branch, tip, incoming commits, trailer hook. Returns what the caller needs to
 * build the prompt and spawn the agent.
 */
export async function prepareResolver(
  task: Task,
  cfg: Config,
): Promise<{ repo: string; worktree: string; base: string; tip: string; inc: { mb: string; log: string } }> {
  if (taskAgentAlive(task.name)) throw new Error('another agent of this task is still running');
  const { branch } = task.fm as { branch: string };
  const repo = repoOf(task) as string;
  const worktree = worktreeOf(task, cfg);
  const base = await baseBranch(repo, cfg);
  const tip = await git(repo, 'rev-parse', branch);
  const inc = await incoming(repo, base, branch);
  await installTrailerHook(
    worktree,
    provenanceTrailers(
      'resolver',
      task.name,
      cfg.resolver.model ?? cfg.workers.model,
      cfg.resolver.effort ?? cfg.workers.effort,
    ),
  );
  return { repo, worktree, base, tip, inc };
}

/** Starts a resolver for a task whose branch conflicts with the base: the git steps, then the spawn. */
export async function startResolver(
  task: Task,
  cfg: Config,
  files: string[],
  store: TaskStore = taskStore,
): Promise<void> {
  const { worktree, base, tip, inc } = await prepareResolver(task, cfg);
  const repo = repoOf(task) as string;
  event('resolver_started', task.name, { files, round: Number(task.fm.conflict_round) || 0 });
  spawnClaude({
    kind: KIND,
    name: task.name,
    cwd: worktree,
    cfg,
    model: cfg.resolver.model ?? cfg.workers.model,
    effort: cfg.resolver.effort ?? cfg.workers.effort,
    prompt: resolverPrompt(task, cfg, base, files, tip, inc),
    addDirs: [ROOT, CONTROL, repo],
    logName: `${task.name}.resolve.log`,
    meta: { tip },
    onError: (e: Error) => {
      // spawn errors arrive from an event callback: the abort is the one blocking step left here
      void abortMerge(worktree).then(() => store.appendLog(task.file, `resolver failed to start: ${e.message}`));
    },
  });
}

/** Aborts a merge left in a worktree; errors are ignored (nothing to abort). */
export async function abortMerge(worktree: string): Promise<void> {
  try {
    await git(worktree, 'merge', '--abort');
  } catch {
    /* nothing to abort */
  }
}

/** The result check of a finished resolver: is a merge still in progress, the new tip, was it resolved. */
export async function resolverOutcome(
  t: Task,
  cfg: Config,
  recTip: string | undefined,
  timedOut: boolean,
): Promise<{ inProgress: boolean; newTip: string | undefined; resolved: boolean }> {
  const branch = t.fm.branch as string | undefined;
  const repo = repoOf(t);
  const worktree = repo ? worktreeOf(t, cfg) : undefined;
  const inProgress = !!(
    worktree &&
    fs.existsSync(worktree) &&
    (await gitOk(worktree, 'rev-parse', '-q', '--verify', 'MERGE_HEAD'))
  );
  const newTip =
    repo && branch && (await gitOk(repo, 'rev-parse', '--verify', `refs/heads/${branch}`))
      ? await git(repo, 'rev-parse', branch)
      : recTip;
  return { inProgress, newTip, resolved: !timedOut && !inProgress && newTip !== recTip };
}

/** Publishes a resolved task's branch to its PR and drops the approved label until the new tip is approved. */
export async function publishResolved(t: Task, cfg: Config, store: TaskStore = taskStore): Promise<void> {
  const branch = t.fm.branch as string | undefined;
  const repo = repoOf(t);
  if (!(t.fm.pr && repo && branch)) return;
  try {
    await pushBranch(repo, branch);
    store.appendLog(t.file, `pushed ${branch} to PR ${t.fm.pr}`);
  } catch (e: any) {
    store.appendLog(t.file, `could not push ${branch}: ${String(e.message).split('\n')[0]}`);
  }
  const err = await setApprovedLabel(repo, String(t.fm.pr), cfg.merge.pr_label, false);
  if (err) store.appendLog(t.file, `could not remove the ${cfg.merge.pr_label} label from PR ${t.fm.pr}: ${err}`);
}

export const resolving = (name: string): boolean => !!readRecord(KIND, name);

// Resolvers that finished (or ran too long): check the outcome and clean up.
export async function collectResolvers(cfg: Config, say: Say, act: Act, store: TaskStore = taskStore): Promise<void> {
  const byName = new Map(store.list(WITH_GARDENER).map((t) => [t.name, t]));
  for (const name of listRecords(KIND)) {
    const rec = readRecord(KIND, name);
    const t = byName.get(name);
    if (!rec || !t) {
      act(() => removeRecord(KIND, name));
      continue;
    }
    let timedOut = false;
    if (isAlive(rec)) {
      if (ranMs(rec) <= cfg.resolver.max_minutes * 60e3) continue;
      timedOut = true;
      act(() => {
        try {
          process.kill(-rec.pid, 'SIGTERM');
        } catch {
          /* gone */
        }
      });
    }
    const limit = !timedOut && rec.out ? readLimit(rec.out) : null;
    if (limit)
      act(() => {
        const until = holdForLimit(limit);
        store.appendLog(t.file, `resolver hit the usage limit (${limit}); new agents wait until ${hhmm(until)}`);
      });
    const { inProgress, newTip, resolved } = await resolverOutcome(t, cfg, rec.tip, timedOut);
    if (!act.dry) {
      if (resolved) await checkProvenance(t, cfg);
      endRun(KIND, name, rec, { resolved, timed_out: timedOut });
      if (resolved && t.fm.status === 'todo') {
        // merged before a rework builder: no review, no push; the builder starts next and its push carries the merge
        store.appendLog(
          t.file,
          `base branch merged at ${String(newTip).slice(0, 7)} by the resolver; the rework builder starts next`,
        );
      } else if (resolved) {
        store.appendLog(t.file, `conflicts resolved at ${String(newTip).slice(0, 7)}; the new tip gets a new review`);
        // a task with a PR: publish the resolved branch and drop the approved label until the new tip is approved
        await publishResolved(t, cfg);
      } else {
        const repo = repoOf(t);
        if (inProgress && repo) await abortMerge(worktreeOf(t, cfg));
        store.appendLog(
          t.file,
          `resolver ${timedOut ? `stopped after ${cfg.resolver.max_minutes} min` : 'ended without finishing the merge'} (log: ${portablePath(rec.log)}); the merge is aborted and will be retried`,
        );
      }
    }
    say(
      resolved
        ? `${name}: conflicts resolved -> ${t.fm.status === 'todo' ? 'rework builder next' : 'needs a new review'}`
        : `${name}: resolver did not finish the merge${timedOut ? ' (timed out)' : ''}; will retry`,
    );
  }
}
