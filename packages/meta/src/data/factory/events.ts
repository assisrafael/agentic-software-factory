// Read-only reader for `.dispatcher/events.jsonl` (one JSON object per line, written by the dispatcher).
import fs from 'node:fs';
import path from 'node:path';

export interface EventUsage {
  in: number;
  cache_read: number;
  cache_create: number;
  out: number;
  turns: number;
  models?: string[];
  /** `total_cost_usd` of the run (FHD-0021); absent or null for runs before cost recording. */
  cost_usd?: number | null;
}

/** One line of events.jsonl (the shape of `FactoryEvent` in `packages/sf/src/metrics.ts`). */
export interface FactoryEvent {
  t: number;
  at: string;
  type: string;
  task: string;
  usage?: EventUsage;
  wall_ms?: number;
  to?: string;
  reason?: string;
  commits?: number;
  files?: number;
  added?: number;
  removed?: number;
  [key: string]: unknown;
}

export interface EventsResult {
  /** Valid events in file order. */
  events: FactoryEvent[];
  /** Lines that were not a JSON object with a numeric `t` and a string `type`. */
  malformed: number;
  /** Why `events` is empty because of the file (missing or unreadable), else null. */
  reason: string | null;
}

export const eventsFile = (factory: string): string => path.join(factory, '.dispatcher', 'events.jsonl');

const isEvent = (v: unknown): v is FactoryEvent => {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const o = v as Record<string, unknown>;
  return typeof o.t === 'number' && Number.isFinite(o.t) && typeof o.type === 'string';
};

/** Parse events.jsonl text: malformed lines are skipped and counted, blank lines ignored. */
export function parseEvents(text: string): Pick<EventsResult, 'events' | 'malformed'> {
  const events: FactoryEvent[] = [];
  let malformed = 0;
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    try {
      const v: unknown = JSON.parse(line);
      if (isEvent(v)) events.push(v);
      else malformed++;
    } catch {
      malformed++;
    }
  }
  return { events, malformed };
}

/** Read the factory's events. A missing or unreadable file gives an empty result with a reason. */
export function readEvents(factory: string): EventsResult {
  const file = eventsFile(factory);
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    const why = code === 'ENOENT' ? 'file not found' : `cannot read: ${(e as Error).message}`;
    return { events: [], malformed: 0, reason: `${file}: ${why}` };
  }
  return { ...parseEvents(text), reason: null };
}

/** Events ordered by time (stable: equal times keep file order). */
export const byTime = (events: FactoryEvent[]): FactoryEvent[] => [...events].sort((a, b) => a.t - b.t);

/** Events per task name, each list ordered by time. Events with no task are left out. */
export function groupByTask(events: FactoryEvent[]): Map<string, FactoryEvent[]> {
  const out = new Map<string, FactoryEvent[]>();
  for (const e of byTime(events)) {
    if (typeof e.task !== 'string' || !e.task) continue;
    const list = out.get(e.task);
    if (list) list.push(e);
    else out.set(e.task, [e]);
  }
  return out;
}

/** Number of events per `type`. */
export function countByType(events: FactoryEvent[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const e of events) out[e.type] = (out[e.type] ?? 0) + 1;
  return out;
}
