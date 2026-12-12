// The weekly trend (done, merged, cost, first-pass rate) computed from the event list.

export interface WeekSummary {
  /** Monday of the week (UTC), YYYY-MM-DD */
  week: string;
  done: number;
  merged: number;
  usd: number;
  /** done tasks that were never sent back for rework (conflicts aside) */
  firstPass: number;
  /** firstPass / done, 0 when nothing was done */
  firstPassRate: number;
}
export interface DaySummary {
  /** UTC day, YYYY-MM-DD */
  day: string;
  done: number;
  usd: number;
}
export interface WeeklyTrend {
  /** weeks from the first event onward (leading empty weeks are dropped) */
  weeks: WeekSummary[];
  /** per project id ('' = ad hoc and unowned), dollars per week, aligned with `weeks` */
  costPerProject: { project: string; usd: number[] }[];
  /** days with activity, from the first event onward (the last 14), for a short history */
  days: DaySummary[];
  /** per project id, dollars per day, aligned with `days` */
  costPerProjectDay: { project: string; usd: number[] }[];
}

const DAY = 86400000;
export const weekStart = (t: number): number => {
  const d = Math.floor(t / DAY) * DAY;
  return d - ((new Date(d).getUTCDay() + 6) % 7) * DAY; // back to Monday
};

/** The first instant `weeklySummary` looks at: the Monday (UTC) `count` weeks back, so older events can stay unread. */
export const windowStart = (now: number, count = 12): number => weekStart(now) - (count - 1) * 7 * DAY;

/**
 * Weekly summary (tasks done, PRs merged, cost, first-pass approval rate) and cost per project per week, from the
 * event list. Covers up to `count` weeks ending with the one containing `now`, starting at the first week with an event.
 * `owner` maps an event subject (task or project name) to its project id.
 */
export function weeklySummary(
  events: Record<string, unknown>[],
  owner: Map<string, string>,
  now: number,
  count = 12,
): WeeklyTrend {
  const last = weekStart(now);
  const starts = Array.from({ length: count }, (_, i) => last - (count - 1 - i) * 7 * DAY);
  const idx = (t: number): number => starts.indexOf(weekStart(t));
  const weeks: WeekSummary[] = starts.map((s) => ({
    week: new Date(s).toISOString().slice(0, 10),
    done: 0,
    merged: 0,
    usd: 0,
    firstPass: 0,
    firstPassRate: 0,
  }));
  const reworked = new Set(events.filter((e) => e.type === 'sent_back' && e.reason !== 'conflict').map((e) => e.task));
  const perProject = new Map<string, number[]>();
  const dayMap = new Map<string, DaySummary>();
  const perProjectDay = new Map<string, Map<string, number>>();
  let first = Infinity;
  for (const e of events) {
    const t = e.t as number;
    const i = idx(t);
    if (i < 0) continue;
    first = Math.min(first, i);
    const w = weeks[i] as WeekSummary;
    const dk = new Date(t).toISOString().slice(0, 10);
    const d = (e.usage as { cost_usd?: unknown } | undefined)?.cost_usd;
    const hasCost = typeof d === 'number' && Number.isFinite(d);
    let ds = dayMap.get(dk);
    if (!ds && (e.type === 'done' || hasCost)) dayMap.set(dk, (ds = { day: dk, done: 0, usd: 0 }));
    if (e.type === 'done') {
      w.done++;
      if (ds) ds.done++;
      if (e.via === 'merged_by_dispatcher' || e.via === 'merged_by_person') w.merged++;
      if (!reworked.has(e.task)) w.firstPass++;
    }
    if (typeof d === 'number' && Number.isFinite(d)) {
      w.usd += d;
      if (ds) ds.usd += d;
      const id = owner.get(String(e.task)) ?? '';
      let a = perProject.get(id);
      if (!a) perProject.set(id, (a = starts.map(() => 0)));
      a[i] = (a[i] ?? 0) + d;
      let m = perProjectDay.get(id);
      if (!m) perProjectDay.set(id, (m = new Map()));
      m.set(dk, (m.get(dk) ?? 0) + d);
    }
  }
  for (const w of weeks) w.firstPassRate = w.done ? w.firstPass / w.done : 0;
  const from = Number.isFinite(first) ? first : weeks.length;
  const days = [...dayMap.values()].sort((a, b) => a.day.localeCompare(b.day)).slice(-14);
  const sorted = <T>(m: Map<string, T>) => [...m].sort(([a], [b]) => a.localeCompare(b));
  return {
    weeks: weeks.slice(from),
    costPerProject: sorted(perProject).map(([project, usd]) => ({ project, usd: usd.slice(from) })),
    days,
    costPerProjectDay: sorted(perProjectDay).map(([project, m]) => ({
      project,
      usd: days.map((d) => m.get(d.day) ?? 0),
    })),
  };
}
