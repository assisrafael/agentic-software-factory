// Token and dollar budget of a project: what its agent runs used (events.jsonl) and its limits.
// Kept apart from metrics.ts, whose CLI entry must not end up in every bundle that imports this.

import { WITH_GARDENER, listProjects, taskStore } from './lib.ts';
import type { Task } from './lib.ts';
import { readEventLines } from './prune.ts';

// Tokens an agent run counts against a project's budget: input + output, cache reads and writes excluded.
export const budgetTokens = (u: { in?: number; out?: number } | undefined): number =>
  u ? (u.in || 0) + (u.out || 0) : 0;

interface EventUsage {
  in?: number;
  out?: number;
  cache_read?: number;
  cache_create?: number;
  cost_usd?: number | null;
}
export interface Spend {
  /** Budget tokens: input + output, no cache. */
  tokens: number;
  /** Input including cache reads and writes. */
  tokensIn: number;
  tokensOut: number;
  usd: number;
  runs: number;
}
const empty = (): Spend => ({ tokens: 0, tokensIn: 0, tokensOut: 0, usd: 0, runs: 0 });
const merge = (s: Spend, o: Spend): void => {
  s.tokens += o.tokens;
  s.tokensIn += o.tokensIn;
  s.tokensOut += o.tokensOut;
  s.usd += o.usd;
  s.runs += o.runs;
};

// Spend of every agent run recorded in events.jsonl (`*_finished` events carry `usage`), by event subject:
// builders, reviewers, resolvers and scouts (subject = task name) and planners (subject = project name).
export function spendBySubject(lines: string[] = readEventLines().lines): Map<string, Spend> {
  const by = new Map<string, Spend>();
  for (const l of lines) {
    let e: { task?: string; usage?: EventUsage };
    try {
      e = JSON.parse(l);
    } catch {
      continue;
    }
    const u = e.usage;
    if (!e.task || !u) continue;
    let s = by.get(e.task);
    if (!s) by.set(e.task, (s = empty()));
    merge(s, {
      tokens: budgetTokens(u),
      tokensIn: (u.in || 0) + (u.cache_read || 0) + (u.cache_create || 0),
      tokensOut: u.out || 0,
      usd: typeof u.cost_usd === 'number' ? u.cost_usd : 0,
      runs: 1,
    });
  }
  return by;
}

// Spend per project (by project id): its tasks' runs plus its planner's.
export function projectSpend(lines?: string[], tasks: Task[] = taskStore.list(WITH_GARDENER)): Map<string, Spend> {
  const owner = new Map<string, string>();
  for (const t of tasks) if (t.project) owner.set(t.name, t.project.id);
  for (const p of listProjects()) owner.set(p.name, p.id);
  const used = new Map<string, Spend>();
  for (const [subject, s] of spendBySubject(lines)) {
    const id = owner.get(subject);
    if (!id) continue;
    let t = used.get(id);
    if (!t) used.set(id, (t = empty()));
    merge(t, s);
  }
  return used;
}

// Dollars per project (by project id, '' = ad hoc and unowned subjects) and per UTC day (YYYY-MM-DD), from events.jsonl.
export function spendByDay(
  lines: string[] = readEventLines().lines,
  tasks: Task[] = taskStore.list(WITH_GARDENER),
): Map<string, Map<string, number>> {
  const owner = new Map<string, string>();
  for (const t of tasks) if (t.project) owner.set(t.name, t.project.id);
  for (const p of listProjects()) owner.set(p.name, p.id);
  const out = new Map<string, Map<string, number>>();
  for (const l of lines) {
    let e: { t?: number; task?: string; usage?: EventUsage };
    try {
      e = JSON.parse(l);
    } catch {
      continue;
    }
    const d = e.usage?.cost_usd;
    if (!e.task || typeof d !== 'number' || typeof e.t !== 'number' || !Number.isFinite(e.t)) continue;
    const day = new Date(e.t).toISOString().slice(0, 10);
    const id = owner.get(e.task) ?? '';
    let m = out.get(id);
    if (!m) out.set(id, (m = new Map()));
    m.set(day, (m.get(day) ?? 0) + d);
  }
  return out;
}

// Budget tokens used per project (by project id).
export function projectTokens(): Map<string, number> {
  return new Map([...projectSpend()].map(([id, s]) => [id, s.tokens]));
}

const limitOf = (v: unknown): number | null => {
  const n = Number(v);
  return v != null && v !== '' && Number.isFinite(n) && n > 0 ? n : null;
};

// The token limit of a project: `max_tokens` in its project.md, else the config default; null = unlimited.
export function projectLimit(p: { fm: Record<string, unknown> }, defaultMax: number | null): number | null {
  return limitOf(p.fm.max_tokens ?? defaultMax);
}

// The dollar limit of a project: `max_usd` in its project.md, else `budget.default_max_usd`; null = unlimited.
export function projectUsdLimit(p: { fm: Record<string, unknown> }, defaultMax: number | null): number | null {
  return limitOf(p.fm.max_usd ?? defaultMax);
}

export const usd = (n: number): string => `$${n.toFixed(2)}`;

// Spend of the gardener's runs (`gardener_finished` events), summed: it shows in the accounting even though
// a run belongs to no project until it publishes a task.
export function gardenerSpend(lines: string[] = readEventLines().lines): Spend {
  const total = empty();
  for (const l of lines) {
    let e: { type?: string; task?: string };
    try {
      e = JSON.parse(l);
    } catch {
      continue;
    }
    if (e.type !== 'gardener_finished' || !e.task) continue;
    const s = spendBySubject([l]).get(e.task);
    if (s) merge(total, s);
  }
  return total;
}
