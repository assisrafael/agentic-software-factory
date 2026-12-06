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

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const MB = 1048576;
function fixture(files: Record<string, string>): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'cg-'));
  for (const [n, c] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(d, n)), { recursive: true });
    fs.writeFileSync(path.join(d, n), c);
  }
  return d;
}
const meminfo = (d: string) => {
  const f = path.join(d, 'meminfo');
  fs.writeFileSync(f, `MemTotal: ${16384 * 1024} kB\nMemAvailable: ${8192 * 1024} kB\n`);
  return f;
};

test('cgroup v2: used excludes inactive file cache', () => {
  const d = fixture({
    'memory.max': String(4096 * MB),
    'memory.current': String(2000 * MB),
    'memory.stat': `anon 1\ninactive_file ${700 * MB}\n`,
  });
  assert.deepEqual(boxMemMb(d, meminfo(d)), { used: 1300, total: 4096 });
});

test('cgroup v1 is read, with total_inactive_file subtracted', () => {
  const d = fixture({
    'memory/memory.limit_in_bytes': String(2048 * MB),
    'memory/memory.usage_in_bytes': String(1000 * MB),
    'memory/memory.stat': `total_inactive_file ${200 * MB}\n`,
  });
  assert.deepEqual(boxMemMb(d, meminfo(d)), { used: 800, total: 2048 });
});

test("cgroup 'max' falls back to the host's MemAvailable", () => {
  const d = fixture({ 'memory.max': 'max\n', 'memory.current': String(100 * MB) });
  assert.deepEqual(boxMemMb(d, meminfo(d)), { used: 8192, total: 16384 });
});

test('boxCpus reads the cpu.max quota', () => {
  const d = fixture({ 'cpu.max': '200000 100000\n', 'cpu.none': 'max 100000\n' });
  assert.equal(boxCpus(8, path.join(d, 'cpu.max')), 2);
  assert.equal(boxCpus(8, path.join(d, 'cpu.none')), 8);
});
