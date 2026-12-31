import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DEFAULTS } from '@software-factory/core';
import type { Task } from '../src/lib.ts';

const control = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-agents-'));
process.env.FACTORY_CONTROL = control;
const { worktreePlan, builderExitDecision, timeoutDecision, workerPrompt } = await import('../src/agents/builder.ts');
const { reviewOutcome, reviewPrompt, checksLine } = await import('../src/agents/reviewer.ts');
const { incoming, resolverPrompt } = await import('../src/agents/resolver.ts');

const cfg = () => structuredClone(DEFAULTS);
const task = (fm: Record<string, unknown>) => ({ name: 'T-1', file: '/x/T-1.md', fm }) as unknown as Task;
const git = (cwd: string, ...a: string[]) => execFileSync('git', ['-C', cwd, ...a], { encoding: 'utf8' }).trim();

test('worktreePlan: branch prefix and worktree dir from config', async () => {
  const c = cfg();
  const p = worktreePlan('/ws', c, 'SF-0001-x');
  assert.equal(p.branch, `${c.git.branch_prefix}SF-0001-x`);
  assert.equal(p.wt, '/ws/.worktrees/SF-0001-x');
  c.git.branch_prefix = 'feat/';
  c.git.worktree_dir = '/abs/wt';
  assert.deepEqual(worktreePlan('/ws', c, 'a'), { branch: 'feat/a', wt: '/abs/wt/a' });
});

test('builderExitDecision: retry only transient/crash failures with retries left', async () => {
  const c = cfg();
  c.recovery.enabled = true;
  c.recovery.max_retries = 2;
  assert.equal(builderExitDecision({ kind: 'transient', message: '' }, c, task({})), 'retry');
  assert.equal(builderExitDecision({ kind: 'crash', message: '' }, c, task({ retries: 1 })), 'retry');
  assert.equal(builderExitDecision({ kind: 'crash', message: '' }, c, task({ retries: 2 })), 'blocked');
  assert.equal(builderExitDecision({ kind: 'error', message: '' }, c, task({})), 'blocked');
  c.recovery.enabled = false;
  assert.equal(builderExitDecision({ kind: 'transient', message: '' }, c, task({})), 'blocked');
});

test('timeoutDecision: a timeout that overlapped a frozen-box gap is retried, within the retry limit', async () => {
  const c = cfg();
  c.recovery.enabled = true;
  c.recovery.max_retries = 2;
  assert.equal(timeoutDecision({ frozen_ms: 3600e3 }, c, task({})), 'retry');
  assert.equal(timeoutDecision({ frozen_ms: 3600e3 }, c, task({ retries: 1 })), 'retry');
  assert.equal(timeoutDecision({ frozen_ms: 3600e3 }, c, task({ retries: 2 })), 'blocked', 'retries used up');
  assert.equal(timeoutDecision({}, c, task({})), 'blocked', 'no gap: blocks as before');
  assert.equal(timeoutDecision({ frozen_ms: 0 }, c, task({})), 'blocked');
  c.recovery.enabled = false;
  assert.equal(timeoutDecision({ frozen_ms: 3600e3 }, c, task({})), 'blocked');
});

test('workerPrompt: repo, rework, resume and no-repo variants', async () => {
  const c = cfg();
  const base = { repo: '/r', branch: 'task/T-1', base_sha: 'abc' };
  c.workers.model = 'sonnet';
  c.workers.effort = 'medium';
  const p = workerPrompt(task(base), c, '/wt');
  assert.match(p, /worktree at \/wt on branch task\/T-1, based on abc/);
  assert.doesNotMatch(p, /rework round|resuming/);
  assert.match(workerPrompt(task({ ...base, rework_round: 2 }), c, '/wt'), /rework round 2/);
  assert.match(workerPrompt({ ...task(base), resuming: true } as Task, c, '/wt'), /paused and is resuming/);
  assert.match(p, /Factory-Task: T-1/);
  assert.match(p, /trailers are automatic/);
  assert.match(p, /Factory-Agent: builder; model=sonnet; effort=medium/);
  assert.match(workerPrompt(task({}), c, null), /no repo/);
});

test('reviewOutcome: verdict handling', async () => {
  assert.equal(reviewOutcome('approved', false, 0, 2), 'approved');
  assert.equal(reviewOutcome('approved', true, 0, 2), 'failed');
  assert.equal(reviewOutcome('changes_requested', false, 1, 2), 'rework');
  assert.equal(reviewOutcome('changes_requested', false, 2, 2), 'blocked');
  assert.equal(reviewOutcome('changes_requested', true, 0, 2), 'failed');
  for (const v of ['', 'pending', 'failed', 'bogus']) assert.equal(reviewOutcome(v, false, 0, 2), 'failed');
});

test('reviewPrompt: round number and check mode', async () => {
  const c = cfg();
  const t = task({ branch: 'b', base_sha: 'abc', rework_round: 1 });
  assert.match(reviewPrompt(t, c, 'deadbeef'), /review round 2\./);
  assert.match(reviewPrompt(t, c, 'deadbeef'), /tip deadbeef/);
  c.reviewer.run_checks = 'never';
  assert.match(reviewPrompt(t, c, 'x'), /do not run the repository's tests/);
});

test('reviewPrompt: run_checks modes with and without green CI', async () => {
  const t = task({ branch: 'b', base_sha: 'abc' });
  const ci = ['typecheck', 'test'];
  const p = (mode: any, passed: string[] | null) => {
    const c = cfg();
    c.reviewer.run_checks = mode;
    return reviewPrompt(t, c, 'x', passed);
  };
  assert.match(p('when_no_ci', ci), /CI already passed on this exact tip \(typecheck, test\)/);
  assert.match(p('when_no_ci', ci), /Do not re-run/);
  assert.match(p('when_no_ci', null), /run the repository's tests, typecheck and lint/);
  assert.match(p('always', ci), /run the repository's tests, typecheck and lint/);
  assert.doesNotMatch(p('always', ci), /CI already passed/);
  assert.match(p('never', ci), /do not run the repository's tests/);
  assert.match(p('never', null), /do not run the repository's tests/);
  assert.match(checksLine('when_no_ci', null), /^2\. Checks: run/);
});

test('incoming + resolverPrompt against a temp git repo', async () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-agents-repo-'));
  git(repo, 'init', '-q', '-b', 'main');
  git(repo, 'config', 'user.email', 't@example.com');
  git(repo, 'config', 'user.name', 'Tester');
  git(repo, 'config', 'commit.gpgsign', 'false');
  fs.writeFileSync(path.join(repo, 'a.txt'), '1\n');
  git(repo, 'add', '.');
  git(repo, 'commit', '-q', '-m', 'init');
  git(repo, 'checkout', '-q', '-b', 'task/x');
  fs.writeFileSync(path.join(repo, 'b.txt'), 'b\n');
  git(repo, 'add', '.');
  git(repo, 'commit', '-q', '-m', 'task work');
  git(repo, 'checkout', '-q', 'main');
  fs.writeFileSync(path.join(repo, 'a.txt'), '2\n');
  git(repo, 'commit', '-q', '-am', 'landed on main');
  const inc = await incoming(repo, 'main', 'task/x');
  assert.equal(inc.mb, git(repo, 'merge-base', 'main', 'task/x'));
  assert.match(inc.log, /Tester: landed on main/);
  assert.doesNotMatch(inc.log, /task work/);
  assert.deepEqual(await incoming(repo, 'nope', 'task/x'), { mb: '?', log: '(unavailable)' });
  const rc = cfg();
  rc.workers.model = 'sonnet';
  rc.workers.effort = 'medium';
  const p = resolverPrompt(task({ branch: 'task/x', repo }), rc, 'main', ['a.txt'], 'tip1', inc);
  assert.match(p, /Conflicted files: a\.txt\./);
  assert.match(p, /Factory-Task: T-1/);
  assert.match(p, /Factory-Agent: resolver; model=sonnet; effort=medium/);
  assert.match(p, /landed on main/);
  assert.match(p, /generated files/);
  assert.match(p, /\*\*\/dist\/\*\*/);
  assert.match(p, /regenerate it with the repository's own documented command/);
  assert.match(p, /no documented command, or it fails, run `git merge --abort`/);
});

test('builder rules name the exact assumption and decision prefixes; the prompt only gives the setting', async () => {
  const rules = fs.readFileSync(new URL('../rules/builder.md', import.meta.url), 'utf8');
  assert.match(rules, /sf-builder assumption/);
  assert.match(rules, /`assumption: <text>`/);
  assert.match(rules, /sf-builder decision/);
  assert.match(rules, /`decision: <text>`/);
  const p = workerPrompt(task({ status: 'doing' }), cfg(), '/wt');
  assert.match(p, /on_ambiguity is assume/);
  assert.doesNotMatch(p, /`assumption: <text>`/);
});
