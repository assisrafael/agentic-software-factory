// Gardener lifecycle: budget and time limits block a run, an interrupted run is recovered once, the cost is
// counted, start and end events exist, and secrets in the agent output are redacted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DEFAULTS } from '@software-factory/core';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-gl-'));
process.env.FACTORY_CONTROL = path.join(root, 'control');
fs.mkdirSync(process.env.FACTORY_CONTROL, { recursive: true });
const { runManagedGardener } = await import('../src/agents/gardener-lifecycle.ts');
const { gardenerSpend } = await import('../src/budget.ts');
const { EVENTS, LOGS } = await import('../src/lib.ts');

const sh = (cwd: string, ...a: string[]) => execFileSync('git', ['-C', cwd, ...a], { encoding: 'utf8' }).trim();
const repo = path.join(root, 'repo');
fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
sh(repo, 'init', '-q', '-b', 'main');
sh(repo, 'config', 'user.email', 'a@b.c');
sh(repo, 'config', 'user.name', 'a');
fs.writeFileSync(path.join(repo, 'src', 'a.ts'), 'unused\n');
sh(repo, 'add', '.');
sh(repo, 'commit', '-qm', 'init');

const cfg = () => structuredClone(DEFAULTS) as any;
const common = {
  repo,
  directory: 'src',
  findings: [{ file: 'src/a.ts', line: 1, message: 'unused' }],
  workspace: root,
};
const events = (type: string) =>
  fs
    .readFileSync(EVENTS, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l))
    .filter((e) => e.type === type);
const usage = (inn: number, out: number, cost: number) => ({
  in: inn,
  out,
  cache_read: 0,
  cache_create: 0,
  cost_usd: cost,
});
const branches = () => sh(repo, 'branch', '--list', 'task/*');

test('a run over its token budget is stopped and blocked, with nothing left behind', async () => {
  const c = cfg();
  c.gardener.max_tokens = 100;
  const r = await runManagedGardener({
    ...common,
    cfg: c,
    name: 'g-budget',
    agent: async () => ({ text: 'done', usage: usage(80, 80, 0.5) }),
  });
  assert.equal(r.kind, 'blocked');
  assert.match((r as any).reason, /over the limit of 100/);
  assert.equal(branches(), '');
});

test('a run over its time limit is stopped and blocked', async () => {
  const r = await runManagedGardener({
    ...common,
    cfg: cfg(),
    name: 'g-time',
    maxMinutes: 0.0005,
    agent: () => new Promise(() => {}),
  });
  assert.equal(r.kind, 'blocked');
  assert.match((r as any).reason, /time limit/);
  assert.equal(branches(), '');
});

test('start and end events exist and the cost shows in the accounting', async () => {
  const before = gardenerSpend().usd;
  const r = await runManagedGardener({
    ...common,
    cfg: cfg(),
    name: 'g-ok',
    agent: async () => ({ text: 'nothing to fix', usage: usage(10, 5, 0.25) }),
  });
  assert.equal(r.kind, 'nothing');
  assert.equal(events('gardener_started').filter((e) => e.task === 'g-ok').length, 1);
  const fin = events('gardener_finished').filter((e) => e.task === 'g-ok');
  assert.equal(fin.length, 1);
  assert.equal(fin[0].outcome, 'nothing');
  assert.equal(gardenerSpend().usd - before, 0.25);
});

test('a secret in the agent output is redacted in the log and the summary', async () => {
  const secret = 'ghp_' + 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8';
  const r = await runManagedGardener({
    ...common,
    cfg: cfg(),
    name: 'g-secret',
    agent: async () => `token ${secret} leaked`,
  });
  const log = fs.readFileSync(path.join(LOGS, 'g-secret.log'), 'utf8');
  assert.ok(!log.includes(secret));
  assert.ok(!(r as any).summary.includes(secret));
});

test('an interrupted run is recovered once, not duplicated', async () => {
  const stateDir = path.join(root, 'state');
  const dir = path.join(stateDir, 'gardener-runs');
  fs.mkdirSync(dir, { recursive: true });
  // a leftover worktree and record of a run whose process is gone
  const wt = path.join(root, '.worktrees', 'g-old');
  sh(repo, 'worktree', 'add', '-b', 'task/g-old', wt, 'main');
  fs.writeFileSync(
    path.join(dir, 'repo-src.json'),
    JSON.stringify({ name: 'g-old', repo, directory: 'src', pid: 2 ** 22 + 1, started: 1 }),
  );
  const r = await runManagedGardener({
    ...common,
    cfg: cfg(),
    name: 'g-new',
    stateDir,
    agent: async () => 'nothing',
  });
  assert.equal(r.kind, 'nothing');
  assert.equal(events('gardener_recovered').filter((e) => e.task === 'g-old').length, 1);
  assert.equal(branches(), '');
  assert.deepEqual(fs.readdirSync(dir), []);
});

test('a live run on the same directory is not started again', async () => {
  const stateDir = path.join(root, 'state2');
  const dir = path.join(stateDir, 'gardener-runs');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'repo-src.json'),
    JSON.stringify({ name: 'g-live', repo, directory: 'src', pid: process.ppid, started: 1 }),
  );
  let ran = false;
  const r = await runManagedGardener({
    ...common,
    cfg: cfg(),
    name: 'g-dup',
    stateDir,
    agent: async () => {
      ran = true;
      return 'x';
    },
  });
  assert.equal(r.kind, 'running');
  assert.equal(ran, false);
});

test('a live record with this very process is also running, not recovered', async () => {
  const stateDir = path.join(root, 'state3');
  const dir = path.join(stateDir, 'gardener-runs');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'repo-src.json'),
    JSON.stringify({ name: 'g-self', repo, directory: 'src', pid: process.pid, started: 1 }),
  );
  const r = await runManagedGardener({ ...common, cfg: cfg(), name: 'g-dup2', stateDir, agent: async () => 'x' });
  assert.equal(r.kind, 'running');
});
