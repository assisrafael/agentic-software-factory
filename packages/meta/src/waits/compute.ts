// Where the dispatcher makes work wait: built from the `cmd` and `pass` events of events.jsonl (ASY-0006).
import type { FactoryEvent } from '../data/factory/events.ts';
import type { Report, Table } from '../report/types.ts';
import { unavailable } from '../report/types.ts';

interface Cmd {
  task: string | null;
  kind: string;
  start: number;
  ms: number;
  ok: boolean;
  pass: number | null;
}
interface Pass {
  id: number;
  start: number;
  end: number;
  ms: number;
  slotsFree: number | null;
  slotsMax: number | null;
  beatGap: number;
  /** Tasks that could have started in this pass (null: the pass event predates the field). */
  eligible: number | null;
  eligibleTasks: string[];
}

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const secs = (ms: number): number => Math.round(ms) / 1000;
const hhmmss = (t: number): string => new Date(t).toISOString().slice(0, 19).replace('T', ' ');

export function cmdsOf(events: FactoryEvent[]): Cmd[] {
  const out: Cmd[] = [];
  for (const e of events) {
    if (e.type !== 'cmd') continue;
    const ms = num(e.ms);
    const start = num(e.start);
    if (ms === null || start === null || typeof e.kind !== 'string') continue;
    out.push({
      task: typeof e.task === 'string' && e.task ? e.task : null,
      kind: e.kind,
      start,
      ms,
      ok: e.ok !== false,
      pass: num(e.pass),
    });
  }
  return out;
}

export function passesOf(events: FactoryEvent[]): Pass[] {
  const out: Pass[] = [];
  for (const e of events) {
    if (e.type !== 'pass') continue;
    const id = num(e.pass);
    const start = num(e.start);
    const end = num(e.end);
    if (id === null || start === null || end === null) continue;
    out.push({
      id,
      start,
      end,
      ms: num(e.ms) ?? end - start,
      slotsFree: num(e.slots_free),
      slotsMax: num(e.slots_max),
      beatGap: num(e.max_beat_gap_ms) ?? 0,
      eligible: num(e.eligible),
      eligibleTasks: Array.isArray(e.eligible_tasks) ? e.eligible_tasks.filter((x) => typeof x === 'string') : [],
    });
  }
  return out;
}

const overlap = (c: Cmd, from: number, to: number): number =>
  Math.max(0, Math.min(c.start + c.ms, to) - Math.max(c.start, from));

export interface Wait {
  pass: Pass;
  task: string;
  /** Time before the task's first command in the pass spent in other tasks' commands. */
  behindOthers: number;
  /** Same, for commands that belong to no task (shared steps). */
  behindShared: number;
  worst: Cmd | null;
}

/**
 * Per pass and task: how long it waited behind other tasks' commands. A task is only seen through its own commands, so
 * its wait runs from the start of the pass to its first command; a task with no command in the pass is not listed.
 */
export function waitsOf(passes: Pass[], cmds: Cmd[]): Wait[] {
  const out: Wait[] = [];
  for (const p of passes) {
    const inPass = cmds.filter((c) => c.pass === p.id);
    const first = new Map<string, number>();
    for (const c of inPass) if (c.task && (first.get(c.task) ?? Infinity) > c.start) first.set(c.task, c.start);
    for (const [task, at] of first) {
      let behindOthers = 0;
      let behindShared = 0;
      let worst: Cmd | null = null;
      for (const c of inPass) {
        if (c.task === task) continue;
        const o = overlap(c, p.start, at);
        if (c.task === null) behindShared += o;
        else {
          behindOthers += o;
          if (o > 0 && (!worst || o > overlap(worst, p.start, at))) worst = c;
        }
      }
      out.push({ pass: p, task, behindOthers, behindShared, worst });
    }
  }
  return out;
}

const STARTED = /^(builder|scout|review|resolver|planner|auditor)_started$/;
const FINISHED = /^(builder|scout|reviewer|resolver|planner|auditor|worker)_finished$/;

/** A pause between passes longer than this is taken as the dispatcher being stopped, not as a wait. */
export const STOPPED_MS = 10 * 60_000;

export interface Handoff {
  finished: FactoryEvent;
  started: FactoryEvent;
  /** Time from the finish to the next start during which a task was eligible and a slot was free. */
  gap: number;
  slotsFree: number | null;
  /** The first task that was eligible while the slot sat free. */
  waiting: string | null;
}

const qualifies = (p: Pass): boolean => (p.eligible ?? 0) > 0 && (p.slotsFree ?? 0) > 0;

/**
 * For each agent that finished after the first pass event, the next agent start after it. Only the time in which a
 * pass saw an eligible task and a free slot counts (the state of a pass holds until the next pass); pauses between
 * passes longer than STOPPED_MS are skipped. A finish with no such time is not a hand-off. `leftOut` counts the
 * finishes before the first pass event, which carry no pass data.
 */
export function handoffsOf(events: FactoryEvent[], passes: Pass[]): { handoffs: Handoff[]; leftOut: number } {
  const sorted = [...passes].sort((a, b) => a.start - b.start);
  const first = sorted[0]?.start ?? Infinity;
  const starts = events.filter((e) => STARTED.test(e.type)).sort((a, b) => a.t - b.t);
  const out: Handoff[] = [];
  let leftOut = 0;
  for (const f of events.filter((e) => FINISHED.test(e.type))) {
    if (f.t < first) {
      leftOut++;
      continue;
    }
    const s = starts.find((x) => x.t >= f.t);
    if (!s) continue;
    let gap = 0;
    let at: Pass | null = null;
    for (const [i, p] of sorted.entries()) {
      if (!qualifies(p)) continue;
      const next = sorted[i + 1];
      const from = Math.max(f.t, p.start);
      // the state holds until the next pass begins (or this pass ends, when it is the last or the pause was long)
      const holdsTo = next && next.start - p.end <= STOPPED_MS ? next.start : p.end;
      const to = Math.min(s.t, holdsTo);
      if (to > from) {
        gap += to - from;
        at ??= p;
      }
    }
    if (gap > 0)
      out.push({
        finished: f,
        started: s,
        gap,
        slotsFree: at?.slotsFree ?? null,
        waiting: at?.eligibleTasks[0] ?? null,
      });
  }
  return { handoffs: out.sort((a, b) => a.finished.t - b.finished.t), leftOut };
}

const quantile = (sorted: number[], q: number): number =>
  sorted.length ? (sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] as number) : 0;

export function buildWaitsReport(input: { events: FactoryEvent[]; eventsReason: string | null; top?: number }): Report {
  const top = input.top ?? 10;
  const cmds = cmdsOf(input.events);
  const passes = passesOf(input.events);
  if (!passes.length && !cmds.length) {
    return {
      title: 'Dispatcher waits',
      notes: [input.eventsReason ?? 'no `cmd` or `pass` events yet: they are written by a dispatcher with ASY-0006'],
      sections: [
        {
          title: 'Passes',
          metrics: [unavailable('Passes', 'no pass events recorded')],
        },
      ],
    };
  }

  // passes
  const waits = waitsOf(passes, cmds);
  const longestPasses = [...passes].sort((a, b) => b.ms - a.ms).slice(0, top);
  const passTable: Table = {
    title: 'Longest passes',
    columns: ['Pass start (UTC)', 'Seconds', 'Commands', 'Command seconds', 'Free slots'],
    rows: longestPasses.map((p) => {
      const inPass = cmds.filter((c) => c.pass === p.id);
      return [
        hhmmss(p.start),
        secs(p.ms),
        inPass.length,
        secs(inPass.reduce((a, c) => a + c.ms, 0)),
        p.slotsFree === null ? null : `${p.slotsFree}/${p.slotsMax ?? '?'}`,
      ];
    }),
  };
  const waited = waits
    .filter((w) => w.behindOthers > 0)
    .sort((a, b) => b.behindOthers - a.behindOthers)
    .slice(0, top);
  const waitTable: Table = {
    title: 'Tasks that waited behind other tasks (per pass)',
    columns: ['Pass start (UTC)', 'Task', 'Waited behind others (s)', 'Behind shared steps (s)', 'Longest blocker'],
    rows: waited.map((w) => [
      hhmmss(w.pass.start),
      w.task,
      secs(w.behindOthers),
      secs(w.behindShared),
      w.worst ? `${w.worst.kind} of ${w.worst.task} (${secs(w.worst.ms)} s)` : null,
    ]),
  };
  const sortedPass = passes.map((p) => p.ms).sort((a, b) => a - b);

  // commands by kind
  const byKind = new Map<string, Cmd[]>();
  for (const c of cmds) byKind.set(c.kind, [...(byKind.get(c.kind) ?? []), c]);
  const kindRows = [...byKind.entries()]
    .map(([kind, list]) => {
      const ms = list.map((c) => c.ms).sort((a, b) => a - b);
      return {
        kind,
        n: list.length,
        total: ms.reduce((a, b) => a + b, 0),
        p95: quantile(ms, 0.95),
        max: ms.at(-1) ?? 0,
      };
    })
    .sort((a, b) => b.max - a.max);
  const kindTable: Table = {
    title: 'Commands by kind, slowest first',
    columns: ['Kind', 'Count', 'Total (s)', 'p95 (s)', 'Max (s)'],
    rows: kindRows.map((k) => [k.kind, k.n, secs(k.total), secs(k.p95), secs(k.max)]),
  };
  const slowest: Table = {
    title: 'Slowest commands',
    columns: ['Started (UTC)', 'Kind', 'Task', 'Seconds', 'Outcome'],
    rows: [...cmds]
      .sort((a, b) => b.ms - a.ms)
      .slice(0, top)
      .map((c) => [hhmmss(c.start), c.kind, c.task, secs(c.ms), c.ok ? 'ok' : 'failed']),
  };

  // heartbeat
  const beat = [...passes].sort((a, b) => b.beatGap - a.beatGap)[0];

  // handoffs
  const { handoffs: hand, leftOut } = handoffsOf(input.events, passes);
  const gaps = hand.map((h) => h.gap).sort((a, b) => a - b);
  const handTable: Table = {
    title: 'Longest waits from an agent finishing to the next agent starting, with a task eligible and a slot free',
    columns: ['Finished (UTC)', 'Event', 'Next start', 'Gap (s)', 'Free slots', 'Task that waited'],
    rows: [...hand]
      .sort((a, b) => b.gap - a.gap)
      .slice(0, top)
      .map((h) => [
        hhmmss(h.finished.t),
        `${h.finished.type} ${h.finished.task}`,
        `${h.started.type} ${h.started.task}`,
        secs(h.gap),
        h.slotsFree,
        h.waiting,
      ]),
  };

  return {
    title: 'Dispatcher waits',
    notes: [
      'Built from `cmd` and `pass` events. A task is seen through its own commands: its wait runs from the start of the pass to its first command; a task with no command in a pass is not listed. Commands run one at a time, so every second spent on another task counts as a second this task waited.',
      'Agent hand-off counts only time with a task eligible and an agent slot free (as seen by the passes; pauses over 10 minutes between passes count as the dispatcher being stopped). Finishes before the first pass event are left out; pass events without eligibility data count as nothing eligible.',
      'The heartbeat gap counts the dispatcher process only; a call longer than 30 s is covered by a helper process and does not count.',
    ],
    sections: [
      {
        title: 'Passes',
        metrics: [
          { name: 'Passes', value: passes.length },
          { name: 'Median pass', value: secs(quantile(sortedPass, 0.5)), unit: 's' },
          { name: 'Longest pass', value: secs(sortedPass.at(-1) ?? 0), unit: 's' },
          { name: 'Commands recorded', value: cmds.length },
        ],
        tables: [passTable],
      },
      { title: 'Waiting behind other tasks', tables: [waitTable] },
      { title: 'Commands', tables: [kindTable, slowest] },
      {
        title: 'Heartbeat',
        metrics: beat
          ? [
              { name: 'Longest time without a heartbeat', value: secs(beat.beatGap), unit: 's' },
              { name: 'In the pass starting', value: hhmmss(beat.start) },
            ]
          : [unavailable('Longest time without a heartbeat', 'no pass events')],
      },
      {
        title: 'Agent hand-off',
        metrics: gaps.length
          ? [
              { name: 'Hand-offs with a task waiting', value: gaps.length },
              { name: 'p95 gap', value: secs(quantile(gaps, 0.95)), unit: 's' },
              { name: 'Finishes before the first pass event (left out)', value: leftOut },
              { name: 'Median gap', value: secs(quantile(gaps, 0.5)), unit: 's' },
              { name: 'Longest gap', value: secs(gaps.at(-1) ?? 0), unit: 's' },
            ]
          : [
              unavailable(
                'Hand-offs with a task waiting',
                `no agent finish was followed by a wait with an eligible task and a free slot; ${leftOut} finish(es) before the first pass event left out`,
              ),
            ],
        tables: gaps.length ? [handTable] : [],
      },
    ],
  };
}
