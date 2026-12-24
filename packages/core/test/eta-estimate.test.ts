import assert from 'node:assert/strict';
import test from 'node:test';
import { estimateEta } from '../src/eta/index.ts';
import type { EstimateInput, EstimateTask } from '../src/eta/index.ts';
import type { FinishedTask } from '../src/eta/index.ts';

const NOW = Date.parse('2026-12-01T00:00:00Z');
const fin = (i: number, b = 10, usd = 1): FinishedTask => ({
  name: `f${i}`,
  builderRunsMs: [b],
  reviewRunsMs: [5],
  rounds: 0,
  usd,
  finishedAt: NOW,
});
const task = (name: string, o: Partial<EstimateTask> = {}): EstimateTask => ({ name, project: 'p', ...o });
const input = (o: Partial<EstimateInput> = {}): EstimateInput => ({
  tasks: [task('a'), task('b', { dependsOn: ['a'] })],
  projects: [{ id: 'p', maxUsd: 100 }],
  finished: [fin(1), fin(2), fin(3)],
  limits: { maxWorkers: 2, maxReviewers: 2, overlap: 'serialize' },
  now: NOW,
  ...o,
});

test('cold start: below 3 finished tasks there are no numbers', () => {
  const r = estimateEta(input({ finished: [fin(1), fin(2)] }));
  assert.equal(r.status, 'no-data');
  assert.equal(r.confidence, 'none');
  assert.equal(r.timeMs, null);
  assert.equal(r.usd, null);
  assert.equal(r.projects[0]!.timeMs, null);
  assert.equal(r.projects[0]!.usd, null);
  assert.ok(r.assumptions.length > 0);
});

test('3 finished tasks give a time and cost range marked low confidence', () => {
  const r = estimateEta(input());
  assert.equal(r.status, 'estimate');
  assert.equal(r.confidence, 'low');
  assert.deepEqual(r.timeMs, { optimistic: 30, pessimistic: 30 });
  assert.deepEqual(r.usd, { optimistic: 2, pessimistic: 2 });
  assert.deepEqual(r.criticalPath!.pessimistic, ['a', 'b']);
  assert.ok(r.assumptions.length > 0);
});

test('confidence rises with history', () => {
  const r = estimateEta(input({ finished: Array.from({ length: 10 }, (_, i) => fin(i)) }));
  assert.equal(r.confidence, 'medium');
});

test('a project whose projected cost exceeds its budget is stopped by its budget', () => {
  const r = estimateEta(input({ projects: [{ id: 'p', maxUsd: 1.5 }] }));
  assert.equal(r.projects[0]!.stoppedByBudget, true);
  assert.equal(r.projects[0]!.budgetUsd, 1.5);
  // spend so far counts, and the default budget applies when the project has none
  const s = estimateEta(input({ projects: [{ id: 'p', spentUsd: 9 }], defaultMaxUsd: 10 }));
  assert.equal(s.projects[0]!.stoppedByBudget, true);
  assert.equal(estimateEta(input({ projects: [{ id: 'p' }] })).projects[0]!.stoppedByBudget, false);
});

test('waits are listed apart and add nothing to the range', () => {
  const r = estimateEta(
    input({
      tasks: [
        task('a'),
        task('h', { human: true }),
        task('m', { manualMerge: true }),
        task('x', { hold: 'overlaps a running task' }),
        task('z', { project: 'q' }),
      ],
      projects: [{ id: 'p' }, { id: 'q', paused: true }],
      usageLimitWaits: [{ reason: 'usage limit reached', until: '2026-12-01T05:00:00Z' }],
    }),
  );
  const kinds = r.waits.map((w) => w.kind).sort();
  assert.deepEqual(kinds, ['hold', 'human-task', 'manual-merge', 'paused-project', 'usage-limit']);
  assert.equal(r.waits.find((w) => w.kind === 'human-task')!.task, 'h');
  assert.match(r.waits.find((w) => w.kind === 'usage-limit')!.waitsFor, /until 2026-12-01T05:00:00/);
  // only a and m run (in parallel): 15 each
  assert.equal(r.timeMs!.pessimistic, 15);
  assert.equal(r.projects.find((p) => p.project === 'q')!.tasks, 0);
});

test('overall totals cover every project', () => {
  const r = estimateEta(
    input({
      tasks: [task('a'), task('b', { project: 'q' }), task('c', { project: 'q', dependsOn: ['b'] })],
      projects: [{ id: 'p' }, { id: 'q' }],
    }),
  );
  assert.equal(r.projects.find((p) => p.project === 'p')!.timeMs!.pessimistic, 15);
  assert.equal(r.projects.find((p) => p.project === 'q')!.timeMs!.pessimistic, 30);
  assert.equal(r.timeMs!.pessimistic, 30);
  assert.equal(r.usd!.pessimistic, 3);
});
