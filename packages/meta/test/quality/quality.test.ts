import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseCommits, parseRuns } from '../../src/data/git/index.ts';
import type { Commit, Runner } from '../../src/data/git/index.ts';
import { renderJson } from '../../src/report/json.ts';
import { renderMarkdown } from '../../src/report/markdown.ts';
import { buildReport, computeFlags, prQualityFlags, readQuality } from '../../src/quality/report.ts';
import type { PrFlags, QualityInput, SignalId } from '../../src/quality/report.ts';

const fx = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'git');
const read = (f: string) => fs.readFileSync(path.join(fx, f), 'utf8');
const commits = parseCommits(read('git-log.txt'));
const runs = parseRuns(read('gh-run-list.json'));
const now = new Date('2026-12-30T00:00:00Z');

const flaggedBy = (flags: PrFlags[], n: number) =>
  (Object.entries(flags.find((f) => f.number === n)!.signals) as [SignalId, { state: string }][])
    .filter(([, s]) => s.state === 'flagged')
    .map(([id]) => id);

const c = (sha: string, date: string, subject: string, body = '', files: string[] = []): Commit => ({
  sha,
  date,
  subject,
  body,
  parents: [],
  files,
});

test('fixture: each PR is flagged only by the signals that apply', () => {
  const flags = computeFlags(
    { commits, prs: null, ciRuns: runs },
    { windowDays: 14, now, gatingWorkflows: ['checks'] },
  );
  assert.deepEqual(flaggedBy(flags, 12), ['revert', 'shared-files', 'fix-wording']);
  assert.deepEqual(flaggedBy(flags, 13), ['shared-files', 'red-ci']);
  assert.deepEqual(flaggedBy(flags, 14), []);
  // the fixture's revert body names commit aaa1111, which is #11's sha
  assert.deepEqual(flaggedBy(flags, 11), ['revert']);
});

test('revert only', () => {
  const input: QualityInput = {
    commits: [
      c('1111111aa', '2026-12-01T00:00:00Z', 'Add x (#1)', '', ['x.ts']),
      c('2222222bb', '2026-12-02T00:00:00Z', 'Undo x', 'This reverts commit 1111111aa.', []),
    ],
    prs: null,
    ciRuns: [],
  };
  const flags = computeFlags(input, { windowDays: 14, now, gatingWorkflows: ['checks'] });
  assert.deepEqual(flaggedBy(flags, 1), ['revert']);
});

test('shared files only, and the window flag', () => {
  const input: QualityInput = {
    commits: [
      c('1111111aa', '2026-12-01T00:00:00Z', 'Add x (#1)', '', ['x.ts']),
      c('2222222bb', '2026-12-10T00:00:00Z', 'Extend things (#2)', '', ['x.ts']),
    ],
    prs: null,
    ciRuns: [],
  };
  assert.deepEqual(flaggedBy(computeFlags(input, { windowDays: 14, now, gatingWorkflows: ['checks'] }), 1), [
    'shared-files',
  ]);
  assert.deepEqual(flaggedBy(computeFlags(input, { windowDays: 5, now }), 1), []);
});

test('a PR merged 2 days ago is evaluated as partial, not skipped', () => {
  const input: QualityInput = {
    commits: [
      c('1111111aa', '2026-12-28T00:00:00Z', 'Add x (#1)', '', ['x.ts']),
      c('2222222bb', '2026-12-29T00:00:00Z', 'Extend x (#2)', '', ['x.ts']),
    ],
    prs: null,
    ciRuns: [],
  };
  const flags = computeFlags(input, { windowDays: 14, now, gatingWorkflows: ['checks'] });
  const s = flags.find((f) => f.number === 1)!.signals['shared-files'];
  assert.ok(s.state === 'flagged');
  assert.deepEqual(s.partial, { observedDays: 2, windowDays: 14 });
  const md = renderMarkdown(buildReport(flags, { windowDays: 14, now, gatingWorkflows: ['checks'] }));
  assert.match(md, /followed for 2 of 14 days/);
  assert.match(md, /evaluated partially/);
});

test('fix wording only, by PR number or task id', () => {
  const input: QualityInput = {
    commits: [
      c('1111111aa', '2026-12-01T00:00:00Z', 'SFM-0003: add parser (#1)', '', ['a.ts']),
      c('2222222bb', '2026-12-02T00:00:00Z', 'Fix crash after SFM-0003 (#2)', '', ['b.ts']),
      c('3333333cc', '2026-12-03T00:00:00Z', 'Add y (#3)', 'Regression from #1', ['c.ts']),
      c('4444444dd', '2026-12-04T00:00:00Z', 'Fix typo in docs (#4)', '', ['d.ts']),
    ],
    prs: null,
    ciRuns: [],
  };
  const flags = computeFlags(input, { windowDays: 14, now, gatingWorkflows: ['checks'] });
  assert.deepEqual(flaggedBy(flags, 1), ['fix-wording']);
  assert.deepEqual(flaggedBy(flags, 4), []);
  const s = flags.find((f) => f.number === 1)!.signals['fix-wording'];
  assert.equal(s.state === 'flagged' && s.evidence.length, 2);
});

test('red CI only', () => {
  const input: QualityInput = {
    commits: [c('1111111aa', '2026-12-01T00:00:00Z', 'Add x (#1)', '', ['x.ts'])],
    prs: null,
    ciRuns: [
      { headSha: '1111111aa', conclusion: 'failure', createdAt: '2026-12-01T00:05:00Z', workflow: 'checks' },
      { headSha: '1111111aa', conclusion: 'success', createdAt: '2026-12-01T00:20:00Z', workflow: 'checks' },
    ],
  };
  assert.deepEqual(flaggedBy(computeFlags(input, { windowDays: 14, now, gatingWorkflows: ['checks'] }), 1), ['red-ci']);
  // a rerun that passed does not matter; a red first run followed by nothing else is still the first run
  const green = { ...input, ciRuns: [{ ...input.ciRuns![0]!, conclusion: 'success' }] };
  assert.deepEqual(flaggedBy(computeFlags(green, { windowDays: 14, now, gatingWorkflows: ['checks'] }), 1), []);
});

test('unavailable CI: signals 1 to 3 still run, signal 4 is reported unavailable', async () => {
  const runner: Runner = async (cmd) =>
    cmd === 'git'
      ? { ok: true, stdout: read('git-log.txt') }
      : { ok: false, stdout: '', stderr: 'gh auth login', code: 4 };
  const r = await readQuality({ runner, windowDays: 14, now });
  assert.ok(r.ok);
  assert.deepEqual(flaggedBy(r.flags, 12), ['revert', 'shared-files', 'fix-wording']);
  assert.equal(r.flags[0]!.signals['red-ci'].state, 'skipped');
  const report = buildReport(r.flags, { windowDays: 14, now, gatingWorkflows: ['checks'] }, r.notes);
  const md = renderMarkdown(report);
  assert.match(md, /Signal 4: red CI on main/);
  assert.match(md, /unavailable \(gh not authenticated\)/);
  assert.match(md, /## Unavailable/);
  assert.equal((await prQualityFlags({ runner, windowDays: 14, now })).length, 4);
});

test('report: window, counts, shares and caveats in markdown and JSON', () => {
  const flags = computeFlags({ commits, prs: null, ciRuns: runs }, { windowDays: 7, now });
  const report = buildReport(flags, { windowDays: 7, now });
  const md = renderMarkdown(report);
  assert.match(md, /Window: 7 days/);
  assert.match(md, /Signal 1: revert/);
  assert.match(md, /Flagged PRs: 2\n- Share of merged PRs: 50 %/);
  assert.match(md, /Caveat: also catches normal follow-up work/);
  const json = JSON.parse(renderJson(report));
  assert.match(json.notes[0], /Window: 7 days/);
  assert.equal(json.sections.length, 4);
  assert.match(json.sections[1].notes[0], /Caveat/);
  assert.equal(json.sections[0].metrics[0].value, 2);
});

test('red CI counts only gating workflows; others are informational', () => {
  const input = (docs: string, ci: string): QualityInput => ({
    commits: [c('1111111aa', '2026-12-01T00:00:00Z', 'Add x (#1)', '', ['x.ts'])],
    prs: null,
    ciRuns: [
      { headSha: '1111111aa', conclusion: docs, createdAt: '2026-12-01T00:05:00Z', workflow: 'Docs' },
      { headSha: '1111111aa', conclusion: ci, createdAt: '2026-12-01T00:06:00Z', workflow: 'CI' },
    ],
  });
  const opts = { windowDays: 14, now };
  const green = computeFlags(input('failure', 'success'), opts);
  assert.deepEqual(flaggedBy(green, 1), []);
  assert.equal(green[0]!.otherRedCi[0]!.by, 'Docs');
  const md = renderMarkdown(buildReport(green, opts));
  assert.match(md, /Gating workflows: CI/);
  assert.match(md, /Informational, not flagged .*Docs 1/);
  assert.deepEqual(flaggedBy(computeFlags(input('success', 'failure'), opts), 1), ['red-ci']);
  assert.deepEqual(flaggedBy(computeFlags(input('failure', 'success'), { ...opts, gatingWorkflows: ['Docs'] }), 1), [
    'red-ci',
  ]);
});
