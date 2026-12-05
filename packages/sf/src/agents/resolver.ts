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
  listTasks,
  appendLog,
  git,
  gitOk,
  gitAsync,
  gitOkAsync,
  baseBranchAsync,
  pushBranchAsync,
  setApprovedLabelAsync,
  isAlive,
  taskAgentAlive,
  baseBranch,
  readRecord,
  removeRecord,
  listRecords,
  event,
  setApprovedLabel,
  pushBranch,
  repoOf,
  worktreeOf,
  portablePath,
} from '../lib.ts';
import { rulesLines, provenanceLine, provenanceTrailers } from './rules.ts';
import { installTrailerHook, installTrailerHookAsync } from './trailerhook.ts';
import { checkProvenance } from './builder.ts';
import type { Task } from '../lib.ts';
import type { Config } from '@software-factory/core';
import { spawnClaude, endRun, readLimit, holdForLimit, hhmm } from './run.ts';

type Say = (msg: string) => void;
type Act = (fn: () => void) => void;

const KIND = 'resolvers';

// What landed on the base branch since the task branched, as a short list for the prompt.
export function incoming(repo: string, base: string, branch: string): { mb: string; log: string } {
  try {
    const mb = git(repo, 'merge-base', base, branch);
    const log = git(repo, 'log', '--format=%h %an: %s', '--max-count=40', `${mb}..${base}`);
    return { mb, log: log || '(none)' };
  } catch {
    return { mb: '?', log: '(unavailable)' };
  }
}

/** Non-blocking twin of `incoming`: the same git commands, the same result. */
export async function incomingAsync(repo: string, base: string, branch: string): Promise<{ mb: string; log: string }> {
  try {
    const mb = await gitAsync(repo, 'merge-base', base, branch);
    const log = await gitAsync(repo, 'log', '--format=%h %an: %s', '--max-count=40', `${mb}..${base}`);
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

export function startResolver(task: Task, cfg: Config, files: string[]): void {
  if (taskAgentAlive(task.name)) throw new Error('another agent of this task is still running');
  const { branch } = task.fm as { branch: string };
  const repo = repoOf(task) as string;
  const worktree = worktreeOf(task, cfg);
  const base = baseBranch(repo, cfg);
  const tip = git(repo, 'rev-parse', branch);
  const inc = incoming(repo, base, branch);
  installTrailerHook(
    worktree,
    provenanceTrailers(
      'resolver',
      task.name,
      cfg.resolver.model ?? cfg.workers.model,
      cfg.resolver.effort ?? cfg.workers.effort,
    ),
  );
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
      try {
        git(worktree, 'merge', '--abort');
      } catch {
        /* nothing to abort */
      }
      appendLog(task.file, `resolver failed to start: ${e.message}`);
    },
  });
}

/**
 * Non-blocking twin of the git part of `startResolver`: the same commands in the same order (base branch, tip,
 * incoming commits, trailer hook). Returns what the caller needs to build the prompt and spawn the agent.
 */
export async function prepareResolverAsync(
  task: Task,
  cfg: Config,
): Promise<{ repo: string; worktree: string; base: string; tip: string; inc: { mb: string; log: string } }> {
  if (taskAgentAlive(task.name)) throw new Error('another agent of this task is still running');
  const { branch } = task.fm as { branch: string };
  const repo = repoOf(task) as string;
  const worktree = worktreeOf(task, cfg);
  const base = await baseBranchAsync(repo, cfg);
  const tip = await gitAsync(repo, 'rev-parse', branch);
  const inc = await incomingAsync(repo, base, branch);
  await installTrailerHookAsync(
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

/** Non-blocking twin of `startResolver`: the same git steps (via `prepareResolverAsync`), the same spawn. */
export async function startResolverAsync(task: Task, cfg: Config, files: string[]): Promise<void> {
  const { worktree, base, tip, inc } = await prepareResolverAsync(task, cfg);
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
      void abortMergeAsync(worktree).then(() => appendLog(task.file, `resolver failed to start: ${e.message}`));
    },
  });
}

/** Non-blocking twin of the abort in `startResolver`/`collectResolvers`: errors are ignored (nothing to abort). */
export async function abortMergeAsync(worktree: string): Promise<void> {
  try {
    await gitAsync(worktree, 'merge', '--abort');
  } catch {
    /* nothing to abort */
  }
}

/** Non-blocking twin of the result check in `collectResolvers`: same git reads, same verdict. */
export async function resolverOutcomeAsync(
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
    (await gitOkAsync(worktree, 'rev-parse', '-q', '--verify', 'MERGE_HEAD'))
  );
  const newTip =
    repo && branch && (await gitOkAsync(repo, 'rev-parse', '--verify', `refs/heads/${branch}`))
      ? await gitAsync(repo, 'rev-parse', branch)
      : recTip;
  return { inProgress, newTip, resolved: !timedOut && !inProgress && newTip !== recTip };
}

/** Non-blocking twin of the publish step of `collectResolvers` for a resolved task with a PR. */
export async function publishResolvedAsync(t: Task, cfg: Config): Promise<void> {
  const branch = t.fm.branch as string | undefined;
  const repo = repoOf(t);
  if (!(t.fm.pr && repo && branch)) return;
  try {
    await pushBranchAsync(repo, branch);
    appendLog(t.file, `pushed ${branch} to PR ${t.fm.pr}`);
  } catch (e: any) {
    appendLog(t.file, `could not push ${branch}: ${String(e.message).split('\n')[0]}`);
  }
  await setApprovedLabelAsync(repo, String(t.fm.pr), cfg.merge.pr_label, false);
}

export const resolving = (name: string): boolean => !!readRecord(KIND, name);

// Resolvers that finished (or ran too long): check the outcome and clean up.
export function collectResolvers(cfg: Config, say: Say, act: Act): void {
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
      if (Date.now() - rec.started <= cfg.resolver.max_minutes * 60e3) continue;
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
        appendLog(t.file, `resolver hit the usage limit (${limit}); new agents wait until ${hhmm(until)}`);
      });
    const branch = t.fm.branch as string | undefined;
    const repo = repoOf(t);
    const worktree = repo ? worktreeOf(t, cfg) : undefined;
    const inProgress =
      worktree && fs.existsSync(worktree) && gitOk(worktree, 'rev-parse', '-q', '--verify', 'MERGE_HEAD');
    const newTip =
      repo && branch && gitOk(repo, 'rev-parse', '--verify', `refs/heads/${branch}`)
        ? git(repo, 'rev-parse', branch)
        : rec.tip;
    const resolved = !timedOut && !inProgress && newTip !== rec.tip;
    act(() => {
      if (resolved) checkProvenance(t, cfg);
      endRun(KIND, name, rec, { resolved, timed_out: timedOut });
      if (resolved) {
        appendLog(t.file, `conflicts resolved at ${String(newTip).slice(0, 7)}; the new tip gets a new review`);
        // a task with a PR: publish the resolved branch and drop the approved label until the new tip is approved
        if (t.fm.pr && repo && branch) {
          try {
            pushBranch(repo, branch);
            appendLog(t.file, `pushed ${branch} to PR ${t.fm.pr}`);
          } catch (e: any) {
            appendLog(t.file, `could not push ${branch}: ${String(e.message).split('\n')[0]}`);
          }
          setApprovedLabel(repo, String(t.fm.pr), cfg.merge.pr_label, false);
        }
      } else {
        if (inProgress) {
          try {
            git(worktree, 'merge', '--abort');
          } catch {
            /* ignore */
          }
        }
        appendLog(
          t.file,
          `resolver ${timedOut ? `stopped after ${cfg.resolver.max_minutes} min` : 'ended without finishing the merge'} (log: ${portablePath(rec.log)}); the merge is aborted and will be retried`,
        );
      }
    });
    say(
      resolved
        ? `${name}: conflicts resolved -> needs a new review`
        : `${name}: resolver did not finish the merge${timedOut ? ' (timed out)' : ''}; will retry`,
    );
  }
}
