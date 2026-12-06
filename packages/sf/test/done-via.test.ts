import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEFAULTS } from '@software-factory/core';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-donevia-'));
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
fs.writeFileSync(path.join(bin, 'gh'), '#!/bin/sh\necho MERGED\n', {
  mode: 0o755,
});
process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;

const { finish, readTask, listTasks, EVENTS } = await import('../src/lib.ts');
const { collectHumanChecks, doneHumanTask } = await import('../src/human.ts');
const { pass } = await import('../src/pass.ts');
const { consolidateJournal } = await import('../src/journal.ts');
const { history, historyOf } = await import('../src/history.ts');

const cfg = () => structuredClone(DEFAULTS) as any;
const file = (n: string) => path.join(tasksDir, `${n}.md`);
const write = (n: string, fm: string) => fs.writeFileSync(file(n), `---\n${fm}\n---\n\n# ${n}\n\n## Log\n`);
const via = (n: string) => String(listTasks().find((t) => t.name === n)!.fm.done_via);
const act = Object.assign((f: () => void) => f(), { dry: false });
const doneEvents = () =>
  fs
    .readFileSync(EVENTS, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l))
    .filter((e) => e.type === 'done');

test('merged_by_dispatcher is set by await finish()', async () => {
  write('P-0001-a', 'status: review');
  await finish(
    listTasks().find((t) => t.name === 'P-0001-a')!,
    cfg(),
    'PR merged by the dispatcher',
    'merged_by_dispatcher',
  );
  assert.equal(via('P-0001-a'), 'merged_by_dispatcher');
  assert.ok(doneEvents().some((e) => e.task === 'P-0001-a' && e.via === 'merged_by_dispatcher'));
});

test('merged_by_person when the PR was merged on GitHub and the dispatcher did not merge it', async () => {
  write('P-0002-b', 'status: review\npr: https://github.com/x/y/pull/9');
  await pass(cfg(), false);
  assert.equal(String(listTasks().find((t) => t.name === 'P-0002-b')!.fm.status), 'done');
  assert.equal(via('P-0002-b'), 'merged_by_person');
});

test('delivered: a task without a repo is done by its builder result', async () => {
  write('P-0003-c', 'status: doing');
  const journal = path.join(root, 'j/c.jsonl');
  fs.mkdirSync(path.dirname(journal), { recursive: true });
  fs.writeFileSync(
    journal,
    JSON.stringify({
      type: 'result',
      ts: new Date().toISOString(),
      run: 'r1',
      role: 'builder',
      summary: 'out',
    }) + '\n',
  );
  consolidateJournal({
    taskFile: file('P-0003-c'),
    journal,
    offsetFile: path.join(root, 'j/c.offset'),
    runs: { r1: { role: 'builder' } },
    hasRepo: false,
  });
  assert.equal(via('P-0003-c'), 'delivered');
  // with a repo the result only moves the task to review: no done_via
  write('P-0004-d', 'status: doing');
  fs.writeFileSync(path.join(root, 'j/d.jsonl'), fs.readFileSync(journal));
  consolidateJournal({
    taskFile: file('P-0004-d'),
    journal: path.join(root, 'j/d.jsonl'),
    offsetFile: path.join(root, 'j/d.offset'),
    runs: { r1: { role: 'builder' } },
    hasRepo: true,
  });
  assert.equal(readTask(file('P-0004-d')).fm.done_via, undefined);
});

test('check_passed and done_by_hand', async () => {
  write('P-0005-e', 'status: todo\nassignee: human\ncheck: test -d /');
  await collectHumanChecks(cfg(), () => {}, act);
  assert.equal(via('P-0005-e'), 'check_passed');
  write('P-0006-f', 'status: todo\nassignee: human');
  doneHumanTask('P-0006-f');
  assert.equal(via('P-0006-f'), 'done_by_hand');
});

test('history merges events and Log lines, oldest first', async () => {
  const name = 'P-0007-h';
  const at = (h: number, m: number, s = 0) => new Date(2026, 11, 4, h, m, s).getTime();
  const log = (h: number, m: number, msg: string) =>
    `- 2026-12-04 ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')} ${msg}`;
  fs.writeFileSync(
    file(name),
    `---\nstatus: done\ndone_via: merged_by_dispatcher\n---\n\n# ${name}\n\n## Log\n\n${[
      log(10, 5, 'dispatcher started builder'),
      log(10, 40, 'sent back: review'),
      log(11, 30, 'PR merged'),
    ].join('\n')}\n`,
  );
  const ev = [
    { t: at(10, 0), type: 'status', task: name, from: 'todo', to: 'doing' },
    {
      t: at(10, 5, 1),
      type: 'builder_started',
      task: name,
      round: 0,
      reason: null,
    },
    {
      t: at(10, 20),
      type: 'builder_finished',
      task: name,
      wall_ms: 900000,
      usage: { models: ['claude-sonnet-5-5'], in: 1500, out: 400 },
    },
    {
      t: at(10, 40, 5),
      type: 'sent_back',
      task: name,
      reason: 'review',
      round: 1,
    },
    { t: at(10, 50), type: 'conflict', task: name, round: 1, files: ['a.ts'] },
    { t: at(11, 0), type: 'status', task: 'other', from: 'todo', to: 'doing' },
    {
      t: at(11, 30, 2),
      type: 'done',
      task: name,
      why: 'PR merged',
      via: 'merged_by_dispatcher',
    },
  ];
  fs.writeFileSync(EVENTS, ev.map((e) => JSON.stringify(e)).join('\n') + '\n');
  const items = historyOf(name, fs.readFileSync(file(name), 'utf8'));
  assert.deepEqual(
    items.map((i) => i.text),
    [
      'status todo -> doing',
      'builder started (round 0)',
      'dispatcher started builder',
      'builder run ended after 900s: claude-sonnet-5-5, 1.5k in / 400 out tokens',
      'sent back (review, round 1)',
      'sent back: review',
      'conflict with the base, round 1 (1 file)',
      'done via merged_by_dispatcher: PR merged',
      'PR merged',
    ],
  );
  const out = history(name);
  assert.match(out, /^P-0007-h: done \(done via merged_by_dispatcher\)/);
  assert.equal(out.split('\n').length, 10);
  assert.throws(() => history('nope'), /no task/);
});
