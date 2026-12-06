import type { FinishedTask, HistoryMedians, HistoryOptions } from './types.ts';

const DAY_MS = 86_400_000;

/** Weighted median: the smallest value where the cumulative weight reaches half (averaging at an exact tie). */
export function weightedMedian(items: { value: number; weight: number }[]): number | null {
  const xs = items.filter((i) => Number.isFinite(i.value) && i.weight > 0).sort((a, b) => a.value - b.value);
  if (!xs.length) return null;
  const total = xs.reduce((s, i) => s + i.weight, 0);
  const half = total / 2;
  let acc = 0;
  for (let i = 0; i < xs.length; i++) {
    const cur = xs[i]!;
    const next = xs[i + 1];
    acc += cur.weight;
    if (next && Math.abs(acc - half) < total * 1e-12) return (cur.value + next.value) / 2;
    if (acc > half) return cur.value;
  }
  return xs[xs.length - 1]!.value;
}

const sum = (a: number[] | undefined): number | null => (a && a.length ? a.reduce((s, n) => s + n, 0) : null);

/** Typical builder time, review time, rework rounds and cost of finished tasks, recent ones weighing more. Pure. */
export function historyMedians(tasks: FinishedTask[], opts: HistoryOptions = {}): HistoryMedians {
  const now = opts.now ?? Date.now();
  const halfLife = (opts.halfLifeDays ?? 14) * DAY_MS;
  const builder: { value: number; weight: number }[] = [];
  const review: { value: number; weight: number }[] = [];
  const rounds: { value: number; weight: number }[] = [];
  const usd: { value: number; weight: number }[] = [];
  let taskCount = 0;
  let agentTaskCount = 0;
  for (const t of tasks ?? []) {
    const at = typeof t.finishedAt === 'number' ? t.finishedAt : Date.parse(t.finishedAt);
    if (!Number.isFinite(at)) continue;
    taskCount++;
    const weight = Math.pow(0.5, Math.max(0, now - at) / halfLife);
    if (typeof t.usd === 'number') usd.push({ value: t.usd, weight });
    if (t.assignee === 'human') continue;
    agentTaskCount++;
    const b = sum(t.builderRunsMs);
    if (b != null) builder.push({ value: b, weight });
    const r = sum(t.reviewRunsMs);
    if (r != null) review.push({ value: r, weight });
    if (typeof t.rounds === 'number') rounds.push({ value: t.rounds, weight });
  }
  return {
    builderMs: weightedMedian(builder),
    reviewMs: weightedMedian(review),
    rounds: weightedMedian(rounds),
    usd: weightedMedian(usd),
    taskCount,
    agentTaskCount,
  };
}
