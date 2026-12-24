// Gathers the estimator's input (`EstimateInput` of @software-factory/core) from the factory folder: task and project
// files, the dependency graph, the configuration limits and the event history (archives first, then events.jsonl).
// Read-only: it writes nothing and changes no scheduling. Printing and the sidebar are separate.

import { depRefs, listProjects, mergeModeOf, resolveDep, loadConfig, taskStore } from './lib.ts';
import type { Task } from './lib.ts';
import { readEventLines } from './prune.ts';
import { isHuman } from './human.ts';
import { activeHold } from './agents/run.ts';
import type { Config, EstimateInput, EstimateProject, EstimateTask, FinishedTask } from '@software-factory/core';

interface Ev {
  t?: number;
  type?: string;
  task?: string;
  wall_ms?: number;
  reason?: string;
  usage?: { cost_usd?: number | null };
}

/** Share of a task's work still left, by status: a running builder is about half done, a task in review mostly. */
const REMAINING: Record<string, number> = { doing: 0.5, review: 0.2 };
const PENDING = new Set(['todo', 'doing', 'review', 'blocked']);

const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : v ? [String(v)] : []);

/** Finished tasks from the event history: a task with a `done` event, with its run times, rework rounds and cost. */
export function finishedFromEvents(lines: string[], tasks: Task[]): FinishedTask[] {
  const byTask = new Map<string, Ev[]>();
  for (const l of lines) {
    let e: Ev;
    try {
      e = JSON.parse(l);
    } catch {
      continue;
    }
    if (!e || typeof e !== 'object' || !e.task || typeof e.type !== 'string') continue;
    let a = byTask.get(e.task);
    if (!a) byTask.set(e.task, (a = []));
    a.push(e);
  }
  const file = new Map(tasks.map((t) => [t.name, t]));
  const ms = (e: Ev): number[] => (typeof e.wall_ms === 'number' && e.wall_ms >= 0 ? [e.wall_ms] : []);
  const out: FinishedTask[] = [];
  for (const [name, ev] of byTask) {
    const done = ev.filter((e) => e.type === 'done').at(-1);
    if (!done || typeof done.t !== 'number') continue;
    const t = file.get(name);
    out.push({
      name,
      assignee: t && isHuman(t) ? 'human' : undefined,
      project: t?.project?.id,
      builderRunsMs: ev.filter((e) => e.type === 'worker_finished' || e.type === 'builder_finished').flatMap(ms),
      reviewRunsMs: ev.filter((e) => e.type === 'reviewer_finished').flatMap(ms),
      rounds: ev.filter((e) => e.type === 'sent_back' && e.reason !== 'conflict').length,
      usd: ev.reduce((s, e) => s + (typeof e.usage?.cost_usd === 'number' ? e.usage.cost_usd : 0), 0),
      finishedAt: done.t,
    });
  }
  return out;
}

/** Everything the estimator needs, read from the factory folder. A missing or empty event history gives no finished tasks. */
export function gatherEstimateInput(
  cfg: Config = loadConfig(),
  now: number = Date.now(),
  lines: string[] = readEventLines().lines,
  all: Task[] = taskStore.list(),
): EstimateInput {
  const projects = listProjects();

  const spent = new Map<string, number>();
  const finished = finishedFromEvents(lines, all);
  for (const f of finished) if (f.project) spent.set(f.project, (spent.get(f.project) ?? 0) + (f.usd ?? 0));

  const pending = all.filter((t) => PENDING.has(String(t.fm.status)));
  const tasks: EstimateTask[] = pending.map((t) => {
    const status = String(t.fm.status);
    const dependsOn = depRefs(t).map((r) => resolveDep(all, r)?.name ?? r);
    const et: EstimateTask = {
      name: t.name,
      project: t.project?.id,
      dependsOn,
      touches: list(t.fm.touches),
      repo: t.fm.repo ? String(t.fm.repo) : undefined,
    };
    if (status in REMAINING) et.inProgress = { remaining: REMAINING[status] as number };
    if (isHuman(t)) et.human = true;
    else if (status === 'blocked') et.hold = `blocked: ${String(t.fm.blocked_reason ?? 'needs a person')}`;
    else if (mergeModeOf(t, cfg) === 'manual') et.manualMerge = true;
    return et;
  });

  const estProjects: EstimateProject[] = projects.map((p) => ({
    id: p.id,
    paused: p.fm.status === 'paused',
    maxUsd: typeof p.fm.max_usd === 'number' ? p.fm.max_usd : null,
    spentUsd: spent.get(p.id) ?? 0,
  }));

  const hold = activeHold(cfg);
  return {
    tasks,
    projects: estProjects,
    finished,
    limits: {
      maxWorkers: Math.min(cfg.dispatcher.max_parallel_workers, cfg.workers.max_parallel_builders ?? Infinity),
      maxReviewers: cfg.reviewer.max_parallel_reviewers,
      overlap: cfg.scheduler.overlap,
    },
    defaultMaxUsd: cfg.budget.default_max_usd ?? null,
    usageLimitWaits: hold ? [{ reason: hold.why, until: hold.until as number }] : [],
    now,
  };
}
