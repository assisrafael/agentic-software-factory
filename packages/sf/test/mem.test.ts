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
  const d = fixture({
    'memory.max': 'max\n',
    'memory.current': String(100 * MB),
  });
  assert.deepEqual(boxMemMb(d, meminfo(d)), { used: 8192, total: 16384 });
});

test('boxCpus reads the cpu.max quota', () => {
  const d = fixture({
    'cpu.max': '200000 100000\n',
    'cpu.none': 'max 100000\n',
  });
  assert.equal(boxCpus(8, path.join(d, 'cpu.max')), 2);
  assert.equal(boxCpus(8, path.join(d, 'cpu.none')), 8);
});

test('diskFreeMb multiplies free blocks by block size and is null when unreadable', async () => {
  const { diskFreeMb } = await import('../src/mem.ts');
  assert.equal(
    diskFreeMb('/x', () => ({ bavail: 2048, bsize: 1048576 })),
    2048,
  );
  assert.equal(
    diskFreeMb('/x', () => ({ bavail: 5n, bsize: 4096n })),
    0,
  );
  assert.equal(
    diskFreeMb('/x', () => {
      throw new Error('no');
    }),
    null,
  );
});

test('boxLine disk segment: units, colour boundaries, unreadable and missing memory', async () => {
  const { boxLine } = await import('../hooks/shared.ts');
  const b = {
    memUsedMb: 800,
    memTotalMb: 2970,
    load: 1,
    cpus: 3,
    minFreeMb: 256,
  };
  assert.equal(boxLine(b), '\u001b[33mdisk ?\u001b[0m');
  assert.equal(boxLine({ ...b, diskFreeMb: null }), '\u001b[33mdisk ?\u001b[0m');
  assert.equal(boxLine({ ...b, diskFreeMb: 54 * 1024 }), '');
  assert.equal(boxLine({ ...b, diskFreeMb: 50 * 1024 }), '');
  assert.equal(boxLine({ ...b, diskFreeMb: 50 * 1024 - 1 }), '\u001b[33mdisk 49G\u001b[0m');
  assert.equal(boxLine({ ...b, diskFreeMb: 20 * 1024 }), '\u001b[33mdisk 20G\u001b[0m');
  assert.equal(boxLine({ ...b, diskFreeMb: 20 * 1024 - 1 }), '\u001b[31mdisk 19G\u001b[0m');
  assert.equal(boxLine({ ...b, diskFreeMb: 700 }), '\u001b[31mdisk 700MB\u001b[0m');
  assert.equal(
    boxLine({ ...b, diskFreeMb: 700, load: 4, memUsedMb: 2900 }),
    '\u001b[31mmem 2.8/2.9 GB\u001b[0m · \u001b[33mcpu 4/3\u001b[0m · \u001b[31mdisk 700MB\u001b[0m',
  );
  assert.equal(
    boxLine({ ...b, memTotalMb: 0, diskFreeMb: 10 }),
    '\u001b[33mmem ?\u001b[0m · \u001b[31mdisk 10MB\u001b[0m',
  );
  assert.equal(boxLine(null), '');
});

test('parseDfMb reads the Available column in KiB', async () => {
  const { parseDfMb } = await import('../src/mem.ts');
  const out = 'Filesystem 1024-blocks Used Available Capacity Mounted on\n/dev/x 100000000 40000000 60817408 40% /w\n';
  assert.equal(parseDfMb(out), 59392);
  assert.equal(parseDfMb('garbage'), null);
  assert.equal(parseDfMb(''), null);
});

test('diskFreeMbDf uses df, and statfs when df fails or is unparsable', async () => {
  const { diskFreeMbDf } = await import('../src/mem.ts');
  const statfs = () => ({ bavail: 2048, bsize: 1048576 });
  const ok = async (c: string, a: string[]) => {
    assert.deepEqual([c, a], ['df', ['-Pk', '/x']]);
    return 'h\n/dev/x 1 1 2097152 1% /x\n';
  };
  assert.equal(await diskFreeMbDf('/x', ok, statfs), 2048);
  assert.equal(await diskFreeMbDf('/x', async () => 'h\n/dev/x 1 1 5242880 1% /x\n', statfs), 5120);
  assert.equal(
    await diskFreeMbDf(
      '/x',
      async () => {
        throw new Error('no df');
      },
      () => ({ bavail: 7, bsize: 1048576 }),
    ),
    7,
  );
  assert.equal(
    await diskFreeMbDf(
      '/x',
      async () => 'nonsense',
      () => ({ bavail: 9, bsize: 1048576 }),
    ),
    9,
  );
});

test('refreshDiskFree caches the df figure that readBox then reports', async () => {
  const { refreshDiskFree } = await import('../src/mem.ts');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'df-'));
  await refreshDiskFree(dir, async () => 'h\n/dev/x 1 1 5242880 1% /x\n');
  const box = readBox(0, dir);
  if (box) assert.equal(box.diskFreeMb, 5120);
});
