import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-trace-'));
const control = path.join(root, 'control');
const w = (rel: string, text: string) => {
  const f = path.join(control, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, text);
};
w('config.yml', '');
w(
  'projects/alpha/project.md',
  '---\nid: AL\nstatus: active\npriority: high\n---\n# Alpha\n\n## Goal\nShip the thing.\n\n## History\n- 2026-01-01 10:00 status: planning\n',
);
w(
  'projects/alpha/tasks/AL-0003-auto.md',
  '---\nstatus: done\ndone_via: merged_by_dispatcher\nrepo: /r\nbranch: task/AL-0003-auto\nbase_sha: abc1234\npr: https://x/pull/3\n---\n\n# Auto\n',
);
w(
  'projects/alpha/tasks/AL-0001-full.md',
  '---\nstatus: done\ndone_via: merged_by_person\nrepo: /r\nbranch: task/AL-0001-full\nbase_sha: abc1234\npr: https://x/pull/1\nci_state: green\nci_round: 1\n---\n\n# Full\n\n## Goal\nDo.\n\n## Acceptance criteria\n- Tests pass\n- Docs updated\n\n## Review\n\n### Round 1 (2026-01-02) - changes_requested\n- **must-fix** `a.ts:1` broken\n\n### Round 2 (2026-01-03) - approved\n',
);
w('projects/alpha/tasks/AL-0002-bare.md', '---\nstatus: todo\n---\n\n# Bare\n');
fs.mkdirSync(path.join(control, '.dispatcher'));
const events = path.join(control, '.dispatcher/events.jsonl');
fs.writeFileSync(
  events,
  JSON.stringify({
    t: 1,
    type: 'builder_finished',
    task: 'AL-0001-full',
    wall_ms: 5000,
    usage: { models: ['sonnet'], in: 1500, out: 20 },
  }) + '\n',
);
process.env.FACTORY_CONTROL = control;
const { traceOf, formatTrace } = await import('../src/trace.ts');

const deps = {
  git: () => 'aaaaaaa1\x1ffirst\x1fAL-0001-full\nbbbbbbb2\x1fsecond\x1f',
  pr: () => ({ state: 'MERGED', mergeCommit: { oid: 'ccccccc3' }, mergedBy: { login: 'sam' } }),
  eventsFile: events,
};

test('a task with all parts', async () => {
  const r = await traceOf('AL-0001', deps);
  assert.equal(r.project?.goal, 'Ship the thing.');
  assert.deepEqual(r.acceptance, ['Tests pass', 'Docs updated']);
  assert.deepEqual(
    r.reviews.map((v) => [v.round, v.verdict, v.mustFix]),
    [
      [1, 'changes_requested', 1],
      [2, 'approved', 0],
    ],
  );
  assert.equal(r.commits.length, 2);
  assert.deepEqual(r.commits[0]!.factoryTask, ['AL-0001-full']);
  assert.equal(r.merge?.by, 'sam');
  assert.equal(r.totals.in, 1500);
  assert.ok(r.people.some((p) => p.includes('project approved')));
  assert.deepEqual(r.missing, []);
  assert.match(formatTrace(r), /merge: ccccccc by sam/);
});

test('a task with missing parts says what is missing', async () => {
  const r = await traceOf('AL-0002', {
    ...deps,
    git: () => {
      throw new Error('x');
    },
    pr: () => null,
  });
  assert.ok(r.missing.includes('acceptance criteria'));
  assert.ok(r.missing.includes('pull request'));
  assert.ok(r.missing.includes('review rounds'));
  assert.match(formatTrace(r), /missing: .*branch/);
});

test('unknown task throws', async () => {
  await assert.rejects(traceOf('NOPE-1', deps), /no task/);
});

test('a PR merged by the dispatcher lists no merging person', async () => {
  const r = await traceOf('AL-0003', deps);
  assert.ok(!r.people.some((p) => p.includes('merged by')));
});

test('the approval entry shows the history line it matched', async () => {
  const r = await traceOf('AL-0001', deps);
  assert.ok(r.people.some((p) => p.includes('2026-01-01 10:00 status: planning')));
});
