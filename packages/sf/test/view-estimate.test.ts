import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const control = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-view-est-'));
process.env.FACTORY_CONTROL = control;
const STATE = path.join(control, '.dispatcher');
fs.mkdirSync(STATE, { recursive: true });
const write = (rel: string, text: string) => {
  const f = path.join(control, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, text);
};
write('projects/a/project.md', '---\nid: A\nstatus: active\n---\n\n# A\n');
write('projects/p/project.md', '---\nid: P\nstatus: paused\n---\n\n# P\n');
write('projects/d/project.md', '---\nid: D\nstatus: done\n---\n\n# D\n');
write('projects/a/tasks/A-0001-x.md', '---\nstatus: todo\n---\n\n# x\n');
write('projects/a/tasks/A-0002-h.md', '---\nstatus: todo\nassignee: human\n---\n\n# h\n');
write('projects/p/tasks/P-0001-x.md', '---\nstatus: todo\n---\n\n# x\n');
for (let i = 1; i <= 4; i++) write(`projects/d/tasks/D-000${i}-f.md`, '---\nstatus: done\n---\n\n# f\n');

const lines: string[] = [];
const ev = (type: string, task: string, more: object = {}) =>
  lines.push(JSON.stringify({ t: Date.now() - 1000, at: 'x', type, task, ...more }));
const history = (n: number) => {
  lines.length = 0;
  for (let i = 1; i <= n; i++) {
    const t = `D-000${i}-f`;
    ev('worker_finished', t, { wall_ms: 60000, usage: { cost_usd: 1 } });
    ev('reviewer_finished', t, { wall_ms: 30000 });
    ev('done', t);
  }
  fs.writeFileSync(path.join(STATE, 'events.jsonl'), lines.join('\n') + '\n');
};

const { buildView } = await import('../src/view.ts');
const { viewEstimate } = await import('../src/view-estimate.ts');

type P = { id: string; estimate?: Record<string, unknown> | null };
const proj = (v: { projects: P[] }, id: string) => v.projects.find((p) => p.id === id);

test('below 3 finished tasks the estimate says no data and has no numbers', () => {
  history(2);
  const v = buildView(Date.now()) as unknown as { estimate: Record<string, any>; projects: P[] };
  assert.equal(v.estimate.all.noData, true);
  assert.equal(v.estimate.all.timeSeconds, null);
  assert.equal(v.estimate.all.usd, null);
  assert.equal(proj(v, 'A')?.estimate?.noData, true);
  assert.equal(proj(v, 'A')?.estimate?.timeSeconds, null);
});

test('with history: a combined estimate and one per project', () => {
  history(4);
  const v = buildView(Date.now()) as unknown as { estimate: Record<string, any>; projects: P[] };
  assert.equal(v.estimate.all.noData, false);
  assert.ok(v.estimate.all.timeSeconds.pessimistic >= v.estimate.all.timeSeconds.optimistic);
  assert.ok(v.estimate.all.usd.optimistic > 0);
  const a = proj(v, 'A')?.estimate as Record<string, any>;
  assert.equal(a.noData, false);
  assert.ok(a.timeSeconds.pessimistic > 0);
  assert.equal(a.needsPeople, true); // the human task
});

test('paused and done projects carry no time estimate; the waits are marked', () => {
  history(4);
  const v = buildView(Date.now()) as unknown as { projects: P[] };
  const p = proj(v, 'P')?.estimate as Record<string, any>;
  assert.equal(p.timeSeconds, null);
  assert.equal(p.usd, null);
  assert.equal(p.needsPeople, true);
  assert.ok(p.waits >= 1);
  const d = proj(v, 'D')?.estimate as Record<string, any>;
  assert.equal(d.timeSeconds, null);
});

test('a failing estimate leaves it empty and the rest of the view intact', () => {
  assert.equal(
    viewEstimate(new Map(), Date.now(), () => {
      throw new Error('boom');
    }),
    null,
  );
  const v = buildView(Date.now()) as unknown as { rows: unknown[]; projects: P[] };
  assert.ok(v.rows.length > 0);
});
