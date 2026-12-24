import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-findview-'));
const control = path.join(root, 'control');
const w = (rel: string, text: string) => {
  const f = path.join(control, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, text);
};
const FINDINGS =
  '\n## Findings\n\n### Run 1 (2026-01-02 10:00) - security\n' +
  '- high `src/a.ts:12`\n  - evidence: user input reaches exec\n  - fix: validate it\n  - validation: pending\n' +
  '- low `src/b.ts`\n  - evidence: weak hash\n  - fix: use sha256\n  - validation: confirmed - reproduced\n';
w('config.yml', '');
w('projects/alpha/project.md', '---\nid: AL\nstatus: active\npriority: high\n---\n# Alpha\n');
w('projects/alpha/tasks/AL-0001-aud.md', `---\nstatus: done\naudit: security\nrepo: /r\n---\n\n# Aud\n${FINDINGS}`);
w('projects/alpha/tasks/AL-0002-plain.md', '---\nstatus: todo\n---\n\n# Plain\n');
fs.mkdirSync(path.join(control, '.dispatcher'));
process.env.FACTORY_CONTROL = control;

const { statusRows, formatRow } = await import('../src/status.ts');
const { showTask, formatShow } = await import('../src/taskshow.ts');
const { traceOf, formatTrace } = await import('../src/trace.ts');
const { factsOf } = await import('../src/view-detail.ts');
const { findTask } = await import('../src/lib.ts');
const { findingsSummary, formatCounts, countFindings } = await import('../src/findings-view.ts');
const { parseFindings } = await import('@software-factory/core');
const { consolidateJournal } = await import('../src/journal.ts');

test('status shows the lens and counts, and nothing for a task without findings', () => {
  const rows = statusRows();
  const a = rows.find((r) => r.task === 'AL-0001-aud')!;
  assert.match(formatRow(a), /\[audit security: 2 findings: 1 high, 1 low; 1 pending validation, 1 confirmed\]/);
  assert.equal(a.audit?.findings, 2);
  const p = rows.find((r) => r.task === 'AL-0002-plain')!;
  assert.equal(p.audit, undefined);
  assert.doesNotMatch(formatRow(p), /audit/);
});

test('task show lists every field and labels pending', () => {
  const out = formatShow(showTask('AL-0001'));
  assert.match(out, /audit: security, 2 findings/);
  assert.match(out, /- high src\/a\.ts:12/);
  assert.match(out, /evidence: user input reaches exec/);
  assert.match(out, /fix: validate it/);
  assert.match(out, /validation: pending \(not yet validated\)/);
  assert.match(out, /validation: confirmed - reproduced/);
  assert.doesNotMatch(formatShow(showTask('AL-0002')), /audit/);
});

test('trace lists the audit runs and findings; plain tasks are unchanged', async () => {
  const deps = { git: () => '', pr: () => null, eventsFile: path.join(control, '.dispatcher/events.jsonl') };
  const out = formatTrace(await traceOf('AL-0001', deps));
  assert.match(out, /audit run 1 \(2026-01-02 10:00\) - security: 2 findings/);
  assert.match(out, /validation: pending/);
  assert.doesNotMatch(formatTrace(await traceOf('AL-0002', deps)), /audit/);
});

test('the sidebar facts carry the findings', () => {
  const f = factsOf(findTask('AL-0001')!);
  assert.equal(f.audit?.findings.length, 2);
  assert.equal(f.audit?.findings[0]?.validation, 'pending validation');
  assert.equal(factsOf(findTask('AL-0002')!).audit, null);
});

test('summary text', () => {
  const run = parseFindings(FINDINGS)[0];
  assert.equal(formatCounts(countFindings([])), '0 findings');
  assert.match(findingsSummary(run), /^Audit \(security\): 2 findings/);
  assert.match(findingsSummary(run), /- high `src\/a\.ts:12` \(pending validation\)/);
});

test('an audit result is the findings summary, then the auditor text', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-findres-'));
  const taskFile = path.join(d, 't.md');
  fs.writeFileSync(taskFile, '---\nstatus: doing\n---\n\n# T\n\n## Log\n\n- 2026-01-01 00:00 start\n');
  const journal = path.join(d, 'j.jsonl');
  const line = (o: object) => JSON.stringify({ ts: '2026-01-01 00:00', role: 'auditor', run: 'r1', ...o });
  fs.writeFileSync(
    journal,
    [
      line({ type: 'audit_finding', severity: 'high', file: 'a.ts', line: 3, evidence: 'e', fix: 'f' }),
      line({ type: 'result', summary: 'looked at everything' }),
    ].join('\n') + '\n',
  );
  consolidateJournal({
    taskFile,
    journal,
    offsetFile: path.join(d, 'o'),
    runs: { r1: { role: 'auditor', lens: 'security' } },
  });
  const t = fs.readFileSync(taskFile, 'utf8');
  assert.match(t, /## Result\n\nAudit \(security\): 1 finding: 1 high; 1 pending validation\./);
  assert.match(t, /looked at everything/);
  assert.match(t, /status: review/);
});

test('findingLocation reads a file, a folder and the whole repo', async () => {
  const { findingLocation, formatFinding } = await import('../src/findings-view.ts');
  assert.equal(findingLocation({ file: 'a.ts', line: 3 }), 'a.ts:3');
  assert.equal(findingLocation({ file: 'a.ts' }), 'a.ts');
  assert.equal(findingLocation({ file: 'src/lib/' }), 'src/lib/ (folder)');
  assert.equal(findingLocation({ file: '.' }), 'whole repo');
  const v = { state: 'pending' as const };
  assert.match(
    formatFinding({ severity: 'low', file: '.', evidence: 'e', fix: 'f', validation: v })[0] ?? '',
    /whole repo/,
  );
});
