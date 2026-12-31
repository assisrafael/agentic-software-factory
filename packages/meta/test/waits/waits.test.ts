import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildWaitsReport, waitsOf, cmdsOf, passesOf, handoffsOf } from '../../src/waits/compute.ts';
import type { FactoryEvent } from '../../src/data/factory/events.ts';

const ev = (type: string, task: string | null, t: number, rest: Record<string, unknown> = {}): FactoryEvent =>
  ({ t, at: '', type, task, ...rest }) as FactoryEvent;
const cmd = (task: string | null, kind: string, start: number, ms: number, pass = 1000) =>
  ev('cmd', task, start + ms, { kind, start, ms, ok: true, pass });

const events: FactoryEvent[] = [
  cmd('A', 'gh pr merge', 1000, 5000), // slow command of A
  cmd('B', 'git fetch', 6000, 100),
  cmd('B', 'git push', 6100, 50),
  cmd(null, 'git fetch', 6200, 300),
  ev('pass', null, 7000, {
    pass: 1000,
    start: 1000,
    end: 7000,
    ms: 6000,
    slots_free: 2,
    slots_max: 3,
    max_beat_gap_ms: 4800,
    eligible: 1,
    eligible_tasks: ['B'],
  }),
  ev('builder_finished', 'A', 7500),
  ev('builder_started', 'B', 9500),
  ev('pass', null, 12000, {
    pass: 9000,
    start: 9000,
    end: 12000,
    ms: 3000,
    slots_free: 1,
    slots_max: 3,
    max_beat_gap_ms: 100,
    eligible: 1,
    eligible_tasks: ['B'],
  }),
];

test('a slow command of one task is the wait of the next task', () => {
  const w = waitsOf(passesOf(events), cmdsOf(events));
  const b = w.find((x) => x.task === 'B')!;
  assert.equal(b.behindOthers, 5000);
  assert.equal(b.worst?.task, 'A');
  assert.equal(w.find((x) => x.task === 'A')!.behindOthers, 0);
});

test('hand-off gap counts time with an eligible task and a free slot', () => {
  const { handoffs: h, leftOut } = handoffsOf(events, passesOf(events));
  assert.equal(h.length, 1);
  assert.equal(h[0]!.gap, 2000);
  assert.equal(h[0]!.slotsFree, 2);
  assert.equal(h[0]!.waiting, 'B');
  assert.equal(leftOut, 0);
});

test('no eligible task, no gap', () => {
  const none = events.map((e) => (e.type === 'pass' ? ({ ...e, eligible: 0, eligible_tasks: [] } as FactoryEvent) : e));
  assert.equal(handoffsOf(none, passesOf(none)).handoffs.length, 0);
  const full = events.map((e) => (e.type === 'pass' ? ({ ...e, slots_free: 0 } as FactoryEvent) : e));
  assert.equal(handoffsOf(full, passesOf(full)).handoffs.length, 0);
});

test('finishes before the first pass event are left out and counted; a long stop is not a wait', () => {
  const ev2 = [
    ev('builder_finished', 'Z', 100),
    ev('builder_started', 'Y', 50_000_000),
    ...events.filter((e) => e.type === 'pass'),
    ev('builder_finished', 'A', 7500),
    ev('builder_started', 'B', 9500),
  ];
  const r = handoffsOf(ev2, passesOf(ev2));
  assert.equal(r.leftOut, 1);
  assert.equal(r.handoffs.length, 1);
  // a finish followed by a start hours later, past the last pass, counts only what the passes saw
  const late = [...events, ev('builder_finished', 'C', 12500), ev('builder_started', 'D', 90_000_000)];
  const g = handoffsOf(late, passesOf(late)).handoffs.find((x) => x.finished.task === 'C');
  assert.equal(g, undefined);
});

test('report figures', () => {
  const r = buildWaitsReport({ events, eventsReason: null });
  const m = (s: string, n: string) => r.sections.find((x) => x.title === s)!.metrics!.find((x) => x.name === n)!;
  assert.equal(m('Passes', 'Longest pass').value, 6);
  assert.equal(m('Heartbeat', 'Longest time without a heartbeat').value, 4.8);
  const kinds = r.sections.find((s) => s.title === 'Commands')!.tables![0]!.rows;
  assert.equal(kinds[0]![0], 'gh pr merge');
});

test('no events gives an unavailable report, not a crash', () => {
  const r = buildWaitsReport({ events: [], eventsReason: 'x: file not found' });
  assert.equal(r.sections[0]!.metrics![0]!.value, null);
});

test('auditor runs count as agent starts and finishes in handoffs', () => {
  const pass = ev('pass', null, 12000, {
    pass: 9000,
    start: 9000,
    end: 12000,
    ms: 3000,
    slots_free: 1,
    slots_max: 3,
    max_beat_gap_ms: 100,
    eligible: 1,
    eligible_tasks: ['B'],
  });
  const first = ev('pass', null, 7000, {
    pass: 1000,
    start: 1000,
    end: 7000,
    ms: 6000,
    slots_free: 2,
    slots_max: 3,
    eligible: 1,
    eligible_tasks: ['B'],
  });
  const evs = [first, ev('auditor_finished', 'A', 7500), ev('auditor_started', 'B', 9500), pass];
  const { handoffs: h } = handoffsOf(evs, passesOf(evs));
  assert.equal(h.length, 1);
  assert.equal(h[0]!.finished.type, 'auditor_finished');
  assert.equal(h[0]!.started.type, 'auditor_started');
});
