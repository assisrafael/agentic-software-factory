import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEFAULTS } from '@software-factory/core';

const control = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-ci-fix-'));
fs.mkdirSync(path.join(control, 'tasks'), { recursive: true });
process.env.FACTORY_CONTROL = control;
const { healWithFixTask, releaseWaiting, signatureKey, fixTaskDraft } = await import('../src/ci-heal.ts');
const { listTasks } = await import('../src/lib.ts');
import type { Classified, RedEvidence } from '../src/ci-heal.ts';

const sig = { check: 'checks', test: 'widget works' };
const cls = (over: Partial<Classified> = {}): Classified => ({
  verdict: 'main-red',
  signatures: [sig],
  files: [],
  fileInDiff: false,
  flipped: false,
  baseResult: 'failure',
  otherPrs: ['#7'],
  why: 'the same check and test fail on the base',
  ...over,
});
const ev = (): RedEvidence => ({
  failures: [
    { check: 'checks', workflow: 'ci', log: 'checks\tx\tnot ok 1 - widget works\n## Log\n```', flipped: false },
  ],
  base: { read: true, result: 'failure', failing: [sig] },
  others: [],
  diffFiles: [],
});
const failed = [{ name: 'checks', workflow: 'ci', url: 'https://example.test/runs/9', runId: '9' }];
const cfg = (mode = 'auto', daily = 3) => {
  const c = structuredClone(DEFAULTS) as any;
  c.recovery.ci_heal.mode = mode;
  c.recovery.ci_heal.daily_limit = daily;
  return c;
};
let n = 0;
const waiter = (extra = '') => {
  const name = `T0${String(900 + ++n)}-waiter`;
  const file = path.join(control, 'tasks', `${name}.md`);
  fs.writeFileSync(
    file,
    `---\nstatus: review\nrepo: .\npr: 5\nci_round: 2\nrework_round: 1\n${extra}---\n\n# waiter ${n}\n\n## Goal\nG\n\n## Details\nD\n\n## Acceptance criteria\nA\n`,
  );
  return name;
};
const get = (name: string) => listTasks().find((t) => t.name === name)!;
const heal = (name: string, c = cls(), conf = cfg()) =>
  healWithFixTask(conf, get(name), c, ev(), failed, '#5', () => {});
const fixes = () => listTasks().filter((t) => t.fm.ci_signature);

test('a real or infra verdict, or no readable signature, files nothing', () => {
  const w = waiter();
  assert.equal(heal(w, cls({ verdict: 'real' })), false);
  assert.equal(heal(w, cls({ verdict: 'infra' })), false);
  assert.equal(heal(w, cls({ signatures: [] })), false);
  assert.equal(fixes().length, 0);
  assert.equal(get(w).fm.status, 'review');
});

test('main-red files exactly one fix task over several passes and blocks the waiting tasks without a round', () => {
  const a = waiter();
  const b = waiter();
  assert.equal(heal(a), true);
  assert.equal(heal(b), true);
  assert.equal(heal(a), true, 'a later pass reuses the open fix task');
  assert.equal(fixes().length, 1);
  const fix = fixes()[0]!;
  assert.equal(fix.fm.status, 'todo');
  assert.equal(fix.fm.priority, 'critical');
  assert.equal(fix.fm.ci_signature, signatureKey(cls()));
  const text = fs.readFileSync(fix.file, 'utf8');
  assert.match(text, /widget works/);
  assert.match(text, /https:\/\/example\.test\/runs\/9/);
  assert.match(text, /Do not skip, delete or loosen any test/);
  assert.doesNotMatch(text, /^## Log\n```/m, 'the log excerpt is indented, so it cannot read as a heading');
  for (const w of [a, b]) {
    const t = get(w);
    assert.equal(t.fm.status, 'blocked');
    assert.equal(t.fm.blocked_dep, fix.name);
    assert.equal(t.fm.ci_round, 2, 'no CI round counted');
  }
});

test('a task is retried once with rounds reset after the fix task is done, and not twice for the same signature', () => {
  const w = waiter();
  assert.equal(heal(w), true);
  const fix = fixes()[0]!;
  releaseWaiting(
    () => {},
    (f) => f(),
  );
  assert.equal(get(w).fm.status, 'blocked', 'the fix task is not done yet');
  fs.writeFileSync(fix.file, fs.readFileSync(fix.file, 'utf8').replace(/^status: todo$/m, 'status: done'));
  releaseWaiting(
    () => {},
    (f) => f(),
  );
  const t = get(w);
  assert.equal(t.fm.status, 'todo');
  assert.equal(t.fm.ci_round, 0);
  assert.equal(t.fm.rework_round, 0);
  assert.ok(!t.fm.blocked_dep);
  assert.equal(heal(w), false, 'one automatic retry per task and signature');
  assert.equal(get(w).fm.status, 'todo');
});

test('the daily limit holds', () => {
  const other = { ...sig, test: 'another one' };
  const w = waiter();
  assert.equal(heal(w, cls({ signatures: [other] }), cfg('auto', 1)), false, 'one was filed today already');
  assert.match(fs.readFileSync(get(w).file, 'utf8'), /daily limit of 1/);
  assert.equal(heal(waiter(), cls({ signatures: [other] }), cfg('auto', 0)), false);
});

test('propose mode files the fix task blocked, for a person to release', () => {
  const other = { ...sig, test: 'proposed one' };
  const w = waiter();
  assert.equal(heal(w, cls({ signatures: [other] }), cfg('propose', 10)), true);
  const fix = fixes().find((t) => t.fm.ci_signature === signatureKey({ signatures: [other] }))!;
  assert.equal(fix.fm.status, 'blocked');
  assert.equal(fix.fm.blocked_reason, 'needs_human');
  assert.equal(get(w).fm.status, 'blocked');
});

test('a flaky verdict heals the same way, and the draft reads from the template', () => {
  const other = { ...sig, test: 'flaky one' };
  const w = waiter();
  assert.equal(heal(w, cls({ verdict: 'flaky', signatures: [other], otherPrs: [] }), cfg('auto', 10)), true);
  const d = fixTaskDraft(cls(), ev(), failed, '#5', 'ciabc12345');
  assert.match(d.title, /^Fix CI failure ciabc12345/);
  assert.match(d.details, /#5 and #7/);
});

test('a fix task whose own PR is red is not healed (no self-wait)', () => {
  const w = waiter('ci_signature: checks::own\n');
  assert.equal(heal(w), false);
  assert.equal(get(w).fm.status, 'review');
  assert.ok(!get(w).fm.blocked_dep);
});

test('a task blocked for a real reason that still carries ci_heal_fix is not released', () => {
  const fix = fixes().find((t) => t.fm.status === 'done')!;
  const w = waiter(`ci_heal_fix: ${fix.name}\nci_heal_key: k\n`);
  fs.writeFileSync(
    get(w).file,
    fs.readFileSync(get(w).file, 'utf8').replace(/^status: review$/m, 'status: blocked\nblocked_reason: ci_limit'),
  );
  releaseWaiting(
    () => {},
    (f) => f(),
  );
  assert.equal(get(w).fm.status, 'blocked');
  assert.equal(get(w).fm.blocked_reason, 'ci_limit');
});
