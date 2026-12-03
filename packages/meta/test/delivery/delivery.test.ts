import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { computeDelivery, isoWeek, stat, weeksBetween } from '../../src/delivery/compute.ts';
import { readDeliveryInput } from '../../src/delivery/load.ts';
import { buildReport } from '../../src/delivery/report.ts';
import { renderJson, toJsonValue } from '../../src/report/json.ts';
import { renderMarkdown } from '../../src/report/markdown.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = path.join(here, '..', 'fixtures', 'delivery');
const dist = path.join(here, '..', '..', 'dist', 'delivery.mjs');

const d = computeDelivery(readDeliveryInput(fixture));
const metric = (name: string) =>
  buildReport(d)
    .sections.flatMap((s) => s.metrics ?? [])
    .find((m) => m.name === name)!;

test('helpers: ISO weeks, week ranges, median and mean', () => {
  assert.equal(isoWeek(Date.parse('2026-12-01T10:00:00Z')), '2026-W49');
  assert.equal(isoWeek(Date.parse('2027-01-03T10:00:00Z')), '2026-W53');
  assert.deepEqual(weeksBetween('2026-W52', '2026-W53'), ['2026-W52', '2026-W53']);
  assert.deepEqual(stat([]), { count: 0, median: null, mean: null });
  assert.deepEqual(stat([4, 1, 2, 9]), { count: 4, median: 3, mean: 4 });
});

test('outcome shares leave the human task out', () => {
  assert.equal(d.agentTasks, 8);
  assert.equal(d.humanTasksLeftOut, 1);
  assert.equal(metric('Done').value, 50);
  assert.equal(metric('Blocked').value, 12.5);
  assert.equal(metric('Cancelled').value, 12.5);
  assert.equal(metric('First-pass approval rate').value, 25);
});

test('rework rates by reason, merge conflicts excluded', () => {
  assert.equal(metric('Rework rate (any reason)').value, 83.3);
  assert.equal(metric('Rework rate, review').value, 50);
  assert.equal(metric('Rework rate, human').value, 16.7);
  assert.equal(metric('Rework rate, ci').value, 33.3);
});

test('CI-failure rate is over tasks with a PR', () => {
  assert.equal(metric('CI-failure rate').value, 50);
});

test('lead and queue time in minutes', () => {
  assert.equal(metric('Lead time median').value, 150);
  assert.equal(metric('Lead time mean').value, 150);
  assert.equal(metric('Queue time median').value, 30);
  assert.equal(metric('Queue time mean').value, 32);
});

test('weekly trend has an empty week, not a zero one', () => {
  assert.deepEqual(
    d.weeks.map((w) => [w.week, w.done, w.lead.median, w.lead.mean, w.queue.median, w.queue.mean]),
    [
      ['2026-W49', 2, 120 * 60000, 120 * 60000, 15 * 60000, 15 * 60000],
      ['2026-W50', null, null, null, null, null],
      ['2026-W51', 2, 180 * 60000, 180 * 60000, 45 * 60000, 45 * 60000],
    ],
  );
  const table = buildReport(d).sections.find((s) => s.title === 'Trend by ISO week')!.tables![0]!;
  assert.deepEqual(table.rows[1], ['2026-W50', null, null, null, null, null]);
});

test('per-project split, ad hoc last', () => {
  const rows = buildReport(d).sections.find((s) => s.title === 'By project')!.tables![0]!.rows;
  assert.deepEqual(rows, [
    ['alpha', 5, 3, 1, 1, 33.3, 120, 120, 25, 25],
    ['beta', 2, 1, 0, 0, 0, 240, 240, 60, 60],
    ['(ad hoc)', 1, 0, 0, 0, null, null, null, null, null],
  ]);
});

test('an empty factory reports every figure unavailable with a reason', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'meta-delivery-'));
  try {
    const empty = computeDelivery(readDeliveryInput(dir));
    const report = buildReport(empty);
    const metrics = report.sections.flatMap((s) => s.metrics ?? []);
    const available = metrics.filter((m) => m.value !== null).map((m) => m.name);
    assert.deepEqual(available, ['Agent tasks']);
    for (const m of metrics.filter((m) => m.value === null)) assert.ok(m.unavailable);
    assert.match(renderMarkdown(report), /Lead time median: unavailable \(.*file not found/);
    assert.deepEqual(empty.weeks, []);
    assert.deepEqual(empty.projects, []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('events without a CI trail: no PR means CI failure rate is unavailable', () => {
  const r = computeDelivery({
    tasks: [
      {
        name: 'X-1',
        project: 'x',
        status: 'doing',
        human: false,
        pr: null,
        reworkRound: 0,
        ciRound: 0,
        reworkReason: null,
      },
    ],
    events: [],
  });
  const m = buildReport(r)
    .sections.flatMap((s) => s.metrics ?? [])
    .find((x) => x.name === 'CI-failure rate')!;
  assert.equal(m.value, null);
  assert.match(m.unavailable!, /has a pull request/);
});

test('built command: markdown and JSON carry the same numbers', () => {
  const md = execFileSync(process.execPath, [dist, '--factory', fixture], { encoding: 'utf8' });
  assert.match(md, /^# Delivery success report/);
  assert.match(md, /- First-pass approval rate: 25 %/);
  assert.match(md, /\| 2026-W50 \| — \| — \|/);
  const json = JSON.parse(execFileSync(process.execPath, [dist, '--factory', fixture, '--json'], { encoding: 'utf8' }));
  assert.deepEqual(json, JSON.parse(renderJson(buildReport(d))));
  assert.deepEqual(json, toJsonValue(buildReport(d)));
  const sections = json.sections as { metrics: { name: string; value: number | null }[] }[];
  const lead = sections.flatMap((s) => s.metrics).find((m) => m.name === 'Lead time median');
  assert.equal(lead?.value, 150);
});
