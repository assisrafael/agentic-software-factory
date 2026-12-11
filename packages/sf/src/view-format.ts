// View helpers: text cleaning and formatting, tail reads, the stored plan-usage reading, and log/timeline readers.
// Everything read from files is untrusted (agents write into them): control characters are stripped by clean().

import fs from 'node:fs';
import path from 'node:path';
import { logRecords } from '@software-factory/core';
import type { LogRecord } from '@software-factory/core';
import { STATE } from './lib.ts';
import { historyOf } from './history.ts';

const USAGE = path.join(STATE, 'usage.json');
const USAGE_FRESH_MS = 2 * 3600 * 1000;
export const LOG = path.join(STATE, 'dispatcher.log');

export interface UsageLimit {
  kind: string;
  percentUsed: number;
  resetsAt: string;
}
/** The plan-usage reading the sidebar hook last stored (`view usage <json>`); none once it is older than two hours. */
export function readUsage(now = Date.now()): UsageLimit[] {
  try {
    const u = JSON.parse(fs.readFileSync(USAGE, 'utf8'));
    if (typeof u.at !== 'number' || now - u.at > USAGE_FRESH_MS || !Array.isArray(u.limits)) return [];
    return u.limits.filter((l: UsageLimit) => l && typeof l.percentUsed === 'number');
  } catch {
    return [];
  }
}
/** Stores the reading the hook sends; an empty list removes it. */
export function saveUsage(raw: string | undefined): string {
  try {
    const limits = JSON.parse(raw ?? '[]');
    if (!Array.isArray(limits) || limits.length === 0) fs.rmSync(USAGE, { force: true });
    else fs.writeFileSync(USAGE, JSON.stringify({ at: Date.now(), limits }));
    return 'ok';
  } catch (e) {
    return clean((e as Error).message);
  }
}
export const clean = (s: unknown): string => String(s ?? '').replace(/[\x00-\x1f\x7f]/g, '');
export const short = (n: string) => (/^\d+/.exec(n) || [n])[0];

// 'agents 2/3 · 1 builder · 1 resolver': running agent processes of every kind against the slot limit.
const KIND: Record<string, string> = {
  builders: 'builder',
  reviewers: 'reviewer',
  scouts: 'scout',
  resolvers: 'resolver',
  planners: 'planner',
  auditors: 'auditor',
};
export const agentsLine = (v: { agents?: Record<string, number>; maxAgents: string }): string => {
  const a: Record<string, number> = v.agents ?? { total: 0 };
  const parts = Object.entries(KIND)
    .filter(([k]) => (a[k] ?? 0) > 0)
    .map(([k, w]) => `${a[k]} ${w}${(a[k] ?? 0) > 1 ? 's' : ''}`);
  return [`agents ${a.total}/${v.maxAgents}`, ...parts].join(' · ');
};
export const age = (s: number): string =>
  s < 60
    ? `${Math.floor(s)}s`
    : s < 3600
      ? `${Math.floor(s / 60)}m`
      : `${Math.floor(s / 3600)}h${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m`;
export const kf = (n: number): string =>
  n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : `${n}`;
export const fit = (t: string, w: number): string => (t.length > w ? `${t.slice(0, Math.max(1, w - 1))}…` : t);

export const readText = (f: string): string => {
  try {
    return fs.readFileSync(f, 'utf8');
  } catch {
    return '';
  }
};

/** The last `bytes` of a file (whole file if smaller), cut at a line start: the view never reads a large log whole. */
export const readTail = (f: string, bytes = 64 * 1024): string => {
  let fd: number | undefined;
  try {
    fd = fs.openSync(f, 'r');
    const size = fs.fstatSync(fd).size;
    const start = Math.max(0, size - bytes);
    const buf = Buffer.alloc(size - start);
    fs.readSync(fd, buf, 0, buf.length, start);
    const text = buf.toString('utf8');
    return start > 0 ? text.slice(text.indexOf('\n') + 1) : text;
  } catch {
    return '';
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
};

export function recordsOf(file: string, text?: string): LogRecord[] {
  try {
    return logRecords(text ?? fs.readFileSync(file, 'utf8')).map((r) => ({ ...r, text: clean(r.text) }));
  } catch {
    return [];
  }
}

export function timelineOf(name: string, file: string) {
  try {
    return historyOf(name, fs.readFileSync(file, 'utf8'))
      .slice(-100)
      .map((i) => ({
        at: i.at,
        source: i.source,
        // the dispatcher's placeholder for the worktree becomes the real folder name
        text: clean(i.text).replaceAll('<worktree>', name).slice(0, 300),
        ...(i.minor ? { minor: true } : {}),
      }));
  } catch {
    return [];
  }
}
