import type { Task } from './types.ts';

/** What a task is waiting for. One answer, derived from the task file plus what a pass already reads. */
export const PHASES = [
  'waiting_deps',
  'held',
  'eligible',
  'building',
  'awaiting_ci',
  'awaiting_review',
  'reviewing',
  'approved_waiting_merge',
  'resolving',
  'rework_queued',
  'human_step',
  'blocked',
  'done',
  'cancelled',
] as const;
export type Phase = (typeof PHASES)[number];

/** What the caller already knows about the world around the task. Plain data: no file reads here. */
export interface PhaseContext {
  /** Dependencies that are not `done` yet (names or ids). */
  unmetDeps: string[];
  /** The in-flight task whose files this one overlaps (footprint hold), if any. */
  heldBy?: string | null;
  /** True when the task is for a person (`assignee: human`). */
  human?: boolean;
  /** A live agent record per kind. */
  agents?: { builder?: boolean; reviewer?: boolean; resolver?: boolean };
  /** The dispatcher's last look at the task's PR (`pr-state.json`), with the time in epoch ms. */
  pr?: { state?: string; sha?: string; at: number } | null;
  /** Epoch ms, for the age of `pr`. */
  now?: number;
}

export interface TaskPhase {
  phase: Phase;
  /** `held`: the overlapping task. */
  by?: string;
  /** `rework_queued`: `review`, `human` or `ci`. */
  reason?: string;
  /** `blocked`: the `blocked_reason` code. */
  blocked_reason?: string;
  /** `waiting_deps`: the unmet dependencies. */
  deps?: string[];
  /** `resolving`: false when the PR conflicts but no resolver runs yet. */
  resolverRunning?: boolean;
}

const PR_STATE_MAX_AGE_MS = 600000;

/** The one function that answers "what is this task waiting for?". */
export function taskPhase(task: Pick<Task, 'fm'>, ctx: PhaseContext): TaskPhase {
  const fm = task.fm;
  const ag = ctx.agents ?? {};
  switch (fm.status) {
    case 'done':
      return { phase: 'done' };
    case 'cancelled':
      return { phase: 'cancelled' };
    case 'blocked':
      return { phase: 'blocked', blocked_reason: fm.blocked_reason ? String(fm.blocked_reason) : undefined };
    case 'doing':
      return { phase: 'building' };
    case 'review': {
      if (ag.resolver) return { phase: 'resolving', resolverRunning: true };
      const approved = fm.review_verdict === 'approved';
      const seen = ctx.pr;
      if (
        approved &&
        seen &&
        seen.state === 'CONFLICTING' &&
        seen.sha === fm.reviewed_sha &&
        (ctx.now ?? Date.now()) - seen.at < PR_STATE_MAX_AGE_MS
      )
        return { phase: 'resolving', resolverRunning: false };
      if (approved) return { phase: 'approved_waiting_merge' };
      if (fm.review_verdict === 'sent_back' || fm.review_verdict === 'changes_requested')
        return { phase: 'rework_queued', reason: 'review' };
      if (fm.review_verdict === 'pending') return { phase: 'reviewing' };
      if (fm.pr && (fm.ci_state === 'pending' || fm.ci_state === 'red')) return { phase: 'awaiting_ci' };
      return { phase: 'awaiting_review' };
    }
    case 'todo':
    default: {
      if (ctx.unmetDeps.length) return { phase: 'waiting_deps', deps: ctx.unmetDeps };
      if (ctx.human) return { phase: 'human_step' };
      if (Number(fm.rework_round) > 0 || Number(fm.ci_round) > 0 || fm.rework_reason)
        return { phase: 'rework_queued', reason: fm.rework_reason ? String(fm.rework_reason) : 'review' };
      if (ctx.heldBy) return { phase: 'held', by: ctx.heldBy };
      return { phase: 'eligible' };
    }
  }
}
