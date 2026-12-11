// The estimate as the view carries it: one short summary per project and one for the whole factory.
// Numbers stay raw (seconds, usd) so the sidebar only formats. A failure leaves the estimate out, never the view.

import { estimateEta } from '@software-factory/core';
import type { Estimate, Range } from '@software-factory/core';
import type { Task, Project, Config } from '@software-factory/core';
import { gatherEstimateInput } from './eta-input.ts';
import type { EstimateSummary, ViewEstimate } from './view-types.ts';

const secs = (r: Range | null): { optimistic: number; pessimistic: number } | null =>
  r
    ? {
        optimistic: Math.round(r.optimistic / 1000),
        pessimistic: Math.round(r.pessimistic / 1000),
      }
    : null;

/** Summarize a computed estimate. `statuses` maps project id to its status: paused, done or cancelled ones get no time or cost. */
export function summarizeEstimate(e: Estimate, statuses: Map<string, string>): ViewEstimate {
  const noData = e.status === 'no-data';
  const projects: Record<string, EstimateSummary> = {};
  for (const p of e.projects) {
    const st = statuses.get(p.project) ?? 'active';
    const idle = st !== 'active';
    const cut = noData || idle;
    projects[p.project] = {
      noData,
      timeSeconds: cut ? null : secs(p.timeMs),
      usd: cut ? null : p.usd,
      stoppedByBudget: !cut && p.stoppedByBudget,
      needsPeople: p.waits.length > 0,
      waits: p.waits.length,
    };
  }
  return {
    all: {
      noData,
      timeSeconds: secs(e.timeMs),
      usd: noData ? null : e.usd,
      stoppedByBudget:
        !noData && e.projects.some((p) => p.stoppedByBudget && (statuses.get(p.project) ?? 'active') === 'active'),
      needsPeople: e.waits.length > 0,
      waits: e.waits.length,
    },
    projects,
  };
}

/** The view's estimate, or null when it cannot be computed. `compute` is injectable for tests. */
export function viewEstimate(
  statuses: Map<string, string>,
  now: number,
  compute: () => Estimate = () => estimateEta(gatherEstimateInput(cfg, now, lines, tasks, projects)),
  lines?: string[],
  tasks?: Task[],
  projects?: Project[],
  cfg?: Config,
): ViewEstimate | null {
  try {
    return summarizeEstimate(compute(), statuses);
  } catch {
    return null;
  }
}
