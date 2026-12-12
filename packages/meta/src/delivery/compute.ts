// Pure delivery-success computations. Input: the readers' output (events) plus a light task view.
// Definitions follow `packages/sf/src/metrics.ts` (not imported): lead time = first `eligible` to first `done`
// event, queue time = first `eligible` to first `builder_started`, rework = `sent_back` events whose reason is not
// `conflict`; human tasks (`assignee: human`) are left out of every figure.
import { byTime, groupByTask } from '../data/factory/events.ts';
import type { FactoryEvent } from '../data/factory/events.ts';

export interface DeliveryTask {
  name: string;
  /** Project folder name, or null for an ad hoc task. */
  project: string | null;
  status: string;
  human: boolean;
  pr: string | null;
  reworkRound: number;
  ciRound: number;
  /** `rework_reason` of the task file (the latest rework only). */
  reworkReason: string | null;
}

export type ReworkReason = 'review' | 'human' | 'ci';
export const REWORK_REASONS: ReworkReason[] = ['review', 'human', 'ci'];

/** Per-task facts derived from the events and the file. */
export interface TaskFigures {
  task: DeliveryTask;
  hasEvents: boolean;
  /** Rework rounds by reason (merge conflicts excluded). */
  rework: Record<ReworkReason, number>;
  reworkTotal: number;
  /** CI turned red at least once (ci_round > 0 or a `ci` rework). */
  ciFailed: boolean;
  leadMs: number | null;
  queueMs: number | null;
  /** ISO week (`2026-W49`) of the `done` event, when there is one. */
  doneWeek: string | null;
}

export interface Stat {
  count: number;
  median: number | null;
  mean: number | null;
}

const MIN = 60_000;

export function isoWeek(ms: number): string {
  const d = new Date(ms);
  const day = (d.getUTCDay() + 6) % 7; // Monday = 0
  const thursday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day + 3));
  const year = thursday.getUTCFullYear();
  const jan1 = Date.UTC(year, 0, 1);
  const week = Math.floor((thursday.getTime() - jan1) / 86_400_000 / 7) + 1;
  return `${year}-W${String(week).padStart(2, '0')}`;
}

/** Weeks from `from` to `to` inclusive (both ISO week keys), so gaps show up. */
export function weeksBetween(from: string, to: string): string[] {
  const out: string[] = [];
  const start = weekStart(from);
  const end = weekStart(to);
  for (let t = start; t <= end; t += 7 * 86_400_000) out.push(isoWeek(t));
  return out;
}

function weekStart(key: string): number {
  const [y, w] = key.split('-W').map(Number) as [number, number];
  const jan4 = new Date(Date.UTC(y, 0, 4));
  const monday = Date.UTC(y, 0, 4 - ((jan4.getUTCDay() + 6) % 7));
  return monday + (w - 1) * 7 * 86_400_000;
}

export function stat(values: number[]): Stat {
  if (!values.length) return { count: 0, median: null, mean: null };
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  const median = s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
  return { count: s.length, median, mean: s.reduce((a, b) => a + b, 0) / s.length };
}

const when = (e: FactoryEvent): number => {
  const at = Date.parse(e.at);
  return Number.isFinite(at) ? at : e.t;
};

export function taskFigures(task: DeliveryTask, events: FactoryEvent[]): TaskFigures {
  const ev = byTime(events);
  const first = (type: string) => ev.find((e) => e.type === type);
  const rework: Record<ReworkReason, number> = { review: 0, human: 0, ci: 0 };
  const sentBack = ev.filter((e) => e.type === 'sent_back' && e.reason !== 'conflict');
  if (sentBack.length) {
    for (const e of sentBack) {
      const r = e.reason === 'human' || e.reason === 'ci' ? e.reason : 'review';
      rework[r]++;
    }
  } else if (task.reworkRound > 0) {
    // No events: the file knows the number of rounds and the reason of the latest one only.
    const r = task.reworkReason === 'human' || task.reworkReason === 'ci' ? task.reworkReason : 'review';
    rework[r] = task.reworkRound;
  }
  const eligible = first('eligible');
  const started = first('builder_started') ?? first('worker_started');
  const done = first('done');
  return {
    task,
    hasEvents: ev.length > 0,
    rework,
    reworkTotal: rework.review + rework.human + rework.ci,
    ciFailed: task.ciRound > 0 || rework.ci > 0,
    leadMs: eligible && done ? done.t - eligible.t : null,
    queueMs: eligible && started ? started.t - eligible.t : null,
    doneWeek: done ? isoWeek(when(done)) : null,
  };
}

export interface Group {
  tasks: number;
  done: number;
  blocked: number;
  cancelled: number;
  firstPass: { done: number; of: number };
  lead: Stat;
  queue: Stat;
}

export interface WeekRow {
  week: string;
  /** Tasks done that week; null when no task finished (an empty week, not zero). */
  done: number | null;
  lead: Stat;
  queue: Stat;
}

export interface Delivery {
  agentTasks: number;
  humanTasksLeftOut: number;
  hasEvents: boolean;
  eventsReason: string | null;
  malformed: number;
  statusCounts: { done: number; blocked: number; cancelled: number };
  firstPass: { done: number; of: number };
  rework: { started: number; any: number; byReason: Record<ReworkReason, number> };
  ci: { withPr: number; failed: number };
  lead: Stat;
  queue: Stat;
  weeks: WeekRow[];
  projects: ({ project: string | null } & Group)[];
}

export interface DeliveryInput {
  tasks: DeliveryTask[];
  events: FactoryEvent[];
  malformed?: number;
  eventsReason?: string | null;
}

const isStarted = (s: string) => s !== 'todo' && s !== 'cancelled';

function group(figs: TaskFigures[]): Group {
  const done = figs.filter((f) => f.task.status === 'done');
  return {
    tasks: figs.length,
    done: done.length,
    blocked: figs.filter((f) => f.task.status === 'blocked').length,
    cancelled: figs.filter((f) => f.task.status === 'cancelled').length,
    firstPass: { done: done.filter((f) => f.reworkTotal === 0).length, of: done.length },
    lead: stat(figs.flatMap((f) => (f.leadMs === null ? [] : [f.leadMs]))),
    queue: stat(figs.flatMap((f) => (f.queueMs === null ? [] : [f.queueMs]))),
  };
}

export function computeDelivery(input: DeliveryInput): Delivery {
  const byTask = groupByTask(input.events);
  const agent = input.tasks.filter((t) => !t.human);
  const figs = agent.map((t) => taskFigures(t, byTask.get(t.name) ?? []));
  const g = group(figs);

  const started = figs.filter((f) => isStarted(f.task.status));
  const byReason: Record<ReworkReason, number> = { review: 0, human: 0, ci: 0 };
  for (const f of started) for (const r of REWORK_REASONS) if (f.rework[r] > 0) byReason[r]++;
  const withPr = figs.filter((f) => f.task.pr !== null);

  // Weekly trend: a done task counts in the week of its `done` event, for lead and queue alike.
  const weekFigs = figs.filter((f) => f.doneWeek !== null);
  const keys = weekFigs.map((f) => f.doneWeek!).sort();
  const weeks: WeekRow[] = keys.length
    ? weeksBetween(keys[0]!, keys.at(-1)!).map((week) => {
        const fs = weekFigs.filter((f) => f.doneWeek === week);
        const gw = group(fs);
        return { week, done: fs.length || null, lead: gw.lead, queue: gw.queue };
      })
    : [];

  const names = [...new Set(figs.map((f) => f.task.project))].sort((a, b) =>
    a === null ? 1 : b === null ? -1 : a.localeCompare(b),
  );
  return {
    agentTasks: agent.length,
    humanTasksLeftOut: input.tasks.length - agent.length,
    hasEvents: input.events.length > 0,
    eventsReason: input.eventsReason ?? null,
    malformed: input.malformed ?? 0,
    statusCounts: { done: g.done, blocked: g.blocked, cancelled: g.cancelled },
    firstPass: g.firstPass,
    rework: {
      started: started.length,
      any: started.filter((f) => f.reworkTotal > 0).length,
      byReason,
    },
    ci: { withPr: withPr.length, failed: withPr.filter((f) => f.ciFailed).length },
    lead: g.lead,
    queue: g.queue,
    weeks,
    projects: names.map((project) => ({ project, ...group(figs.filter((f) => f.task.project === project)) })),
  };
}

export const toMinutes = (ms: number | null): number | null =>
  ms === null ? null : Math.round((ms / MIN) * 100) / 100;
