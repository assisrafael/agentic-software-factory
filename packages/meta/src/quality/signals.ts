// The four "not good enough" link signals for merged PRs. Each is decided on its own; they are never combined.
import { taskIdFor } from '../data/git/index.ts';
import type { CiRun, Commit, MergedPr } from '../data/git/index.ts';

export const SIGNALS = ['revert', 'shared-files', 'fix-wording', 'red-ci'] as const;
export type SignalId = (typeof SIGNALS)[number];

/** One merged PR as the signals see it: git history first, enriched by `gh` when available. */
export interface PrRecord {
  number: number;
  sha: string;
  date: string;
  title: string;
  /** Title and body text searched for fix wording and references. */
  text: string;
  files: string[];
  taskId: string | null;
}

export interface Evidence {
  /** The later PR or commit that links back (`#14`, or a short sha). */
  by: string;
  detail: string;
}

/** A window that was not yet fully observed when the report ran. */
export interface PartialWindow {
  observedDays: number;
  windowDays: number;
}

export type SignalState =
  | { state: 'flagged'; evidence: Evidence[]; partial?: PartialWindow }
  | { state: 'clear'; partial?: PartialWindow }
  /** Not evaluated for this PR (too young for the window, or the data is unavailable). */
  | { state: 'skipped'; reason: string };

export interface PrFlags {
  number: number;
  title: string;
  taskId: string | null;
  mergedAt: string;
  signals: Record<SignalId, SignalState>;
  /** Red runs of workflows that do not gate a merge: informational, never a flag. */
  otherRedCi: Evidence[];
}

export interface QualityInput {
  commits: Commit[];
  /** null when `gh` is unavailable. */
  prs: MergedPr[] | null;
  /** Reason when `prs` is null. */
  prsUnavailable?: string;
  /** null when CI runs could not be read. */
  ciRuns: CiRun[] | null;
  ciUnavailable?: string;
}

export interface QualityOptions {
  windowDays: number;
  now: Date;
  /** Workflows whose red run flags a PR. Default `['CI']`. */
  gatingWorkflows?: string[];
}

export const DEFAULT_GATING_WORKFLOWS = ['CI'];

const DAY_MS = 86_400_000;
const FIX_WORDING = /\b(fix(es|ed|ing)?|hotfix|regress(ion|ions|ed)?|bug ?fix)\b/i;
const RED = new Set(['failure', 'timed_out', 'startup_failure']);

const t = (d: string) => Date.parse(d);

/** `(#12)` at the end of a squash subject, or `Merge pull request #12`. */
export function prNumberOf(subject: string): number | null {
  const m = subject.match(/\(#(\d+)\)\s*$/) ?? subject.match(/^Merge pull request #(\d+)/);
  return m ? Number(m[1]) : null;
}

const namesPr = (text: string, n: number) => new RegExp(`(?<![\\w/])#${n}(?!\\d)`).test(text);
const namesTask = (text: string, id: string) => new RegExp(`(?<![\\w-])${id}(?![\\w-])`).test(text);
const sameSha = (a: string, b: string) => a.length >= 7 && b.length >= 7 && (a.startsWith(b) || b.startsWith(a));

/** Merged PRs, oldest first. The git history is the base; `gh` adds files, bodies and task ids. */
export function buildRecords(input: QualityInput): PrRecord[] {
  const ghBySha = new Map<string, MergedPr>();
  const ghByNumber = new Map<number, MergedPr>();
  for (const p of input.prs ?? []) {
    ghByNumber.set(p.number, p);
    if (p.mergeCommit) ghBySha.set(p.mergeCommit, p);
  }
  const out: PrRecord[] = [];
  const seen = new Set<number>();
  for (const c of input.commits) {
    const number = prNumberOf(c.subject);
    if (number === null || seen.has(number)) continue;
    seen.add(number);
    const gh = ghByNumber.get(number) ?? ghBySha.get(c.sha);
    out.push({
      number,
      sha: c.sha,
      date: c.date,
      title: gh?.title ?? c.subject,
      text: [c.subject, c.body, gh?.title, gh?.body].filter(Boolean).join('\n'),
      files: gh?.files.length ? gh.files : c.files,
      taskId: gh?.taskId ?? taskIdFor('', c.subject) ?? taskIdFor('', c.body),
    });
  }
  return out.sort((a, b) => t(a.date) - t(b.date));
}

const shortSha = (s: string) => s.slice(0, 7);

function revertEvidence(pr: PrRecord, later: Commit[]): Evidence[] {
  const ev: Evidence[] = [];
  for (const c of later) {
    const reverts = /^revert\b/i.test(c.subject) || /this reverts commit/i.test(c.body);
    if (!reverts) continue;
    const text = `${c.subject}\n${c.body}`;
    const own = prNumberOf(c.subject);
    const named = [...text.matchAll(/#(\d+)/g)].some((m) => Number(m[1]) === pr.number && Number(m[1]) !== own);
    const bySha = [...c.body.matchAll(/reverts commit ([0-9a-f]{7,40})/gi)].some((m) => sameSha(m[1]!, pr.sha));
    if (named || bySha) ev.push({ by: shortSha(c.sha), detail: c.subject });
  }
  return ev;
}

function fixEvidence(pr: PrRecord, later: Commit[], laterPrs: Map<string, PrRecord>): Evidence[] {
  const ev: Evidence[] = [];
  for (const c of later) {
    const own = laterPrs.get(c.sha);
    const text = own ? own.text : `${c.subject}\n${c.body}`;
    if (!FIX_WORDING.test(text)) continue;
    const ownNumber = own?.number ?? prNumberOf(c.subject);
    const byNumber = [...text.matchAll(/#(\d+)/g)].some(
      (m) => Number(m[1]) === pr.number && Number(m[1]) !== ownNumber,
    );
    const byTask = pr.taskId !== null && namesTask(text, pr.taskId);
    if (byNumber || byTask) ev.push({ by: own ? `#${own.number}` : shortSha(c.sha), detail: c.subject });
  }
  return ev;
}

function ciState(
  pr: PrRecord,
  runs: CiRun[] | null,
  why: string | undefined,
  gating: string[],
): { signal: SignalState; other: Evidence[] } {
  if (!runs) return { signal: { state: 'skipped', reason: why ?? 'CI runs unavailable' }, other: [] };
  const mine = runs.filter((r) => sameSha(r.headSha, pr.sha) && t(r.createdAt) >= t(pr.date));
  if (!mine.length) return { signal: { state: 'skipped', reason: 'no CI run found for the merge commit' }, other: [] };
  // the first run of each workflow after the merge
  const first = new Map<string, CiRun>();
  for (const r of [...mine].sort((a, b) => t(a.createdAt) - t(b.createdAt))) {
    if (!first.has(r.workflow)) first.set(r.workflow, r);
  }
  const red = [...first.values()].filter((r) => r.conclusion !== null && RED.has(r.conclusion));
  const ev = (r: CiRun) => ({ by: r.workflow, detail: `${r.conclusion} on ${shortSha(r.headSha)}` });
  const gate = red.filter((r) => gating.includes(r.workflow));
  const other = red.filter((r) => !gating.includes(r.workflow)).map(ev);
  if (gate.length) return { signal: { state: 'flagged', evidence: gate.map(ev) }, other };
  if (![...first.keys()].some((w) => gating.includes(w)) && !other.length) {
    return { signal: { state: 'skipped', reason: 'no gating workflow run found for the merge commit' }, other };
  }
  return { signal: { state: 'clear' }, other };
}

export function computeFlags(input: QualityInput, opts: QualityOptions): PrFlags[] {
  const records = buildRecords(input);
  const bySha = new Map(records.map((r) => [r.sha, r]));
  const commits = [...input.commits].sort((a, b) => t(a.date) - t(b.date));
  const windowMs = opts.windowDays * DAY_MS;

  return records.map((pr) => {
    const when = t(pr.date);
    const later = commits.filter((c) => t(c.date) > when && c.sha !== pr.sha);

    const revert = revertEvidence(pr, later);
    const fix = fixEvidence(pr, later, bySha);

    let shared: SignalState;
    {
      const age = Math.max(0, opts.now.getTime() - when);
      const partial: PartialWindow | undefined =
        age < windowMs ? { observedDays: Math.floor(age / DAY_MS), windowDays: opts.windowDays } : undefined;
      const mine = new Set(pr.files);
      const ev: Evidence[] = [];
      for (const other of records) {
        if (other.number === pr.number || t(other.date) <= when || t(other.date) - when > windowMs) continue;
        const common = other.files.filter((f) => mine.has(f));
        if (common.length) ev.push({ by: `#${other.number}`, detail: common.join(', ') });
      }
      shared = ev.length ? { state: 'flagged', evidence: ev, partial } : { state: 'clear', partial };
    }
    const ci = ciState(pr, input.ciRuns, input.ciUnavailable, opts.gatingWorkflows ?? DEFAULT_GATING_WORKFLOWS);

    return {
      number: pr.number,
      title: pr.title,
      taskId: pr.taskId,
      mergedAt: pr.date,
      signals: {
        revert: revert.length ? { state: 'flagged', evidence: revert } : { state: 'clear' },
        'shared-files': shared,
        'fix-wording': fix.length ? { state: 'flagged', evidence: fix } : { state: 'clear' },
        'red-ci': ci.signal,
      },
      otherRedCi: ci.other,
    };
  });
}
