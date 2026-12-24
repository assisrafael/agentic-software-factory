// Optional weekly usage guard (`budget.weekly_usage_guard_pct`): while the weekly plan usage is at or above the
// percentage, no new agent starts for tasks below high priority. Running agents are never touched.
import { PRIORITIES } from '@software-factory/core';
import type { Config } from '@software-factory/core';
import type { UsageLimit } from './view-format.ts';

const HIGH = (PRIORITIES as readonly string[]).indexOf('high');

/** The weekly usage percentage when the guard is on and usage is at or above it, else null (off, no reading, below). */
export function weeklyGuardUsage(cfg: Config, limits: UsageLimit[]): number | null {
  const pct = cfg.budget.weekly_usage_guard_pct;
  if (pct == null) return null;
  const week = limits.find((l) => l.kind === 'seven_day');
  if (!week || !Number.isFinite(week.percentUsed)) return null;
  return week.percentUsed >= pct ? week.percentUsed : null;
}

/** True when a task of this priority index (see `priorityOf`) is held by the guard. */
export const heldByGuard = (priority: number): boolean => priority < HIGH;

let lastState: string | null = null;
/**
 * The log line for the guard's state, only when it changed since the last call (a state is "on" or "off", with the
 * threshold); null when nothing changed. Starts as off, so a guard that never trips says nothing.
 */
export function guardChange(cfg: Config, usage: number | null): string | null {
  const pct = cfg.budget.weekly_usage_guard_pct;
  const state = usage == null ? 'off' : `on@${pct}`;
  const prev = lastState ?? 'off';
  lastState = state;
  if (state === prev) return null;
  return usage == null
    ? 'weekly usage guard: usage is below the limit again, held tasks start'
    : `weekly usage guard: weekly usage ${Math.round(usage)}% is at or above ${pct}%, no new agents for tasks below high priority`;
}

/** Test hook: forget the last reported state. */
export const resetGuardState = (): void => {
  lastState = null;
};
