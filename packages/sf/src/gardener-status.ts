// The gardener's line in `dispatch status`: idle or running, the days since its last run and the open pull
// request. Read-only. Nothing is shown unless the gardener is configured (it has at least one tool entry).
import fs from 'node:fs';
import path from 'node:path';
import type { Config, Task } from '@software-factory/core';
import { EVENTS, STATE, isAlive } from './lib.ts';
import { loadState } from './gardener-state.ts';

export interface GardenerStatus {
  state: 'idle' | 'running';
  /** Whole days since the last run, or null when it never ran. */
  last_run_days: number | null;
  /** URL of the open gardener pull request, or null. */
  pr: string | null;
}

export interface GardenerStatusInput {
  cfg: Config;
  /** Gardener records (source `gardener`). */
  tasks: Task[];
  gardenerDir: string;
  stateDir?: string;
  eventsFile?: string;
  now?: number;
}

const DAY = 24 * 3600e3;

/** The newest `gardener_finished` event time (ms), or null. */
function lastFinished(file: string): number | null {
  let last: number | null = null;
  try {
    for (const l of fs.readFileSync(file, 'utf8').split('\n')) {
      if (!l.includes('gardener_finished')) continue;
      try {
        const e = JSON.parse(l) as { type?: string; t?: number };
        if (e.type === 'gardener_finished' && typeof e.t === 'number' && (last === null || e.t > last)) last = e.t;
      } catch {
        /* skip a damaged line */
      }
    }
  } catch {
    /* no events yet */
  }
  return last;
}

function anyRunning(dir: string): boolean {
  try {
    return fs.readdirSync(dir).some((f) => {
      try {
        const r = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as { pid?: number };
        return typeof r.pid === 'number' && isAlive(r.pid);
      } catch {
        return false;
      }
    });
  } catch {
    return false;
  }
}

/** The gardener's status, or null when the gardener is not configured. */
export function gardenerStatus(i: GardenerStatusInput): GardenerStatus | null {
  if (!Object.values(i.cfg.gardener.tools).some((t) => Array.isArray(t) && t.length > 0)) return null;
  const now = i.now ?? Date.now();
  const stored = loadState(i.gardenerDir).lastRun;
  const storedMs = stored ? Date.parse(stored) : NaN;
  const times = [lastFinished(i.eventsFile ?? EVENTS), Number.isNaN(storedMs) ? null : storedMs].filter(
    (x): x is number => x !== null,
  );
  const last = times.length ? Math.max(...times) : null;
  const open = i.tasks.find(
    (t) => t.source === 'gardener' && t.fm.pr && !['done', 'cancelled'].includes(String(t.fm.status)),
  );
  return {
    state: anyRunning(path.join(i.stateDir ?? STATE, 'gardener-runs')) ? 'running' : 'idle',
    last_run_days: last === null ? null : Math.max(0, Math.floor((now - last) / DAY)),
    pr: open ? String(open.fm.pr) : null,
  };
}

export function formatGardener(g: GardenerStatus): string {
  const last =
    g.last_run_days === null ? 'never run' : `last run ${g.last_run_days} day${g.last_run_days === 1 ? '' : 's'} ago`;
  return `gardener: ${g.state}, ${last}${g.pr ? `, open pull request ${g.pr}` : ''}`;
}
