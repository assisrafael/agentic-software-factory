import assert from 'node:assert/strict';
import test from 'node:test';
import { historyMedians, weightedMedian } from '../src/eta/index.ts';
import type { FinishedTask } from '../src/eta/index.ts';

const NOW = Date.parse('2026-12-06T00:00:00Z');
const DAY = 86_400_000;
const task = (name: string, o: Partial<FinishedTask> = {}): FinishedTask => ({
  name,
  builderRunsMs: [60_000],
  reviewRunsMs: [30_000],
  rounds: 0,
  usd: 1,
  finishedAt: NOW,
  ...o,
});

test('medians of builder, review, rounds and cost', () => {
  const r = historyMedians(
    [
      task('a', { builderRunsMs: [10, 20], reviewRunsMs: [5], rounds: 0, usd: 1 }),
      task('b', { builderRunsMs: [100], reviewRunsMs: [50], rounds: 1, usd: 3 }),
      task('c', { builderRunsMs: [40], reviewRunsMs: [20], rounds: 2, usd: 2 }),
    ],
    { now: NOW },
  );
  assert.equal(r.builderMs, 40);
  assert.equal(r.reviewMs, 20);
  assert.equal(r.rounds, 1);
  assert.equal(r.usd, 2);
  assert.equal(r.taskCount, 3);
});

test('recent tasks count for more', () => {
  const tasks = [
    task('old1', { builderRunsMs: [10], finishedAt: NOW - 120 * DAY }),
    task('old2', { builderRunsMs: [10], finishedAt: NOW - 120 * DAY }),
    task('new', { builderRunsMs: [500], finishedAt: NOW }),
  ];
  assert.equal(historyMedians(tasks, { now: NOW }).builderMs, 500);
  const flat = tasks.map((t) => ({ ...t, finishedAt: NOW }));
  assert.equal(historyMedians(flat, { now: NOW }).builderMs, 10);
});

test('human tasks do not affect builder, review or rework figures', () => {
  const r = historyMedians(
    [task('a'), task('h', { assignee: 'human', builderRunsMs: [9e9], reviewRunsMs: [9e9], rounds: 9 })],
    { now: NOW },
  );
  assert.equal(r.builderMs, 60_000);
  assert.equal(r.reviewMs, 30_000);
  assert.equal(r.rounds, 0);
  assert.equal(r.taskCount, 2);
  assert.equal(r.agentTaskCount, 1);
});

test('no history gives empty figures', () => {
  const r = historyMedians([], { now: NOW });
  assert.deepEqual(r, { builderMs: null, reviewMs: null, rounds: null, usd: null, taskCount: 0, agentTaskCount: 0 });
});

test('accepts ISO finish times and skips invalid ones', () => {
  const r = historyMedians([task('a', { finishedAt: '2026-12-05T00:00:00Z' }), task('b', { finishedAt: 'nope' })], {
    now: NOW,
  });
  assert.equal(r.taskCount, 1);
});

test('weightedMedian averages at an exact tie', () => {
  assert.equal(
    weightedMedian([
      { value: 1, weight: 1 },
      { value: 3, weight: 1 },
    ]),
    2,
  );
  assert.equal(weightedMedian([]), null);
});
