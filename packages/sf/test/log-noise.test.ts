import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const control = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-lognoise-'));
process.env.FACTORY_CONTROL = control;
const { logOnce } = await import('../src/lib.ts');
const { readTail } = await import('../src/view.ts');

test('a repeated waiting state logs once until it changes', () => {
  const a = [
    '3 task(s) eligible, but usage limit holds new agents: x, y, z',
    '2 task(s) waiting on dependencies (see status)',
  ];
  const p1 = logOnce(a, new Set());
  assert.deepEqual(p1.out, a);
  const p2 = logOnce(a, p1.seen);
  assert.deepEqual(p2.out, []);
  const b = ['2 task(s) eligible, but usage limit holds new agents: x, y', a[1]];
  const p3 = logOnce(b, p2.seen);
  assert.deepEqual(p3.out, [b[0]]);
  // goes away for a pass, then comes back: logged again
  const p4 = logOnce([], p3.seen);
  assert.deepEqual(logOnce(b, p4.seen).out, b);
});

test('non-waiting lines are always logged; CI waiting lines are deduplicated', () => {
  const lines = ['T-1: starting builder', 'T-2: CI on PR 5 is pending; waiting'];
  const p1 = logOnce(lines, new Set());
  assert.deepEqual(logOnce(lines, p1.seen).out, ['T-1: starting builder']);
});

test('readTail reads a bounded tail of a large log, cut at a line start', () => {
  const f = path.join(control, 'big.log');
  const lines = Array.from({ length: 50000 }, (_, i) => `line ${i}`);
  fs.writeFileSync(f, `${lines.join('\n')}\n`);
  const tail = readTail(f, 1024);
  assert.ok(tail.length <= 1024);
  const got = tail.split('\n').filter(Boolean);
  assert.equal(got[got.length - 1], 'line 49999');
  assert.match(got[0], /^line \d+$/);
  assert.equal(readTail(path.join(control, 'missing.log')), '');
  fs.writeFileSync(f, 'a\nb\n');
  assert.equal(readTail(f), 'a\nb\n');
});

test('the low-memory hold line is collapsed while it repeats', () => {
  const l = ['low memory: below dispatcher.min_free_mb 256: no new agents until it recovers'];
  const p1 = logOnce(l, new Set());
  assert.deepEqual(p1.out, l);
  assert.deepEqual(logOnce(l, p1.seen).out, []);
});
