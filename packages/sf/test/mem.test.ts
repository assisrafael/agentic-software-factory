import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boxCpus, boxMemMb, readBox } from '../src/mem.ts';

test('readBox gives plausible, bounded figures or null', () => {
  const b = readBox(256);
  if (b === null) return;
  assert.ok(b.memTotalMb > 0 && b.memUsedMb >= 0 && b.memUsedMb <= b.memTotalMb);
  assert.ok(b.cpus > 0 && b.load >= 0);
  assert.equal(b.minFreeMb, 256);
});

test('boxMemMb and boxCpus do not throw', () => {
  boxMemMb();
  assert.ok(boxCpus(4) > 0);
});
