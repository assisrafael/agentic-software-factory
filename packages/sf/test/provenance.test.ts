import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

// @ts-expect-error plain ESM script without types
const { checkCommits, taskOfBranch } = await import('../../../scripts/check-provenance.mjs');
const script = path.resolve(import.meta.dirname, '../../../scripts/check-provenance.mjs');

const msg = (task?: string) =>
  `Do a thing\n\nbody\n${task ? `\nFactory-Task: ${task}\nFactory-Agent: builder; model=sonnet; effort=medium\n` : ''}`;

test('taskOfBranch: only task/* branches', () => {
  assert.equal(taskOfBranch('task/GOV-0007-x'), 'GOV-0007-x');
  assert.equal(taskOfBranch('main'), null);
  assert.equal(taskOfBranch('feature/task/x'), null);
});

test('checkCommits: with, without and wrong trailer', () => {
  const b = 'task/GOV-0007-x';
  assert.deepEqual(checkCommits(b, [{ sha: 'aaaaaaaa', message: msg('GOV-0007-x') }]), []);
  assert.match(checkCommits(b, [{ sha: 'bbbbbbbb', message: msg() }])[0], /^bbbbbbb: missing trailer/);
  assert.match(checkCommits(b, [{ sha: 'cccccccc', message: msg('GOV-0001-y') }])[0], /expected "GOV-0007-x"/);
  assert.deepEqual(checkCommits('main', [{ sha: 'dddddddd', message: msg() }]), []);
  // a trailer-looking line in the body (not the last block) does not count
  assert.equal(checkCommits(b, [{ sha: 'eeeeeeee', message: 'x\n\nFactory-Task: GOV-0007-x\n\nmore text' }]).length, 1);
});

test('script: git range, merge commits skipped, other branches skipped', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-prov-'));
  const g = (...a: string[]) =>
    execFileSync('git', ['-C', d, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' }).trim();
  g('init', '-q', '-b', 'main');
  g('commit', '-q', '--allow-empty', '-m', 'base');
  const base = g('rev-parse', 'HEAD');
  g('checkout', '-q', '-b', 'task/T-1');
  g('commit', '-q', '--allow-empty', '-m', 'ok', '--trailer', 'Factory-Task: T-1');
  const run = (branch: string) => {
    try {
      execFileSync('node', [script, branch, base, 'HEAD'], { cwd: d, encoding: 'utf8', stdio: 'pipe' });
      return 0;
    } catch (e) {
      return (e as { status: number }).status;
    }
  };
  assert.equal(run('task/T-1'), 0);
  g('commit', '-q', '--allow-empty', '-m', 'bad');
  assert.equal(run('task/T-1'), 1);
  assert.equal(run('other'), 0);
  g('commit', '-q', '--amend', '--allow-empty', '-m', 'wrong', '--trailer', 'Factory-Task: T-2');
  assert.equal(run('task/T-1'), 1);
});
