// Turns a `Delivery` into the shared report format.
import { REWORK_REASONS, toMinutes } from './compute.ts';
import type { Delivery, Group, Stat } from './compute.ts';
import { unavailable } from '../report/types.ts';
import type { Metric, Report } from '../report/types.ts';

const pct = (n: number, of: number): number => Math.round((n / of) * 1000) / 10;

const share = (name: string, n: number, of: number, why: string): Metric =>
  of === 0 ? unavailable(name, why, '%') : { name, value: pct(n, of), unit: '%' };

export function buildReport(d: Delivery): Report {
  const noTasks = 'no agent tasks in the factory';
  const noEvents = d.eventsReason ?? 'events.jsonl has no events';
  const durations = (label: string, s: Stat, ok: boolean): Metric[] =>
    ok && s.count > 0
      ? [
          { name: `${label} median`, value: toMinutes(s.median), unit: 'min' },
          { name: `${label} mean`, value: toMinutes(s.mean), unit: 'min' },
        ]
      : ['median', 'mean'].map((k) =>
          unavailable(
            `${label} ${k}`,
            !ok
              ? noEvents
              : `no task has both ${label === 'Lead time' ? 'eligible and done' : 'eligible and builder_started'} events`,
            'min',
          ),
        );

  const reworkMetrics: Metric[] = [
    share('Rework rate (any reason)', d.rework.any, d.rework.started, 'no agent task has started'),
    ...REWORK_REASONS.map((r) =>
      share(`Rework rate, ${r}`, d.rework.byReason[r], d.rework.started, 'no agent task has started'),
    ),
  ];

  const table = (title: string, rows: (string | number | null)[][], first: string, cols: string[]) => ({
    title,
    columns: [first, ...cols],
    rows,
  });
  const groupRow = (label: string, g: Group) => [
    label,
    g.tasks,
    g.done,
    g.blocked,
    g.cancelled,
    g.firstPass.of ? pct(g.firstPass.done, g.firstPass.of) : null,
    toMinutes(g.lead.median),
    toMinutes(g.lead.mean),
    toMinutes(g.queue.median),
    toMinutes(g.queue.mean),
  ];

  const notes = [
    `Agent tasks only: ${d.humanTasksLeftOut} human task(s) left out.`,
    'Lead time = eligible to done; queue time = eligible to builder start; times in minutes. Rework counts review, human and CI send-backs, not merge conflicts.',
  ];
  if (d.malformed) notes.push(`${d.malformed} malformed line(s) in events.jsonl skipped.`);

  return {
    title: 'Delivery success report',
    notes,
    sections: [
      {
        title: 'Outcome',
        metrics: [
          { name: 'Agent tasks', value: d.agentTasks, unit: 'tasks' },
          share('Done', d.statusCounts.done, d.agentTasks, noTasks),
          share('Blocked', d.statusCounts.blocked, d.agentTasks, noTasks),
          share('Cancelled', d.statusCounts.cancelled, d.agentTasks, noTasks),
          share('First-pass approval rate', d.firstPass.done, d.firstPass.of, 'no done agent task'),
        ],
      },
      {
        title: 'Rework and CI',
        metrics: [
          ...reworkMetrics,
          d.ci.withPr === 0
            ? unavailable('CI-failure rate', 'no task has a pull request, so there is no CI information', '%')
            : { name: 'CI-failure rate', value: pct(d.ci.failed, d.ci.withPr), unit: '%' },
        ],
        notes: [
          'Rework rate: tasks with at least one send-back of that reason over agent tasks that started. CI-failure rate: tasks with a red CI round over tasks with a PR.',
        ],
      },
      {
        title: 'Lead and queue time',
        metrics: [...durations('Lead time', d.lead, d.hasEvents), ...durations('Queue time', d.queue, d.hasEvents)],
      },
      {
        title: 'Trend by ISO week',
        tables: d.weeks.length
          ? [
              table(
                'Tasks done per week (weeks with none are empty)',
                d.weeks.map((w) => [
                  w.week,
                  w.done,
                  toMinutes(w.lead.median),
                  toMinutes(w.lead.mean),
                  toMinutes(w.queue.median),
                  toMinutes(w.queue.mean),
                ]),
                'week',
                ['done', 'lead median (min)', 'lead mean (min)', 'queue median (min)', 'queue mean (min)'],
              ),
            ]
          : [],
        notes: d.weeks.length ? [] : ['No done event in events.jsonl, so there is no weekly trend.'],
      },
      {
        title: 'By project',
        tables: d.projects.length
          ? [
              table(
                'Per project',
                d.projects.map((p) => groupRow(p.project ?? '(ad hoc)', p)),
                'project',
                [
                  'tasks',
                  'done',
                  'blocked',
                  'cancelled',
                  'first-pass (%)',
                  'lead median (min)',
                  'lead mean (min)',
                  'queue median (min)',
                  'queue mean (min)',
                ],
              ),
            ]
          : [],
        notes: d.projects.length ? [] : [noTasks],
      },
    ],
  };
}
