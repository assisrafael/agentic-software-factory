// Shapes shared by the view modules (types only).
import type { LogRecord, ReviewRound } from '@software-factory/core';

export interface Row {
  name: string;
  project: string;
  status: string;
  /** what the task is waiting for (core's taskPhase) */
  phase: string;
  /** what the table's stage column shows: `you` for a ready human task, else the status */
  stage: string;
  /** 'human' | 'agent' */
  assignee: string;
  rank: number;
  conflict: string;
  humanMerge: string;
  verdict: string;
  merge: string;
  overlap: string;
  unmet: string;
  last: string;
  blockedReason: string;
  info: string;
  stats: string;
  workSeconds: number;
  /** the task's `## Review` parsed into rounds with their findings (for the sidebar overlay) */
  review: { mustFix: number; nits: number; rounds: ReviewRound[] };
  /** the `assumption:` and `decision:` lines of the task's `## Log`, with their timestamps */
  records: LogRecord[];
}
export interface Metric {
  work: number;
  turns: number;
  in: number;
  out: number;
  usd: number;
}

/** One thing worth telling the person about. `key` is stable, so a key seen once never fires again. */
export type AttentionAction = 'merge' | 'review' | 'close' | 'do' | 'unblock' | 'resume' | 'dispatcher';
/** One attention line with the action it asks for and what opens it (a task, a project, or nothing). */
export interface AttentionItem {
  text: string;
  action: AttentionAction;
  kind: 'task' | 'project' | '';
  target: string;
  pr: string;
  /** the short ID (`APP-0021`, or the project id) shown first in the row */
  id: string;
  /** the PR number (`#342`) when `pr` is a pull-request link, else '' */
  prNumber: string;
  /** the text without the long name: what the row says, to be cut to the room left */
  title: string;
}

/** The estimate of one project, or of all pending tasks: raw numbers (seconds, usd) for the sidebar to format. */
export interface EstimateSummary {
  /** fewer than 3 finished tasks: no numbers */
  noData: boolean;
  /** time to finish, null when there is no data or the project is paused or done */
  timeSeconds: { optimistic: number; pessimistic: number } | null;
  usd: { optimistic: number; pessimistic: number } | null;
  /** the budget would stop the project */
  stoppedByBudget: boolean;
  /** people must act first (human tasks, manual merges, paused project, holds, usage limits) */
  needsPeople: boolean;
  /** how many such waits */
  waits: number;
}
export interface ViewEstimate {
  all: EstimateSummary;
  /** by project id */
  projects: Record<string, EstimateSummary>;
}
