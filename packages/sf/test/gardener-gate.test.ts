import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gateChange, citesFinding, isLockfile } from '../src/agents/gardener-gate.ts';

const findings = [{ file: 'src/a.ts', line: 3 }];
const ok = {
  changes: [{ file: 'src/a.ts', lines: 4 }],
  message: 'fix: unused (lint src/a.ts:3)',
  findings,
  limits: { maxFiles: 5, maxChangedLines: 150 },
};
const reasons = (r: ReturnType<typeof gateChange>) => (r.ok ? [] : r.reasons);

test('a valid change passes', () => assert.deepEqual(gateChange(ok), { ok: true }));

test('a forbidden path is rejected with the reason', () => {
  const r = gateChange({ ...ok, changes: [{ file: '.github/ci.yml', lines: 1 }] });
  assert.match(reasons(r).join(), /forbidden path: \.github\/ci\.yml/);
  const x = gateChange({ ...ok, changes: [{ file: 'src/b.ts', lines: 1 }], forbidden: ['src/**'] });
  assert.match(reasons(x).join(), /forbidden path: src\/b\.ts/);
});

test('more than the file cap is rejected, configurable', () => {
  const changes = Array.from({ length: 6 }, (_, n) => ({ file: `src/f${n}.ts`, lines: 1 }));
  assert.match(reasons(gateChange({ ...ok, changes })).join(), /6 files, over the limit of 5/);
  assert.equal(gateChange({ ...ok, changes, limits: { maxFiles: 6, maxChangedLines: 150 } }).ok, true);
});

test('more than the line cap is rejected, configurable', () => {
  const changes = [{ file: 'src/a.ts', lines: 151 }];
  assert.match(reasons(gateChange({ ...ok, changes })).join(), /151 lines, over the limit of 150/);
  assert.equal(gateChange({ ...ok, changes, limits: { maxFiles: 5, maxChangedLines: 151 } }).ok, true);
});

test('lockfile lines do not count, the lockfile still counts as a file', () => {
  const changes = [
    { file: 'src/a.ts', lines: 10 },
    { file: 'sub/package-lock.json', lines: 5000 },
  ];
  assert.equal(gateChange({ ...ok, changes }).ok, true);
  assert.ok(isLockfile('sub/package-lock.json') && !isLockfile('src/lock.ts'));
  const many = Array.from({ length: 5 }, (_, n) => ({ file: `src/f${n}.ts`, lines: 1 }));
  assert.match(reasons(gateChange({ ...ok, changes: [...many, changes[1]!] })).join(), /6 files/);
});

test('a change that cites no finding is rejected', () => {
  const r = gateChange({ ...ok, message: 'tidy things' });
  assert.match(reasons(r).join(), /does not cite the tool finding/);
  assert.equal(citesFinding('see src/a.ts:3', findings), true);
  assert.equal(citesFinding('see src/a.ts:4', findings), false);
  assert.equal(citesFinding('knip src/dead.ts', [{ file: 'src/dead.ts', line: 0 }]), true);
});

test('every broken rule is reported', () => {
  const r = gateChange({ ...ok, changes: [{ file: 'package.json', lines: 200 }], message: '' });
  assert.equal(reasons(r).length, 3);
});

test('citing a.ts:1 does not count as citing a.ts:12', async () => {
  const { citesFinding } = await import('../src/agents/gardener-gate.ts');
  assert.equal(citesFinding('fix a.ts:12', [{ file: 'a.ts', line: 1 }]), false);
  assert.equal(citesFinding('fix a.ts:1.', [{ file: 'a.ts', line: 1 }]), true);
});
