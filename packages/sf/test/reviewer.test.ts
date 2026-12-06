// The reviewer harvest applies the finished run's journal before it reads the verdict.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEFAULTS } from '@software-factory/core';

const control = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-rv-'));
process.env.FACTORY_CONTROL = control;
const lib = await import('../src/lib.ts');
const { collectReviews } = await import('../src/agents/reviewer.ts');
const { runAgentCli } = await import('../src/agent-cli.ts');

const SHA = 'a'.repeat(40);
const tasks = path.join(control, 'projects', 'p', 'tasks');
fs.mkdirSync(tasks, { recursive: true });
fs.writeFileSync(
  path.join(control, 'projects', 'p', 'project.md'),
  '---\nstatus: active\nname: P\nid: P\n---\n\n# P\n',
);
let n = 0;
// a task in review whose reviewer has ended (dead pid); its verdict, if any, sits in the journal
const setup = (verdict?: string) => {
  const name = `P-000${++n}-t`;
  const file = path.join(tasks, `${name}.md`);
  fs.writeFileSync(
    file,
    '---\nstatus: review\nreview_verdict: pending\nrework_round: 0\nupdated: x\n---\n\n# T\n\n## Log\n\n- 2026-01-01 00:00 start\n',
  );
  fs.mkdirSync(path.join(lib.STATE, 'reviewers'), { recursive: true });
  fs.writeFileSync(
    lib.recordFile('reviewers', name),
    JSON.stringify({ run: 'r1', sha: SHA, pid: 2147483646, started: Date.now() }),
  );
  if (verdict) {
    const res = runAgentCli(['reviewer', 'verdict', '--verdict', verdict, '--sha', SHA], {
      env: { FACTORY_TASK: name, FACTORY_ROLE: 'reviewer', FACTORY_RUN: 'r1', FACTORY_JOURNAL: lib.journalFile(name) },
      stdin: () => '',
    });
    assert.equal(res.code, 0);
  }
  return { name, file };
};
const harvest = () =>
  collectReviews(
    DEFAULTS,
    () => {},
    (fn) => void fn(),
  );

test('an unapplied approved verdict is applied first, not failed', async () => {
  const { file } = setup('approved');
  await harvest();
  const t = fs.readFileSync(file, 'utf8');
  assert.match(t, /review_verdict: approved/);
  assert.doesNotMatch(t, /failed|ended without a verdict/);
});

test('an unapplied changes_requested verdict sends the task back', async () => {
  const { file } = setup('changes_requested');
  await harvest();
  const t = fs.readFileSync(file, 'utf8');
  assert.match(t, /status: todo/);
  assert.match(t, /review_verdict: sent_back/);
});

test('a reviewer that records no verdict is still failed', async () => {
  const { file } = setup();
  await harvest();
  const t = fs.readFileSync(file, 'utf8');
  assert.match(t, /review_verdict: failed/);
  assert.match(t, /ended without a verdict/);
});
