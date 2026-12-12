// git and gh helpers (awaited through run()), pull request labels and finishing a task.

import fs from 'node:fs';
import path from 'node:path';
import { ts } from '@software-factory/core';
import type { Config, Task } from '@software-factory/core';
import { JOURNAL, event, errMessage, errStderr, repoOf, worktreeOf } from './lib-config.ts';
import { run } from './lib-run.ts';
import { taskStore } from './lib-tasks.ts';
import { journalFile } from './lib-journal.ts';

export function git(repo: string, ...args: string[]): Promise<string> {
  return run('git', ['-C', repo, ...args], {
    long: args[0] === 'push',
  }).then((o) => o.trim());
}

export async function pushBranch(repo: string, branch: string, opts: { lease?: boolean } = {}): Promise<string> {
  try {
    return await git(repo, 'push', 'origin', branch);
  } catch (e) {
    const msg = `${(e as { stderr?: unknown })?.stderr ?? ''}${e instanceof Error ? e.message : ''}`;
    if (opts.lease === false || !branch.startsWith('task/') || !/non-fast-forward|fetch first|\[rejected\]/.test(msg))
      throw e;
    const remote = (await git(repo, 'ls-remote', 'origin', `refs/heads/${branch}`)).split(/\s/)[0];
    if (!remote) throw e;
    return await git(repo, 'push', `--force-with-lease=refs/heads/${branch}:${remote}`, 'origin', branch);
  }
}
// Put the "approved" label on a task's pull request, or take it off (`on` false). Used by the reviewer when it
// approves (or sends the task back) and, as a safety net, by the merge. Returns '' or the error text; it never throws.
export async function setApprovedLabel(
  repo: string,
  pr: string | number | null | undefined,
  label: string,
  on = true,
): Promise<string> {
  if (!label || !pr) return '';
  const gh = async (...a: string[]) => (await run('gh', a, { cwd: repo })).trim();
  try {
    if (on) {
      try {
        await gh('label', 'create', label, '--color', '0E8A16', '--description', 'Approved by the factory reviewer');
      } catch {
        /* exists already */
      }
      await gh('pr', 'edit', String(pr), '--add-label', label);
    } else await gh('pr', 'edit', String(pr), '--remove-label', label);
    return '';
  } catch (e) {
    return String(errStderr(e) || errMessage(e)).split('\n')[0] as string;
  }
}

/** Draft state and hold label of a PR: the `gh` calls in order; returns the errors, never throws. */
export async function setHoldState(
  repo: string,
  pr: string | number,
  label: string,
  hold: boolean,
  seen: { isDraft?: boolean; labels?: { name: string }[] | null },
): Promise<string[]> {
  const errs: string[] = [];
  const gh = async (...a: string[]) => (await run('gh', a, { cwd: repo })).trim();
  const attempt = async (what: string, f: () => Promise<unknown>) => {
    try {
      await f();
    } catch (e) {
      errs.push(`${what}: ${String(errStderr(e) || errMessage(e)).split('\n')[0]}`);
    }
  };
  const isDraft = seen.isDraft === true;
  const hasLabel = !!label && !!seen.labels?.some((l) => l.name === label);
  if (hold && !isDraft) await attempt('could not convert to draft', () => gh('pr', 'ready', String(pr), '--undo'));
  if (!hold && isDraft) await attempt('could not mark ready', () => gh('pr', 'ready', String(pr)));
  if (label && hold && !hasLabel)
    await attempt(`could not add the ${label} label`, async () => {
      try {
        await gh(
          'label',
          'create',
          label,
          '--color',
          'B60205',
          '--description',
          'The factory will not merge this PR yet',
        );
      } catch {
        /* exists already */
      }
      await gh('pr', 'edit', String(pr), '--add-label', label);
    });
  if (label && !hold && hasLabel)
    await attempt(`could not remove the ${label} label`, () => gh('pr', 'edit', String(pr), '--remove-label', label));
  return errs;
}

export const gitOk = async (repo: string, ...args: string[]): Promise<boolean> => {
  try {
    await git(repo, ...args);
    return true;
  } catch {
    return false;
  }
};

export async function syncBaseFromRemote(repo: string, cfg: Config): Promise<string | null> {
  try {
    const base = await baseBranch(repo, cfg);
    await git(repo, 'fetch', 'origin', base);
    if ((await git(repo, 'rev-parse', '--abbrev-ref', 'HEAD')) !== base) return `${repo} is not on ${base}`;
    await git(repo, 'merge', '--ff-only', `origin/${base}`);
    return null;
  } catch (e) {
    return String(errMessage(e)).split('\n')[0] as string;
  }
}

export async function startPoint(repo: string, cfg: Config, base: string): Promise<{ ref: string; warn?: string }> {
  if (!(await gitOk(repo, 'remote', 'get-url', 'origin'))) return { ref: base };
  let warn: string | undefined;
  try {
    await git(repo, 'fetch', 'origin', base);
  } catch (e) {
    warn = `could not fetch origin/${base} (${String(errMessage(e)).split('\n')[0]}); started from local ${base}`;
  }
  const remote = `refs/remotes/origin/${base}`;
  if (
    !warn &&
    (await gitOk(repo, 'rev-parse', '--verify', remote)) &&
    (await git(repo, 'rev-parse', remote)) !== (await git(repo, 'rev-parse', base)) &&
    (await gitOk(repo, 'merge-base', '--is-ancestor', base, remote))
  )
    return { ref: remote };
  return { ref: base, ...(warn ? { warn } : {}) };
}

export async function baseBranch(repo: string, cfg: Config): Promise<string> {
  if (cfg.git.base_branch) return cfg.git.base_branch;
  try {
    return (await git(repo, 'symbolic-ref', '--short', 'refs/remotes/origin/HEAD')).replace(/^origin\//, '');
  } catch {
    /* no remote */
  }
  for (const b of ['main', 'master']) if (await gitOk(repo, 'rev-parse', '--verify', `refs/heads/${b}`)) return b;
  return git(repo, 'rev-parse', '--abbrev-ref', 'HEAD');
}

export const DONE_VIA = [
  'merged_by_dispatcher',
  'merged_by_person',
  'delivered',
  'check_passed',
  'done_by_hand',
] as const;
export type DoneVia = (typeof DONE_VIA)[number];

export async function finish(t: Task, cfg: Config, why: string, via: DoneVia): Promise<void> {
  let stats: Record<string, number> = {};
  try {
    const { branch, base_sha: from } = t.fm as Record<string, string | undefined>;
    const repo = repoOf(t);
    if (repo && branch && from) {
      const num = (await git(repo, 'diff', '--numstat', from, branch))
        .split('\n')
        .filter(Boolean)
        .map((l) => l.split('\t'));
      stats = {
        commits: Number(await git(repo, 'rev-list', '--count', '--no-merges', `${from}..${branch}`)),
        files: num.length,
        added: num.reduce((a, r) => a + (Number(r[0]) || 0), 0),
        removed: num.reduce((a, r) => a + (Number(r[1]) || 0), 0),
      };
    }
  } catch {
    /* stats are best effort */
  }
  event('done', t.name, { why, via, ...stats });
  taskStore.setFields(t.file, { status: 'done', done_via: via, updated: ts() });
  taskStore.appendLog(t.file, `done: ${why}`);
  // a finished task keeps no journal or offset (archiving the task itself is `gc`'s)
  for (const f of [journalFile(t.name), path.join(JOURNAL, `${t.name}.offset`)]) fs.rmSync(f, { force: true });
  const repo = repoOf(t);
  const wt = repo ? worktreeOf(t) : undefined;
  if (repo && wt && fs.existsSync(wt)) {
    try {
      await git(repo, 'worktree', 'remove', wt);
      taskStore.appendLog(t.file, 'removed worktree <worktree>');
    } catch (e) {
      taskStore.appendLog(t.file, `could not remove worktree <worktree>: ${String(errMessage(e)).split('\n')[0]}`);
    }
  }
}
