import assert from 'node:assert/strict';
import test from 'node:test';
import { appendFindingsText, parseFindings } from '../src/index.ts';
import type { FindingsRun } from '../src/index.ts';

const run1: FindingsRun = {
  run: 1,
  date: '2026-12-06 20:00',
  lens: 'security',
  findings: [
    {
      severity: 'high',
      file: 'src/a.ts',
      line: 12,
      evidence: 'user input reaches exec',
      fix: 'use execFile',
      validation: { state: 'confirmed' },
    },
    {
      severity: 'low',
      file: 'README.md',
      evidence: 'stale line',
      fix: 'remove it',
      validation: { state: 'unverified', reason: 'could not reproduce' },
    },
  ],
};
const run2: FindingsRun = {
  run: 2,
  date: '2026-12-07 09:00',
  findings: [{ severity: 'info', file: 'b.ts', line: 1, evidence: 'e', fix: 'f', validation: { state: 'pending' } }],
};

test('appended findings read back with the same values, grouped per run', () => {
  let text = '---\nstatus: todo\n---\n\n# T\n\n## Log\n\n- x\n';
  text = appendFindingsText(text, run1);
  text = appendFindingsText(text, run2);
  assert.match(text, /\n## Findings\n\n### Run 1 \(2026-12-06 20:00\) - security\n- high `src\/a\.ts:12`/);
  assert.deepEqual(parseFindings(text), [run1, run2]);
});

test('findings are inserted before a later section', () => {
  const text = appendFindingsText('# T\n\n## Findings\n\n### Run 1 (d)\n\n## Result\n\nok\n', run2);
  assert.ok(text.indexOf('Run 2') < text.indexOf('## Result'));
  assert.equal(parseFindings(text).length, 2);
});

test('a task with no findings section has no findings', () => {
  assert.deepEqual(parseFindings('# T\n\n## Review\n\n### Round 1 (d) - approved\n'), []);
  assert.deepEqual(parseFindings(''), []);
});

test('a folder and the whole repo read back as written, next to a file with a line', async () => {
  const { renderFindingsRun, parseFindings } = await import('../src/tasks/findings.ts');
  const v = { state: 'pending' as const };
  const findings = [
    { severity: 'high', file: 'a.ts', line: 3, evidence: 'e', fix: 'f', validation: v },
    { severity: 'low', file: 'src/lib/', evidence: 'e', fix: 'f', validation: v },
    { severity: 'low', file: '.', evidence: 'e', fix: 'f', validation: v },
  ] as const;
  const md = `## Findings\n${renderFindingsRun({ run: 1, date: '2026-12-08', findings: [...findings] })}\n`;
  assert.deepEqual(parseFindings(md)[0]?.findings, findings);
});
