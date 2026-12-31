import assert from 'node:assert/strict';
import test from 'node:test';
import { simulate, simulateScenario, timingSpread } from '../src/eta/index.ts';
import type { SimLimits, SimTask, Timing } from '../src/eta/index.ts';

const T: Timing = { builderMs: 10, reviewMs: 5, rounds: 0 }; // 15 per task
const L: SimLimits = { maxWorkers: 3, maxReviewers: 3, overlap: 'serialize' };
const t = (name: string, o: Partial<SimTask> = {}): SimTask => ({ name, project: 'p', ...o });

test('a chain takes the sum of its parts and gives the critical path', () => {
  const r = simulateScenario([t('a'), t('b', { dependsOn: ['a'] }), t('c', { dependsOn: ['b'] })], T, L);
  assert.equal(r.finishMs, 45);
  assert.deepEqual(r.criticalPath, ['a', 'b', 'c']);
  assert.equal(r.tasks.b!.startMs, 15);
});

test('independent tasks run side by side up to the worker limit', () => {
  const ts = [t('a'), t('b'), t('c'), t('d')];
  assert.equal(simulateScenario(ts, T, L).finishMs, 30);
});

test('with one worker independent tasks run one after another', () => {
  const r = simulateScenario([t('a'), t('b'), t('c')], T, { ...L, maxWorkers: 1 });
  assert.equal(r.finishMs, 45);
});

test('rework rounds add builder and review time', () => {
  assert.equal(simulateScenario([t('a')], { ...T, rounds: 2 }, L).finishMs, 45);
});

test('the reviewer limit queues reviews', () => {
  const r = simulateScenario(
    [t('a'), t('b'), t('c')],
    { builderMs: 1, reviewMs: 10, rounds: 0 },
    { ...L, maxReviewers: 1 },
  );
  assert.equal(r.finishMs, 31);
});

test('overlapping footprints never run together when serializing', () => {
  const ts = [
    t('a', { touches: ['src/x/'], repo: 'r' }),
    t('b', { touches: ['src/x/y.ts'], repo: 'r' }),
    t('c', { touches: ['docs/'], repo: 'r' }),
  ];
  const r = simulateScenario(ts, T, L);
  assert.equal(r.tasks.b!.startMs, 15);
  assert.equal(r.tasks.c!.startMs, 0);
  assert.equal(r.finishMs, 30);
  assert.equal(simulateScenario(ts, T, { ...L, overlap: 'off' }).finishMs, 15);
});

test('globs overlap by their fixed prefix; other repos never overlap', () => {
  const g = [t('a', { touches: ['src/**'], repo: 'r' }), t('b', { touches: ['src/a.ts'], repo: 'r' })];
  assert.equal(simulateScenario(g, T, L).finishMs, 30);
  const o = [t('a', { touches: ['src/'], repo: 'r' }), t('b', { touches: ['src/'], repo: 's' })];
  assert.equal(simulateScenario(o, T, L).finishMs, 15);
});

test('a dependency across projects is honoured; per project finish times', () => {
  const r = simulateScenario([t('a', { project: 'one' }), t('b', { project: 'two', dependsOn: ['a'] })], T, L);
  assert.equal(r.byProject.one, 15);
  assert.equal(r.byProject.two, 30);
  assert.equal(r.finishMs, 30);
});

test('a dependency outside the simulated set counts as done; a cycle is unscheduled', () => {
  const r = simulateScenario(
    [t('a', { dependsOn: ['gone'] }), t('x', { dependsOn: ['y'] }), t('y', { dependsOn: ['x'] })],
    T,
    L,
  );
  assert.equal(r.finishMs, 15);
  assert.deepEqual(r.unscheduled, ['x', 'y']);
});

test('a task in progress counts only its remaining share and holds its footprint', () => {
  const r = simulateScenario(
    [t('a', { inProgress: { remaining: 0.5 }, touches: ['f'], repo: 'r' }), t('b', { touches: ['f'], repo: 'r' })],
    T,
    L,
  );
  assert.equal(r.tasks.a!.finishMs, 7.5);
  assert.equal(r.tasks.b!.startMs, 7.5);
});

test('optimistic and pessimistic ends; spread from history', () => {
  const s = simulate(
    [t('a'), t('b', { dependsOn: ['a'] })],
    { optimistic: T, pessimistic: { builderMs: 20, reviewMs: 10, rounds: 1 } },
    L,
  );
  assert.equal(s.optimistic.finishMs, 30);
  assert.equal(s.pessimistic.finishMs, 120);
  const now = Date.parse('2026-12-06T00:00:00Z');
  const hist = [10, 20, 30, 40].map((b, i) => ({
    name: `h${i}`,
    builderRunsMs: [b],
    reviewRunsMs: [b],
    rounds: i % 2,
    finishedAt: now,
  }));
  const sp = timingSpread(hist, { now })!;
  assert.equal(sp.optimistic.builderMs, 10);
  assert.equal(sp.pessimistic.builderMs, 30);
  assert.equal(timingSpread([], { now }), null);
});
