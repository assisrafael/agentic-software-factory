import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { readEvents } from '../../src/data/factory/index.ts';
import type { PrFlags, SignalState } from '../../src/quality/signals.ts';
import { renderJson } from '../../src/report/json.ts';
import { renderMarkdown } from '../../src/report/markdown.ts';
import { computeReview } from '../../src/review/compute.ts';
import { buildReport, readReview } from '../../src/review/report.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = path.join(here, '..', 'fixtures', 'review');
const dist = path.join(here, '..', '..', 'dist', 'review.mjs');

const clear: SignalState = { state: 'clear' };
const flag = (number: number, taskId: string, bad?: 'fix-wording' | 'revert' | 'shared-files'): PrFlags => ({
  number,
  title: 't',
  taskId,
  mergedAt: '2026-12-01T00:00:00Z',
  signals: {
    revert: clear,
    'shared-files': clear,
    'fix-wording': clear,
    'red-ci': clear,
    ...(bad ? { [bad]: { state: 'flagged', evidence: [] } } : {}),
  },
  otherRedCi: [],
});

const tasks = ['ALP-0001-first', 'ALP-0002-second', 'ALP-0003-third', 'ALP-0004-first-too'].map((name, i) => ({
  name,
  pr: `https://github.com/example/repo/pull/${i + 1}`,
  reworkReason: name === 'ALP-0003-third' ? 'human' : null,
}));
const events = readEvents(fixture).events;
const flags = [
  flag(1, 'ALP-0001'),
  flag(2, 'ALP-0002', 'fix-wording'),
  flag(3, 'ALP-0003'),
  flag(4, 'ALP-0004', 'shared-files'),
];

test('verdicts per round and rounds to approval', () => {
  const s = computeReview({ tasks, events, flags });
  assert.deepEqual(s.rounds, [
    { round: 1, reviews: 5, approved: 2, changesRequested: 3 },
    { round: 2, reviews: 2, approved: 1, changesRequested: 1 },
    { round: 3, reviews: 1, approved: 1, changesRequested: 0 },
  ]);
  assert.equal(s.undecidedReviews, 1);
  assert.deepEqual(
    [...s.roundsToApproval],
    [
      [1, 2],
      [2, 1],
      [3, 1],
    ],
  );
  assert.equal(s.meanRoundsToApproval, 1.75);
  assert.equal(s.firstRoundApprovals, 2);
  assert.equal(s.tasksReviewed, 5);
});

test('post-approval problem rate: human fix or flagged PR; shared files does not count', () => {
  const s = computeReview({ tasks, events, flags });
  assert.deepEqual(s.humanFix, ['ALP-0003-third']);
  assert.deepEqual(s.flagged, ['ALP-0002-second']);
  assert.deepEqual(s.problems, ['ALP-0002-second', 'ALP-0003-third']);
  assert.match(renderMarkdown(buildReport(s)), /Post-approval problem rate: 50 %/);
});

test('without git/gh data the PR-based metrics are unavailable but the human fix is not', () => {
  const s = computeReview({ tasks, events, flags: null, flagsReason: 'gh not authenticated' });
  assert.equal(s.problems, null);
  const md = renderMarkdown(buildReport(s, 'gh not authenticated'));
  assert.match(md, /Post-approval problem rate: unavailable \(gh not authenticated\)/);
  assert.match(md, /Human fix after approval: 25 %/);
});

test('findings metrics are unavailable with the reason "no structured findings"', () => {
  const report = buildReport(computeReview({ tasks, events, flags }));
  const f = report.sections.find((x) => x.title === 'Findings')!;
  assert.equal(f.metrics!.length, 3);
  for (const m of f.metrics!) {
    assert.equal(m.value, null);
    assert.equal(m.unavailable, 'no structured findings');
  }
  assert.match(renderMarkdown(report), /Findings per round: unavailable \(no structured findings\)/);
});

test('no reviews at all: nothing divides by zero', () => {
  const md = renderMarkdown(buildReport(computeReview({ tasks: [], events: [], flags: [] })));
  assert.match(md, /Mean rounds to approval: unavailable/);
  assert.match(md, /First-round approval share: unavailable/);
});

test('markdown and JSON agree, also through the built command', async () => {
  const { report } = await readReview(fixture);
  const json = JSON.parse(renderJson(report));
  assert.equal(json.title, 'Review quality report');
  const md = renderMarkdown(report);
  for (const s of report.sections) assert.match(md, new RegExp(`## ${s.title}`));
  const cli = JSON.parse(execFileSync('node', [dist, '--json', '--factory', fixture], { encoding: 'utf8' }));
  assert.deepEqual(cli.sections[0].tables[0].rows[0], [1, 5, 2, 3]);
});
