import type { FinishedTask } from './types.ts';

/** Typical work of one task: builder time, review time and rework rounds (each round is one more builder run and review). */
export interface Timing {
  builderMs: number;
  reviewMs: number;
  rounds: number;
}

/** A pending task, as plain data. The caller maps task files onto it and leaves out human tasks, paused projects and manual merges. */
export interface SimTask {
  name: string;
  project?: string;
  /** Names of the tasks it waits for. One that is not in the simulated set counts as done (or as out of scope). */
  dependsOn?: string[];
  /** File footprint: paths, directories ending in `/`, or globs with `*` and `**`. */
  touches?: string[];
  /** Repo the footprint belongs to: footprints of different repos never overlap. */
  repo?: string;
  /** Set for a task already running: it holds its slot and footprint from the start and only this share (0..1) of its work is left. */
  inProgress?: { remaining: number };
}

export interface SimLimits {
  maxWorkers: number;
  maxReviewers: number;
  /** `scheduler.overlap`: 'serialize' holds a task whose footprint overlaps an active one; anything but 'off' serializes. */
  overlap?: string;
}

export interface Scenario {
  /** Time from `now` until the last task is done (ms). */
  finishMs: number;
  /** Per project, when its last simulated task is done (ms from now). */
  byProject: Record<string, number>;
  /** The chain of tasks that sets the finish: from the last task back through the dependency that finished last. */
  criticalPath: string[];
  tasks: Record<string, { startMs: number; finishMs: number }>;
  /** Tasks that could never start (a dependency cycle or a dependency that never finishes). */
  unscheduled: string[];
}

export interface Simulation {
  optimistic: Scenario;
  pessimistic: Scenario;
}

// Same semantics as packages/sf/src/overlap.ts (`entriesOverlap`): the fixed prefixes of globs are compared.
const stem = (p: string): string => p.split('*')[0] ?? '';
const isGlob = (p: string): boolean => p.includes('*');
const clean = (p: string): string => p.trim().replace(/^\.\//, '');

export function entriesOverlap(a: string, b: string): boolean {
  if (!isGlob(a) && !isGlob(b)) {
    const x = a.replace(/\/$/, '');
    const y = b.replace(/\/$/, '');
    return x === y || x.startsWith(`${y}/`) || y.startsWith(`${x}/`);
  }
  const x = stem(a);
  const y = stem(b);
  return x.startsWith(y) || y.startsWith(x);
}

const footprintsOverlap = (a: SimTask, b: SimTask): boolean => {
  if ((a.repo ?? '') !== (b.repo ?? '')) return false;
  const as = (a.touches ?? []).map(clean).filter(Boolean);
  const bs = (b.touches ?? []).map(clean).filter(Boolean);
  return as.some((x) => bs.some((y) => entriesOverlap(x, y)));
};

type Stage = { kind: 'build' | 'review'; ms: number };
interface State {
  t: SimTask;
  stages: Stage[];
  next: number; // index of the next stage to start
  running: boolean;
  active: boolean;
  doneAt: number | null;
  startAt: number | null;
}

/** Plays the pending tasks through their dependencies and the worker, reviewer and overlap limits for one timing. */
export function simulateScenario(tasks: SimTask[], timing: Timing, limits: SimLimits): Scenario {
  const maxWorkers = Math.max(1, Math.floor(limits.maxWorkers));
  const maxReviewers = Math.max(1, Math.floor(limits.maxReviewers));
  const serialize = limits.overlap !== 'off';
  const rounds = Math.max(0, Math.round(timing.rounds));
  const states = new Map<string, State>();
  for (const t of tasks) {
    const share = t.inProgress ? Math.min(1, Math.max(0, t.inProgress.remaining)) : 1;
    const stages: Stage[] = [];
    for (let i = 0; i <= rounds; i++) {
      stages.push({ kind: 'build', ms: Math.max(0, timing.builderMs) * share });
      stages.push({ kind: 'review', ms: Math.max(0, timing.reviewMs) * share });
    }
    states.set(t.name, {
      t,
      stages,
      next: 0,
      running: false,
      active: !!t.inProgress,
      doneAt: null,
      startAt: t.inProgress ? 0 : null,
    });
  }
  const order = [...states.values()];
  const running: { s: State; end: number }[] = [];
  let now = 0;

  const depsDone = (s: State): boolean =>
    (s.t.dependsOn ?? []).every((d) => !states.has(d) || states.get(d)!.doneAt !== null);
  const count = (k: Stage['kind']): number => running.filter((r) => r.s.stages[r.s.next]!.kind === k).length;
  const begin = (s: State): void => {
    const st = s.stages[s.next]!;
    s.running = true;
    running.push({ s, end: now + st.ms });
  };

  const schedule = (): void => {
    // Reviews and rework first (they hold a task already started), then new tasks in input order.
    for (const pass of ['review', 'build', 'new'] as const) {
      for (const s of order) {
        if (running.length >= maxWorkers) return;
        if (s.running || s.doneAt !== null) continue;
        if (pass === 'new') {
          if (s.active || !depsDone(s)) continue;
          if (serialize && order.some((o) => o.active && o.doneAt === null && footprintsOverlap(s.t, o.t))) continue;
          s.active = true;
          s.startAt = now;
          begin(s);
        } else if (s.active) {
          const kind = s.stages[s.next]!.kind;
          if (kind !== pass) continue;
          if (kind === 'review' && count('review') >= maxReviewers) continue;
          begin(s);
        }
      }
    }
  };

  const finishedBy = new Map<string, string | null>();
  for (;;) {
    schedule();
    if (!running.length) break;
    const end = Math.min(...running.map((r) => r.end));
    now = end;
    for (let i = running.length - 1; i >= 0; i--) {
      const r = running[i]!;
      if (r.end > end) continue;
      running.splice(i, 1);
      r.s.running = false;
      r.s.next++;
      if (r.s.next >= r.s.stages.length) {
        r.s.doneAt = now;
        let via: string | null = null;
        let at = -1;
        for (const d of r.s.t.dependsOn ?? []) {
          const ds = states.get(d);
          if (ds && ds.doneAt !== null && ds.doneAt >= at) {
            at = ds.doneAt;
            via = d;
          }
        }
        finishedBy.set(r.s.t.name, via);
      }
    }
  }

  const out: Scenario = { finishMs: 0, byProject: {}, criticalPath: [], tasks: {}, unscheduled: [] };
  let last: State | null = null;
  for (const s of order) {
    if (s.doneAt === null) {
      out.unscheduled.push(s.t.name);
      continue;
    }
    out.tasks[s.t.name] = { startMs: s.startAt ?? 0, finishMs: s.doneAt };
    const p = s.t.project ?? '';
    out.byProject[p] = Math.max(out.byProject[p] ?? 0, s.doneAt);
    if (!last || s.doneAt > last.doneAt!) last = s;
  }
  if (last) {
    out.finishMs = last.doneAt!;
    const path: string[] = [];
    for (let n: string | null = last.t.name; n && !path.includes(n); n = finishedBy.get(n) ?? null) path.unshift(n);
    out.criticalPath = path;
  }
  return out;
}

/** The optimistic and the pessimistic finish of the pending tasks, per project and overall, with the critical path of each. */
export function simulate(
  tasks: SimTask[],
  timings: { optimistic: Timing; pessimistic: Timing },
  limits: SimLimits,
): Simulation {
  return {
    optimistic: simulateScenario(tasks, timings.optimistic, limits),
    pessimistic: simulateScenario(tasks, timings.pessimistic, limits),
  };
}

/** Weighted quantile (q in 0..1): the smallest value where the cumulative weight reaches q of the total. */
export function weightedQuantile(items: { value: number; weight: number }[], q: number): number | null {
  const xs = items.filter((i) => Number.isFinite(i.value) && i.weight > 0).sort((a, b) => a.value - b.value);
  if (!xs.length) return null;
  const target = xs.reduce((s, i) => s + i.weight, 0) * q;
  let acc = 0;
  for (const x of xs) {
    acc += x.weight;
    if (acc >= target - 1e-12) return x.value;
  }
  return xs[xs.length - 1]!.value;
}

/**
 * Optimistic and pessimistic timings from the spread of finished tasks: the lower and upper quartile
 * (recent tasks weigh more, as in `historyMedians`). Null when there is no agent task to learn from.
 */
export function timingSpread(
  tasks: FinishedTask[],
  opts: { now?: number; halfLifeDays?: number; low?: number; high?: number } = {},
): { optimistic: Timing; pessimistic: Timing } | null {
  const now = opts.now ?? Date.now();
  const halfLife = (opts.halfLifeDays ?? 14) * 86_400_000;
  const sum = (a?: number[]): number | null => (a && a.length ? a.reduce((s, n) => s + n, 0) : null);
  const b: { value: number; weight: number }[] = [];
  const r: { value: number; weight: number }[] = [];
  const n: { value: number; weight: number }[] = [];
  for (const t of tasks ?? []) {
    if (t.assignee === 'human') continue;
    const at = typeof t.finishedAt === 'number' ? t.finishedAt : Date.parse(t.finishedAt);
    if (!Number.isFinite(at)) continue;
    const weight = Math.pow(0.5, Math.max(0, now - at) / halfLife);
    const bs = sum(t.builderRunsMs);
    if (bs != null) b.push({ value: bs, weight });
    const rs = sum(t.reviewRunsMs);
    if (rs != null) r.push({ value: rs, weight });
    if (typeof t.rounds === 'number') n.push({ value: t.rounds, weight });
  }
  const lo = opts.low ?? 0.25;
  const hi = opts.high ?? 0.75;
  const at = (xs: typeof b, q: number): number | null => weightedQuantile(xs, q);
  const mk = (q: number): Timing | null => {
    const bm = at(b, q);
    const rm = at(r, q);
    const rd = at(n, q);
    return bm == null || rm == null ? null : { builderMs: bm, reviewMs: rm, rounds: rd ?? 0 };
  };
  const optimistic = mk(lo);
  const pessimistic = mk(hi);
  return optimistic && pessimistic ? { optimistic, pessimistic } : null;
}
