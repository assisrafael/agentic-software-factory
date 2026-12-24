import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const control = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-metrics-'));
process.env.FACTORY_CONTROL = control;
fs.mkdirSync(path.join(control, '.dispatcher'), { recursive: true });
const task = (id: string, status: string) => {
  const dir = path.join(control, 'projects', 'p', 'tasks');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${id}.md`), `---\nstatus: ${status}\n---\n\n# ${id}\n`);
};
fs.mkdirSync(path.join(control, 'projects', 'p'), { recursive: true });
fs.writeFileSync(path.join(control, 'projects', 'p', 'project.md'), '---\nid: P\nstatus: active\n---\n\n# p\n');
task('P-0001-clean', 'done');
task('P-0002-reworked', 'done');
task('P-0003-open', 'doing');

const u = (i: number, o: number, turns: number) => ({
  in: i,
  cache_read: 10,
  cache_create: 5,
  out: o,
  turns,
  models: ['m'],
});
const T = Date.parse('2026-01-01T00:00:00Z');
const ev = (min: number, type: string, task: string, data: object = {}) => ({
  t: T + min * 60000,
  at: new Date(T + min * 60000).toISOString(),
  type,
  task,
  ...data,
});
const events = [
  ev(0, 'eligible', 'P-0001-clean'),
  ev(1, 'builder_started', 'P-0001-clean'),
  ev(11, 'builder_finished', 'P-0001-clean', { wall_ms: 600000, usage: u(100, 50, 7) }),
  ev(12, 'reviewer_finished', 'P-0001-clean', { wall_ms: 60000, usage: u(20, 5, 2) }),
  ev(20, 'done', 'P-0001-clean', { commits: 2, files: 3, added: 30, removed: 4 }),
  ev(0, 'eligible', 'P-0002-reworked'),
  ev(5, 'builder_started', 'P-0002-reworked'),
  ev(15, 'worker_finished', 'P-0002-reworked', { wall_ms: 300000, usage: u(100, 10, 3) }), // legacy event name
  ev(16, 'sent_back', 'P-0002-reworked', { reason: 'review' }),
  ev(17, 'sent_back', 'P-0002-reworked', { reason: 'conflict' }),
  ev(18, 'conflict', 'P-0002-reworked'),
  ev(40, 'done', 'P-0002-reworked', { commits: 1, files: 1, added: 5, removed: 1 }),
  ev(41, 'status', 'P-0003-open', { to: 'blocked' }),
  ev(42, 'status', 'p', { from: 'active', to: 'done' }), // project.md event
  ev(43, 'status', 'gone-project', { from: 'draft', to: 'active' }), // project no longer on disk
];
fs.writeFileSync(
  path.join(control, '.dispatcher', 'events.jsonl'),
  events.map((e) => JSON.stringify(e)).join('\n') + '\n',
);

const { compute, render, renderTsv } = await import('../src/metrics.ts');

test('compute aggregates lead time, rework, conflicts and tokens per task', () => {
  const { rows } = compute();
  const by = Object.fromEntries(rows.map((r) => [r.task, r]));
  const a = by['P-0001-clean']!;
  assert.equal(a.lead_ms, 20 * 60000);
  assert.equal(a.queue_ms, 60000);
  assert.equal(a.work_ms, 600000);
  assert.equal(a.review_ms, 60000);
  assert.equal(a.rework, 0);
  assert.deepEqual(a.builder, { usd: 0, in: 115, out: 50, turns: 7 });
  assert.deepEqual([a.commits, a.files, a.added, a.removed], [2, 3, 30, 4]);
  const b = by['P-0002-reworked']!;
  assert.equal(b.rework, 1); // sent_back for a conflict is not review rework
  assert.equal(b.conflicts, 2); // conflict event + sent_back(conflict)
  assert.equal(b.builder_runs, 1);
  assert.equal(b.lead_ms, 40 * 60000);
  const c = by['P-0003-open']!;
  assert.equal(c.blocked, 1);
  assert.equal(c.lead_ms, null);
  assert.equal(c.status, 'doing');
});

test('summary: first-pass rate and totals', () => {
  const { summary: s } = compute();
  assert.equal(s.tasks, 3);
  assert.equal(s.done, 2);
  assert.equal(s.in_progress, 1);
  assert.equal(s.first_pass_rate, 0.5);
  assert.equal(s.avg_lead_ms, 30 * 60000);
  assert.equal(s.rework_rounds, 1);
  assert.equal(s.conflicts, 2);
  assert.equal(s.turns, 12);
  assert.equal(s.lines_added, 35);
  assert.equal(s.since, new Date(T).toISOString());
});

test('render and renderTsv', () => {
  const data = compute();
  const md = render(data);
  assert.match(md, /2\/3 done · 1 in progress · 0 todo · 0 blocked/);
  assert.match(md, /First-pass approval .*: 50%/);
  assert.match(md, /\| P-0001-clean \| P \| done \| 20m00s \|/);
  const tsv = renderTsv(data).trim().split('\n');
  assert.equal(tsv.length, 3);
  assert.deepEqual(tsv[0]!.split('\t').slice(0, 2), ['P-0001-clean', 'done']);
});

test('project status events are not listed as tasks', () => {
  const { rows } = compute();
  assert.deepEqual(
    rows.map((r) => r.task),
    ['P-0001-clean', 'P-0002-reworked', 'P-0003-open'],
  );
  assert.ok(!render(compute()).includes('removed'));
});

test('budget: tokens per project exclude cache reads; the limit comes from project.md or the default', async () => {
  const { projectTokens, projectLimit } = await import('../src/budget.ts');
  assert.equal(projectTokens().get('P'), 150 + 25 + 110);
  assert.equal(projectLimit({ fm: { max_tokens: 500 } }, 100), 500);
  assert.equal(projectLimit({ fm: {} }, 100), 100);
  assert.equal(projectLimit({ fm: {} }, null), null);
  assert.match(render(compute(), [{ project: 'P', used: 250, limit: 1000 }]), /\| P \| 250 \| 1\.0k \| 25% \|/);
});
