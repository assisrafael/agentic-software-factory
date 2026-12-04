import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseReview, reviewCounts } from '../src/index.ts';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'review');
const fixture = (n: string): string => fs.readFileSync(path.join(dir, `${n}.md`), 'utf8');
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.md'));

test('at least ten real fixtures, each parses into rounds with a known verdict', () => {
  assert.ok(files.length >= 10);
  for (const f of files) {
    const rounds = parseReview(fixture(f.replace(/\.md$/, '')));
    assert.ok(rounds.length > 0, `${f}: no rounds`);
    for (const r of rounds) assert.match(r.verdict, /^(approved|changes_requested)$/, `${f}: verdict "${r.verdict}"`);
  }
});

test('every bullet that starts with a severity word becomes a finding', () => {
  for (const f of files) {
    const text = fixture(f.replace(/\.md$/, ''));
    const bullets = text.split('\n').filter((l) => /^- (\*\*)?(must-fix|nit)\b/i.test(l)).length;
    const found = reviewCounts(parseReview(text).filter((r) => r.source === 'reviewer'));
    assert.equal(found.mustFix + found.nits, bullets, f);
  }
});

test('nit with a backticked file and line', () => {
  const [r] = parseReview(fixture('SF-0055-overlap-ignore-generated'));
  assert.equal(r?.source, 'reviewer');
  assert.equal(r?.verdict, 'approved');
  assert.equal(r?.date, '2026-12-03 02:57');
  const f = r?.findings[0];
  assert.equal(f?.severity, 'nit');
  assert.equal(f?.file, 'packages/sf/src/overlap.ts');
  assert.equal(f?.line, 107);
  assert.match(f?.text ?? '', /^\(`dropGenerated`\): /);
  assert.equal(r?.findings[1]?.line, 105);
});

test('plain "nit:" lines carry no location', () => {
  const [r] = parseReview(fixture('SF-0001-typescript-toolchain'));
  assert.equal(r?.findings.length, 2);
  assert.equal(r?.findings[0]?.file, undefined);
  assert.match(r?.findings[0]?.text ?? '', /^`tsconfig.base.json` adds/);
});

test('bold severity, must-fix, and several rounds', () => {
  const rounds = parseReview(fixture('SF-0011-ts-engine'));
  assert.ok(rounds.some((r) => r.verdict === 'changes_requested'));
  const c = reviewCounts(rounds);
  assert.ok(c.mustFix >= 1);
  assert.ok(c.roundsWithMustFix >= 1 && c.roundsWithMustFix <= c.rounds);
});

test('the rendered journal format: verdict comes from the Verdict line, severity bold with location', () => {
  const md = [
    '# t',
    '',
    '## Review',
    '',
    '### Round 2 (2026-12-04 10:00) - reviewer run abcd1234',
    '- **must-fix** `src/a.ts:12` broken thing',
    '- **nit** no location',
    '- **info** just so you know',
    '**Verdict: changes_requested** (abc1234)',
    '',
    '## Log',
    '- not part of review',
  ].join('\n');
  const [r, ...more] = parseReview(md);
  assert.equal(more.length, 0);
  assert.equal(r?.round, 2);
  assert.equal(r?.verdict, 'changes_requested');
  assert.deepEqual(r?.findings, [
    { severity: 'must-fix', file: 'src/a.ts', line: 12, text: 'broken thing' },
    { severity: 'nit', text: 'no location' },
    { severity: 'info', text: 'just so you know' },
  ]);
});

test('human and ci entries', () => {
  const human = [
    '## Review',
    '',
    '### Round 1 (2026-12-02 16:00) - changes_requested',
    '',
    'source: human (PR https://x/pull/14). Treat every item as must-fix.',
    '',
    '- someone (COMMENTED):',
    '  - someone, package.json:7:',
    '    > We should use oxlint.',
  ].join('\n');
  const [h] = parseReview(human);
  assert.equal(h?.source, 'human');
  assert.deepEqual(h?.findings, [
    { severity: 'must-fix', file: 'package.json', line: 7, text: 'We should use oxlint.' },
  ]);
  const ci = [
    '## Review',
    '',
    '### Round 1 (2026-12-02 16:00) - changes_requested',
    '',
    'source: ci (PR https://x/pull/42). The checks failed.',
    '',
    '- check: CI / checks',
    '  step: Test',
  ].join('\n');
  const [c] = parseReview(ci);
  assert.equal(c?.source, 'ci');
  assert.deepEqual(c?.findings, [{ severity: 'must-fix', text: 'check: CI / checks' }]);
});

test('no review section, no rounds', () => {
  assert.deepEqual(parseReview('# t\n\n## Log\n- x'), []);
});

test('counts and yield', () => {
  const c = reviewCounts(
    parseReview(
      '## Review\n\n### Round 1 (d) - changes_requested\n- must-fix: a\n- nit: b\n\n### Round 2 (d) - approved\n- nit: c\n',
    ),
  );
  assert.deepEqual(c, { rounds: 2, mustFix: 1, nits: 2, roundsWithMustFix: 1 });
});
