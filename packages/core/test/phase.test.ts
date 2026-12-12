import assert from 'node:assert/strict';
import test from 'node:test';
import { PHASES, taskPhase } from '../src/index.ts';
import type { PhaseContext, TaskPhase } from '../src/index.ts';

const NOW = 1_000_000_000;
const base: PhaseContext = { unmetDeps: [], now: NOW };
const cases: [string, Record<string, string | number>, Partial<PhaseContext>, TaskPhase][] = [
  ['waiting_deps', { status: 'todo' }, { unmetDeps: ['KGR-0001'] }, { phase: 'waiting_deps', deps: ['KGR-0001'] }],
  ['held', { status: 'todo' }, { heldBy: 'KGR-0009' }, { phase: 'held', by: 'KGR-0009' }],
  ['eligible', { status: 'todo' }, {}, { phase: 'eligible' }],
  ['building', { status: 'doing' }, { agents: { builder: true } }, { phase: 'building' }],
  ['awaiting_ci', { status: 'review', pr: 'x', ci_state: 'pending' }, {}, { phase: 'awaiting_ci' }],
  ['awaiting_review', { status: 'review' }, {}, { phase: 'awaiting_review' }],
  ['reviewing', { status: 'review', review_verdict: 'pending' }, {}, { phase: 'reviewing' }],
  ['approved_waiting_merge', { status: 'review', review_verdict: 'approved' }, {}, { phase: 'approved_waiting_merge' }],
  [
    'resolving (agent)',
    { status: 'review', review_verdict: 'approved' },
    { agents: { resolver: true } },
    { phase: 'resolving', resolverRunning: true },
  ],
  [
    'resolving (conflicting PR)',
    { status: 'review', review_verdict: 'approved', reviewed_sha: 'abc' },
    { pr: { state: 'CONFLICTING', sha: 'abc', at: NOW - 1000 } },
    { phase: 'resolving', resolverRunning: false },
  ],
  [
    'stale conflict is ignored',
    { status: 'review', review_verdict: 'approved', reviewed_sha: 'abc' },
    { pr: { state: 'CONFLICTING', sha: 'abc', at: NOW - 700000 } },
    { phase: 'approved_waiting_merge' },
  ],
  [
    'rework_queued (todo)',
    { status: 'todo', rework_round: 1, rework_reason: 'ci' },
    {},
    { phase: 'rework_queued', reason: 'ci' },
  ],
  [
    'rework_queued (CI send-back, no rework_round)',
    { status: 'todo', ci_round: 1, rework_reason: 'ci' },
    {},
    { phase: 'rework_queued', reason: 'ci' },
  ],
  [
    'rework_queued (review)',
    { status: 'review', review_verdict: 'sent_back' },
    {},
    { phase: 'rework_queued', reason: 'review' },
  ],
  ['human_step', { status: 'todo' }, { human: true }, { phase: 'human_step' }],
  ['blocked', { status: 'blocked', blocked_reason: 'ci_limit' }, {}, { phase: 'blocked', blocked_reason: 'ci_limit' }],
  ['done', { status: 'done' }, {}, { phase: 'done' }],
  ['cancelled', { status: 'cancelled' }, {}, { phase: 'cancelled' }],
];

for (const [name, fm, ctx, want] of cases)
  test(`taskPhase: ${name}`, () => {
    assert.deepEqual(taskPhase({ fm }, { ...base, ...ctx }), want);
  });

test('taskPhase: every phase is covered by a case', () => {
  assert.deepEqual([...new Set(cases.map((c) => c[3].phase))].sort(), [...PHASES].sort());
});
