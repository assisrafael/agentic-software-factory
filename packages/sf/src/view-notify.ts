// Sidebar alerts and notifications: CI heal lines, the event-file parser and the notifier.

import { clean } from './view-format.ts';
import type { Row } from './view-types.ts';

export interface Notification {
  key: string;
  kind: 'blocked' | 'review' | 'human' | 'audit';
  task: string;
  /** the toast text */
  message: string;
  /** the sidebar entry's text, without its age */
  alert: string;
  /** one sidebar entry per task and kind: a newer event replaces the older one */
  alertKey: string;
  /** when the event happened (ms) */
  at: number;
}

/** The slice of a snapshot row that notifications read. */
export type NotifyRow = Pick<Row, 'name' | 'stage' | 'assignee'> & Partial<Pick<Row, 'verdict' | 'status'>>;

/** A task's short id: `ASY-0017` of `ASY-0017-some-slug`. */
export const shortId = (name: string): string => /^[A-Za-z][A-Za-z0-9]*-\d+/.exec(name)?.[0] ?? name;

/** The sidebar text of a finished review, from the task's `review_verdict`. */
export function reviewAlert(task: string, verdict: string): string {
  const id = shortId(task);
  if (verdict === 'approved') return `✓ ${id} approved`;
  if (verdict === 'changes_requested') return `✎ ${id} changes requested`;
  if (verdict === 'failed') return `✗ ${id} review failed`;
  return `${id} review finished`;
}

/** How long a sidebar alert stays, and whether a task's status has moved on past what the alert said. */
export const ALERT_TTL_MS = 3600000;
export const movedOn = (status: string | undefined): boolean =>
  status === 'done' || status === 'cancelled' || status === 'merged';

/** The automatic CI heal events (`ci_verdict`, `ci_heal_rerun`, `ci_heal_fix_filed`, `ci_heal_waiting`, `ci_heal_retry`) and the stuck-review recovery (`review_recovered`). */
export const CI_HEAL_EVENTS = [
  'ci_verdict',
  'ci_heal_rerun',
  'ci_heal_fix_filed',
  'ci_heal_waiting',
  'ci_heal_retry',
  'ci_format_round',
  'review_recovered',
];

/** One display line for a CI heal event, or null for any other event. */
export function ciHealLine(e: Record<string, unknown>): string | null {
  const task = shortId(String(e.task));
  const sig = e.signature ? ` (${clean(String(e.signature))})` : '';
  switch (e.type) {
    case 'ci_verdict':
      return `CI verdict ${clean(String(e.verdict))} for ${task}: ${clean(String(e.why ?? ''))}`;
    case 'ci_heal_rerun':
      return `CI re-ran failed jobs of ${task} for free (${clean(String(e.verdict))}, re-run ${Number(e.rerun) || 1})`;
    case 'ci_heal_fix_filed':
      return `CI fix task filed for ${clean(String(e.for ?? task))}${sig}, mode ${clean(String(e.mode))}: ${task}`;
    case 'ci_heal_waiting':
      return `${task} waits on CI fix task ${clean(String(e.fix))}${sig}`;
    case 'ci_heal_retry':
      return `${task} retried once after CI fix task ${clean(String(e.fix))} was done${sig}`;
    case 'ci_format_round':
      return `CI is red on ${task} only for formatting: sent back with the formatter diff, ${Number(e.free) ? 'free round' : 'counted round'} ${Number(e.round) || 1}`;
    case 'review_recovered':
      return `${task} sent back for rework round ${Number(e.round) || 1}${Number(e.limit) ? ` of ${Number(e.limit)}` : ''}: its last review requested changes${e.sha ? ` on ${clean(String(e.sha))}` : ''} and no agent was working on it`;
    default:
      return null;
  }
}

/** The latest CI heal action of each task within the alert window, unless the task has moved on. Newest last. */
export function ciHealAlerts(
  events: Record<string, unknown>[],
  rows: { name: string; status?: string }[],
  now: number,
): { task: string; text: string; at: number }[] {
  const latest = new Map<string, { task: string; text: string; at: number }>();
  for (const e of events) {
    if (!CI_HEAL_EVENTS.includes(String(e.type)) || now - (e.t as number) > ALERT_TTL_MS) continue;
    const text = ciHealLine(e);
    const task = String(e.type === 'ci_heal_fix_filed' && e.for ? e.for : e.task);
    if (!text || movedOn(rows.find((r) => r.name === task)?.status)) continue;
    latest.set(task, { task, text, at: e.t as number });
  }
  return [...latest.values()].sort((a, b) => a.at - b.at);
}

/** Parsed lines of the event file (`.dispatcher/events.jsonl`); torn or foreign lines are skipped. */
export function parseEvents(text: string | string[]): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const l of typeof text === 'string' ? text.split('\n') : text) {
    if (!l) continue;
    try {
      const e = JSON.parse(l);
      if (e && typeof e === 'object' && typeof e.task === 'string' && typeof e.t === 'number') out.push(e);
    } catch {
      /* torn line */
    }
  }
  return out;
}

/**
 * Notifications from the event file (a task went blocked, a review finished) and from the diff between consecutive
 * snapshots (a human task became yours). The first `next()` call only records what already exists and returns
 * nothing; later calls return each key once.
 */
export function createNotifier() {
  const seen = new Set<string>();
  let primed = false;
  let prevYours = new Set<string>();
  const turns = new Map<string, number>(); // how many times a human task became yours
  return {
    next(rows: NotifyRow[], events: Record<string, unknown>[]): Notification[] {
      const found: Notification[] = [];
      for (const e of events) {
        const task = String(e.task);
        if (e.type === 'status' && e.to === 'blocked')
          found.push({
            key: `blocked:${task}:${e.t}`,
            kind: 'blocked',
            task,
            message: `${task} is blocked`,
            alert: `${task} is blocked`,
            alertKey: `blocked:${task}`,
            at: e.t as number,
          });
        else if (e.type === 'reviewer_finished')
          found.push({
            key: `review:${task}:${e.t}`,
            kind: 'review',
            task,
            message: `review finished: ${task}`,
            alert: reviewAlert(task, rows.find((r) => r.name === task)?.verdict ?? ''),
            alertKey: `review:${task}`,
            at: e.t as number,
          });
        else if (e.type === 'auditor_finished')
          found.push({
            key: `audit:${task}:${e.t}`,
            kind: 'audit',
            task,
            message: `audit finished: ${task}`,
            alert: `${shortId(task)} audit finished`,
            alertKey: `audit:${task}`,
            at: e.t as number,
          });
      }
      const yours = new Set(rows.filter((r) => r.assignee === 'human' && r.stage === 'you').map((r) => r.name));
      for (const name of yours)
        if (!prevYours.has(name)) {
          const n = (turns.get(name) ?? 0) + 1;
          turns.set(name, n);
          found.push({
            key: `human:${name}:${n}`,
            kind: 'human',
            task: name,
            message: `${name} needs you`,
            alert: `${name} needs you`,
            alertKey: `human:${name}`,
            at: Date.now(),
          });
        }
      prevYours = yours;
      const out: Notification[] = [];
      for (const n of found) {
        if (!seen.has(n.key)) {
          seen.add(n.key);
          out.push(n);
        }
      }
      const first = !primed;
      primed = true;
      return first ? [] : out;
    },
  };
}
