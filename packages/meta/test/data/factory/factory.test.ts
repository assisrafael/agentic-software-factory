import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { countByType, groupByTask, parseEvents, readEvents } from '../../../src/data/factory/events.ts';
import { readProjects, readTasks } from '../../../src/data/factory/tasks.ts';

const factory = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures', 'factory');

test('events: counts per type and the malformed line', () => {
  const r = readEvents(factory);
  assert.equal(r.reason, null);
  assert.equal(r.malformed, 1);
  assert.equal(r.events.length, 18);
  assert.deepEqual(countByType(r.events), {
    eligible: 3,
    builder_started: 4,
    status: 4,
    review_started: 3,
    done: 1,
    sent_back: 1,
    conflict: 1,
    synced: 1,
  });
});

test('events: grouped by task and ordered by time', () => {
  const g = groupByTask(readEvents(factory).events);
  assert.deepEqual([...g.keys()].sort(), ['ALP-0001-done-task', 'ALP-0002-reworked-task', 'ALP-0003-blocked-task']);
  const rework = g.get('ALP-0002-reworked-task')!;
  assert.equal(rework.length, 9);
  assert.deepEqual(
    rework.map((e) => e.t),
    rework.map((e) => e.t).sort((a, b) => a - b),
  );
  assert.equal(rework[0]!.type, 'eligible');
  const blocked = g.get('ALP-0003-blocked-task')!.at(-1)!;
  assert.equal(blocked.to, 'blocked');
  assert.equal(blocked.reason, 'max rework rounds reached');
  assert.equal(g.get('ALP-0001-done-task')![2]!.usage?.turns, 12);
});

test('events: a missing file gives an empty result with a reason', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'meta-events-'));
  try {
    const r = readEvents(dir);
    assert.deepEqual(r.events, []);
    assert.equal(r.malformed, 0);
    assert.match(r.reason ?? '', /file not found/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('projects read through core', () => {
  const ps = readProjects(factory);
  assert.deepEqual(
    ps.map((p) => [p.name, p.id, p.status, p.priority]),
    [
      ['alpha', 'ALP', 'active', 'high'],
      ['beta', 'BET', 'paused', 'low'],
    ],
  );
});

test('tasks read through core match the fixture files', () => {
  const ts = readTasks(factory);
  assert.deepEqual(
    ts.map((t) => [t.name, t.project, t.status, t.pr]),
    [
      ['ALP-0001-done-task', 'alpha', 'done', 'https://github.com/example/repo/pull/1'],
      ['ALP-0002-reworked-task', 'alpha', 'review', 'https://github.com/example/repo/pull/2'],
      ['ALP-0003-blocked-task', 'alpha', 'blocked', null],
      ['ALP-0004-todo-task', 'alpha', 'todo', null],
      ['BET-0001-paused-task', 'beta', 'todo', null],
      ['adhoc-fix', null, 'doing', null],
    ],
  );
  const r = ts[1]!;
  assert.equal(r.repo, '.');
  assert.equal(r.branch, 'task/ALP-0002-reworked-task');
  assert.equal(r.reviewVerdict, 'approved');
  assert.deepEqual([r.reworkRound, r.ciRound, r.conflictRound], [1, 2, 1]);
  assert.equal(r.title, 'Reworked task');
  assert.equal(r.review, '### Round 1\n\n- must-fix: handle empty input.\n\n### Round 2\n\n- approved.');
  assert.equal(ts[2]!.reviewVerdict, 'changes_requested');
  assert.equal(ts[2]!.repo, 'other-repo');
  assert.equal(ts[3]!.review, null);
});

test('events: grouping orders out-of-order lines by time', () => {
  const line = (t: number) => JSON.stringify({ t, at: '', type: 'status', task: 'x' });
  const { events, malformed } = parseEvents(`${line(3)}\n\n${line(1)}\n[]\n${line(2)}\n`);
  assert.equal(malformed, 1);
  assert.deepEqual(
    groupByTask(events)
      .get('x')!
      .map((e) => e.t),
    [1, 2, 3],
  );
});
