// The gardener run: a fake agent in a task worktree, the prompt, the limits and the worktree's fate.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DEFAULTS } from '@software-factory/core';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-gr-'));
process.env.FACTORY_CONTROL = path.join(root, 'control');
fs.mkdirSync(process.env.FACTORY_CONTROL, { recursive: true });
const { runGardener, gardenerPrompt, isForbidden } = await import('../src/agents/gardener.ts');

const sh = (cwd: string, ...a: string[]) => execFileSync('git', ['-C', cwd, ...a], { encoding: 'utf8' }).trim();
const repo = path.join(root, 'repo');
fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
sh(repo, 'init', '-q', '-b', 'main');
sh(repo, 'config', 'user.email', 'a@b.c');
sh(repo, 'config', 'user.name', 'a');
fs.writeFileSync(path.join(repo, 'src', 'a.ts'), 'unused\n');
fs.writeFileSync(path.join(repo, 'package.json'), '{}\n');
sh(repo, 'add', '.');
sh(repo, 'commit', '-qm', 'init');

const cfg = () => structuredClone(DEFAULTS) as any;
const findings = [{ tool: 'lint', file: 'src/a.ts', line: 1, message: 'unused variable' }];
const base = { repo, directory: 'src', findings, workspace: root };
const commitIn = (cwd: string, file: string, text: string) => {
  fs.writeFileSync(path.join(cwd, file), text);
  sh(cwd, 'add', '.');
  sh(cwd, 'commit', '-qm', 'fix: unused variable (lint src/a.ts:1)');
};

test('a fake agent that fixes the findings leaves a commit in a kept worktree', async () => {
  let prompt = '';
  const r = await runGardener({
    ...base,
    cfg: cfg(),
    name: 'garden-1',
    agent: async ({ prompt: p, cwd }) => {
      prompt = p;
      commitIn(cwd, 'src/a.ts', 'used\n');
      return 'fixed 1 finding';
    },
  });
  assert.equal(r.kind, 'committed');
  if (r.kind !== 'committed') return;
  assert.equal(r.branch, 'task/garden-1');
  assert.deepEqual(r.files, ['src/a.ts']);
  assert.ok(fs.existsSync(r.worktree));
  assert.equal(sh(r.worktree, 'rev-parse', 'HEAD'), r.commit);
  assert.match(sh(r.worktree, 'log', '-1', '--format=%B'), /Factory-Task: garden-1/);
  assert.match(sh(r.worktree, 'log', '-1', '--format=%B'), /Factory-Agent: gardener/);
  assert.equal(fs.readFileSync(path.join(repo, 'src', 'a.ts'), 'utf8'), 'unused\n'); // main checkout untouched
  assert.match(prompt, /unused variable/);
  assert.match(prompt, /src\/a\.ts:1/);
  assert.match(prompt, /rules[\\/]gardener\.md/);
  assert.match(prompt, /Directory to tidy: src/);
});

test('a run that changes nothing removes its worktree and branch', async () => {
  const r = await runGardener({
    ...base,
    cfg: cfg(),
    name: 'garden-2',
    agent: async () => 'nothing to do',
  });
  assert.equal(r.kind, 'nothing');
  assert.ok(!fs.existsSync(path.join(root, '.worktrees', 'garden-2')));
  assert.equal(sh(repo, 'branch', '--list', 'task/garden-2'), '');
});

test('a commit outside the directory or on a forbidden path is dropped', async () => {
  const out = await runGardener({
    ...base,
    cfg: cfg(),
    name: 'garden-3',
    agent: async ({ cwd }) => (commitIn(cwd, 'package.json', '{"a":1}\n'), 'x'),
  });
  assert.equal(out.kind, 'rejected');
  const outside = await runGardener({
    ...base,
    cfg: cfg(),
    name: 'garden-4',
    agent: async ({ cwd }) => (commitIn(cwd, 'other.ts', 'x\n'), 'x'),
  });
  assert.equal(outside.kind, 'rejected');
  assert.ok(!fs.existsSync(path.join(root, '.worktrees', 'garden-4')));
});

test('a commit over the file limit is dropped; uncommitted changes keep the worktree', async () => {
  const c = cfg();
  c.gardener.max_files = 1;
  const over = await runGardener({
    ...base,
    cfg: c,
    name: 'garden-5',
    agent: async ({ cwd }) => (commitIn(cwd, 'src/a.ts', 'a\n'), commitIn(cwd, 'src/b.ts', 'b\n'), 'x'),
  });
  assert.equal(over.kind, 'rejected');
  const dirty = await runGardener({
    ...base,
    cfg: cfg(),
    name: 'garden-6',
    agent: async ({ cwd }) => (fs.writeFileSync(path.join(cwd, 'src', 'a.ts'), 'edit\n'), 'x'),
  });
  assert.equal(dirty.kind, 'rejected');
  assert.ok(fs.existsSync(path.join(root, '.worktrees', 'garden-6')));
});

test('an agent that throws is a failure and leaves no worktree; forbidden globs work', async () => {
  const r = await runGardener({
    ...base,
    cfg: cfg(),
    name: 'garden-7',
    agent: async () => {
      throw new Error('boom');
    },
  });
  assert.deepEqual(r, { kind: 'failed', error: 'boom' });
  assert.ok(!fs.existsSync(path.join(root, '.worktrees', 'garden-7')));
  assert.ok(isForbidden('src/gen/x.ts', ['src/gen/**']));
  assert.ok(isForbidden('.github/workflows/ci.yml'));
  assert.ok(!isForbidden('src/a.ts'));
  assert.match(
    gardenerPrompt({
      directory: '.',
      findings,
      wt: 'w',
      repo,
      branch: 'b',
      cfg: cfg(),
      name: 'n',
    }),
    /at most 5 files/,
  );
});

test('a rename into a forbidden path is rejected, not hidden by rename detection', async () => {
  const out = await runGardener({
    ...base,
    cfg: cfg(),
    name: 'garden-8',
    agent: async ({ cwd }) => {
      fs.mkdirSync(path.join(cwd, '.github'), { recursive: true });
      sh(cwd, 'mv', 'src/a.ts', '.github/a.ts');
      sh(cwd, 'add', '.');
      sh(cwd, 'commit', '-qm', 'fix: unused variable (lint src/a.ts:1)');
      return 'x';
    },
  });
  assert.equal(out.kind, 'rejected');
});

test('a change that fails a repo check is rejected and its worktree removed', async () => {
  const c = cfg();
  c.gardener.checks = { repo: ['pnpm test'] };
  const out = await runGardener({
    ...base,
    cfg: c,
    name: 'garden-chk',
    checkDeps: { exec: async () => Promise.reject(new Error('tests red')), checkout: async () => {} },
    agent: async ({ cwd }) => (commitIn(cwd, 'src/a.ts', 'used2\n'), 'x'),
  });
  assert.equal(out.kind, 'rejected');
  if (out.kind === 'rejected') assert.match(out.reason, /check failed: pnpm test/);
  assert.ok(!fs.existsSync(path.join(root, '.worktrees', 'garden-chk')));
});
