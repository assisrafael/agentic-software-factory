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
    JSON.stringify({
      run: 'r1',
      sha: SHA,
      pid: 2147483646,
      started: Date.now(),
    }),
  );
  if (verdict) {
    const res = runAgentCli(['reviewer', 'verdict', '--verdict', verdict, '--sha', SHA], {
      env: {
        FACTORY_TASK: name,
        FACTORY_ROLE: 'reviewer',
        FACTORY_RUN: 'r1',
        FACTORY_JOURNAL: lib.journalFile(name),
      },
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

// recoverRejectedReviews: a rejected tip with nobody working on it goes back to todo
const { execFileSync: sh } = await import('node:child_process');
const gitRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-rv-rec-'));
for (const a of [
  ['init', '-q', '-b', 'b'],
  ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'x'],
])
  sh('git', a, { cwd: gitRepo });
const stuck = (fm: string, status = 'review') => {
  const name = `P-000${++n}-s`;
  const file = path.join(tasks, `${name}.md`);
  fs.writeFileSync(
    file,
    `---\nstatus: ${status}\nrepo: ${gitRepo}\nbranch: b\nrework_round: 0\nupdated: x\n${fm}---\n\n# T\n\n## Log\n\n- 2026-01-01 00:00 start\n`,
  );
  return { name, file };
};
const recover = async (cfg = DEFAULTS, tip = SHA) => {
  const { recoverRejectedReviews } = await import('../src/agents/reviewer.ts');
  await recoverRejectedReviews(
    cfg,
    () => {},
    (fn) => void fn(),
    async () => tip,
  );
};
const rejected = `review_verdict: changes_requested\nreviewed_sha: ${SHA}\n`;

test('a rejected tip with no live agent goes back to todo, counted and logged', async () => {
  const { file } = stuck(rejected);
  await recover();
  const t = fs.readFileSync(file, 'utf8');
  assert.match(t, /status: todo/);
  assert.match(t, /rework_round: 1/);
  assert.match(t, /rework_reason: review/);
  assert.match(t, /review_verdict: sent_back/);
  assert.match(t, /recovered: the last review requested changes/);
});

test('a rejected tip past the rework limit is blocked, not sent back', async () => {
  const { file } = stuck(rejected + 'rework_round: 2\n');
  await recover({
    ...DEFAULTS,
    reviewer: { ...DEFAULTS.reviewer, max_rework_rounds: 2 },
  });
  assert.match(fs.readFileSync(file, 'utf8'), /status: blocked/);
});

test('cases left alone: new commits, waiting review, approved, blocked, live agent', async () => {
  const cases = [
    stuck(rejected), // tip moved (below)
    stuck('review_verdict: pending\n'),
    stuck(''),
    stuck(`review_verdict: approved\nreviewed_sha: ${SHA}\n`),
    stuck(rejected, 'blocked'),
    stuck(rejected), // reviewer record alive (below)
  ];
  fs.mkdirSync(path.join(lib.STATE, 'builders'), { recursive: true });
  fs.writeFileSync(
    lib.recordFile('builders', cases[5].name),
    JSON.stringify({
      run: 'r',
      sha: SHA,
      pid: process.pid,
      started: Date.now(),
    }),
  );
  const before = cases.map((c) => fs.readFileSync(c.file, 'utf8'));
  const { recoverRejectedReviews } = await import('../src/agents/reviewer.ts');
  await recoverRejectedReviews(
    DEFAULTS,
    () => {},
    (fn) => void fn(),
    async (_r, _b) => 'c'.repeat(40),
  );
  assert.equal(fs.readFileSync(cases[0].file, 'utf8'), before[0]);
  await recover(); // same tip as reviewed: only case 0 and 5 qualify by verdict; 5 has a live builder
  cases.slice(1).forEach((c, i) => assert.equal(fs.readFileSync(c.file, 'utf8'), before[i + 1], `case ${i + 1}`));
  assert.match(fs.readFileSync(cases[0].file, 'utf8'), /status: todo/);
});
