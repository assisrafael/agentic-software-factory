import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.FACTORY_CONTROL = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-ci-heal-'));
const { classifyRed, describeVerdict, unreadable, failureSignatures } = await import('../src/ci-heal.ts');
import type { RedEvidence } from '../src/ci-heal.ts';

const row = (text: string, check = 'checks') => `${check}\tRun tests\t2026-12-05T10:00:00.0000000Z ${text}`;
const logOf = (test: string, file = 'test/a.test.ts', check = 'checks') =>
  [
    row(`not ok 3 - ${test}`, check),
    row(`    at ${file}:12:3`, check),
    row('##[error]Process completed with exit code 1.', check),
  ].join('\n');

const ev = (
  over: Partial<RedEvidence> & { log?: string | null; check?: string; flipped?: boolean | null } = {},
): RedEvidence => {
  const check = over.check ?? 'checks';
  return {
    failures: [
      {
        check,
        workflow: 'ci',
        log: over.log === undefined ? logOf('commit dependent assertion', 'test/a.test.ts', check) : over.log,
        flipped: over.flipped === undefined ? false : over.flipped,
      },
    ],
    base: over.base ?? { read: true, result: 'success', failing: [] },
    others: over.others ?? [],
    diffFiles: over.diffFiles === undefined ? ['src/other.ts'] : over.diffFiles,
  };
};

test('signature is check plus test name', () => {
  assert.deepEqual(failureSignatures(logOf('x y'), 'checks'), [{ check: 'checks', test: 'x y' }]);
});

test('infra: advisory endpoint 403 on the audit check', () => {
  const log = row('error: request to advisory endpoint failed: 403 Forbidden', 'security');
  const c = classifyRed(ev({ log, check: 'security' }));
  assert.equal(c.verdict, 'infra');
});

test('infra: network error', () => {
  const c = classifyRed(ev({ log: row('Error: getaddrinfo ENOTFOUND registry.npmjs.org') }));
  assert.equal(c.verdict, 'infra');
});

test('flaky: the same job on the same commit passed on a re-run', () => {
  const c = classifyRed(ev({ flipped: true }));
  assert.equal(c.verdict, 'flaky');
  assert.equal(c.flipped, true);
});

test('main-red: same signature fails on the base, file not in the diff', () => {
  const sig = { check: 'checks', test: 'commit dependent assertion' };
  const c = classifyRed(ev({ base: { read: true, result: 'failure', failing: [sig] } }));
  assert.equal(c.verdict, 'main-red');
  assert.equal(c.fileInDiff, false);
});

test('main-red: same signature fails on another open PR', () => {
  const sig = { check: 'checks', test: 'commit dependent assertion' };
  const c = classifyRed(ev({ others: [{ pr: '#7', failing: [sig] }] }));
  assert.equal(c.verdict, 'main-red');
  assert.deepEqual(c.otherPrs, ['#7']);
});

test('real: nothing matches', () => {
  assert.equal(classifyRed(ev()).verdict, 'real');
});

test('partial match is real: a known test under a new name', () => {
  const base = {
    read: true,
    result: 'failure' as const,
    failing: [{ check: 'checks', test: 'commit dependent assertion' }],
  };
  const c = classifyRed(ev({ log: logOf('commit dependent assertion v2'), base }));
  assert.equal(c.verdict, 'real');
});

test('failing file in the diff stays real, even when main is red', () => {
  const base = {
    read: true,
    result: 'failure' as const,
    failing: [{ check: 'checks', test: 'commit dependent assertion' }],
  };
  const c = classifyRed(ev({ base, diffFiles: ['test/a.test.ts'], flipped: true }));
  assert.equal(c.verdict, 'real');
  assert.equal(c.fileInDiff, true);
});

test('a security finding stays real', () => {
  const log = row('gitleaks: leaks found: 1', 'security');
  assert.equal(classifyRed(ev({ log, check: 'security' })).verdict, 'real');
  const audit = row('1 high severity vulnerability found', 'security');
  assert.equal(classifyRed(ev({ log: audit, check: 'security', flipped: true })).verdict, 'real');
});

test('missing log, unreadable base or unreadable diff give real', () => {
  assert.equal(classifyRed(ev({ log: null })).verdict, 'real');
  assert.equal(classifyRed(ev({ log: '  ' })).verdict, 'real');
  assert.equal(classifyRed(ev({ base: { read: false, result: 'unknown', failing: [] } })).verdict, 'real');
  assert.equal(classifyRed(ev({ diffFiles: null, flipped: true })).verdict, 'real');
  const u = unreadable([{ name: 'checks', workflow: 'ci', url: '', runId: '1' }]);
  assert.equal(classifyRed(u).verdict, 'real');
});

test('describeVerdict names verdict and evidence', () => {
  const c = classifyRed(ev());
  const line = describeVerdict(c, [{ name: 'checks' }]);
  assert.match(line, /real/);
  assert.match(line, /checks :: commit dependent assertion/);
  assert.match(line, /base: success/);
});
