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
  }),
];

test('a slow command of one task is the wait of the next task', () => {
  const w = waitsOf(passesOf(events), cmdsOf(events));
  const b = w.find((x) => x.task === 'B')!;
  assert.equal(b.behindOthers, 5000);
  assert.equal(b.worst?.task, 'A');
  assert.equal(w.find((x) => x.task === 'A')!.behindOthers, 0);
});

test('hand-off gap and free slots', () => {
  const h = handoffsOf(events, passesOf(events));
  assert.equal(h.length, 1);
  assert.equal(h[0]!.gap, 2000);
  assert.equal(h[0]!.slotsFree, 1);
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
