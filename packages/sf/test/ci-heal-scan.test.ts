import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEFAULTS } from '@software-factory/core';

const control = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-ci-scan-'));
fs.mkdirSync(path.join(control, 'tasks'), { recursive: true });
process.env.FACTORY_CONTROL = control;
const { scanFixDiff, evaluateFixPr } = await import('../src/ci-heal.ts');
const { mergeModeOf } = await import('../src/lib.ts');
const { breakerFailure, breakerHold: hold } = await import('../src/agents/run.ts');

const patch = (file: string, removed: string[], added: string[], extra = ''): string =>
  `diff --git a/${file} b/${file}\n${extra}--- a/${file}\n+++ b/${file}\n@@ -1,3 +1,3 @@\n` +
  [...removed.map((l) => `-${l}`), ...added.map((l) => `+${l}`)].join('\n') +
  '\n';

test('scan rejects each rule and passes a clean fix', () => {
  const rules = (p: string): string[] => scanFixDiff(p).map((f) => f.rule);
  assert.deepEqual(rules(patch('test/a.test.ts', ["test('x', () => {"], ["test.skip('x', () => {"])), [
    'skipped or focused test added',
  ]);
  assert.deepEqual(rules(patch('test/a.test.ts', [], ["it.only('x', () => {"])), ['skipped or focused test added']);
  assert.deepEqual(rules(patch('test/a.test.ts', ["test('x', () => {", '  assert.equal(1, 1);'], [])), [
    'test deleted',
  ]);
  assert.deepEqual(rules(patch('test/a.test.ts', [], [], 'deleted file mode 100644\n')), ['test file deleted']);
  assert.deepEqual(rules(patch('test/a.test.ts', ['  timeout: 1000,'], ['  timeout: 60000,'])), ['timeout raised']);
  assert.deepEqual(rules(patch('test/a.test.ts', ['  assert.strictEqual(a, 2);'], ['  assert.ok(true);'])), [
    'assertion loosened',
  ]);
  assert.deepEqual(rules(patch('test/a.test.ts', ['  assert.strictEqual(a, 2);'], [])), ['assertion removed']);
  // a clean fix: source change plus a stricter test
  assert.deepEqual(
    scanFixDiff(
      patch('packages/sf/src/x.ts', ['return a;'], ['return a + 1;']) +
        patch('test/a.test.ts', ['  assert.equal(a, 1);'], ['  assert.equal(a, 2);']),
    ),
    [],
  );
});

test('path limits: protected refuses, engine source is manual, test-only is not', () => {
  assert.match(evaluateFixPr(['package.json'], '', ['package.json']).refusals[0] as string, /protected/);
  const src = evaluateFixPr(['packages/sf/src/merge.ts'], '', []);
  assert.equal(src.manual, true);
  assert.deepEqual(src.refusals, []);
  assert.equal(evaluateFixPr(['packages/core/src/a.ts'], '', []).manual, true);
  assert.equal(evaluateFixPr(['packages/sf/test/a.test.ts', 'packages/sf/src/a.test.ts'], '', []).manual, false);
  assert.equal(evaluateFixPr(['docs/x.md'], '', []).manual, false);
});

test('manual merge mode for a flagged fix task, project mode otherwise', () => {
  const cfg = structuredClone(DEFAULTS) as any;
  cfg.merge.mode = 'auto';
  assert.equal(mergeModeOf({ fm: {} } as any, cfg), 'auto');
  assert.equal(mergeModeOf({ fm: { ci_heal_manual: true } } as any, cfg), 'manual');
});

const { fixPrRed, applyFixGate } = await import('../src/merge.ts');
const { readTask } = await import('../src/lib.ts');

const mkTask = (name: string, fm: string): any => {
  const f = path.join(control, 'tasks', `${name}.md`);
  fs.writeFileSync(f, `---\n${fm}\n---\n\n# ${name}\n`);
  return readTask(f);
};

test('a red fix PR opens the breaker; a non-fix task leaves it untouched', () => {
  const cfg = structuredClone(DEFAULTS) as any;
  cfg.recovery.enabled = true;
  cfg.recovery.breaker_failures = 1;
  const ci = { failed: [{ name: 'checks' }] } as any;
  fixPrRed(mkTask('P-1-plain', 'status: review'), cfg, ci);
  assert.equal(hold(cfg), null);
  fixPrRed(mkTask('P-2-fix', 'status: review\nci_signature: abc'), cfg, ci);
  assert.ok(hold(cfg));
});

test('applyFixGate: refusal blocks the task, a source change sets ci_heal_manual', () => {
  const say = () => {};
  const a = mkTask('P-3-refused', 'status: review\nci_signature: abc');
  assert.equal(applyFixGate(a, { refusals: ['protected path package.json'], manual: false }, 'tip1', say), true);
  let t = readTask(a.file) as any;
  assert.equal(t.fm.status, 'blocked');
  assert.equal(t.fm.ci_heal_scan_sha, 'tip1');
  const b = mkTask('P-4-manual', 'status: review\nci_signature: abc');
  assert.equal(applyFixGate(b, { refusals: [], manual: true }, 'tip2', say), false);
  t = readTask(b.file) as any;
  assert.equal(t.fm.status, 'review');
  assert.equal(t.fm.ci_heal_manual, true);
  assert.equal(t.fm.ci_heal_scan_sha, 'tip2');
});
