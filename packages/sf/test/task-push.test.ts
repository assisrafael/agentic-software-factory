import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-tpush-'));
const control = path.join(root, 'control');
const remote = path.join(root, 'remote.git');
const work = path.join(root, 'work');
const g = (cwd: string, ...a: string[]) =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd, encoding: 'utf8' }).trim();
g(root, 'init', '-q', '--bare', remote);
g(root, 'clone', '-q', remote, work);
g(work, 'commit', '-q', '--allow-empty', '-m', 'base');
g(work, 'push', '-q', 'origin', 'HEAD:main');

const w = (rel: string, text: string) => {
  const f = path.join(control, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, text);
};
w('config.yml', '');
w('projects/alpha/project.md', '---\nid: AL\nstatus: active\npriority: high\n---\n# Alpha\n\n## Goal\nX.\n');
const task = (n: number, branch: string) =>
  w(
    `projects/alpha/tasks/AL-000${n}-t.md`,
    `---\nstatus: review\nrepo: ${work}\nbranch: ${branch}\n---\n\n# T${n}\n\n## Log\n- 2026-01-01 10:00 started\n`,
  );
task(1, 'task/AL-0001-t');
task(2, 'feature/y');
process.env.FACTORY_CONTROL = control;
const { pushTask } = await import('../src/projects.ts');

const commit = (branch: string, msg: string) => {
  g(work, 'checkout', '-q', '-B', branch);
  g(work, 'commit', '-q', '--allow-empty', '-m', msg);
};
const rrev = (b: string) => g(remote, 'rev-parse', b);

test('a plain push publishes a new branch and logs the SHAs', () => {
  commit('task/AL-0001-t', 'one');
  const out = pushTask('AL-0001-t');
  assert.match(out, /pushed task\/AL-0001-t/);
  assert.equal(rrev('task/AL-0001-t'), g(work, 'rev-parse', 'HEAD'));
  assert.match(
    fs.readFileSync(path.join(control, 'projects/alpha/tasks/AL-0001-t.md'), 'utf8'),
    /pushed task\/AL-0001-t/,
  );
});

test('a diverged branch is refused without --lease and accepted with it', () => {
  const before = rrev('task/AL-0001-t');
  g(work, 'commit', '-q', '--amend', '--allow-empty', '-m', 'one amended');
  assert.throws(() => pushTask('AL-0001-t'), /--lease/);
  assert.equal(rrev('task/AL-0001-t'), before);
  pushTask('AL-0001-t', { lease: true });
  assert.equal(rrev('task/AL-0001-t'), g(work, 'rev-parse', 'HEAD'));
});

test('a non-task branch is never forced, even with --lease', () => {
  commit('feature/y', 'one');
  g(work, 'push', '-q', 'origin', 'feature/y');
  const before = rrev('feature/y');
  g(work, 'commit', '-q', '--amend', '--allow-empty', '-m', 'amended');
  assert.throws(() => pushTask('AL-0002-t', { lease: true }), /task\/\*/);
  assert.throws(() => pushTask('AL-0002-t'));
  assert.equal(rrev('feature/y'), before);
});
