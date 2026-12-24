// Turns `ReviewStats` into the shared report format, and reads the inputs.
import fs from 'node:fs';
import { listTasks, parseReview } from '@software-factory/core';
import type { ReviewRound } from '@software-factory/core';
import { readEvents } from '../data/factory/index.ts';
import { gatingWorkflows, readQuality } from '../quality/report.ts';
import { unavailable } from '../report/types.ts';
import type { Metric, Report, Section } from '../report/types.ts';
import { computeReview } from './compute.ts';
import type { ReviewInput, ReviewStats, ReviewTask } from './compute.ts';

const pct = (n: number, d: number) => Math.round((n / d) * 1000) / 10;
const share = (name: string, n: number, d: number, why: string): Metric =>
  d === 0 ? unavailable(name, why, '%') : { name, value: pct(n, d), unit: '%' };

function findingsSection(s: ReviewStats): Section {
  if (!s.findingRounds)
    return {
      title: 'Findings',
      metrics: [
        unavailable('Findings per round', s.findingsReason ?? 'no findings read'),
        unavailable('Must-fix share per round', s.findingsReason ?? 'no findings read', '%'),
        unavailable('Severity per round', s.findingsReason ?? 'no findings read'),
      ],
    };
  const rows = s.findingRounds;
  const total = rows.reduce((a, r) => a + r.findings, 0);
  const must = rows.reduce((a, r) => a + r.mustFix, 0);
  return {
    title: 'Findings',
    metrics: [
      { name: 'Findings', value: total },
      share('Must-fix share of all findings', must, total, 'no findings in any round'),
    ],
    tables: [
      {
        title: 'Findings, must-fix share and severity per round',
        columns: [
          'round',
          'reviews',
          'findings',
          'findings per review',
          'must-fix',
          'nit',
          'info',
          'must-fix share (%)',
        ],
        rows: rows.map((r) => [
          r.round,
          r.entries,
          r.findings,
          Math.round((r.findings / r.entries) * 100) / 100,
          r.mustFix,
          r.nit,
          r.info,
          r.findings === 0 ? 'unavailable (no findings)' : pct(r.mustFix, r.findings),
        ]),
      },
    ],
    notes: [
      'Read from the ## Review section of each task file (the structured findings parser of @software-factory/core); only reviewer entries count, and an entry without findings (an approval) counts as a review with none.',
      ...(s.findingEntriesSkipped
        ? [`${s.findingEntriesSkipped} entry(ies) left out: human or CI feedback, or no round number.`]
        : []),
    ],
  };
}

export function buildReport(s: ReviewStats, flagsReason?: string, eventsReason?: string | null): Report {
  const noApproval = 'no approved review yet';
  const flagsWhy = flagsReason ?? 'git and gh data unavailable';
  const dist = [...s.roundsToApproval.entries()].sort((a, b) => a[0] - b[0]);
  const notes = [
    'A round is the nth review of a task that ended in approved or changes_requested; failed or empty runs are left out.',
    'Post-approval problems count a task that had a human fix (`rework_reason: human`, a human send-back) or whose merged PR is flagged by revert, fix wording or red CI (the quality report, SFM-0007). Those signals are heuristics with false positives.',
  ];
  if (eventsReason) notes.push(`events.jsonl: ${eventsReason}.`);
  if (s.undecidedReviews) notes.push(`${s.undecidedReviews} review run(s) without a verdict left out.`);
  return {
    title: 'Review quality report',
    notes,
    sections: [
      {
        title: 'Verdicts per round',
        metrics: [
          { name: 'Reviews', value: s.decisiveReviews },
          { name: 'Tasks reviewed', value: s.tasksReviewed },
        ],
        tables: [
          {
            columns: ['round', 'reviews', 'approved', 'changes_requested'],
            rows: s.rounds.map((r) => [r.round, r.reviews, r.approved, r.changesRequested]),
          },
        ],
      },
      {
        title: 'Rounds to approval',
        metrics: [
          s.meanRoundsToApproval === null
            ? unavailable('Mean rounds to approval', noApproval)
            : { name: 'Mean rounds to approval', value: s.meanRoundsToApproval },
          share('First-round approval share', s.firstRoundApprovals, s.tasksReviewed, 'no task reviewed yet'),
        ],
        tables: [{ title: 'Distribution', columns: ['rounds', 'tasks'], rows: dist.map(([r, n]) => [r, n]) }],
      },
      findingsSection(s),
      {
        title: 'Approved, then a problem',
        metrics: [
          { name: 'Approved tasks', value: s.approvedTasks },
          share('Human fix after approval', s.humanFix.length, s.approvedTasks, noApproval),
          s.flagged === null
            ? unavailable('Merged PR flagged (revert, fix wording, red CI)', flagsWhy, '%')
            : share('Merged PR flagged (revert, fix wording, red CI)', s.flagged.length, s.approvedTasks, noApproval),
          s.problems === null
            ? unavailable('Post-approval problem rate', flagsWhy, '%')
            : share('Post-approval problem rate', s.problems.length, s.approvedTasks, noApproval),
        ],
        notes:
          s.flagged === null || s.noMergedPr === 0
            ? []
            : [`${s.noMergedPr} approved task(s) have no merged PR among the flags and count as no problem.`],
        tables: s.problems?.length
          ? [{ title: 'Tasks with a problem', columns: ['task'], rows: s.problems.map((n) => [n]) }]
          : [],
      },
    ],
  };
}

export async function readReview(factory: string): Promise<{ report: Report; stats: ReviewStats }> {
  const tasks: ReviewTask[] = listTasks({ control: factory }).map((t) => ({
    name: t.name,
    pr: t.fm.pr ? String(t.fm.pr) : null,
    reworkReason: t.fm.rework_reason ? String(t.fm.rework_reason) : null,
  }));
  const ev = readEvents(factory);
  const q = await readQuality({ windowDays: 14, now: new Date(), gatingWorkflows: gatingWorkflows(factory) });
  const parsed: { task: string; rounds: ReviewRound[] }[] = [];
  let parsedReason: string | undefined;
  try {
    for (const t of listTasks({ control: factory }))
      parsed.push({ task: t.name, rounds: parseReview(fs.readFileSync(t.file, 'utf8')) });
  } catch (e) {
    parsedReason = `task files unreadable: ${(e as Error).message}`;
  }
  const input: ReviewInput = {
    tasks,
    parsedRounds: parsedReason ? null : parsed,
    parsedReason,
    events: ev.events,
    flags: q.ok ? q.flags : null,
    flagsReason: q.ok ? undefined : q.unavailable,
  };
  const stats = computeReview(input);
  return { stats, report: buildReport(stats, input.flagsReason, ev.reason) };
}
