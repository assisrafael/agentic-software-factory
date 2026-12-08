// Box memory probe for doctor and the dispatcher.
import fs from 'node:fs';
import os from 'node:os';
import { CONTROL } from './lib-config.ts';
import { run } from './lib-run.ts';

export function memTotalMb(): number | null {
  try {
    const m = fs.readFileSync('/proc/meminfo', 'utf8').match(/^MemTotal:\s+(\d+)\s+kB/m);
    return m ? Math.round(Number(m[1]) / 1024) : null;
  } catch {
    return null;
  }
}

export type Box = {
  memUsedMb: number;
  memTotalMb: number;
  load: number;
  cpus: number;
  minFreeMb: number;
  diskFreeMb?: number | null;
};

const num = (f: string): number | null => {
  try {
    const s = fs.readFileSync(f, 'utf8').trim();
    return /^\d+$/.test(s) ? Number(s) : null; // 'max' = no limit
  } catch {
    return null;
  }
};

// A key of a cgroup memory.stat file (bytes), null when absent.
const stat = (f: string, key: string): number | null => {
  try {
    const m = fs.readFileSync(f, 'utf8').match(new RegExp(`^${key}\\s+(\\d+)`, 'm'));
    return m ? Number(m[1]) : null;
  } catch {
    return null;
  }
};

// Memory used and total in MB for the box the factory runs in: the container's cgroup limit when it has one
// (v2 files, then v1), else /proc/meminfo (total minus MemAvailable). Cgroup usage excludes inactive file cache
// (as `docker stats` does), so it tracks what the dispatcher's MemAvailable hold sees. null when unreadable.
// `root` and `meminfo` are injectable for tests.
export function boxMemMb(root = '/sys/fs/cgroup', meminfo = '/proc/meminfo'): { used: number; total: number } | null {
  const mb = (n: number) => Math.round(n / 1048576);
  const lim = num(`${root}/memory.max`) ?? num(`${root}/memory/memory.limit_in_bytes`);
  let cur = num(`${root}/memory.current`);
  if (cur !== null) cur -= stat(`${root}/memory.stat`, 'inactive_file') ?? 0;
  else {
    cur = num(`${root}/memory/memory.usage_in_bytes`);
    if (cur !== null) cur -= stat(`${root}/memory/memory.stat`, 'total_inactive_file') ?? 0;
  }
  try {
    const mi = fs.readFileSync(meminfo, 'utf8');
    const total = mi.match(/^MemTotal:\s+(\d+)\s+kB/m);
    const avail = mi.match(/^MemAvailable:\s+(\d+)\s+kB/m);
    const hostTotal = total ? Number(total[1]) * 1024 : null;
    if (lim !== null && cur !== null && (hostTotal === null || lim < hostTotal))
      return { used: mb(Math.max(0, cur)), total: mb(lim) };
    if (hostTotal !== null && avail)
      return {
        used: mb(hostTotal - Number(avail[1]) * 1024),
        total: mb(hostTotal),
      };
  } catch {
    /* fall through */
  }
  return null;
}

// CPUs available: the cgroup quota (`cpu.max` 'quota period') when set, else the host's count.
export function boxCpus(cpus = os.cpus().length, file = '/sys/fs/cgroup/cpu.max'): number {
  try {
    const [q, p] = fs.readFileSync(file, 'utf8').trim().split(/\s+/);
    if (q && q !== 'max' && Number(p) > 0) return Math.max(1, Math.round((Number(q) / Number(p)) * 10) / 10);
  } catch {
    /* no quota */
  }
  return cpus;
}

// Free disk space in MB (blocks available to non-root users) on the disk holding `dir`; null when unreadable.
// `statfs` is injectable for tests.
export function diskFreeMb(
  dir: string,
  statfs: (p: string) => {
    bavail: number | bigint;
    bsize: number | bigint;
  } = fs.statfsSync,
): number | null {
  try {
    const s = statfs(dir);
    const mb = Math.floor((Number(s.bavail) * Number(s.bsize)) / 1048576);
    return Number.isFinite(mb) && mb >= 0 ? mb : null;
  } catch {
    return null;
  }
}

// Available space in MB from `df -Pk <dir>` output (the Available column, KiB); null when it cannot be parsed.
export function parseDfMb(out: string): number | null {
  const col = out.trim().split('\n').slice(1).join(' ').trim().split(/\s+/)[3] ?? '';
  return /^\d+$/.test(col) ? Math.floor(Number(col) / 1024) : null;
}

// Free disk in MB, read from `df` through the engine runner (statfs reports a wrong block size on some mounts);
// the statfs value when `df` fails or cannot be parsed. `runner` and `statfs` are injectable for tests.
export async function diskFreeMbDf(
  dir: string,
  runner: (cmd: string, args: string[]) => Promise<string> = run,
  statfs?: Parameters<typeof diskFreeMb>[1],
): Promise<number | null> {
  try {
    const mb = parseDfMb(await runner('df', ['-Pk', dir]));
    if (mb !== null) return mb;
  } catch {
    /* fall back to statfs */
  }
  return diskFreeMb(dir, statfs);
}

// The view is built synchronously, so the `df` figure is refreshed in the background (at most every 30 s) and the
// last one is used; until the first result arrives the statfs value stands in.
const dfCache = new Map<string, { mb: number | null; at: number; busy: boolean }>();
const DF_TTL_MS = 30_000;

function cachedDiskFreeMb(dir: string): number | null {
  const c = dfCache.get(dir);
  if (!c || Date.now() - c.at >= DF_TTL_MS) void refreshDiskFree(dir);
  return dfCache.get(dir)?.mb ?? diskFreeMb(dir);
}

// Reads the `df` figure for `dir` now and caches it; one-shot processes (the status line's view.mjs) await this
// before building the view so the first view already has the df value. `runner` is injectable for tests.
export async function refreshDiskFree(
  dir: string = CONTROL,
  runner?: Parameters<typeof diskFreeMbDf>[1],
): Promise<void> {
  const c = dfCache.get(dir) ?? { mb: null, at: 0, busy: false };
  dfCache.set(dir, c);
  if (c.busy) return;
  c.busy = true;
  try {
    c.mb = await diskFreeMbDf(dir, runner);
    c.at = Date.now();
  } catch {
    /* keep the last value */
  } finally {
    c.busy = false;
  }
}

// The box's memory, CPU and free disk for the view's `box` field; null when memory cannot be read.
export function readBox(minFreeMb: number, dir: string = CONTROL): Box | null {
  const m = boxMemMb();
  if (!m) return null;
  return {
    memUsedMb: m.used,
    memTotalMb: m.total,
    // os.loadavg() is the host's load: no per-container load exists, so with a cpu.max quota the ratio is approximate.
    load: Math.round((os.loadavg()[0] ?? 0) * 10) / 10,
    cpus: boxCpus(),
    minFreeMb,
    diskFreeMb: cachedDiskFreeMb(dir),
  };
}
