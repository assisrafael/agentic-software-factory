import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildCostReport } from '../../src/cost/compute.ts';
import { readEvents } from '../../src/data/factory/events.ts';
import type { FactoryEvent } from '../../src/data/factory/events.ts';
import { readTasks } from '../../src/data/factory/tasks.ts';
import { toJsonValue } from '../../src/report/json.ts';
import { renderMarkdown } from '../../src/report/markdown.ts';
import type { Report } from '../../src/report/types.ts';

const factory = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'cost');
const load = (): Report => {
  const ev = readEvents(factory);
  const tasks = readTasks(factory).map((t) => ({ name: t.name, status: t.status }));
  return buildCostReport({ events: ev.events, tasks, eventsReason: ev.reason });
};
const section = (r: Report, title: string) => r.sections.find((s) => s.title === title)!;
const metric = (r: Report, title: string, name: string) => section(r, title).metrics!.find((m) => m.name === name)!;

test('totals', () => {
  const r = load();
  assert.equal(metric(r, 'Totals', 'Agent runs').value, 10);
  assert.equal(metric(r, 'Totals', 'Input tokens (incl. cache)').value, 2880);
  assert.equal(metric(r, 'Totals', 'Output tokens').value, 350);
  assert.equal(metric(r, 'Totals', 'Wall time').value, 650);
});

test('per task, hand-computed', () => {
  const rows = section(load(), 'Per task').tables![0]!.rows;
  assert.deepEqual(rows, [
    ['GAM-0001-merged-clean', 'done', 2, 700, 80, 120, 0],
    ['GAM-0002-merged-reworked', 'done', 4, 1700, 220, 350, 2],
    ['GAM-0003-conflicted', 'review', 3, 380, 50, 120, 2],
    ['GAM-0004-timed-out', 'blocked', 1, 100, 0, 60, 1],
  ]);
});

test('per merged line and per merged PR', () => {
  const r = load();
  const t = 'Per merged line and PR';
  assert.equal(metric(r, t, 'Merged PRs').value, 2);
  assert.equal(metric(r, t, 'Merged lines (added + removed)').value, 100);
  assert.equal(metric(r, t, 'Tokens per merged line').value, 27);
  assert.equal(metric(r, t, 'Wall time per merged line').value, 4.7);
  assert.equal(metric(r, t, 'Tokens per merged PR').value, 1350);
  assert.equal(metric(r, t, 'Wall time per merged PR').value, 235);
  assert.match(section(r, t).notes!.join(' '), /GAM-0005-before-metrics/);
});

test('by model, and effort is unavailable with a reason', () => {
  const r = load();
  assert.deepEqual(section(r, 'By model').tables![0]!.rows, [
    ['claude-opus-5-5', 3, 500, 100, 70],
    ['claude-sonnet-5-5', 7, 2380, 250, 580],
  ]);
  const eff = section(r, 'By effort').metrics![0]!;
  assert.equal(eff.value, null);
  assert.match(eff.unavailable!, /not recorded/);
});

test('rework, conflict and failed-run shares', () => {
  const r = load();
  const t = 'Rework, conflicts and failed runs';
  const v = (n: string) => metric(r, t, n).value;
  assert.equal(v('Rework: share of tokens'), 17.6); // 570 / 3230
  assert.equal(v('Rework: share of wall time'), 18.5); // 120 / 650
  assert.equal(v('Merge conflicts (resolvers): share of tokens'), 6.5); // 210 / 3230
  assert.equal(v('Merge conflicts (resolvers): share of wall time'), 10.8); // 70 / 650
  assert.equal(v('Failed or retried runs: share of tokens'), 3.1); // 100 / 3230
  assert.equal(v('Failed or retried runs: share of wall time'), 9.2); // 60 / 650
  assert.deepEqual(section(r, t).tables![0]!.rows, [
    ['first pass', 5, 2350, 400],
    ['rework', 2, 570, 120],
    ['conflict', 2, 210, 70],
    ['failed', 1, 100, 60],
  ]);
});

test('tasks without usage are named in a note, not counted as zero', () => {
  const r = load();
  assert.match(r.notes!.join('\n'), /1 task\(s\) have no recorded usage.*GAM-0005-before-metrics/);
  assert.ok(!JSON.stringify(section(r, 'Per task')).includes('GAM-0005'));
});

test('empty events.jsonl yields unavailable metrics with the reason', () => {
  const r = buildCostReport({ events: [], tasks: [] });
  const un = r.sections.flatMap((s) => s.metrics ?? []);
  assert.ok(un.length > 0 && un.every((m) => m.value === null && m.unavailable));
  assert.match(renderMarkdown(r), /events\.jsonl has no agent runs/);
  const missing = buildCostReport({ events: [], tasks: [], eventsReason: 'x/events.jsonl: file not found' });
  assert.match(JSON.stringify(toJsonValue(missing)), /file not found/);
});

test('json and markdown carry the same figures', () => {
  const r = load();
  const md = renderMarkdown(r);
  const json = toJsonValue(r);
  for (const s of json.sections)
    for (const m of s.metrics) {
      if (m.unavailable) assert.ok(md.includes(`- ${m.name}: unavailable (${m.unavailable})`));
      else assert.ok(md.includes(`- ${m.name}: ${m.value}${m.unit ? ` ${m.unit}` : ''}`), m.name);
    }
  for (const row of json.sections[1]!.tables[0]!.rows) assert.ok(md.includes(`| ${row.join(' | ')} |`));
});

test('cost: dollars per task, project and model; a run without cost is unavailable, not $0', () => {
  const ev = readEvents(factory);
  const tasks = readTasks(factory).map((t) => ({ name: t.name, status: t.status, project: t.project }));
  const r = buildCostReport({ events: ev.events, tasks, eventsReason: ev.reason });
  assert.ok(!JSON.stringify(r).includes('no money'));
  assert.equal(metric(r, 'Totals', 'Cost').value, 3.1);
  assert.equal(metric(r, 'Cost', 'Total cost').value, 3.1);
  const tables = section(r, 'Cost').tables!;
  assert.deepEqual(tables[0]!.rows, [
    ['GAM-0001-merged-clean', 2, 0, '0.70'],
    ['GAM-0002-merged-reworked', 4, 0, '1.80'],
    ['GAM-0003-conflicted', 3, 0, '0.60'],
    ['GAM-0004-timed-out', 1, 1, 'unavailable'],
  ]);
  assert.deepEqual(tables[1]!.rows, [['gam', 10, 1, '3.10']]);
  assert.deepEqual(tables[2]!.rows, [
    ['claude-opus-5-5', 3, 0, '0.60'],
    ['claude-sonnet-5-5', 7, 1, '2.50'],
  ]);
  assert.match(section(r, 'Cost').notes!.join(' '), /1 of 10 run\(s\) have no recorded cost/);
  const t = 'Rework, conflicts and failed runs';
  assert.equal(metric(r, t, 'Rework: share of cost').value, 16.1); // 0.5 / 3.1
  assert.equal(metric(r, t, 'Merge conflicts (resolvers): share of cost').value, 12.9); // 0.4 / 3.1
  const failed = metric(r, t, 'Failed or retried runs: share of cost');
  assert.equal(failed.value, null);
  assert.match(failed.unavailable!, /none of the 1 run/);
});

test('cost: no run with a recorded cost makes the total unavailable', () => {
  const events = readEvents(factory).events.map((e) => {
    if (!e.usage) return e;
    const { cost_usd: _c, ...usage } = e.usage;
    return { ...e, usage };
  });
  const r = buildCostReport({ events, tasks: [] });
  assert.equal(metric(r, 'Cost', 'Total cost').value, null);
  assert.match(metric(r, 'Cost', 'Total cost').unavailable!, /no run recorded a cost/);
});

test('auditor cost is listed as its own role, only when audits ran', () => {
  const tasks = [{ name: 'AUD-0001-x', status: 'done' }];
  const ev = (type: string, cost: number): FactoryEvent => ({
    t: 1000,
    at: '',
    type,
    task: 'AUD-0001-x',
    wall_ms: 1000,
    usage: { in: 10, out: 5, cache_read: 0, cache_create: 0, turns: 1, cost_usd: cost, models: ['m'] },
  });
  const withAudit = buildCostReport({ events: [ev('builder_finished', 1), ev('auditor_finished', 0.5)], tasks });
  const tbl = section(withAudit, 'Cost').tables!.find((t) => t.title === 'Cost per role')!;
  assert.deepEqual(
    tbl.rows.map((r) => [r[0], r[3]]),
    [
      ['auditor', '0.50'],
      ['builder', '1.00'],
    ],
  );
  const without = buildCostReport({ events: [ev('builder_finished', 1)], tasks });
  assert.equal(
    section(without, 'Cost').tables!.some((t) => t.title === 'Cost per role'),
    false,
  );
});
