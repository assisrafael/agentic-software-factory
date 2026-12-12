// Cost and efficiency figures from the factory's events: pure functions, no I/O.
// Dollars come from `usage.cost_usd` of the `*_finished` events; a run without one is unavailable, never $0.
import { unavailable } from '../report/types.ts';
import type { Metric, Report, Table } from '../report/types.ts';
import type { FactoryEvent } from '../data/factory/events.ts';

export interface TaskRef {
  name: string;
  status: string;
  /** Project folder name, null for an ad hoc task; absent when unknown. */
  project?: string | null;
}

export type Category = 'failed' | 'conflict' | 'rework' | 'first pass';

export interface Run {
  task: string;
  kind: string;
  /** Input tokens including cache reads and writes; null when the run recorded no usage. */
  tokensIn: number | null;
  tokensOut: number | null;
  /** `total_cost_usd` of the run; null when it was not recorded. */
  costUsd: number | null;
  wallMs: number;
  model: string;
  category: Category;
}

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);
const round2 = (n: number): number => Math.round(n * 100) / 100;
const round1 = (n: number): number => Math.round(n * 10) / 10;

/** `builder_finished` -> `builder`; `worker_finished` is the old name of the builder's event. */
function runKind(type: string): string | null {
  const m = /^(.+)_finished$/.exec(type);
  if (!m) return null;
  return m[1] === 'worker' ? 'builder' : m[1]!;
}

function isFailed(kind: string, e: FactoryEvent): boolean {
  if (e.timed_out === true || e.limit === true) return true;
  if (kind === 'builder') return typeof e.outcome === 'string' && e.outcome !== 'review' && e.outcome !== 'done';
  if (kind === 'resolver') return e.resolved === false;
  return false;
}

/** Every finished agent run, classified. Events must be ordered by time. */
export function extractRuns(events: FactoryEvent[]): Run[] {
  const sentBack = new Map<string, { rework: number[]; conflict: number[] }>();
  for (const e of events) {
    if (e.type !== 'sent_back' || !e.task) continue;
    const l = sentBack.get(e.task) ?? { rework: [], conflict: [] };
    (e.reason === 'conflict' ? l.conflict : l.rework).push(e.t);
    sentBack.set(e.task, l);
  }
  const runs: Run[] = [];
  for (const e of events) {
    const kind = runKind(e.type);
    if (!kind || !e.task) continue;
    const u = e.usage;
    const back = sentBack.get(e.task);
    let category: Category = 'first pass';
    if (isFailed(kind, e)) category = 'failed';
    else if (kind === 'resolver' || back?.conflict.some((t) => t < e.t)) category = 'conflict';
    else if (back?.rework.some((t) => t < e.t)) category = 'rework';
    // A reviewer run after a send-back is part of that round-trip, like the builder's.
    runs.push({
      task: e.task,
      kind,
      tokensIn: u ? num(u.in) + num(u.cache_read) + num(u.cache_create) : null,
      tokensOut: u ? num(u.out) : null,
      costUsd: typeof u?.cost_usd === 'number' && Number.isFinite(u.cost_usd) ? u.cost_usd : null,
      wallMs: num(e.wall_ms),
      model: u?.models?.length ? [...u.models].sort().join(' + ') : 'unknown',
      category,
    });
  }
  return runs;
}

const tokens = (rs: Run[]): number => sum(rs.map((r) => (r.tokensIn ?? 0) + (r.tokensOut ?? 0)));
const wall = (rs: Run[]): number => sum(rs.map((r) => r.wallMs));
/** Dollars of the runs that recorded a cost (null when none did) and how many runs did not. */
function costOf(rs: Run[]): { usd: number | null; missing: number } {
  const known = rs.filter((r) => r.costUsd !== null);
  return {
    usd: known.length ? Math.round(sum(known.map((r) => r.costUsd!)) * 1e6) / 1e6 : null,
    missing: rs.length - known.length,
  };
}
const usdCell = (usd: number | null): string => (usd === null ? 'unavailable' : usd.toFixed(2));
const secs = (ms: number): number => round1(ms / 1000);

function groupBy<T>(xs: T[], key: (x: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const x of xs) {
    const k = key(x);
    const l = out.get(k);
    if (l) l.push(x);
    else out.set(k, [x]);
  }
  return out;
}

const NO_EVENTS = (reason: string | null): string => reason ?? 'events.jsonl has no agent runs';

export function buildCostReport(input: {
  events: FactoryEvent[];
  tasks: TaskRef[];
  /** Why the events file could not be read, when it could not. */
  eventsReason?: string | null;
}): Report {
  const events = [...input.events].sort((a, b) => a.t - b.t);
  const allRuns = extractRuns(events);
  const planning = allRuns.filter((r) => r.kind === 'planner' || r.kind === 'scout');
  const runs = allRuns.filter((r) => r.kind !== 'planner' && r.kind !== 'scout');
  const title = 'Cost and efficiency report';
  const notes: string[] = [];

  if (!allRuns.length) {
    const why = NO_EVENTS(input.eventsReason ?? null);
    const u = (name: string, unit?: string): Metric => unavailable(name, why, unit);
    return {
      title,
      notes,
      sections: [
        {
          title: 'Totals',
          metrics: [
            u('Input tokens (incl. cache)', 'tokens'),
            u('Output tokens', 'tokens'),
            u('Wall time', 's'),
            u('Cost', 'USD'),
          ],
        },
        { title: 'Per merged line and PR', metrics: [u('Tokens per merged line'), u('Tokens per merged PR')] },
        { title: 'Cost', metrics: [u('Total cost', 'USD'), u('Cost share of rework, conflicts and failed runs', '%')] },
        { title: 'Rework, conflicts and failed runs', metrics: [u('Share of tokens'), u('Share of wall time')] },
      ],
    };
  }

  // Per task (planner and scout runs belong to no task).
  const byTask = groupBy(runs, (r) => r.task);
  const taskNames = [
    ...new Set([...byTask.keys(), ...input.tasks.filter((t) => t.status !== 'todo').map((t) => t.name)]),
  ].sort();
  const status = new Map(input.tasks.map((t) => [t.name, t.status]));
  const noUsage = taskNames.filter((n) => !(byTask.get(n) ?? []).some((r) => r.tokensIn !== null));
  const withUsage = taskNames.filter((n) => !noUsage.includes(n));
  const taskRows = withUsage.map((n) => {
    const rs = byTask.get(n)!;
    return [
      n,
      status.get(n) ?? 'removed',
      rs.length,
      sum(rs.map((r) => r.tokensIn ?? 0)),
      sum(rs.map((r) => r.tokensOut ?? 0)),
      secs(wall(rs)),
      rs.filter((r) => r.category !== 'first pass').length,
    ];
  });
  const taskTable: Table = {
    columns: [
      'Task',
      'Status',
      'Runs',
      'Input tokens',
      'Output tokens',
      'Wall time (s)',
      'Runs spent on rework, conflicts or failures',
    ],
    rows: taskRows,
  };

  // Merged work: the last `done` event of each task with usage.
  const doneBy = new Map<string, FactoryEvent>();
  for (const e of events) if (e.type === 'done' && e.task) doneBy.set(e.task, e);
  const merged = withUsage.filter((n) => doneBy.has(n));
  const mergedNoUsage = [...doneBy.keys()].filter((n) => !withUsage.includes(n)).sort();
  const mergedRuns = merged.flatMap((n) => byTask.get(n)!);
  const lines = sum(merged.map((n) => num(doneBy.get(n)!.added) + num(doneBy.get(n)!.removed)));
  const hasLines = merged.some((n) => doneBy.get(n)!.added !== undefined || doneBy.get(n)!.removed !== undefined);
  const noMerged = 'no merged task has recorded usage';
  const eff: Metric[] = [
    merged.length ? { name: 'Merged PRs', value: merged.length } : unavailable('Merged PRs', noMerged),
    hasLines && lines > 0
      ? { name: 'Merged lines (added + removed)', value: lines }
      : unavailable(
          'Merged lines (added + removed)',
          hasLines ? 'merged tasks changed no lines' : 'no `done` event recorded lines',
        ),
  ];
  const ratio = (name: string, total: number, n: number, unit: string, ok: boolean, why: string): Metric => {
    const v = ok && n > 0 ? round1(total / n) : null;
    return v === null ? unavailable(name, ok ? noMerged : why, unit) : { name, value: v, unit };
  };
  const lineOk = hasLines && lines > 0 && merged.length > 0;
  const lineWhy = merged.length ? 'no merged lines recorded' : noMerged;
  eff.push(
    ratio('Tokens per merged line', tokens(mergedRuns), lines, 'tokens', lineOk, lineWhy),
    ratio('Wall time per merged line', secs(wall(mergedRuns)), lines, 's', lineOk, lineWhy),
    ratio('Tokens per merged PR', tokens(mergedRuns), merged.length, 'tokens', merged.length > 0, noMerged),
    ratio('Wall time per merged PR', secs(wall(mergedRuns)), merged.length, 's', merged.length > 0, noMerged),
  );

  // By model.
  const modelRows = [...groupBy(allRuns, (r) => r.model)]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([m, rs]) => [
      m,
      rs.length,
      sum(rs.map((r) => r.tokensIn ?? 0)),
      sum(rs.map((r) => r.tokensOut ?? 0)),
      secs(wall(rs)),
    ]);

  // Shares by category (planner and scout runs are not rework).
  const totalTokens = tokens(allRuns);
  const totalWall = wall(allRuns);
  const share = (rs: Run[], f: (rs: Run[]) => number, total: number): number | null =>
    total > 0 ? round1((100 * f(rs)) / total) : null;
  const cats: Category[] = ['rework', 'conflict', 'failed'];
  const catRuns = (c: Category) => allRuns.filter((r) => r.category === c);
  const shareMetrics: Metric[] = [];
  for (const c of cats) {
    const label =
      c === 'rework' ? 'Rework' : c === 'conflict' ? 'Merge conflicts (resolvers)' : 'Failed or retried runs';
    const t = share(catRuns(c), tokens, totalTokens);
    const w = share(catRuns(c), wall, totalWall);
    shareMetrics.push(
      t === null
        ? unavailable(`${label}: share of tokens`, 'no tokens recorded', '%')
        : { name: `${label}: share of tokens`, value: t, unit: '%' },
      w === null
        ? unavailable(`${label}: share of wall time`, 'no wall time recorded', '%')
        : { name: `${label}: share of wall time`, value: w, unit: '%' },
    );
  }

  const rowsByCat = (['first pass', ...cats] as Category[]).map((c) => {
    const rs = catRuns(c);
    return [c, rs.length, tokens(rs), secs(wall(rs))];
  });

  // Cost in dollars: per task, project and model, and the share of waste. Runs without a recorded cost are never $0.
  const total = costOf(allRuns);
  const projectOf = (n: string): string => {
    const t = input.tasks.find((x) => x.name === n);
    return t?.project === undefined ? '(unknown project)' : (t.project ?? '(ad hoc)');
  };
  const costRows = (groups: Map<string, Run[]>): (string | number)[][] =>
    [...groups]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, rs]) => {
        const c = costOf(rs);
        return [k, rs.length, c.missing, usdCell(c.usd)];
      });
  const costCols = (first: string): string[] => [first, 'Runs', 'Runs without recorded cost', 'Cost (USD)'];
  const costShare = (c: Category): Metric => {
    const label =
      c === 'rework' ? 'Rework' : c === 'conflict' ? 'Merge conflicts (resolvers)' : 'Failed or retried runs';
    const name = `${label}: share of cost`;
    const rs = catRuns(c);
    if (total.usd === null || total.usd <= 0) return unavailable(name, 'no run recorded a cost', '%');
    if (!rs.length) return { name, value: 0, unit: '%' };
    const k = costOf(rs);
    if (k.usd === null) return unavailable(name, `none of the ${rs.length} run(s) recorded a cost`, '%');
    return { name, value: round1((100 * k.usd) / total.usd), unit: '%' };
  };
  const costSection: Report['sections'][number] = {
    title: 'Cost',
    metrics:
      total.usd === null
        ? [unavailable('Total cost', 'no run recorded a cost (all ran before cost recording)', 'USD')]
        : [{ name: 'Total cost', value: round2(total.usd), unit: 'USD' }],
    tables: [
      { title: 'Cost per task', columns: costCols('Task'), rows: costRows(groupBy(runs, (r) => r.task)) },
      {
        title: 'Cost per project',
        columns: costCols('Project'),
        rows: costRows(groupBy(runs, (r) => projectOf(r.task))),
      },
      { title: 'Cost per model', columns: costCols('Model'), rows: costRows(groupBy(allRuns, (r) => r.model)) },
      // Auditor runs are listed as their own role; factories without audits get no extra table.
      ...(allRuns.some((r) => r.kind === 'auditor')
        ? [{ title: 'Cost per role', columns: costCols('Role'), rows: costRows(groupBy(allRuns, (r) => r.kind)) }]
        : []),
    ],
    notes: [
      total.missing
        ? `${total.missing} of ${allRuns.length} run(s) have no recorded cost (runs before cost recording, or a failed run): they are shown as unavailable and left out of every sum, so a total can be lower than the real spend.`
        : 'Every run recorded its cost.',
      ...(planning.length
        ? ['Planner and scout runs count in the total and per model but belong to no task or project.']
        : []),
    ],
  };
  const costShares = (cats as Category[]).map(costShare);

  const sections: Report['sections'] = [
    {
      title: 'Totals',
      metrics: [
        { name: 'Agent runs', value: allRuns.length },
        { name: 'Input tokens (incl. cache)', value: sum(allRuns.map((r) => r.tokensIn ?? 0)), unit: 'tokens' },
        { name: 'Output tokens', value: sum(allRuns.map((r) => r.tokensOut ?? 0)), unit: 'tokens' },
        { name: 'Wall time', value: secs(totalWall), unit: 's' },
        total.usd === null
          ? unavailable('Cost', 'no run recorded a cost', 'USD')
          : { name: 'Cost', value: round2(total.usd), unit: 'USD' },
      ],
      notes: planning.length
        ? [`${planning.length} planner or scout run(s) count in the totals and by model but belong to no task.`]
        : [],
    },
    { title: 'Per task', tables: [taskTable] },
    costSection,
    {
      title: 'Per merged line and PR',
      metrics: eff,
      notes: mergedNoUsage.length ? [`Merged tasks without usage are left out here: ${mergedNoUsage.join(', ')}.`] : [],
    },
    {
      title: 'By model',
      tables: [{ columns: ['Model', 'Runs', 'Input tokens', 'Output tokens', 'Wall time (s)'], rows: modelRows }],
    },
    {
      title: 'By effort',
      metrics: [
        unavailable(
          'Tokens by effort',
          'the effort of a run is not recorded on events (only the configured effort, which can change between runs)',
        ),
      ],
    },
    {
      title: 'Rework, conflicts and failed runs',
      metrics: [...shareMetrics, ...costShares],
      tables: [
        { title: 'Runs by category', columns: ['Category', 'Runs', 'Tokens', 'Wall time (s)'], rows: rowsByCat },
      ],
      notes: [
        'Each run is counted once: failed (timeout, usage limit, error, unresolved conflict) before conflict (resolvers and builder or reviewer runs after a conflict send-back) before rework (runs after a review send-back).',
      ],
    },
  ];
  if (noUsage.length)
    notes.push(
      `${noUsage.length} task(s) have no recorded usage (they ran before metrics existed) and are not counted as zero cost: ${noUsage.join(', ')}.`,
    );
  return { title, notes, sections };
}
