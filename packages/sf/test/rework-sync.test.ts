// The base branch is merged into the task's branch before a rework builder starts (recovery.sync_base_before_rework).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DEFAULTS } from '@software-factory/core';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-rework-sync-'));
const control = path.join(root, 'control');
const ws = path.join(root, 'ws');
fs.mkdirSync(path.join(control, '.dispatcher'), { recursive: true });
fs.mkdirSync(ws);
process.env.FACTORY_CONTROL = control;
process.env.FACTORY_WORKSPACE = ws;
const fake = path.join(root, 'fake-claude');
fs.writeFileSync(fake, '#!/bin/sh\nexit 0\n', { mode: 0o755 });

const rs = await import('../src/rework-sync.ts');
const lib = await import('../src/lib.ts');
type Task = import('../src/lib.ts').Task;

const g = (cwd: string, ...a: string[]) =>
  execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' }).trim();
const cfgOf = (on = true) => {
  const c = structuredClone(DEFAULTS);
  c.recovery.sync_base_before_rework = on;
  c.workers.claude_command = fake;
  return c;
};

// A repo on main and a task branch with a worktree; the base then moves on `file` (b = clean, a = conflict).
function mk(name: string, file: 'a' | 'b' | null, fm: Record<string, unknown> = { rework_round: 1 }) {
  const repo = path.join(root, name);
  fs.mkdirSync(repo);
  g(repo, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(repo, 'a'), 'base\n');
  g(repo, 'add', '.');
  g(repo, 'commit', '-q', '-m', 'base');
  const branch = `task/${name}`;
  const wt = path.resolve(ws, DEFAULTS.git.worktree_dir, name);
  fs.mkdirSync(path.dirname(wt), { recursive: true });
  g(repo, 'worktree', 'add', '-q', '-b', branch, wt);
  fs.writeFileSync(path.join(wt, 'a'), 'task\n');
  g(wt, 'commit', '-q', '-am', 'task work');
  if (file) {
    fs.writeFileSync(path.join(repo, file), 'main\n');
    g(repo, 'add', '.');
    g(repo, 'commit', '-q', '-m', 'main moved');
  }
  const fmText = Object.entries({ status: 'todo', repo, branch, ...fm })
    .map(([k, v]) => `${k}: ${v}`)
    .join('\n');
  const file2 = path.join(control, `${name}.md`);
  fs.writeFileSync(file2, `---\n${fmText}\n---\n\n# T\n\n## Log\n`);
  const t = { name, file: file2, fm: { status: 'todo', repo, branch, ...fm } } as unknown as Task;
  return { repo, wt, t };
}
const say = () => {};
const count = (wt: string) => Number(g(wt, 'rev-list', '--count', 'HEAD'));

test('clean merge: the worktree holds the base tip, nothing is pushed', async () => {
  const { repo, wt, t } = mk('clean', 'b');
  const before = count(wt);
  assert.equal(await rs.syncBaseBeforeRework(t, cfgOf(), say), 'go');
  g(wt, 'merge-base', '--is-ancestor', 'main', 'HEAD'); // throws unless main is in the branch
  assert.equal(count(wt), before + 2); // main's commit plus the merge commit
  assert.match(fs.readFileSync(t.file, 'utf8'), /merged main into the branch before the rework builder/);
  assert.equal(g(repo, 'remote'), ''); // no remote exists: the step never pushes
});

test('already up to date: no merge, no extra commit', async () => {
  const { wt, t } = mk('uptodate', null);
  const before = g(wt, 'rev-parse', 'HEAD');
  assert.equal(await rs.syncBaseBeforeRework(t, cfgOf(), say), 'go');
  assert.equal(g(wt, 'rev-parse', 'HEAD'), before);
  assert.doesNotMatch(fs.readFileSync(t.file, 'utf8'), /before the rework builder/);
  // merged once, a second call changes nothing
  const m = mk('twice', 'b');
  await rs.syncBaseBeforeRework(m.t, cfgOf(), say);
  const tip = g(m.wt, 'rev-parse', 'HEAD');
  assert.equal(await rs.syncBaseBeforeRework(m.t, cfgOf(), say), 'go');
  assert.equal(g(m.wt, 'rev-parse', 'HEAD'), tip);
});

test('conflict: a resolver starts, the builder waits, no round counter changes', async () => {
  const { wt, t } = mk('conflict', 'a', { rework_round: 1, ci_round: 1, conflict_round: 2 });
  assert.equal(await rs.syncBaseBeforeRework(t, cfgOf(), say), 'wait');
  assert.ok(fs.existsSync(path.join(g(wt, 'rev-parse', '--absolute-git-dir'), 'MERGE_HEAD')));
  const text = fs.readFileSync(t.file, 'utf8');
  assert.match(text, /started a resolver \(no round counted\)/);
  for (const k of ['rework_round: 1', 'ci_round: 1', 'conflict_round: 2']) assert.match(text, new RegExp(k));
  assert.match(text, /rework_sync_tries: 1/);
  // while the resolver record exists the builder keeps waiting
  assert.equal(await rs.syncBaseBeforeRework(t, cfgOf(), say), 'wait');
});

test('opt-out and first start: unchanged', async () => {
  const off = mk('off', 'b');
  const tip = g(off.wt, 'rev-parse', 'HEAD');
  assert.equal(await rs.syncBaseBeforeRework(off.t, cfgOf(false), say), 'go');
  assert.equal(g(off.wt, 'rev-parse', 'HEAD'), tip);
  const first = mk('first', 'b', {});
  const tip2 = g(first.wt, 'rev-parse', 'HEAD');
  assert.equal(await rs.syncBaseBeforeRework(first.t, cfgOf(), say), 'go');
  assert.equal(g(first.wt, 'rev-parse', 'HEAD'), tip2);
});

test('the setting defaults to true', () => {
  assert.equal(DEFAULTS.recovery.sync_base_before_rework, true);
  void lib;
});
