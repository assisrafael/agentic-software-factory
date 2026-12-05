import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.FACTORY_CONTROL = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-ci-triage-'));
const { failureExcerpt, parseAlerts, isCodeScanning, nextReviewRound } = await import('../src/ci.ts');

const row = (step: string, text: string) => `checks\t${step}\t2026-12-01T10:00:00.0000000Z ${text}`;

test('failureExcerpt: failing step section, not the post-job cleanup tail', () => {
  const log = [
    row('Run tests', 'running 3 tests'),
    row('Run tests', 'not ok 2 - parses config'),
    row('Run tests', '##[error]Process completed with exit code 1.'),
    row('Post Run actions/checkout@v4', 'Post job cleanup.'),
    row('UNKNOWN STEP', 'Removing includeIf entries pointing to credentials config'),
    row('UNKNOWN STEP', 'Removing credentials config'),
  ].join('\n');
  const out = failureExcerpt(log, 'Run tests');
  assert.match(out, /not ok 2 - parses config/);
  assert.match(out, /##\[error\]Process completed/);
  assert.doesNotMatch(out, /includeIf|cleanup/);
});

test('failureExcerpt: finds the step from ##[error] when the step name is unknown', () => {
  const log = [row('Lint', 'bad.ts:1 unused'), row('Lint', '##[error]exit 1'), row('UNKNOWN STEP', 'Removing x')].join(
    '\n',
  );
  assert.equal(failureExcerpt(log), 'bad.ts:1 unused\n##[error]exit 1');
});

test('failureExcerpt: plain text falls back to the tail', () => {
  assert.equal(failureExcerpt('a\nb\nc', '', 2), 'b\nc');
});

test('parseAlerts: rule, file, line from a code-scanning response', () => {
  const json = JSON.stringify([
    {
      rule: { id: 'js/path-injection', description: 'Uncontrolled path' },
      most_recent_instance: {
        location: { path: 'src/a.ts', start_line: 12 },
        message: { text: 'This depends on user input.' },
      },
    },
  ]);
  assert.deepEqual(parseAlerts(json), [
    { rule: 'js/path-injection', path: 'src/a.ts', line: 12, message: 'This depends on user input.' },
  ]);
  assert.deepEqual(parseAlerts('{"message":"Not Found"}'), []);
  assert.ok(isCodeScanning('CodeQL') && !isCodeScanning('checks'));
});

test('nextReviewRound: one counter across reviewer, CI and human entries', () => {
  const file = path.join(process.env.FACTORY_CONTROL!, 'T.md');
  fs.writeFileSync(
    file,
    '# T\n\n## Review\n### Round 1 (2026-12-01 10:00) - changes_requested\n- x\n\n### Round 2 (2026-12-01 11:00) - changes_requested\n\nsource: ci (PR 1).\n- check: a\n',
  );
  assert.equal(nextReviewRound({ file, fm: { rework_round: 1, ci_round: 0 } } as any), 3);
  assert.equal(nextReviewRound({ file: '/nonexistent', fm: { rework_round: 1, ci_round: 1 } } as any), 3);
});
