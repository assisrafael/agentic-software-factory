import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.FACTORY_CONTROL = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-ci-format-'));
const { classifyRed, formatDiff } = await import('../src/ci-heal.ts');
import type { RedEvidence } from '../src/ci-heal.ts';

const row = (text: string, check = 'fmt') => `${check}\tFormat\t2026-12-05T10:00:00.0000000Z ${text}`;
const log = (lines: string[], check = 'fmt') => lines.map((l) => row(l, check)).join('\n');

const CARGO = [
  'Diff in /home/runner/work/app/src/main.rs:3:',
  ' fn main() {',
  '-    let x=1;',
  '+    let x = 1;',
  ' }',
  '##[error]Process completed with exit code 1.',
];
const CARGO_DIFF = CARGO.slice(0, 5).join('\n');
const RUFF = [
  '--- app/a.py',
  '+++ app/a.py',
  '@@ -1,2 +1,2 @@',
  '-x=1',
  '+x = 1',
  ' y = 2',
  'Would reformat: app/a.py',
  '1 file would be reformatted',
  '##[error]Process completed with exit code 1.',
];
const ev = (l: string): RedEvidence => ({
  failures: [{ check: 'fmt', workflow: 'ci', log: l, flipped: false }],
  base: { read: true, result: 'success', failing: [] },
  others: [],
  diffFiles: ['src/main.rs'],
});

test('a cargo fmt diff alone is format-only and the diff is verbatim', () => {
  const c = classifyRed(ev(log(CARGO)));
  assert.equal(c.verdict, 'format');
  assert.equal(c.diff, CARGO_DIFF);
});

test('a unified formatter diff (ruff format --diff) is format-only', () => {
  const c = classifyRed(ev(log(RUFF)));
  assert.equal(c.verdict, 'format');
  assert.equal(c.diff, RUFF.slice(0, 6).join('\n'));
});

test('a format diff plus another failure is not format-only', () => {
  for (const extra of ['not ok 2 - parses input', 'error[E0308]: mismatched types', 'thread main panicked at x']) {
    assert.equal(formatDiff(log([...CARGO, extra]), 'fmt'), null, extra);
    assert.equal(classifyRed(ev(log([...CARGO, extra]))).verdict, 'real', extra);
  }
});

test('a format diff in one check and another failing check do not agree: real', () => {
  const e = ev(log(CARGO));
  e.failures.push({ check: 'unit', workflow: 'ci', log: log(['not ok 1 - a'], 'unit'), flipped: false });
  assert.equal(classifyRed(e).verdict, 'real');
});

test('a log without a diff is not format-only', () => {
  assert.equal(formatDiff(log(['##[error]Process completed with exit code 1.']), 'fmt'), null);
});
