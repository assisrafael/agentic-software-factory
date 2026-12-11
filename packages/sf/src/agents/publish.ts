// After a builder's `result` is applied (task in `review`), the engine, not the agent, publishes the branch:
// it pushes, creates the pull request (or updates the one the task has) and records `pr`.

import fs from 'node:fs';
import { redact } from '@software-factory/core';
import type { Config } from '@software-factory/core';
import { run, gitOk, pushBranch, baseBranch, repoOf, worktreeOf, blockedDetail, ts, taskStore } from '../lib.ts';
import type { TaskStore } from '@software-factory/core';
import type { Task } from '../lib.ts';
import { parseSummary } from '../pr-summary.ts';
import type { ParsedSummary } from '../pr-summary.ts';
import { runFixups } from './repocmds.ts';

const firstLine = (e: unknown): string =>
  String((e as { stderr?: unknown } | null)?.stderr || (e instanceof Error ? e.message : e)).split('\n')[0] as string;

const section = (text: string, heading: string): string => {
  const m = new RegExp(`^## ${heading}[ \\t]*\\n([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, 'm').exec(text);
  return (m?.[1] ?? '').trim();
};

/** The pull request title (the task's `# ` heading) and body: Goal, the builder's sections, assumptions, task line. */
export function prText(t: Task, repo: string): { title: string; body: string } {
  void repo;
  const text = fs.readFileSync(t.file, 'utf8');
  const title = /^# (.+)$/m.exec(text)?.[1]?.trim() || t.name;
  const assumptions = section(text, 'Log')
    .split('\n')
    .filter((l) => /^- \S+ \S+ assumption: /.test(l))
    .map((l) => `- ${l.replace(/^- \S+ \S+ assumption: /, '')}`);
  const result = section(text, 'Result');
  const parsed = parseSummary(result);
  // an old or free-form result (before this format) goes whole under "What changed"
  const s: ParsedSummary = 'ok' in parsed ? parsed.ok : { 'What changed': result || '(no result text)' };
  const id = /^[A-Z]{2,6}-\d{4}/.exec(t.name)?.[0] ?? t.name;
  const fixes = /^https:\/\/github\.com\/[^/\s]+\/[^/\s]+\/issues\/\d+$/.exec(String(t.fm.issue ?? '').trim())?.[0];
  const body = [
    '## Goal',
    '',
    section(text, 'Goal') || '(no goal text)',
    '',
    '## What changed',
    '',
    s['What changed'] ?? '',
    '',
    '## How it was checked',
    '',
    s['How it was checked'] || '(not reported)',
    ...(s['Notes for the reviewer'] ? ['', '## Notes for the reviewer', '', s['Notes for the reviewer']] : []),
    ...(assumptions.length ? ['', '## Assumptions', '', ...assumptions] : []),
    '',
    '## Task',
    '',
    `${id}: ${title}`,
    ...(fixes ? ['', `Fixes ${fixes}`] : []),
  ].join('\n');
  return { title, body: redact(body) };
}

export async function beforePush(t: Task, cfg: Config, dir: string, store: TaskStore = taskStore): Promise<void> {
  const { failures, committed } = await runFixups(t, cfg, dir);
  if (committed) store.appendLog(t.file, 'dispatcher committed the fixups changes as `chore: fixups`');
  for (const f of failures) store.appendLogOnce(t.file, `fixup failed (pushing anyway): ${f}`);
}

export async function verifyPr(repo: string, pr: string, branch: string, base: string): Promise<string | null> {
  let v: { headRefName?: string; baseRefName?: string; isCrossRepository?: boolean };
  try {
    v = JSON.parse(
      await run('gh', ['pr', 'view', pr, '--json', 'headRefName,baseRefName,isCrossRepository'], { cwd: repo }),
    );
  } catch (e) {
    return `could not read PR ${pr}: ${firstLine(e)}`;
  }
  if (v.isCrossRepository) return `PR ${pr} comes from another repository`;
  if (v.headRefName !== branch) return `PR ${pr} is from branch ${String(v.headRefName)}, not ${branch}`;
  if (v.baseRefName !== base) return `PR ${pr} targets ${String(v.baseRefName)}, not ${base}`;
  return null;
}

export async function publishTask(t: Task, cfg: Config, store: TaskStore = taskStore): Promise<boolean> {
  const repo = repoOf(t);
  const branch = String(t.fm.branch ?? '');
  if (!repo || !branch || !cfg.git.open_pr) return true;
  const wt = worktreeOf(t, cfg);
  const dir = fs.existsSync(wt) ? wt : repo;
  let step = 'git push';
  try {
    if (!(await gitOk(dir, 'rev-parse', '--verify', `refs/heads/${branch}`)))
      throw new Error(`no local branch ${branch}`);
    await beforePush(t, cfg, dir);
    await pushBranch(dir, branch);
    const base = await baseBranch(repo, cfg);
    const gh = async (...a: string[]) => (await run('gh', a, { cwd: repo, long: true })).trim();
    const { title, body } = prText(t, repo);
    step = 'gh pr view';
    let pr = t.fm.pr ? String(t.fm.pr) : '';
    if (!pr) {
      try {
        pr = await gh('pr', 'view', branch, '--json', 'url', '-q', '.url');
      } catch {
        /* none yet */
      }
    }
    if (pr) {
      const bad = await verifyPr(repo, pr, branch, base);
      if (bad) {
        store.appendLogOnce(t.file, `dispatcher refused to use ${bad}`);
        return true; // not retryable: a person has to look
      }
      step = 'gh pr edit';
      await gh('pr', 'edit', pr, '--title', title, '--body', body);
    } else {
      step = 'gh pr create';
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
      const bad = await verifyPr(repo, pr, branch, base);
      if (bad) {
        store.appendLogOnce(t.file, `dispatcher created ${pr} but refused to record it: ${bad}`);
        return true;
      }
    }
    if (Number(t.fm.publish_failures) > 0) store.setFields(t.file, { publish_failures: 0 });
    if (String(t.fm.pr ?? '') !== pr) {
      store.setFields(t.file, { pr, updated: ts() });
      store.appendLog(t.file, `dispatcher pushed ${branch} and recorded the pull request ${pr}`);
    }
    return true;
  } catch (e) {
    const n = (Number(t.fm.publish_failures) || 0) + 1;
    const err = firstLine(e);
    // the same error is logged once per task (appendLogOnce), not once per pass
    store.appendLogOnce(t.file, `dispatcher could not publish ${branch}: \`${step}\` failed (will retry): ${err}`);
    if (n >= cfg.recovery.max_retries) {
      const why = `publishing ${branch} failed ${n} times; \`${step}\` keeps failing: ${err}`;
      store.setFields(t.file, {
        status: 'blocked',
        blocked_reason: 'publish_failed',
        blocked_detail: blockedDetail(why),
        publish_failures: 0,
        updated: ts(),
      });
      store.appendLog(t.file, why);
      return true; // the task is blocked now; the finished builder's record can go
    }
    store.setFields(t.file, { publish_failures: n });
    return false;
  }
}
