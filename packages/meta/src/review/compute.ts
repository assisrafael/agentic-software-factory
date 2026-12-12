// Review-quality figures from reviewer events, task frontmatter and the per-PR flags of the quality report.
import type { ReviewRound } from '@software-factory/core';
import type { FactoryEvent } from '../data/factory/index.ts';
import type { PrFlags } from '../quality/signals.ts';

export interface ReviewTask {
  name: string;
  /** PR url or number as written in the task, or null. */
  pr: string | null;
  reworkReason: string | null;
}

export interface ReviewInput {
  tasks: ReviewTask[];
  /** Parsed `## Review` rounds per task (core's `parseReview`), or null when the task files could not be read. */
  parsedRounds?: { task: string; rounds: ReviewRound[] }[] | null;
  /** Why `parsedRounds` is null. */
  parsedReason?: string;
  events: FactoryEvent[];
  /** Per merged PR flags (SFM-0007), or null when git/gh could not be read. */
  flags: PrFlags[] | null;
  flagsReason?: string;
}

/** The signals that mean a PR needed a later fix; shared files is left out as it also catches planned follow-ups. */
export const PROBLEM_SIGNALS = ['revert', 'fix-wording', 'red-ci'] as const;

/** Findings of the reviewer entries of one round number, across tasks. */
export interface FindingRoundStat {
  round: number;
  /** Reviewer entries of this round (with or without findings). */
  entries: number;
  findings: number;
  mustFix: number;
  nit: number;
  info: number;
}

export interface RoundStat {
  round: number;
  reviews: number;
  approved: number;
  changesRequested: number;
}

export interface ReviewStats {
  /** Reviews with an approved or changes_requested verdict (failed and empty runs are left out). */
  decisiveReviews: number;
  undecidedReviews: number;
  rounds: RoundStat[];
  tasksReviewed: number;
  /** Tasks whose review ended in approval, and the round of that approval. */
  approvedTasks: number;
  roundsToApproval: Map<number, number>;
  meanRoundsToApproval: number | null;
  firstRoundApprovals: number;
  humanFix: string[];
  /** Approved tasks whose merged PR is flagged by revert, fix wording or red CI; null when flags are unavailable. */
  flagged: string[] | null;
  /** Approved tasks with a human fix or a flagged PR; null when flags are unavailable. */
  problems: string[] | null;
  /** Approved tasks for which no merged PR was found among the flags. */
  noMergedPr: number;
  /** Findings per round from the structured review sections; null when none could be read. */
  findingRounds: FindingRoundStat[] | null;
  findingsReason: string | null;
  /** Entries left out of `findingRounds`: not from the reviewer, or without a round number. */
  findingEntriesSkipped: number;
}

const prNumber = (pr: string | null): number | null => {
  const m = pr?.match(/(\d+)\s*$/);
  return m ? Number(m[1]) : null;
};
const taskId = (name: string) => name.match(/^[A-Z][A-Z0-9]*-\d+/)?.[0] ?? null;

function computeFindings(
  input: ReviewInput,
): Pick<ReviewStats, 'findingRounds' | 'findingsReason' | 'findingEntriesSkipped'> {
  if (!input.parsedRounds)
    return {
      findingRounds: null,
      findingsReason: input.parsedReason ?? "the task files' review sections were not read",
      findingEntriesSkipped: 0,
    };
  const byRound = new Map<number, FindingRoundStat>();
  let skipped = 0;
  for (const t of input.parsedRounds)
    for (const r of t.rounds) {
      if (r.source !== 'reviewer' || r.round === null) {
        skipped++;
        continue;
      }
      const f = byRound.get(r.round) ?? { round: r.round, entries: 0, findings: 0, mustFix: 0, nit: 0, info: 0 };
      f.entries++;
      for (const x of r.findings) {
        f.findings++;
        if (x.severity === 'must-fix') f.mustFix++;
        else if (x.severity === 'nit') f.nit++;
        else f.info++;
      }
      byRound.set(r.round, f);
    }
  const rounds = [...byRound.values()].sort((a, b) => a.round - b.round);
  return {
    findingRounds: rounds.length ? rounds : null,
    findingsReason: rounds.length ? null : 'no task has a parsed reviewer round in its ## Review section',
    findingEntriesSkipped: skipped,
  };
}

export function computeReview(input: ReviewInput): ReviewStats {
  const decisive = new Map<string, string[]>();
  let undecided = 0;
  for (const e of input.events) {
    if (e.type !== 'reviewer_finished') continue;
    const v = String(e.verdict ?? '');
    if (v === 'approved' || v === 'changes_requested') {
      const list = decisive.get(e.task) ?? [];
      list.push(v);
      decisive.set(e.task, list);
    } else undecided++;
  }

  const byRound = new Map<number, RoundStat>();
  const roundsToApproval = new Map<number, number>();
  const approvedNames: string[] = [];
  let firstRound = 0;
  let sum = 0;
  let decisiveReviews = 0;
  for (const [name, verdicts] of decisive) {
    verdicts.forEach((v, i) => {
      const round = i + 1;
      const r = byRound.get(round) ?? { round, reviews: 0, approved: 0, changesRequested: 0 };
      r.reviews++;
      if (v === 'approved') r.approved++;
      else r.changesRequested++;
      byRound.set(round, r);
      decisiveReviews++;
    });
    const at = verdicts.indexOf('approved');
    if (at >= 0) {
      approvedNames.push(name);
      roundsToApproval.set(at + 1, (roundsToApproval.get(at + 1) ?? 0) + 1);
      sum += at + 1;
      if (at === 0) firstRound++;
    }
  }

  const taskByName = new Map(input.tasks.map((t) => [t.name, t]));
  const humanEvent = new Set(
    input.events.filter((e) => e.type === 'sent_back' && e.reason === 'human').map((e) => e.task),
  );
  const humanFix = approvedNames.filter((n) => taskByName.get(n)?.reworkReason === 'human' || humanEvent.has(n));

  let flagged: string[] | null = null;
  let problems: string[] | null = null;
  let noMergedPr = 0;
  if (input.flags) {
    flagged = [];
    for (const n of approvedNames) {
      const t = taskByName.get(n);
      const num = prNumber(t?.pr ?? null);
      const id = taskId(n);
      const f = input.flags.find(
        (x) => (num !== null && x.number === num) || (num === null && id !== null && x.taskId === id),
      );
      if (!f) {
        noMergedPr++;
        continue;
      }
      if (PROBLEM_SIGNALS.some((s) => f.signals[s].state === 'flagged')) flagged.push(n);
    }
    problems = approvedNames.filter((n) => humanFix.includes(n) || flagged!.includes(n));
  }

  return {
    decisiveReviews,
    undecidedReviews: undecided,
    rounds: [...byRound.values()].sort((a, b) => a.round - b.round),
    tasksReviewed: decisive.size,
    approvedTasks: approvedNames.length,
    roundsToApproval,
    meanRoundsToApproval: approvedNames.length ? Math.round((sum / approvedNames.length) * 100) / 100 : null,
    firstRoundApprovals: firstRound,
    humanFix,
    flagged,
    problems,
    noMergedPr,
    ...computeFindings(input),
  };
}
