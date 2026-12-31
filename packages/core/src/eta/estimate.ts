import { historyMedians } from './history.ts';
import { simulate, timingSpread, weightedQuantile } from './simulate.ts';
import type { SimLimits, SimTask } from './simulate.ts';
import type { FinishedTask } from './types.ts';

/** Below this many finished tasks the estimate says "no data yet" and gives no numbers. */
export const MIN_FINISHED = 3;
/** From this many finished tasks on the range is no longer marked low confidence. */
export const MEDIUM_FINISHED = 10;

/** A pending task, as plain data: a simulation task plus what keeps it out of the range. */
export interface EstimateTask extends SimTask {
  /** A human task: a person does it, so it is a wait and never part of the range. */
  human?: boolean;
  /** The PR needs a person to merge it: listed as a wait; the build and review stay in the range. */
  manualMerge?: boolean;
  /** Why the task is held (scheduler hold, overlap with something outside the set, ...): a wait, left out of the range. */
  hold?: string;
}

export interface EstimateProject {
  id: string;
  /** A paused project does not run: all its tasks are one wait. */
  paused?: boolean;
  /** The project's `max_usd`; null/undefined falls back to `defaultMaxUsd`. */
  maxUsd?: number | null;
  /** Dollars already spent by the project's agent runs. */
  spentUsd?: number;
}

export interface UsageLimitWait {
  reason: string;
  /** When the limit lifts (epoch ms or ISO date), if known. */
  until?: number | string;
  project?: string;
}

export interface EstimateInput {
  /** The pending tasks of every project. */
  tasks: EstimateTask[];
  projects: EstimateProject[];
  finished: FinishedTask[];
  limits: SimLimits;
  /** `budget.default_max_usd`. */
  defaultMaxUsd?: number | null;
  usageLimitWaits?: UsageLimitWait[];
  now?: number;
  halfLifeDays?: number;
}

export type WaitKind = 'human-task' | 'paused-project' | 'manual-merge' | 'hold' | 'usage-limit';

export interface Wait {
  kind: WaitKind;
  project?: string;
  task?: string;
  /** What it waits for. */
  waitsFor: string;
}

export interface Range {
  optimistic: number;
  pessimistic: number;
}

export type Confidence = 'none' | 'low' | 'medium';

export interface ProjectEstimate {
  project: string;
  /** Time (ms) and cost (USD) to finish the project's simulated tasks; null while there is no data. */
  timeMs: Range | null;
  usd: Range | null;
  /** The projected cost (spent so far plus the cost to finish) would exceed the budget, so the budget would pause the project. */
  stoppedByBudget: boolean;
  budgetUsd: number | null;
  /** Pending tasks that are in the range. */
  tasks: number;
  waits: Wait[];
}

export interface Estimate {
  /** 'no-data' below 3 finished tasks (no numbers); else 'estimate'. */
  status: 'no-data' | 'estimate';
  confidence: Confidence;
  finishedTasks: number;
  timeMs: Range | null;
  usd: Range | null;
  criticalPath: { optimistic: string[]; pessimistic: string[] } | null;
  projects: ProjectEstimate[];
  /** Everything that waits on people or limits, listed apart from the range. */
  waits: Wait[];
  /** Simulated tasks that could never start (a cycle, or a dependency that never finishes). */
  unscheduled: string[];
  assumptions: string[];
}

const ms = (v: number | string | undefined): number | null => {
  if (v === undefined) return null;
  const n = typeof v === 'number' ? v : Date.parse(v);
  return Number.isFinite(n) ? n : null;
};

/** The full estimate from what is handed in: time and cost ranges, waits, budget stops, confidence and assumptions. Pure. */
export function estimateEta(input: EstimateInput): Estimate {
  const now = input.now ?? Date.now();
  const medians = historyMedians(input.finished, { now, halfLifeDays: input.halfLifeDays });
  const paused = new Set(input.projects.filter((p) => p.paused).map((p) => p.id));

  // Waits are listed apart and never enter the simulation.
  const waits: Wait[] = [];
  const sim: EstimateTask[] = [];
  for (const id of paused) waits.push({ kind: 'paused-project', project: id, waitsFor: `project ${id} to be resumed` });
  for (const t of input.tasks) {
    if (t.project && paused.has(t.project)) continue;
    if (t.human) {
      waits.push({ kind: 'human-task', project: t.project, task: t.name, waitsFor: 'a person to do the task' });
    } else if (t.hold) {
      waits.push({ kind: 'hold', project: t.project, task: t.name, waitsFor: t.hold });
    } else {
      sim.push(t);
      if (t.manualMerge)
        waits.push({ kind: 'manual-merge', project: t.project, task: t.name, waitsFor: 'a person to merge the PR' });
    }
  }
  for (const u of input.usageLimitWaits ?? []) {
    const until = ms(u.until);
    waits.push({
      kind: 'usage-limit',
      project: u.project,
      waitsFor: until === null ? u.reason : `${u.reason} (until ${new Date(until).toISOString()})`,
    });
  }

  const spread =
    medians.taskCount >= MIN_FINISHED ? timingSpread(input.finished, { now, halfLifeDays: input.halfLifeDays }) : null;
  const known = new Set(input.tasks.map((t) => t.project ?? ''));
  const projectIds = [...new Set([...input.projects.map((p) => p.id), ...known])].filter((id) => id !== '');
  const assumptions: string[] = [];

  const base = (project: string, tasks: number): ProjectEstimate => ({
    project,
    timeMs: null,
    usd: null,
    stoppedByBudget: false,
    budgetUsd: null,
    tasks,
    waits: waits.filter((w) => w.project === project),
  });

  if (!spread) {
    assumptions.push(
      medians.taskCount < MIN_FINISHED
        ? `Only ${medians.taskCount} finished task(s): at least ${MIN_FINISHED} are needed before the estimate gives numbers.`
        : 'No finished agent task has builder and review durations to learn from.',
    );
    return {
      status: 'no-data',
      confidence: 'none',
      finishedTasks: medians.taskCount,
      timeMs: null,
      usd: null,
      criticalPath: null,
      projects: projectIds.map((id) => base(id, sim.filter((t) => t.project === id).length)),
      waits,
      unscheduled: [],
      assumptions,
    };
  }

  const result = simulate(sim, spread, input.limits);
  const usdItems = input.finished
    .filter((t) => typeof t.usd === 'number')
    .map((t) => {
      const at = typeof t.finishedAt === 'number' ? t.finishedAt : Date.parse(t.finishedAt);
      return {
        value: t.usd!,
        weight: Math.pow(0.5, Math.max(0, now - at) / ((input.halfLifeDays ?? 14) * 86_400_000)),
      };
    })
    .filter((i) => Number.isFinite(i.weight));
  const perTask = { optimistic: weightedQuantile(usdItems, 0.25), pessimistic: weightedQuantile(usdItems, 0.75) };
  const haveUsd = perTask.optimistic !== null && perTask.pessimistic !== null;
  const share = (t: EstimateTask): number => (t.inProgress ? Math.min(1, Math.max(0, t.inProgress.remaining)) : 1);
  const cost = (tasks: EstimateTask[]): Range | null =>
    haveUsd
      ? {
          optimistic: tasks.reduce((s, t) => s + share(t) * perTask.optimistic!, 0),
          pessimistic: tasks.reduce((s, t) => s + share(t) * perTask.pessimistic!, 0),
        }
      : null;

  const projects: ProjectEstimate[] = projectIds.map((id) => {
    const mine = sim.filter((t) => t.project === id);
    const meta = input.projects.find((p) => p.id === id);
    const usd = cost(mine);
    const budgetUsd = meta?.maxUsd ?? input.defaultMaxUsd ?? null;
    const spent = meta?.spentUsd ?? 0;
    return {
      ...base(id, mine.length),
      timeMs: { optimistic: result.optimistic.byProject[id] ?? 0, pessimistic: result.pessimistic.byProject[id] ?? 0 },
      usd,
      budgetUsd,
      stoppedByBudget: usd !== null && budgetUsd !== null && spent + usd.pessimistic > budgetUsd,
    };
  });

  const total = cost(sim);
  const confidence: Confidence = medians.taskCount >= MEDIUM_FINISHED ? 'medium' : 'low';
  assumptions.push(
    `Based on ${medians.taskCount} finished task(s), recent ones weighing more; the range runs from the lower to the upper quartile of builder time, review time, rework rounds and cost per task.`,
    `Confidence is low below ${MEDIUM_FINISHED} finished tasks.`,
    `Up to ${input.limits.maxWorkers} agents and ${input.limits.maxReviewers} reviewers run at once; overlapping task footprints run one after another unless the scheduler allows overlap.`,
    'Waits on people (human tasks, paused projects, manual merges, holds, usage limits) are listed apart and add no time to the range.',
    'Human tasks, paused projects and held tasks are left out of the simulation; a dependency on one of them counts as met.',
    haveUsd
      ? 'Cost is the per-task cost of finished tasks times the pending tasks; a project is flagged when its spend so far plus the upper cost would exceed its budget.'
      : 'No finished task has a cost, so no cost range is given.',
  );

  return {
    status: 'estimate',
    confidence,
    finishedTasks: medians.taskCount,
    timeMs: { optimistic: result.optimistic.finishMs, pessimistic: result.pessimistic.finishMs },
    usd: total,
    criticalPath: { optimistic: result.optimistic.criticalPath, pessimistic: result.pessimistic.criticalPath },
    projects,
    waits,
    unscheduled: result.pessimistic.unscheduled,
    assumptions,
  };
}
