// Retention of `.dispatcher/`: old logs of finished tasks are removed, a big events.jsonl is archived.
// Archives are `events-<date>.jsonl.gz` next to it; readEventLines() reads them before the live file.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { EVENTS, LOGS, STATE, listTasks } from './lib.ts';
import type { Config } from '@software-factory/core';

const DAY_MS = 86400e3;
const STAMP = () => path.join(STATE, 'prune.stamp');
const ARCHIVE = /^events-\d{4}-\d{2}-\d{2}(-\d+)?\.jsonl\.gz$/;

const archives = (): string[] => {
  try {
    return fs
      .readdirSync(STATE)
      .filter((f) => ARCHIVE.test(f))
      .sort();
  } catch {
    return [];
  }
};

/** Every event line, oldest first: the archives, then events.jsonl. An archive that cannot be read is named in `skipped`. */
export function readEventLines(): { lines: string[]; skipped: string[] } {
  const lines: string[] = [];
  const skipped: string[] = [];
  for (const f of archives()) {
    try {
      lines.push(
        ...zlib
          .gunzipSync(fs.readFileSync(path.join(STATE, f)))
          .toString('utf8')
          .split('\n')
          .filter(Boolean),
      );
    } catch {
      skipped.push(f);
    }
  }
  try {
    lines.push(...fs.readFileSync(EVENTS, 'utf8').split('\n').filter(Boolean));
  } catch {
    /* none yet */
  }
  return { lines, skipped };
}

const ymd = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** Removes old logs of done or cancelled tasks and archives an oversized events file. `dryRun` only reports. */
export function prune(cfg: Config, { dryRun = false, now = Date.now() } = {}): string[] {
  const out: string[] = [];
  const days = Number(cfg.retention.logs_days);
  const maxMb = Number(cfg.retention.events_max_mb);
  const finished = listTasks()
    .filter((t) => t.fm.status === 'done' || t.fm.status === 'cancelled')
    .map((t) => t.name);
  let files: string[] = [];
  try {
    files = fs.readdirSync(LOGS);
  } catch {
    /* no logs */
  }
  if (Number.isFinite(days) && days >= 0) {
    for (const f of files) {
      if (!finished.some((n) => f.startsWith(`${n}.`))) continue;
      const p = path.join(LOGS, f);
      try {
        const st = fs.statSync(p);
        if (!st.isFile() || now - st.mtimeMs < days * DAY_MS) continue;
        if (!dryRun) fs.rmSync(p, { force: true });
        out.push(`${dryRun ? 'would remove' : 'removed'} log ${f}`);
      } catch {
        /* vanished meanwhile */
      }
    }
  }
  if (Number.isFinite(maxMb) && maxMb > 0) {
    let size = 0;
    try {
      size = fs.statSync(EVENTS).size;
    } catch {
      /* none */
    }
    if (size > maxMb * 1024 * 1024) {
      let name = `events-${ymd(now)}.jsonl.gz`;
      for (let n = 2; fs.existsSync(path.join(STATE, name)); n++) name = `events-${ymd(now)}-${n}.jsonl.gz`;
      out.push(`${dryRun ? 'would archive' : 'archived'} events.jsonl (${(size / 1048576).toFixed(1)} MB) to ${name}`);
      if (!dryRun) {
        // move the live file aside first: an event appended meanwhile starts a fresh events.jsonl
        const tmp = `${EVENTS}.rotating`;
        fs.renameSync(EVENTS, tmp);
        fs.writeFileSync(path.join(STATE, name), zlib.gzipSync(fs.readFileSync(tmp)));
        fs.rmSync(tmp, { force: true });
      }
    }
  }
  return out;
}

/** The dispatcher's daily run: prunes when the last run is a day old or older. */
export function pruneIfDue(cfg: Config, now = Date.now()): string[] {
  let last = 0;
  try {
    last = fs.statSync(STAMP()).mtimeMs;
  } catch {
    /* never ran */
  }
  if (now - last < DAY_MS) return [];
  const out = prune(cfg, { now });
  fs.mkdirSync(STATE, { recursive: true });
  fs.writeFileSync(STAMP(), String(now));
  fs.utimesSync(STAMP(), new Date(now), new Date(now));
  return out.map((l) => `prune: ${l}`);
}
