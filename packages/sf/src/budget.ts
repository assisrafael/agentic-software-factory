// Token budget of a project: what its agent runs used (events.jsonl) and its limit.
// Kept apart from metrics.ts, whose CLI entry must not end up in every bundle that imports this.

import fs from 'node:fs';
import { EVENTS, listProjects, listTasks } from './lib.ts';

// Tokens an agent run counts against a project's budget: input + output, cache reads and writes excluded.
export const budgetTokens = (u: { in?: number; out?: number } | undefined): number =>
  u ? (u.in || 0) + (u.out || 0) : 0;

// Budget tokens used per project (by project id), from every agent run recorded in events.jsonl:
// builders, reviewers, resolvers and scouts (subject = task name) and planners (subject = project name).
export function projectTokens(): Map<string, number> {
  const owner = new Map<string, string>();
  for (const t of listTasks()) if (t.project) owner.set(t.name, t.project.id);
  for (const p of listProjects()) owner.set(p.name, p.id);
  const used = new Map<string, number>();
  let lines: string[] = [];
  try {
    lines = fs.readFileSync(EVENTS, 'utf8').split('\n').filter(Boolean);
  } catch {
    return used;
  }
  for (const l of lines) {
    let e: { task?: string; usage?: { in?: number; out?: number } };
    try {
      e = JSON.parse(l);
    } catch {
      continue;
    }
    const id = e.task ? owner.get(e.task) : undefined;
    if (id && e.usage) used.set(id, (used.get(id) ?? 0) + budgetTokens(e.usage));
  }
  return used;
}

// The token limit of a project: `max_tokens` in its project.md, else the config default; null = unlimited.
export function projectLimit(p: { fm: Record<string, unknown> }, defaultMax: number | null): number | null {
  const v = p.fm.max_tokens ?? defaultMax;
  const n = Number(v);
  return v != null && v !== '' && Number.isFinite(n) && n > 0 ? n : null;
}
