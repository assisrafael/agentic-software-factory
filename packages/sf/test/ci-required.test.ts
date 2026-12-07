import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyChecks } from '../src/ci.ts';
import { noteNoRun } from '../src/merge-signals.ts';
import { checkRequiredChecks } from '../src/doctor.ts';

const ok = (name: string, workflowName = name) => ({ name, workflowName, status: 'COMPLETED', conclusion: 'SUCCESS' });
const codeql = ok('Analyze', 'CodeQL');

test('required checks: only CodeQL present is pending', () => {
  const c = classifyChecks([codeql], ['checks']);
  assert.equal(c.state, 'pending');
  assert.deepEqual(c.failed, []);
  assert.match(String(c.infra), /checks \(not started\)/);
});
test('required checks: passed is green, failed is red, running is pending', () => {
  assert.equal(classifyChecks([codeql, ok('checks')], ['checks']).state, 'green');
  const bad = { ...ok('checks'), conclusion: 'FAILURE' };
  assert.equal(classifyChecks([codeql, bad], ['checks']).state, 'red');
  assert.equal(classifyChecks([{ name: 'checks', status: 'IN_PROGRESS' }], ['checks']).state, 'pending');
  assert.equal(classifyChecks([ok('x', 'CI')], ['CI']).state, 'green'); // workflow name matches too
});
test('empty required list keeps today behaviour', () => {
  assert.equal(classifyChecks([codeql]).state, 'green');
  assert.equal(classifyChecks([], []).state, 'green');
});
test('startup failure is pending infra, not red', () => {
  const s = { ...ok('checks'), conclusion: 'STARTUP_FAILURE' };
  const c = classifyChecks([s], ['checks']);
  assert.equal(c.state, 'pending');
  assert.equal(c.failed.length, 0);
  assert.equal(classifyChecks([s]).state, 'pending');
});

test('noteNoRun waits start_wait_minutes before flagging', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cinr-'));
  const file = path.join(dir, 't.md');
  fs.writeFileSync(file, '---\nstatus: review\n---\n\n# t\n\n## Log\n');
  const read = () => fs.readFileSync(file, 'utf8');
  const fm: Record<string, any> = {};
  const t: any = { name: 't', file, fm };
  const cfg: any = { ci: { start_wait_minutes: 30 } };
  const ci = classifyChecks([codeql], ['checks']);
  const lines: string[] = [];
  const say = (m: string) => lines.push(m);
  noteNoRun(t, cfg, 'abcdef123456', ci, say, 1000);
  assert.match(read(), /ci_wait_sha: abcdef123456/);
  Object.assign(fm, { ci_wait_sha: 'abcdef123456', ci_wait_at: 1000 });
  noteNoRun(t, cfg, 'abcdef123456', ci, say, 1000 + 29 * 60_000);
  assert.equal(lines.length, 0);
  noteNoRun(t, cfg, 'abcdef123456', ci, say, 1000 + 31 * 60_000);
  assert.match(read(), /ci_no_run: abcdef123456/);
  assert.match(read(), /CI did not run on abcdef1/);
  fm.ci_no_run = 'abcdef123456';
  noteNoRun(t, cfg, 'abcdef123456', classifyChecks([codeql, ok('checks')], ['checks']), say);
  assert.match(read(), /ci_no_run: none/);
});
test('doctor warns on empty required checks', () => {
  assert.equal(checkRequiredChecks([]).level, 'warn');
  assert.equal(checkRequiredChecks(['checks']).level, 'ok');
});
