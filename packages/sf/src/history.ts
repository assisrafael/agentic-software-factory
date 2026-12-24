// `dispatch history <task>`: one timeline of a task, from .dispatcher/events.jsonl (status changes, agent runs with
// models and tokens, conflicts, CI rounds, sent-back reasons) merged with the lines of the task's `## Log`, oldest first.

import fs from 'node:fs';
import { WITH_GARDENER, EVENTS, findTask } from './lib.ts';

export interface HistoryItem {
  /** Epoch milliseconds. */
  at: number;
  source: 'event' | 'log';
  text: string;
  /** a routine record (a failed internal command, a journal, a scout run): shown only on "show all" */
  minor?: boolean;
}

const k = (n: number): string => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));
const clock = (ms: number): string => {
  const d = new Date(ms);
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

type Ev = Record<string, unknown> & { t: number; type: string };

function describe(e: Ev): string {
  const why = [e.reason, e.error, e.why].find((x) => typeof x === 'string' && x !== '');
  const files = Array.isArray(e.files) ? ` (${e.files.length} file${e.files.length === 1 ? '' : 's'})` : '';
  switch (e.type) {
    case 'status':
      return `status ${e.from ?? '-'} -> ${e.to ?? '-'}`;
    case 'done':
      return `done${e.via ? ` via ${e.via}` : ''}${e.why ? `: ${e.why}` : ''}`;
    case 'sent_back':
      return `sent back (${e.reason}, round ${e.round})`;
    case 'conflict':
      return `conflict with the base, round ${e.round}${files}`;
    case 'synced':
      return 'base merged into the task branch';
    case 'auditor_started':
      return `auditor started${e.lens ? ` (${e.lens})` : ''}`;
    case 'auditor_timeout':
      return `auditor stopped after ${e.minutes} min`;
    case 'auditor_retry':
      return `auditor retried after a ${e.kind} failure (retry ${e.retry})`;
    case 'review_started':
      return `review started (round ${e.round})`;
    case 'builder_started':
      return `builder started (round ${e.round}${e.reason ? `, ${e.reason}` : ''})`;
    case 'resolver_started':
      return `resolver started (round ${e.round})${files}`;
    case 'eligible':
      return 'eligible to start';
    case 'builder_finished':
    case 'worker_finished':
    case 'reviewer_finished':
    case 'scout_finished':
    case 'resolver_finished':
    case 'auditor_finished':
    case 'planner_finished': {
      const role = e.type.replace(/_finished$/, '').replace('worker', 'builder');
      const u = (e.usage ?? null) as null | {
        models?: string[];
        in?: number;
        out?: number;
        turns?: number | null;
        is_error?: boolean;
        subtype?: string | null;
        result?: string | null;
        permission_denials?: string[];
        cost_usd?: number | null;
      };
      const secs = typeof e.wall_ms === 'number' ? `${Math.round(e.wall_ms / 1000)}s` : '?';
      if (!u) return `${role} run ended after ${secs}`;
      const models = u.models?.length ? u.models.join(',') : 'unknown model';
      const extra = [
        u.is_error ? `ERROR${u.subtype ? ` (${u.subtype})` : ''}` : '',
        u.permission_denials?.length ? `${u.permission_denials.length} permission denial(s)` : '',
        typeof u.cost_usd === 'number' ? `$${u.cost_usd.toFixed(2)}` : '',
        u.result ? `result: ${u.result.replace(/\s+/g, ' ').slice(0, 120)}` : '',
      ].filter(Boolean);
      return `${role} run ended after ${secs}: ${models}, ${k(u.in ?? 0)} in / ${k(u.out ?? 0)} out tokens${extra.length ? `; ${extra.join('; ')}` : ''}`;
    }
    case 'cmd':
      return `${e.kind ?? 'command'} failed after ${Math.round(Number(e.ms ?? 0) / 1000)} s${why ? `: ${why}` : ''}`;
    default:
      return e.type.replace(/_/g, ' ');
  }
}

/** The task's events, in file order. */
function eventsOf(name: string, file = EVENTS): Ev[] {
  let lines: string[] = [];
  try {
    lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
  } catch {
    return [];
  }
  const out: Ev[] = [];
  for (const l of lines) {
    try {
      const e = JSON.parse(l);
      if (e && e.task === name && typeof e.t === 'number') out.push(e);
    } catch {
      /* skip a torn line */
    }
  }
  return out;
}

/** The `- YYYY-MM-DD HH:MM text` lines of the `## Log` section (local time, minute resolution). */
function logOf(text: string): HistoryItem[] {
  const idx = text.indexOf('\n## Log');
  if (idx === -1) return [];
  const next = text.indexOf('\n## ', idx + 1);
  const out: HistoryItem[] = [];
  for (const l of text.slice(idx, next === -1 ? text.length : next).split('\n')) {
    const m = l.match(/^- (\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}) (.*)$/);
    if (m) {
      const [, y, mo, d, h, mi, text] = m.map((x, i) => (i && i < 6 ? Number(x) : x)) as [
        string,
        number,
        number,
        number,
        number,
        number,
        string,
      ];
      out.push({ at: new Date(y, mo - 1, d, h, mi).getTime(), source: 'log', text });
    }
  }
  return out;
}

/** Command timings and scheduling passes only feed the reports; a failed command stays visible. */
const inTimeline = (e: Ev): boolean => (e.type === 'cmd' ? e.ok === false : e.type !== 'pass');

const MINOR_EVENTS = new Set([
  'eligible',
  'journal_applied',
  'journal_dropped',
  'task_edit_reverted',
  'cmd',
  'pass',
  'scout_started',
  'scout_finished',
  'planner_started',
  'planner_finished',
]);

/** Events and Log lines merged oldest first; at equal times events come first, and each source keeps its order. */
export function historyOf(name: string, taskText: string, eventsFile = EVENTS): HistoryItem[] {
  const items: HistoryItem[] = [
    ...eventsOf(name, eventsFile)
      .filter(inTimeline)
      .map((e) => ({
        at: e.t,
        source: 'event' as const,
        text: describe(e),
        ...(MINOR_EVENTS.has(e.type) ? { minor: true } : {}),
      })),
    ...logOf(taskText),
  ];
  // Log lines have minute resolution: an event within the same minute sorts before the Log line.
  const key = (i: HistoryItem): number => (i.source === 'log' ? i.at : Math.floor(i.at / 60000) * 60000);
  return items
    .map((it, n) => ({ it, n }))
    .sort(
      (a, b) => key(a.it) - key(b.it) || (a.it.source === b.it.source ? a.n - b.n : a.it.source === 'event' ? -1 : 1),
    )
    .map((x) => x.it);
}

export function history(ref: string | undefined): string {
  const t = findTask(String(ref), WITH_GARDENER);
  if (!t) throw new Error(`no task "${ref}"`);
  const items = historyOf(t.name, fs.readFileSync(t.file, 'utf8'));
  const done = t.fm.done_via ? ` (done via ${t.fm.done_via})` : '';
  return [
    `${t.name}: ${t.fm.status}${done}`,
    ...items.map((i) => `${clock(i.at)}  ${i.source === 'event' ? 'event' : 'log  '}  ${i.text}`),
  ].join('\n');
}
