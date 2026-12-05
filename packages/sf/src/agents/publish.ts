// After a builder's `result` is applied (task in `review`), the engine, not the agent, publishes the branch:
// it pushes, creates the pull request (or updates the one the task has) and records `pr`.

import fs from 'node:fs';
import path from 'node:path';
import { redact } from '@software-factory/core';
import type { Config } from '@software-factory/core';
import {
  run,
  runAsync,
  gitOk,
  gitOkAsync,
  pushBranch,
  pushBranchAsync,
  baseBranch,
  baseBranchAsync,
  repoOf,
  worktreeOf,
  setFields,
  appendLog,
  appendLogOnce,
  portablePath,
  ts,
} from '../lib.ts';
import type { Task } from '../lib.ts';
import { runFixups, runFixupsAsync } from './repocmds.ts';

const firstLine = (e: unknown): string =>
  String((e as { stderr?: unknown } | null)?.stderr || (e instanceof Error ? e.message : e)).split('\n')[0] as string;

/**
 * The fixups step (formatting, `dist/`): the repo's declared `fixups:` run in the worktree just before the push and
 * their changes are committed as `chore: fixups`. A failing fixup is logged and the push goes on (CI is the check).
 */
export function beforePush(t: Task, cfg: Config, dir: string): void {
  const { failures, committed } = runFixups(t, cfg, dir);
  if (committed) appendLog(t.file, 'dispatcher committed the fixups changes as `chore: fixups`');
  for (const f of failures) appendLogOnce(t.file, `fixup failed (pushing anyway): ${f}`);
}

const section = (text: string, heading: string): string => {
  const m = new RegExp(`^## ${heading}[ \\t]*\\n([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, 'm').exec(text);
  return (m?.[1] ?? '').trim();
};

/** The pull request title (the task's `# ` heading) and body (Result, assumptions, a link to the task file). */
export function prText(t: Task, repo: string): { title: string; body: string } {
  const text = fs.readFileSync(t.file, 'utf8');
  const title = /^# (.+)$/m.exec(text)?.[1]?.trim() || t.name;
  const assumptions = section(text, 'Log')
    .split('\n')
    .filter((l) => /^- \S+ \S+ assumption: /.test(l))
    .map((l) => `- ${l.replace(/^- \S+ \S+ assumption: /, '')}`);
  const rel = path.relative(repo, t.file);
  const link = rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? rel : portablePath(t.file);
  const body = [
    `Task file: \`${link}\``,
    '',
    '## Result',
    '',
    section(text, 'Result') || '(no result text)',
    ...(assumptions.length ? ['', '## Assumptions', '', ...assumptions] : []),
  ].join('\n');
  return { title, body: redact(body) };
}

/** S4: a PR is only recorded when it is this task's branch against the base, in the task's own repo. */
export function verifyPr(repo: string, pr: string, branch: string, base: string): string | null {
  let v: { headRefName?: string; baseRefName?: string; isCrossRepository?: boolean };
  try {
    v = JSON.parse(run('gh', ['pr', 'view', pr, '--json', 'headRefName,baseRefName,isCrossRepository'], { cwd: repo }));
  } catch (e) {
    return `could not read PR ${pr}: ${firstLine(e)}`;
  }
  if (v.isCrossRepository) return `PR ${pr} comes from another repository`;
  if (v.headRefName !== branch) return `PR ${pr} is from branch ${String(v.headRefName)}, not ${branch}`;
  if (v.baseRefName !== base) return `PR ${pr} targets ${String(v.baseRefName)}, not ${base}`;
  return null;
}

/**
 * Pushes the task's branch and opens or updates its PR. Returns true when done (or nothing to do), false on a
 * failure, which is logged once and retried on the next pass; it never blocks the task.
 */
export function publishTask(t: Task, cfg: Config): boolean {
  const repo = repoOf(t);
  const branch = String(t.fm.branch ?? '');
  if (!repo || !branch || !cfg.git.open_pr) return true;
  const wt = worktreeOf(t, cfg);
  const dir = fs.existsSync(wt) ? wt : repo;
  let step = 'push';
  try {
    if (!gitOk(dir, 'rev-parse', '--verify', `refs/heads/${branch}`)) throw new Error(`no local branch ${branch}`);
    beforePush(t, cfg, dir);
    pushBranch(dir, branch);
    const base = baseBranch(repo, cfg);
    const gh = (...a: string[]) => run('gh', a, { cwd: repo, long: true }).trim();
    const { title, body } = prText(t, repo);
    step = 'pull request';
    let pr = t.fm.pr ? String(t.fm.pr) : '';
    if (!pr) {
      try {
        pr = gh('pr', 'view', branch, '--json', 'url', '-q', '.url');
      } catch {
        /* none yet */
      }
    }
    if (pr) {
      const bad = verifyPr(repo, pr, branch, base);
      if (bad) {
        appendLogOnce(t.file, `dispatcher refused to use ${bad}`);
        return true; // not retryable: a person has to look
      }
      gh('pr', 'edit', pr, '--title', title, '--body', body);
    } else {
      pr = gh(
        'pr',
        'create',
        '--head',
        branch,
        '--base',
        base,
        '--title',
        title,
        '--body',
        body,
        ...(cfg.git.draft_pr ? ['--draft'] : []),
      )
        .split('\n')
        .pop() as string;
      const bad = verifyPr(repo, pr, branch, base);
      if (bad) {
        appendLogOnce(t.file, `dispatcher created ${pr} but refused to record it: ${bad}`);
        return true;
      }
    }
    if (String(t.fm.pr ?? '') !== pr) {
      setFields(t.file, { pr, updated: ts() });
      appendLog(t.file, `dispatcher pushed ${branch} and recorded the pull request ${pr}`);
    }
    return true;
  } catch (e) {
    appendLogOnce(t.file, `dispatcher could not ${step} for ${branch} (will retry): ${firstLine(e)}`);
    return false;
  }
}

/** Non-blocking twin of `beforePush`. */
export async function beforePushAsync(t: Task, cfg: Config, dir: string): Promise<void> {
  const { failures, committed } = await runFixupsAsync(t, cfg, dir);
  if (committed) appendLog(t.file, 'dispatcher committed the fixups changes as `chore: fixups`');
  for (const f of failures) appendLogOnce(t.file, `fixup failed (pushing anyway): ${f}`);
}

/** Non-blocking twin of `verifyPr`. */
export async function verifyPrAsync(repo: string, pr: string, branch: string, base: string): Promise<string | null> {
  let v: { headRefName?: string; baseRefName?: string; isCrossRepository?: boolean };
  try {
    v = JSON.parse(
      await runAsync('gh', ['pr', 'view', pr, '--json', 'headRefName,baseRefName,isCrossRepository'], { cwd: repo }),
    );
  } catch (e) {
    return `could not read PR ${pr}: ${firstLine(e)}`;
  }
  if (v.isCrossRepository) return `PR ${pr} comes from another repository`;
  if (v.headRefName !== branch) return `PR ${pr} is from branch ${String(v.headRefName)}, not ${branch}`;
  if (v.baseRefName !== base) return `PR ${pr} targets ${String(v.baseRefName)}, not ${base}`;
  return null;
}

/** Non-blocking twin of `publishTask`: the same steps, commands and log lines. */
export async function publishTaskAsync(t: Task, cfg: Config): Promise<boolean> {
  const repo = repoOf(t);
  const branch = String(t.fm.branch ?? '');
  if (!repo || !branch || !cfg.git.open_pr) return true;
  const wt = worktreeOf(t, cfg);
  const dir = fs.existsSync(wt) ? wt : repo;
  let step = 'push';
  try {
    if (!(await gitOkAsync(dir, 'rev-parse', '--verify', `refs/heads/${branch}`)))
      throw new Error(`no local branch ${branch}`);
    await beforePushAsync(t, cfg, dir);
    await pushBranchAsync(dir, branch);
    const base = await baseBranchAsync(repo, cfg);
    const gh = async (...a: string[]) => (await runAsync('gh', a, { cwd: repo, long: true })).trim();
    const { title, body } = prText(t, repo);
    step = 'pull request';
    let pr = t.fm.pr ? String(t.fm.pr) : '';
    if (!pr) {
      try {
        pr = await gh('pr', 'view', branch, '--json', 'url', '-q', '.url');
      } catch {
        /* none yet */
      }
    }
    if (pr) {
      const bad = await verifyPrAsync(repo, pr, branch, base);
      if (bad) {
        appendLogOnce(t.file, `dispatcher refused to use ${bad}`);
        return true; // not retryable: a person has to look
      }
      await gh('pr', 'edit', pr, '--title', title, '--body', body);
    } else {
      pr = (
        await gh(
          'pr',
          'create',
          '--head',
          branch,
          '--base',
          base,
          '--title',
          title,
          '--body',
          body,
          ...(cfg.git.draft_pr ? ['--draft'] : []),
        )
      )
        .split('\n')
        .pop() as string;
      const bad = await verifyPrAsync(repo, pr, branch, base);
      if (bad) {
        appendLogOnce(t.file, `dispatcher created ${pr} but refused to record it: ${bad}`);
        return true;
      }
    }
    if (String(t.fm.pr ?? '') !== pr) {
      setFields(t.file, { pr, updated: ts() });
      appendLog(t.file, `dispatcher pushed ${branch} and recorded the pull request ${pr}`);
    }
    return true;
  } catch (e) {
    appendLogOnce(t.file, `dispatcher could not ${step} for ${branch} (will retry): ${firstLine(e)}`);
    return false;
  }
}
