// Task phase for the engine's views: gathers what a pass already reads (agent records,
// pr-state.json, footprint holds) and hands it to core's taskPhase; the label is the
// one wording `dispatch status`, the view, the watch pane and the sidebar share.

import fs from 'node:fs';
import path from 'node:path';
import { taskPhase, depRefs, resolveDep } from '@software-factory/core';
import type { Config, PhaseContext, TaskPhase } from '@software-factory/core';
import { STATE, isAlive, readRecord } from './lib.ts';
import type { Task } from './lib.ts';
import { isHuman } from './human.ts';
import { blockedBySync, inflightFootprintsSync } from './overlap.ts';
import type { Inflight } from './overlap.ts';

export type PrStates = Record<string, { state?: string; sha?: string; at: number }>;

export function readPrStates(): PrStates {
  try {
    return JSON.parse(fs.readFileSync(path.join(STATE, 'pr-state.json'), 'utf8'));
  } catch {
    return {};
  }
}

const live = (kind: string, name: string): boolean => {
  const r = readRecord(kind, name);
  return !!r && isAlive(r);
};

export interface PhaseInputs {
  tasks: Task[];
  cfg: Config;
  prStates?: PrStates;
  inflight?: Inflight[];
  /** The overlap holds already read (task name -> the task it waits on); without it they are read with git. */
  holds?: Map<string, string | null>;
  now?: number;
}

/** The phase of one task. Pass `inflight` and `prStates` when looping over many tasks. */
export function phaseOf(t: Task, o: PhaseInputs): TaskPhase {
  const unmetDeps = depRefs(t).filter((d) => resolveDep(o.tasks, d)?.fm.status !== 'done');
  const inflight = o.inflight ?? inflightFootprintsSync(o.tasks, o.cfg);
  const ctx: PhaseContext = {
    unmetDeps: unmetDeps.map((d) => String(d)),
    human: isHuman(t),
    heldBy:
      t.fm.status === 'todo' && !unmetDeps.length
        ? o.holds
          ? (o.holds.get(t.name) ?? null)
          : (blockedBySync(t, inflight, o.cfg)?.by ?? null)
        : null,
    agents: {
      builder: live('builders', t.name),
      reviewer: live('reviewers', t.name),
      resolver: live('resolvers', t.name),
    },
    pr: (o.prStates ?? readPrStates())[t.name] ?? null,
    now: o.now,
  };
  return taskPhase(t, ctx);
}

/** One short line for a phase, without ages (callers append their own). */
export function phaseLabel(p: TaskPhase): string {
  switch (p.phase) {
    case 'waiting_deps':
      return `waits ${(p.deps ?? []).join(',')}`;
    case 'held':
      return `held · overlaps ${p.by}`;
    case 'eligible':
      return 'ready';
    case 'building':
      return 'building';
    case 'awaiting_ci':
      return 'awaiting CI';
    case 'awaiting_review':
      return 'awaiting review';
    case 'reviewing':
      return 'reviewing';
    case 'approved_waiting_merge':
      return 'approved';
    case 'resolving':
      return p.resolverRunning ? 'conflicts · resolver running' : 'conflicts with the base';
    case 'rework_queued':
      return `${p.reason === 'human' ? 'feedback · ' : p.reason === 'ci' ? 'CI · ' : ''}rework queued`;
    case 'human_step':
      return 'your turn';
    case 'blocked':
      return p.blocked_reason ? `blocked [${p.blocked_reason}]` : 'blocked';
    case 'done':
      return 'done';
    case 'cancelled':
      return 'cancelled';
  }
}
