import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-push-'));
fs.mkdirSync(path.join(root, '.git'));
const control = path.join(root, 'control');
fs.mkdirSync(path.join(control, 'projects'), { recursive: true });
process.env.FACTORY_CONTROL = control;
const { pushBranch } = await import('../src/lib.ts');

const g = (cwd: string, ...a: string[]) =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd, encoding: 'utf8' }).trim();
const remote = path.join(root, 'remote.git');
const work = path.join(root, 'work');
g(root, 'init', '-q', '--bare', remote);
g(root, 'clone', '-q', remote, work);
g(work, 'commit', '-q', '--allow-empty', '-m', 'base');
g(work, 'push', '-q', 'origin', 'HEAD:main');

function diverge(branch: string): void {
  g(work, 'checkout', '-q', '-B', branch);
  g(work, 'commit', '-q', '--allow-empty', '-m', 'one');
  g(work, 'push', '-q', 'origin', branch);
  g(work, 'commit', '-q', '--amend', '--allow-empty', '-m', 'one amended');
}

test('a task branch that diverged is force-pushed with a lease', async () => {
  diverge('task/X-1');
  await pushBranch(work, 'task/X-1');
  assert.equal(g(remote, 'rev-parse', 'task/X-1'), g(work, 'rev-parse', 'HEAD'));
});

test('other branches are never force-pushed', async () => {
  diverge('feature/y');
  await assert.rejects(() => pushBranch(work, 'feature/y'));
});

test('pushBranch with lease false does not force a diverged task branch', async () => {
  diverge('task/X-2');
  await assert.rejects(() => pushBranch(work, 'task/X-2', { lease: false }));
  await pushBranch(work, 'task/X-2');
  assert.equal(g(remote, 'rev-parse', 'task/X-2'), g(work, 'rev-parse', 'HEAD'));
});
