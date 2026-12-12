// Publishing a gardener run: a committed run makes one G task and one pull request citing the findings; a run
// with nothing to fix makes neither. The agent and the push/pull request step are fakes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DEFAULTS } from '@software-factory/core';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-gp-'));
process.env.FACTORY_CONTROL = path.join(root, 'control');
fs.mkdirSync(process.env.FACTORY_CONTROL, { recursive: true });
const { runGardener } = await import('../src/agents/gardener.ts');
const { publishGardenerRun } = await import('../src/agents/gardener-publish.ts');
const { prText } = await import('../src/agents/publish.ts');
const { taskStore, listTasks, WITH_GARDENER } = await import('../src/lib.ts');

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
const findings = [{ tool: 'lint', file: 'src/a.ts', line: 1, message: 'unused variable' }];
const common = { repo, directory: 'src', findings, workspace: root };
const gardenerTasks = () => listTasks(WITH_GARDENER).filter((t: any) => t.source === 'gardener');

test('a committed run creates one G task linked to one pull request that cites the findings', async () => {
  const outcome = await runGardener({
    ...common,
    cfg: cfg(),
    name: 'garden-1',
    agent: async ({ cwd }) => {
      fs.writeFileSync(path.join(cwd, 'src/a.ts'), 'used\n');
      sh(cwd, 'add', '.');
      sh(cwd, 'commit', '-qm', 'fix: unused variable (lint src/a.ts:1)');
      return 'fixed 1 finding';
    },
  });
  const calls: string[] = [];
  let body = '';
  const r = await publishGardenerRun({
    ...common,
    outcome,
    dirHash: 'abc123',
    cfg: cfg(),
    publish: async (t, _cfg, store) => {
      calls.push(t.name);
      body = prText(t, repo).body;
      store!.setFields(t.file, { pr: 'https://example.test/pr/1' });
      return true;
    },
  });
  assert.equal(r.kind, 'published');
  if (r.kind !== 'published') return;
  assert.match(r.task, /^G00001-/);
  assert.equal(r.pr, 'https://example.test/pr/1');
  assert.deepEqual(calls, [r.task]);
  assert.equal(gardenerTasks().length, 1);
  const t = taskStore.read(r.file, null, 'gardener');
  assert.equal(t.fm.status, 'review');
  assert.equal(t.fm.merge, 'manual');
  assert.equal(t.fm.branch, 'task/garden-1');
  assert.equal(t.fm.dir_hash, 'abc123');
  assert.match(body, /\[lint\] src\/a\.ts:1: unused variable/);
  assert.ok(fs.existsSync(path.join(root, '.worktrees', r.task)), 'worktree moved to the task path');
});

test('a run with nothing to fix creates no task and no pull request', async () => {
  const before = gardenerTasks().length;
  const outcome = await runGardener({ ...common, cfg: cfg(), name: 'garden-2', agent: async () => 'nothing' });
  let published = false;
  const r = await publishGardenerRun({
    ...common,
    outcome,
    dirHash: 'abc123',
    cfg: cfg(),
    publish: async () => ((published = true), true),
  });
  assert.equal(r.kind, 'none');
  assert.equal(published, false);
  assert.equal(gardenerTasks().length, before);
});
