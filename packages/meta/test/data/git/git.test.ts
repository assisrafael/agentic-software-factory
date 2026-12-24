import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  isReadOnly,
  readCiRuns,
  readCommits,
  readMergedPrs,
  taskIdFor,
  type RunResult,
  type Runner,
} from '../../../src/data/git/index.ts';

const fx = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures', 'git');
const read = (f: string) => fs.readFileSync(path.join(fx, f), 'utf8');

const calls: string[][] = [];
const fixtureRunner: Runner = async (cmd, args) => {
  calls.push([cmd, ...args]);
  const out = cmd === 'git' ? 'git-log.txt' : args[0] === 'pr' ? 'gh-pr-list.json' : 'gh-run-list.json';
  return { ok: true, stdout: read(out) };
};
const failing =
  (r: RunResult): Runner =>
  async () =>
    r;

test('commits: parsed fields, parents, files, revert and follow-up', async () => {
  const r = await readCommits({ runner: fixtureRunner, since: '2026-11-01' });
  assert.ok(r.ok);
  assert.equal(r.data.length, 4);
  const [fix, revert, add, root] = r.data;
  assert.equal(fix?.sha, 'ddd4444');
  assert.match(fix?.subject ?? '', /from #12/);
  assert.deepEqual(fix?.parents, ['ccc3333']);
  assert.deepEqual(fix?.files, ['src/a.ts', 'test/a.test.ts']);
  assert.match(revert?.subject ?? '', /^Revert/);
  assert.match(revert?.body ?? '', /reverts commit aaa1111/);
  assert.equal(add?.body, 'Body of twelve.');
  assert.deepEqual(root?.parents, []);
  assert.ok(calls.some((c) => c.includes('--since=2026-11-01') && c.includes('--first-parent')));
});

test('merged PRs: fields, files, labels and task-id mapping', async () => {
  const r = await readMergedPrs({ runner: fixtureRunner, since: '2026-11-01T00:00:00Z' });
  assert.ok(r.ok);
  const [p14, p13, p12, p11] = r.data;
  assert.equal(p12?.mergeCommit, 'bbb2222');
  assert.deepEqual(p12?.files, ['src/a.ts', 'src/b.ts']);
  assert.deepEqual(p12?.labels, ['approved']);
  assert.equal(p12?.taskId, 'SFM-0003'); // from the branch
  assert.equal(p11?.taskId, 'SFM-0001'); // from the title
  assert.equal(p11?.mergeCommit, null);
  assert.equal(p13?.taskId, null);
  assert.equal(p14?.taskId, null);
  assert.ok(calls.some((c) => c.includes('merged:>=2026-11-01')));
});

test('CI runs: red then green on main', async () => {
  const r = await readCiRuns({ runner: fixtureRunner });
  assert.ok(r.ok);
  assert.deepEqual(
    r.data.map((x) => [x.headSha, x.conclusion, x.workflow]),
    [
      ['ddd4444', 'success', 'checks'],
      ['ccc3333', 'failure', 'checks'],
      ['bbb2222', null, 'checks'],
    ],
  );
});

test('taskIdFor', () => {
  assert.equal(taskIdFor('task/SFM-0004-git-and-gh-readers', ''), 'SFM-0004');
  assert.equal(taskIdFor('main', 'Fix SFM-0009 bug'), 'SFM-0009');
  assert.equal(taskIdFor('feature', 'nothing'), null);
});

test('failing runners yield unavailable, not an exception', async () => {
  const cases: [RunResult, string][] = [
    [{ ok: false, stdout: '', stderr: '', code: 'ENOENT' }, 'gh not found'],
    [
      { ok: false, stdout: '', stderr: 'To get started with GitHub CLI, please run: gh auth login', code: 4 },
      'gh not authenticated',
    ],
    [{ ok: false, stdout: '', stderr: 'none of the git remotes point to a known GitHub host', code: 1 }, 'no remote'],
    [{ ok: false, stdout: '', stderr: 'API rate limit exceeded', code: 1 }, 'rate limit exceeded'],
  ];
  for (const [res, reason] of cases) {
    const r = await readMergedPrs({ runner: failing(res) });
    assert.deepEqual(r, { ok: false, unavailable: reason });
  }
  const g = await readCommits({ runner: failing({ ok: false, stdout: '', stderr: 'boom', code: 128 }) });
  assert.ok(!g.ok && g.unavailable.startsWith('git failed (128)'));
  const thrown = await readCiRuns({
    runner: async () => {
      throw new Error('spawn exploded');
    },
  });
  assert.ok(!thrown.ok);
  const bad = await readCiRuns({ runner: async () => ({ ok: true, stdout: 'not json' }) });
  assert.ok(!bad.ok);
});

test('only read commands are allowed', () => {
  assert.ok(isReadOnly('git', ['log']));
  assert.ok(isReadOnly('gh', ['pr', 'list']));
  assert.ok(isReadOnly('gh', ['api', 'repos/x/y/pulls']));
  assert.ok(!isReadOnly('git', ['push']));
  assert.ok(!isReadOnly('gh', ['pr', 'merge']));
  assert.ok(!isReadOnly('gh', ['api', '-X', 'POST', 'x']));
});
