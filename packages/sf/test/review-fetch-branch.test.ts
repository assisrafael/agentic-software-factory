// A task in review whose branch exists only on origin is fetched and reviewed; one whose branch is nowhere is
// blocked as `branch_gone`; a skip for another reason leaves one Log line.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DEFAULTS } from '@software-factory/core';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-fetchbr-'));
fs.mkdirSync(path.join(root, '.git'));
const control = path.join(root, 'control');
const tasksDir = path.join(control, 'projects/p/tasks');
fs.mkdirSync(tasksDir, { recursive: true });
fs.mkdirSync(path.join(control, '.dispatcher'), { recursive: true });
fs.writeFileSync(
  path.join(control, 'projects/p/project.md'),
  '---\nid: P\nstatus: active\npriority: medium\n---\n# p\n',
);
process.env.FACTORY_CONTROL = control;
const bin = path.join(root, 'bin');
fs.mkdirSync(bin);
const fake = path.join(bin, 'fake-claude');
fs.writeFileSync(fake, '#!/bin/sh\nexit 0\n', { mode: 0o755 });
process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;

const lib = await import('../src/lib.ts');
const { startReviews } = await import('../src/agents/reviewer.ts');

const g = (cwd: string, ...a: string[]) =>
  execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' }).trim();
const origin = path.join(root, 'origin.git');
fs.mkdirSync(origin);
g(origin, 'init', '-q', '--bare', '-b', 'main');
const repo = path.join(root, '.repos', 'app');
fs.mkdirSync(repo, { recursive: true });
g(repo, 'init', '-q', '-b', 'main');
g(repo, 'commit', '-q', '--allow-empty', '-m', 'base');
g(repo, 'remote', 'add', 'origin', origin);
g(repo, 'push', '-q', 'origin', 'main');

const cfg = () => {
  const c = structuredClone(DEFAULTS) as any;
  c.workers.claude_command = fake;
  c.reviewer.enabled = true;
  return c;
};
const act: any = (fn: () => void) => fn();
let n = 0;
const mkTask = (extra = '') => {
  const name = `P-000${++n}-t`;
  const branch = `task/${name}`;
  const file = path.join(tasksDir, `${name}.md`);
  fs.writeFileSync(
    file,
    `---\nstatus: review\nrepo: ${repo}\nbranch: ${branch}\n${extra}---\n\n# t\n\n## Goal\ng\n\n## Log\n`,
  );
  return { name, branch, file };
};
const read = (f: string) => fs.readFileSync(f, 'utf8');

test('a branch only on origin is fetched and gets a reviewer', async () => {
  const t = mkTask();
  g(repo, 'branch', t.branch);
  g(repo, 'commit', '-q', '--allow-empty', '-m', 'work'); // keep main moving; the branch tip stays at base
  g(repo, 'push', '-q', 'origin', t.branch);
  g(repo, 'branch', '-D', t.branch);
  assert.equal(g(repo, 'branch', '--list', t.branch), '');
  await startReviews(cfg(), () => {}, act, false, { left: 1 });
  assert.notEqual(g(repo, 'branch', '--list', t.branch), '');
  assert.ok(lib.readRecord('reviewers', t.name));
  assert.match(read(t.file), /fetched it from origin/);
});

test('a branch nowhere blocks the task as branch_gone', async () => {
  const t = mkTask();
  await startReviews(cfg(), () => {}, act, false, { left: 1 });
  const text = read(t.file);
  assert.match(text, /status: blocked/);
  assert.match(text, /blocked_reason: branch_gone/);
  assert.match(text, /exists neither locally nor on origin/);
  assert.equal(lib.readRecord('reviewers', t.name), null);
});

test('a skip for waiting CI logs its reason once', async () => {
  const t = mkTask('pr: 5\nci_state: pending\n');
  g(repo, 'branch', t.branch);
  for (let i = 0; i < 3; i++) await startReviews(cfg(), () => {}, act, false, { left: 1 });
  const lines = read(t.file)
    .split('\n')
    .filter((l) => l.includes('waiting for green CI'));
  assert.equal(lines.length, 1);
});
