// Agent processes and their records: liveness, record files, slot counts. Depends on lib-config only.

import fs from 'node:fs';
import path from 'node:path';
import type { Config } from '@software-factory/core';
import type { Role } from './journal.ts';
import { STATE } from './lib-config.ts';
import type { AgentRecord } from './lib-config.ts';

// ---------------------------------------------------------------- claude processes

// Start time of a process in clock ticks (field 22 of /proc/<pid>/stat), or null where
// /proc is unavailable. The comm field may contain spaces and parentheses, so fields are
// counted from the last ")".
export const procStart = (pid: number, procRoot = '/proc'): number | null => {
  try {
    const stat = fs.readFileSync(`${procRoot}/${pid}/stat`, 'utf8');
    const n = Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[19]);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
};

// A finished child whose parent is gone becomes a zombie when PID 1 does not reap
// it (as in claude-box), and kill(pid, 0) still succeeds for a zombie. Check /proc.
// A recycled pid (after a restart or reboot) is another process: when the record carries
// the start time (`pstart`), a different start time means the agent is gone.
export const isAlive = (who: number | { pid: number; pstart?: unknown }, procRoot = '/proc'): boolean => {
  const pid = typeof who === 'number' ? who : who.pid;
  try {
    process.kill(pid, 0);
  } catch {
    return false;
  }
  try {
    const stat = fs.readFileSync(`${procRoot}/${pid}/stat`, 'utf8');
    if (stat[stat.lastIndexOf(')') + 2] === 'Z') return false;
    if (typeof who !== 'number' && typeof who.pstart === 'number') {
      const now = procStart(pid, procRoot);
      if (now !== null && now !== who.pstart) return false;
    }
    return true;
  } catch {
    return true;
  }
};
export const recordFile = (kind: string, name: string): string => path.join(STATE, kind, `${name}.json`);
export const readRecord = (kind: string, name: string): AgentRecord | null => {
  try {
    return JSON.parse(fs.readFileSync(recordFile(kind, name), 'utf8'));
  } catch {
    return null;
  }
};
// Removes an agent's record. The task's journal is swept first, while the record still names the run, so the
// entries of an agent that exited since the pass began are not lost (README, "Agent journal").
export const listRecords = (kind: string): string[] => {
  try {
    return fs
      .readdirSync(path.join(STATE, kind))
      .filter((f) => f.endsWith('.json'))
      .map((f) => f.replace(/\.json$/, ''));
  } catch {
    return [];
  }
};

// Every agent process counts against dispatcher.max_parallel_workers, whatever its kind,
// so the machine is not exhausted. Priority when slots are scarce: resolvers, reviewers,
// scouts, then builders (finish started work before starting new work).
export const AGENT_KINDS = ['builders', 'reviewers', 'scouts', 'resolvers', 'planners', 'auditors'];
// Running agents per kind (a record whose process is alive), for the slot limit and the views.
export const liveAgentCounts = (): Record<string, number> =>
  Object.fromEntries(
    AGENT_KINDS.map((k) => [
      k,
      listRecords(k).filter((name) => {
        const r = readRecord(k, name);
        return r && isAlive(r);
      }).length,
    ]),
  );
// Gardener runs have a record each in gardener-runs/ (written by the run itself); they take a slot like any agent.
export const liveGardeners = (): number => {
  const dir = path.join(STATE, 'gardener-runs');
  try {
    return fs.readdirSync(dir).filter((f) => {
      try {
        return isAlive(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) as { pid: number });
      } catch {
        return false;
      }
    }).length;
  } catch {
    return 0;
  }
};
export const liveAgents = (): number => Object.values(liveAgentCounts()).reduce((a, b) => a + b, 0) + liveGardeners();
export const agentBudget = (cfg: Config): { left: number } => ({
  left: Math.max(0, cfg.dispatcher.max_parallel_workers - liveAgents()),
});

// State dir rename: .dispatcher/workers/ became .dispatcher/builders/.
export function migrateState(): void {
  const old = path.join(STATE, 'workers');
  const now = path.join(STATE, 'builders');
  try {
    if (fs.existsSync(old) && !fs.existsSync(now)) fs.renameSync(old, now);
  } catch {
    /* ignore */
  }
}

// True when any recorded agent (of any kind) has a dead process: its stage is over and the next
// one can start, so the dispatcher's sleep ends early instead of waiting for the next poll.
// Records are removed once collected, so this is false again after the pass that handled them.
export const agentsReady = (): boolean =>
  AGENT_KINDS.some((k) =>
    listRecords(k).some((n) => {
      const r = readRecord(k, n);
      return r && !isAlive(r);
    }),
  );

// Which role each kind of agent record is, for the journal.
export const AGENT_ROLES: Record<string, Role> = {
  builders: 'builder',
  reviewers: 'reviewer',
  resolvers: 'resolver',
  planners: 'planner',
  auditors: 'auditor',
};

// True while any agent (of any kind) of this task or project runs.
export const taskAgentAlive = (name: string): boolean =>
  AGENT_KINDS.some((k) => {
    const r = readRecord(k, name);
    return !!r && isAlive(r);
  });

// ---------------------------------------------------------------- frozen box

/** How long an agent has run, in ms, not counting time the box was frozen (`frozen_ms` of its record). */
export const ranMs = (rec: { started: number; frozen_ms?: unknown }, now = Date.now()): number =>
  now - rec.started - (typeof rec.frozen_ms === 'number' ? rec.frozen_ms : 0);

/** True when a run overlapped a frozen-box gap (its record carries `frozen_ms`): a timeout of it is transient. */
export const overlapsGap = (rec: object): boolean => {
  const f = (rec as { frozen_ms?: unknown }).frozen_ms;
  return typeof f === 'number' && f > 0;
};

/** Extends the time limit of every live agent record (all kinds) by `gapMs`; returns how many were extended. */
export function extendDeadlines(gapMs: number): number {
  let n = 0;
  for (const k of AGENT_KINDS)
    for (const name of listRecords(k)) {
      const r = readRecord(k, name);
      if (!r || !isAlive(r)) continue;
      r.frozen_ms = (typeof r.frozen_ms === 'number' ? r.frozen_ms : 0) + gapMs;
      try {
        fs.writeFileSync(recordFile(k, name), JSON.stringify(r));
        n++;
      } catch {
        /* the record went away: nothing to extend */
      }
    }
  return n;
}

const lastPassFile = (): string => path.join(STATE, 'last-pass.json');

/**
 * Notes the time of this pass. When the gap since the previous one (also across a restart: it is kept in
 * `.dispatcher/last-pass.json`) is longer than `dispatcher.freeze_gap_minutes` (and than twice the poll interval),
 * the box was frozen: returns the gap and extends every live agent's time limit by it. Otherwise returns 0.
 */
export function noteFreeze(cfg: Config, now = Date.now()): number {
  let prev = 0;
  try {
    prev = Number(JSON.parse(fs.readFileSync(lastPassFile(), 'utf8')).at) || 0;
  } catch {
    /* first pass */
  }
  try {
    fs.mkdirSync(STATE, { recursive: true });
    fs.writeFileSync(lastPassFile(), JSON.stringify({ at: now }));
  } catch {
    /* best effort */
  }
  const d = cfg.dispatcher;
  const limit = Math.max(d.freeze_gap_minutes, 2 * d.poll_interval_minutes) * 60e3;
  const gap = prev ? now - prev : 0;
  if (gap <= limit) return 0;
  extendDeadlines(gap);
  return gap;
}
