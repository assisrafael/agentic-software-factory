// Verdict on a red pull request, from facts alone (no model): infra, flaky, main-red or real. For now it only reports:
// the verdict and its evidence go to a task log line and an event when a task is blocked at the CI round limit.
// `classifyRed` is pure (already-read evidence in, verdict out); the readers below gather the evidence through `gh`.

import { run, runAsync } from './lib.ts';
import { isCodeScanning } from './ci.ts';
import type { Failure } from './ci.ts';

export type Verdict = 'infra' | 'flaky' | 'main-red' | 'real';
/** A failure's identity: the check plus the failing test's name (empty when the log shows no test). */
export type Signature = { check: string; test: string };
export type FailureEvidence = {
  check: string;
  workflow: string;
  /** The failed job's log, or null when it is missing or unreadable. */
  log: string | null;
  /** True when an earlier attempt of the same job on the same commit passed; null when unknown. */
  flipped: boolean | null;
};
export type RedEvidence = {
  failures: FailureEvidence[];
  /** Latest completed run of the same workflow on the base: `read` false when it could not be read. */
  base: { read: boolean; result: 'success' | 'failure' | 'unknown'; failing: Signature[] };
  /** Failing signatures of the other open pull requests. */
  others: { pr: string; failing: Signature[] }[];
  /** Files of this pull request's diff, or null when unreadable. */
  diffFiles: string[] | null;
};
export type Classified = {
  verdict: Verdict;
  signatures: Signature[];
  files: string[];
  fileInDiff: boolean | null;
  flipped: boolean | null;
  baseResult: 'success' | 'failure' | 'unknown';
  otherPrs: string[];
  why: string;
};

const TEST_NAME = /^\s*(?:not ok \d+ - |✖ |FAIL |● )(.+?)(?:\s+\(\d[\d.]*ms\))?\s*$/;
const FILE = /[\w@.\-/]+\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs|py|rs|go|rb|java)\b/g;
const INFRA =
  /\b403\b.{0,60}(?:forbidden|advisor)|(?:forbidden|advisor).{0,60}\b403\b|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|socket hang up|getaddrinfo|network (?:error|is unreachable)|HTTP (?:5\d\d|429)|rate limit exceeded|Service Unavailable|Bad Gateway/i;
const SECURITY = /gitleaks|secret|audit|security|dependency.?review/i;

const rows = (log: string, check: string): string => {
  const lines = log.split('\n');
  const mine = lines.filter((l) => l.split('\t')[0] === check);
  return (mine.length ? mine : lines).join('\n');
};
const text = (log: string, check: string): string =>
  rows(log, check)
    .split('\n')
    .map((l) => {
      const p = l.split('\t');
      return (p.length >= 3 ? p.slice(2).join('\t') : l).replace(/^\S+Z /, '');
    })
    .join('\n');

/** The failing tests named in a failed job's log (`not ok N - name`, `✖ name`). */
export function failureSignatures(log: string, check: string): Signature[] {
  const seen = new Set<string>();
  const out: Signature[] = [];
  for (const l of text(log, check).split('\n')) {
    const m = l.match(TEST_NAME);
    const test = m?.[1]?.trim();
    if (!test || seen.has(test)) continue;
    seen.add(test);
    out.push({ check, test });
  }
  return out;
}

/** Source files named in a failed job's log. */
export function failureFiles(log: string, check: string): string[] {
  const set = new Set<string>();
  for (const f of text(log, check).match(FILE) ?? []) {
    const p = f.replace(/^.*?(?:file:\/\/)/, '').replace(/^\.\//, '');
    if (!p.includes('node_modules')) set.add(p);
  }
  return [...set];
}

const sameSig = (a: Signature, b: Signature): boolean => a.check === b.check && a.test === b.test;
const inDiff = (file: string, diff: string[]): boolean => diff.some((d) => file === d || file.endsWith(`/${d}`));

function one(f: FailureEvidence, ev: RedEvidence): Classified {
  const base = (verdict: Verdict, why: string, extra: Partial<Classified> = {}): Classified => ({
    verdict,
    signatures: [],
    files: [],
    fileInDiff: null,
    flipped: f.flipped,
    baseResult: ev.base.result,
    otherPrs: [],
    why,
    ...extra,
  });
  if (f.log === null || !f.log.trim()) return base('real', 'no readable log');
  const signatures = failureSignatures(f.log, f.check);
  const files = failureFiles(f.log, f.check);
  const security = SECURITY.test(f.check) || SECURITY.test(f.workflow) || isCodeScanning(f.check);
  const infra = INFRA.test(text(f.log, f.check));
  if (infra && (security || !signatures.length)) return base('infra', 'the log shows a non-code error', { files });
  if (security) return base('real', 'a security check failed', { signatures, files });
  const fileInDiff = ev.diffFiles === null ? null : files.some((x) => inDiff(x, ev.diffFiles as string[]));
  const part = { signatures, files, fileInDiff };
  if (!signatures.length) return base('real', 'no failing test could be read from the log', part);
  if (fileInDiff !== false) {
    return base('real', fileInDiff ? 'the failing file is in the diff' : 'the diff could not be read', part);
  }
  if (f.flipped) return base('flaky', 'an earlier attempt of the same job on this commit passed', part);
  if (!ev.base.read) return base('real', 'the base branch could not be read', part);
  const onBase = signatures.every((s) => ev.base.failing.some((b) => sameSig(s, b)));
  const otherPrs = ev.others
    .filter((o) => signatures.every((s) => o.failing.some((b) => sameSig(s, b))))
    .map((o) => o.pr);
  if (onBase || otherPrs.length) {
    return base(
      'main-red',
      onBase ? 'the same check and test fail on the base' : 'the same signature fails on another open PR',
      {
        ...part,
        otherPrs,
      },
    );
  }
  return base('real', 'no match on the base or on other open PRs', part);
}

/** Deterministic verdict. Several failing checks give one verdict only when they all agree; otherwise real. */
export function classifyRed(ev: RedEvidence): Classified {
  if (!ev.failures.length) return one({ check: '', workflow: '', log: null, flipped: null }, ev);
  const all = ev.failures.map((f) => one(f, ev));
  const first = all[0] as Classified;
  if (all.every((c) => c.verdict === first.verdict)) {
    return {
      ...first,
      signatures: all.flatMap((c) => c.signatures),
      files: [...new Set(all.flatMap((c) => c.files))],
      otherPrs: [...new Set(all.flatMap((c) => c.otherPrs))],
    };
  }
  return {
    ...first,
    verdict: 'real',
    why: 'the failing checks do not agree',
    signatures: all.flatMap((c) => c.signatures),
  };
}

/** One line for the task log: the verdict and its evidence. */
export function describeVerdict(c: Classified, failed: Pick<Failure, 'name'>[]): string {
  const sigs = c.signatures.length ? c.signatures.map((s) => `${s.check} :: ${s.test}`).join('; ') : 'none read';
  const yn = (v: boolean | null): string => (v === null ? 'unknown' : v ? 'yes' : 'no');
  return (
    `CI verdict (log only): ${c.verdict} - ${c.why}. checks: ${failed.map((f) => f.name).join(', ') || 'none'}; ` +
    `signatures: ${sigs}; base: ${c.baseResult}; other open PRs with the same signature: ${c.otherPrs.join(', ') || 'none'}; ` +
    `failing file in the diff: ${yn(c.fileInDiff)}; rerun flipped the result: ${yn(c.flipped)}`
  );
}

// ---- Readers: the commands, as one generator so the blocking and the non-blocking driver share the logic ---------------
type Cmd = string[];
type Step<T> = Generator<Cmd, T, string | null>;

const parse = (s: string | null): any => {
  try {
    return s === null ? null : JSON.parse(s);
  } catch {
    return null;
  }
};

function* jobLog(runId: string, check: string): Step<{ log: string | null; sigs: Signature[] }> {
  const log = yield ['run', 'view', runId, '--log-failed'];
  return log === null || !log.trim() ? { log: null, sigs: [] } : { log, sigs: failureSignatures(log, check) };
}

function* gather(pr: string, base: string, failed: Failure[]): Step<RedEvidence> {
  const n = String(pr).match(/(\d+)\s*$/)?.[1] ?? String(pr);
  const failures: FailureEvidence[] = [];
  let baseRead = true;
  let baseResult: 'success' | 'failure' | 'unknown' = 'unknown';
  const baseFailing: Signature[] = [];
  const seenWf = new Set<string>();
  for (const f of failed) {
    let log: string | null = null;
    let flipped: boolean | null = null;
    if (f.runId) {
      const raw = yield ['run', 'view', f.runId, '--log-failed'];
      log = raw === null || !raw.trim() ? null : raw;
      const info = parse(yield ['run', 'view', f.runId, '--json', 'attempt']);
      const attempt = Number(info?.attempt) || 0;
      if (info && attempt > 1) {
        flipped = false;
        for (let a = 1; a < attempt; a++) {
          const jobs = parse(yield ['api', `repos/{owner}/{repo}/actions/runs/${f.runId}/attempts/${a}/jobs`]);
          if (!jobs) flipped = null;
          else if ((jobs.jobs ?? []).some((j: any) => j.name === f.name && j.conclusion === 'success')) flipped = true;
        }
      } else if (info) flipped = false;
    }
    failures.push({ check: f.name, workflow: f.workflow, log, flipped });
    if (!f.workflow || seenWf.has(f.workflow)) {
      if (!f.workflow) baseRead = false;
      continue;
    }
    seenWf.add(f.workflow);
    const list = parse(
      yield [
        'run',
        'list',
        '--workflow',
        f.workflow,
        '--branch',
        base,
        '--status',
        'completed',
        '--limit',
        '1',
        '--json',
        'databaseId,conclusion',
      ],
    );
    const latest = Array.isArray(list) ? list[0] : null;
    if (!latest) baseRead = false;
    else if (latest.conclusion === 'success') baseResult = baseResult === 'failure' ? 'failure' : 'success';
    else {
      baseResult = 'failure';
      const { log: bl } = yield* jobLog(String(latest.databaseId), f.name);
      if (bl === null) baseRead = false;
      else for (const s of failureSignatures(bl, f.name)) baseFailing.push(s);
    }
  }
  // Failing signatures of other open PRs (at most five, to bound the reads)
  const others: RedEvidence['others'] = [];
  const prs = parse(yield ['pr', 'list', '--state', 'open', '--json', 'number,statusCheckRollup', '--limit', '20']);
  let looked = 0;
  for (const o of Array.isArray(prs) ? prs : []) {
    if (String(o.number) === n || looked >= 5) continue;
    const bad = (o.statusCheckRollup ?? []).filter(
      (c: any) =>
        failed.some((f) => f.name === c.name) && ['FAILURE', 'TIMED_OUT'].includes(String(c.conclusion).toUpperCase()),
    );
    const id = String(bad[0]?.detailsUrl ?? '').match(/\/actions\/runs\/(\d+)/)?.[1];
    if (!bad.length || !id) continue;
    looked++;
    const { sigs } = yield* jobLog(id, String(bad[0].name));
    if (sigs.length) others.push({ pr: `#${o.number}`, failing: sigs });
  }
  const diff = yield ['pr', 'diff', n, '--name-only'];
  const diffFiles =
    diff === null
      ? null
      : diff
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean);
  return {
    failures,
    base: { read: baseRead && baseResult !== 'unknown', result: baseResult, failing: baseFailing },
    others,
    diffFiles,
  };
}

/** Read the evidence with blocking `gh` calls (for the blocking dispatcher path). */
export function readEvidence(repo: string, pr: string, base: string, failed: Failure[]): RedEvidence {
  const g = gather(pr, base, failed);
  let r = g.next();
  while (!r.done) {
    let out: string | null;
    try {
      out = run('gh', r.value, { cwd: repo, maxBuffer: 64 * 1024 * 1024, long: r.value[0] === 'run' });
    } catch {
      out = null;
    }
    r = g.next(out);
  }
  return r.value;
}

/** Non-blocking twin of `readEvidence`: same commands in the same order. */
export async function readEvidenceAsync(
  repo: string,
  pr: string,
  base: string,
  failed: Failure[],
): Promise<RedEvidence> {
  const g = gather(pr, base, failed);
  let r = g.next();
  while (!r.done) {
    let out: string | null;
    try {
      out = await runAsync('gh', r.value, { cwd: repo, maxBuffer: 64 * 1024 * 1024, long: r.value[0] === 'run' });
    } catch {
      out = null;
    }
    r = g.next(out);
  }
  return r.value;
}

/** The evidence read can fail as a whole (a throw in a reader): that is real, never a guess. */
export const unreadable = (failed: Failure[]): RedEvidence => ({
  failures: failed.map((f) => ({ check: f.name, workflow: f.workflow, log: null, flipped: null })),
  base: { read: false, result: 'unknown', failing: [] },
  others: [],
  diffFiles: null,
});
