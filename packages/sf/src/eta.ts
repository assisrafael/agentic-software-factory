// `dispatch.mjs eta [--project <id>] [--json]`: how long and how much the pending work will take.
// Read-only: it gathers the estimator input and prints the estimate; it writes nothing.

import { estimateEta } from '@software-factory/core';
import type { Estimate, ProjectEstimate, Range, Wait } from '@software-factory/core';
import { listProjects } from './lib.ts';
import { gatherEstimateInput } from './eta-input.ts';
import { usd } from './budget.ts';

const USAGE = 'usage: dispatch.mjs eta [--project <id>] [--json]';

export function formatDuration(ms: number): string {
  const min = Math.round(ms / 60_000);
  if (min < 1) return '<1 min';
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h < 24) return m ? `${h} h ${m} min` : `${h} h`;
  const d = Math.floor(h / 24);
  return h % 24 ? `${d} d ${h % 24} h` : `${d} d`;
}

const timeRange = (r: Range | null): string =>
  r ? `${formatDuration(r.optimistic)} to ${formatDuration(r.pessimistic)}` : 'unknown';
const usdRange = (r: Range | null): string => (r ? `${usd(r.optimistic)} to ${usd(r.pessimistic)}` : 'unknown');

function projectLines(p: ProjectEstimate): string[] {
  const out = [`### ${p.project}`, ''];
  out.push(`- Pending tasks in the range: ${p.tasks}`);
  if (p.timeMs) out.push(`- Time: ${timeRange(p.timeMs)}`);
  if (p.usd) {
    const budget = p.budgetUsd === null ? 'no budget' : `budget ${usd(p.budgetUsd)}`;
    out.push(`- Cost: ${usdRange(p.usd)} (${budget})`);
  }
  if (p.stoppedByBudget)
    out.push(`- **Over budget:** the projected cost would exceed the budget, so the budget would pause ${p.project}.`);
  return out;
}

const waitLine = (w: Wait): string => `- ${w.task ?? w.project ?? w.kind}: waits for ${w.waitsFor}`;

export function formatEta(e: Estimate): string {
  const out: string[] = ['# ETA', ''];
  if (e.status === 'no-data') {
    out.push(`No data yet: ${e.finishedTasks} finished task(s), too few for an estimate.`, '');
  } else {
    out.push(`- Time: ${timeRange(e.timeMs)}`, `- Cost: ${usdRange(e.usd)}`, `- Confidence: ${e.confidence}`, '');
    out.push('## Projects', '');
    for (const p of e.projects) out.push(...projectLines(p), '');
    out.push('## Critical path', '');
    for (const [label, path] of [
      ['Optimistic', e.criticalPath?.optimistic ?? []],
      ['Pessimistic', e.criticalPath?.pessimistic ?? []],
    ] as const)
      out.push(`- ${label}: ${path.length ? path.join(' -> ') : 'none'}`);
    out.push('');
    if (e.unscheduled.length) out.push('## Never scheduled', '', ...e.unscheduled.map((t) => `- ${t}`), '');
  }
  out.push('## Waits on people', '');
  out.push(...(e.waits.length ? e.waits.map(waitLine) : ['- none']), '');
  out.push('## Assumptions', '', ...e.assumptions.map((a) => `- ${a}`));
  return out.join('\n');
}

export function etaReport(args: string[]): string {
  const json = args.includes('--json');
  const rest = args.filter((a) => a !== '--json');
  let project: string | undefined;
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === '--project' && rest[i + 1] !== undefined && project === undefined) project = rest[++i];
    else throw new Error(USAGE);
  }
  if (rest.includes('--project') && project === undefined) throw new Error(USAGE);
  let id: string | undefined;
  if (project !== undefined) {
    const p = listProjects().find((x) => x.id === project || x.name === project);
    if (!p) throw new Error(`${USAGE} (no project ${project})`);
    id = p.id;
  }
  const input = gatherEstimateInput();
  if (id !== undefined) {
    input.tasks = input.tasks.filter((t) => t.project === id);
    input.projects = input.projects.filter((p) => p.id === id);
    input.usageLimitWaits = (input.usageLimitWaits ?? []).filter((u) => !u.project || u.project === id);
  }
  const est = estimateEta(input);
  return json ? JSON.stringify(est, null, 2) : formatEta(est);
}
