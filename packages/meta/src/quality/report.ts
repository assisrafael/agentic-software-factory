// Builds the quality-after-merge report and the per-PR flags other reports reuse.
import path from 'node:path';
import { loadConfig } from '@software-factory/core';
import { readCiRuns, readCommits, readMergedPrs } from '../data/git/index.ts';
import type { ReadOptions } from '../data/git/index.ts';
import type { Report, Section } from '../report/types.ts';
import { unavailable } from '../report/types.ts';
import { computeFlags, DEFAULT_GATING_WORKFLOWS, SIGNALS } from './signals.ts';
import type { PrFlags, QualityInput, QualityOptions, SignalId } from './signals.ts';

export * from './signals.ts';

const CAVEATS: Record<SignalId, string> = {
  revert: 'Caveat: a revert can be deliberate (a feature pulled back for product reasons), not a sign of low quality.',
  'shared-files':
    'Caveat: also catches normal follow-up work, shared hot files (lockfiles, indexes) and planned multi-step changes.',
  'fix-wording':
    'Caveat: matches words, not intent; "fix" in an unrelated title, or a PR that only mentions the number, is a false positive.',
  'red-ci': 'Caveat: red CI can come from a flaky test, an outage or an unrelated earlier break, not from this PR.',
};

const TITLES: Record<SignalId, string> = {
  revert: 'Signal 1: revert',
  'shared-files': 'Signal 2: shared files',
  'fix-wording': 'Signal 3: fix wording',
  'red-ci': 'Signal 4: red CI on main',
};

const pct = (n: number, d: number) => (d === 0 ? 0 : Math.round((n / d) * 1000) / 10);

export function buildReport(flags: PrFlags[], opts: QualityOptions, sourceNotes: string[] = []): Report {
  const sections: Section[] = SIGNALS.map((id) => {
    const evaluated = flags.filter((f) => f.signals[id].state !== 'skipped');
    const flagged = flags.filter((f) => f.signals[id].state === 'flagged');
    const skipped = flags.length - evaluated.length;
    const reasons = [...new Set(flags.flatMap((f) => (f.signals[id].state === 'skipped' ? [f.signals[id]] : [])))].map(
      (s) => (s.state === 'skipped' ? s.reason : ''),
    );
    const section: Section = { title: TITLES[id], notes: [CAVEATS[id]] };
    if (flags.length > 0 && evaluated.length === 0 && id === 'red-ci') {
      section.metrics = [
        unavailable('Flagged PRs', reasons[0] ?? 'unavailable'),
        unavailable('Share of merged PRs', reasons[0] ?? 'unavailable', '%'),
      ];
      return section;
    }
    section.metrics = [
      { name: 'Flagged PRs', value: flagged.length },
      { name: 'Share of merged PRs', value: pct(flagged.length, evaluated.length), unit: '%' },
      { name: 'PRs evaluated', value: evaluated.length },
    ];
    if (skipped) {
      section.notes!.push(
        `${skipped} PR(s) not evaluated and left out of the share: ${[...new Set(reasons)].join('; ')}.`,
      );
    }
    const partial = flags.filter((f) => {
      const s = f.signals[id];
      return s.state !== 'skipped' && s.partial;
    }).length;
    if (partial) {
      section.notes!.push(
        `${partial} PR(s) evaluated partially: merged less than ${opts.windowDays} days ago, checked against the PRs that followed so far.`,
      );
    }
    if (id === 'red-ci') {
      const other = flags.filter((f) => f.otherRedCi.length);
      const byWf = new Map<string, number>();
      for (const f of other)
        for (const e of new Set(f.otherRedCi.map((x) => x.by))) byWf.set(e, (byWf.get(e) ?? 0) + 1);
      section.notes!.push(
        other.length
          ? `Informational, not flagged (non-gating workflows red): ${other.length} PR(s): ${[...byWf].map(([w, n]) => `${w} ${n}`).join(', ')}.`
          : 'Informational, not flagged (non-gating workflows red): none.',
      );
    }
    section.tables = [
      {
        title: 'Flagged PRs',
        columns: ['PR', 'Task', 'Title', 'Linked by'],
        rows: flagged.map((f) => {
          const s = f.signals[id];
          let ev = s.state === 'flagged' ? s.evidence.map((e) => `${e.by} (${e.detail})`).join('; ') : '';
          if (s.state === 'flagged' && s.partial) {
            ev += ` [followed for ${s.partial.observedDays} of ${s.partial.windowDays} days]`;
          }
          return [`#${f.number}`, f.taskId, f.title, ev];
        }),
      },
    ];
    return section;
  });
  return {
    title: 'Quality after merge',
    notes: [
      `Window: ${opts.windowDays} days (used by the shared-files signal; a PR merged less than ${opts.windowDays} days ago is evaluated against the PRs that followed so far and marked partial).`,
      `Gating workflows: ${(opts.gatingWorkflows ?? DEFAULT_GATING_WORKFLOWS).join(', ')} (only a red run of these flags the red-CI signal; other red workflows are informational).`,
      `Merged PRs examined: ${flags.length}. The four signals are reported separately and never combined into one score.`,
      ...sourceNotes,
    ],
    sections,
  };
}

/** `quality.gating_workflows` from the factory's config.yml (default `[CI]`). */
export function gatingWorkflows(factory: string): string[] {
  return loadConfig(path.join(factory, 'config.yml')).quality.gating_workflows;
}

/** Reads git and gh, and returns the per-PR flags plus notes about unavailable sources. */
export async function readQuality(
  opts: QualityOptions & ReadOptions,
): Promise<{ ok: true; flags: PrFlags[]; notes: string[] } | { ok: false; unavailable: string }> {
  const commits = await readCommits(opts);
  if (!commits.ok) return commits;
  const prs = await readMergedPrs(opts);
  const ci = await readCiRuns(opts);
  const input: QualityInput = {
    commits: commits.data,
    prs: prs.ok ? prs.data : null,
    prsUnavailable: prs.ok ? undefined : prs.unavailable,
    ciRuns: ci.ok ? ci.data : null,
    ciUnavailable: ci.ok ? undefined : ci.unavailable,
  };
  const notes: string[] = [];
  if (!prs.ok) notes.push(`gh unavailable (${prs.unavailable}): PRs are read from git history only.`);
  if (!ci.ok) notes.push(`CI runs unavailable: ${ci.unavailable}.`);
  return { ok: true, flags: computeFlags(input, opts), notes };
}

/** Reusable by the review-quality report: the flags for every merged PR. */
export async function prQualityFlags(opts: QualityOptions & ReadOptions): Promise<PrFlags[]> {
  const r = await readQuality(opts);
  return r.ok ? r.flags : [];
}
