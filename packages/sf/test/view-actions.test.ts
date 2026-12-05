import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const control = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-va-'));
process.env.FACTORY_CONTROL = control;
const w = (rel: string, text: string) => {
  const f = path.join(control, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, text);
};
w('config.yml', '');
w('.factory-version', '1\n');
w('projects/p/project.md', '---\nid: P\nstatus: active\n---\n# P\n');
w(
  'projects/p/tasks/P-0001-blocked.md',
  '---\nstatus: blocked\nblocked_reason: ci_failed\nblocked_detail: red\x1b[31m CI\nrework_round: 2\nci_round: 1\nretries: 3\npr: https://example.test/pr/1\n---\n\n# Blocked\n',
);
w(
  'projects/p/tasks/P-0002-review.md',
  '---\nstatus: review\nreview_verdict: failed\nbranch: task/x\nrepo: .\n---\n\n# Review\n',
);
w('projects/p/tasks/P-0003-todo.md', '---\nstatus: todo\n---\n\n# Todo\n');
w('projects/p/tasks/P-0004-done.md', '---\nstatus: done\n---\n\n# Done\n');
w('projects/p/tasks/P-0005-human.md', '---\nstatus: blocked\nassignee: human\n---\n\n# Human\n');
w(
  '.dispatcher/events.jsonl',
  `${JSON.stringify({ t: 1, type: 'worker_finished', task: 'P-0001-blocked', usage: { in: 100, out: 50, cost_usd: 0.5, result: 'did it' } })}\n`,
);

const { taskDetail, taskAction } = await import('../src/view.ts');

test('facts row: reason, rounds, retries, tokens, cost, last run', () => {
  const d: any = taskDetail('P-0001');
  assert.equal(d.facts.reason, 'ci_failed');
  assert.equal(d.facts.detail, 'red[31m CI'); // control characters stripped
  assert.deepEqual(d.facts.rounds, { rework: 2, ci: 1, conflict: 0 });
  assert.equal(d.facts.retries, 3);
  assert.equal(d.facts.tokens, 150);
  assert.equal(d.facts.cost, 0.5);
  assert.match(d.facts.lastRun, /builder: did it/);
  assert.equal(/[\x00-\x1f]/.test(JSON.stringify(d.facts.detail)), false);
});

test('actions appear only where they apply', () => {
  assert.deepEqual((taskDetail('P-0001') as any).actions, ['retry', 'cancel', 'pr', 'lastrun']);
  assert.deepEqual((taskDetail('P-0002') as any).actions, ['review', 'resolve', 'cancel', 'lastrun']);
  assert.deepEqual((taskDetail('P-0003') as any).actions, ['cancel']);
  assert.deepEqual((taskDetail('P-0004') as any).actions, ['lastrun']);
  assert.ok(!(taskDetail('P-0005') as any).actions.includes('retry'));
});

test('pr prints the URL, lastrun the last output', () => {
  assert.equal(taskAction('pr', 'P-0001-blocked'), 'https://example.test/pr/1');
  assert.match(taskAction('pr', 'P-0003-todo'), /no PR/);
  assert.ok(typeof taskAction('lastrun', 'P-0001-blocked') === 'string');
});

test('refusals', () => {
  assert.match(taskAction('retry', 'P-0003-todo'), /not blocked/);
  assert.match(taskAction('retry', 'P-0005-human'), /human task/);
  assert.match(taskAction('review', 'P-0001-blocked'), /not review/);
  assert.match(taskAction('cancel', 'P-0004-done'), /already done/);
  assert.match(taskAction('resolve', 'P-0003-todo'), /only a task in review/);
  assert.match(taskAction('retry', 'NOPE'), /no task/);
  assert.match(taskAction('bogus', 'P-0001-blocked'), /unknown task action/);
});

test('a live agent is refused', () => {
  w(
    '.dispatcher/builders/P-0001-blocked.json',
    JSON.stringify({ pid: process.pid, task: 'P-0001-blocked', started: Date.now() }),
  );
  const msg = taskAction('retry', 'P-0001-blocked');
  fs.rmSync(path.join(control, '.dispatcher/builders/P-0001-blocked.json'));
  assert.match(msg, /live agent \(builder\)/);
});

test('retry and cancel work when idle', () => {
  assert.match(taskAction('retry', 'P-0001-blocked'), /back to todo/);
  assert.match(taskAction('cancel', 'P-0003-todo'), /P-0003-todo/);
  assert.match(fs.readFileSync(path.join(control, 'projects/p/tasks/P-0003-todo.md'), 'utf8'), /status: cancelled/);
});
