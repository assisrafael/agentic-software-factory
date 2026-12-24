// `dispatch trace <task>`: the chain from requirement to merge for one task (guardrails gap 9). It joins the project
// goal and the task's acceptance criteria, the branch, PR and CI state, each review round (core's review parser),
// the commits with their Factory-Task trailers, the merge, the runs with models and tokens (events.jsonl) and the
// people who acted. Read-only. A part that cannot be found is listed under `missing`; nothing is invented.

import fs from 'node:fs';
import { parseReview, redact } from '@software-factory/core';
import type { ReviewRound } from '@software-factory/core';
import { WITH_GARDENER, EVENTS, findTask, repoOf } from './lib.ts';
import { findingsOfText, formatCounts, formatFinding } from './findings-view.ts';
import type { FindingsRun } from '@software-factory/core';
import { runSync } from './cli-sync.ts';
import { forgeFor, forgeName } from './forge/index.ts';
import type { PrMergeInfo } from './forge/index.ts';
import type { Task } from './lib.ts';

export interface TraceCommit {
  sha: string;
  subject: string;
  /** Values of the `Factory-Task` trailer, empty when the commit has none. */
  factoryTask: string[];
}

export interface TraceRun {
  role: string;
  at: number;
  seconds: number | null;
  models: string[];
  tokensIn: number;
  tokensOut: number;
  isError?: boolean;
  subtype?: string | null;
  result?: string | null;
  permissionDenials?: string[];
  costUsd?: number | null;
}

export interface Trace {
  task: string;
  title: string;
  status: string;
  doneVia: string | null;
  project: { id: string; title: string; goal: string } | null;
  acceptance: string[];
  repo: string | null;
  branch: string | null;
  baseSha: string | null;
  pr: { url: string; state: string | null } | null;
  ci: { state: string | null; rounds: number };
  reviews: { round: number | null; date: string; source: string; verdict: string; mustFix: number }[];
  commits: TraceCommit[];
  merge: { sha: string; by: string | null } | null;
  runs: TraceRun[];
  totals: { in: number; out: number; usd: number };
  people: string[];
  /** audit tasks only: the lens, the counts and every audit run with its findings */
  audit?: { lens: string | null; counts: string; runs: FindingsRun[] };
  /** What the trace could not find, one phrase each. */
  missing: string[];
}

export interface TraceDeps {
  /** `git -C <repo> ...`, throws when the call fails. */
  git: (repo: string, args: string[]) => string;
  /** The pull request's state and merge commit, or null when unavailable. */
  pr: (url: string, repo: string | undefined) => PrMergeInfo | null | Promise<PrMergeInfo | null>;
  /** The forge's name for a repository; GitHub when not given. */
  forge?: (repo: string | undefined) => string;
  eventsFile: string;
}

const section = (text: string, heading: string): string => {
  const m = new RegExp(`^## ${heading}[ \\t]*$`, 'mi').exec(text);
  if (!m) return '';
  const rest = text.slice(m.index + m[0].length);
  const end = rest.search(/\n## /);
  return (end === -1 ? rest : rest.slice(0, end)).trim();
};

const bullets = (s: string): string[] =>
  s
    .split('\n')
    .map((l) => /^\s*(?:[-*]|\d+\.)\s+(?:\[[ xX]\]\s+)?(.*\S)\s*$/.exec(l)?.[1])
    .filter((x): x is string => !!x);

type Ev = Record<string, unknown> & { t: number; type: string };

function eventsOf(name: string, file: string): Ev[] {
  let lines: string[];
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
      /* torn line */
    }
  }
  return out;
}

const SEP = '\x1f';
function commitsOf(deps: TraceDeps, repo: string, base: string, branch: string): TraceCommit[] | null {
  for (const tip of [branch, `origin/${branch}`]) {
    try {
      const out = deps.git(repo, [
        'log',
        '--reverse',
        `--format=%H${SEP}%s${SEP}%(trailers:key=Factory-Task,valueonly,separator=%x2c)`,
        `${base}..${tip}`,
      ]);
      return out
        .split('\n')
        .filter(Boolean)
        .map((l) => {
          const [sha = '', subject = '', trailer = ''] = l.split(SEP);
          return {
            sha,
            subject,
            factoryTask: trailer
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean),
          };
        });
    } catch {
      /* try the next ref */
    }
  }
  return null;
}

export async function traceTask(t: Task, deps: TraceDeps, repoPath: string | undefined = undefined): Promise<Trace> {
  const text = fs.readFileSync(t.file, 'utf8');
  const fm = t.fm;
  const str = (k: string): string | null => (fm[k] === undefined || fm[k] === '' ? null : String(fm[k]));
  const missing: string[] = [];

  let project: Trace['project'] = null;
  if (t.project) {
    const goal = section(fs.readFileSync(t.project.file, 'utf8'), 'Goal');
    project = { id: t.project.id, title: t.project.title, goal };
    if (!goal) missing.push('project goal');
  } else missing.push('project (ad hoc task)');

  const acceptance = bullets(section(text, 'Acceptance criteria'));
  if (!acceptance.length) missing.push('acceptance criteria');

  const repo = str('repo');
  const branch = str('branch');
  const baseSha = str('base_sha');
  if (!branch) missing.push('branch');

  const rounds: ReviewRound[] = parseReview(text);
  const reviews = rounds.map((r) => ({
    round: r.round,
    date: r.date,
    source: r.source,
    verdict: r.verdict,
    mustFix: r.findings.filter((f) => f.severity === 'must-fix').length,
  }));
  if (!reviews.length) missing.push('review rounds');

  let commits: TraceCommit[] = [];
  const where = repoPath ?? repo ?? undefined;
  if (where && branch && baseSha) {
    const c = commitsOf(deps, where, baseSha, branch);
    if (c) commits = c;
    else missing.push('commits (branch not found in the repo)');
  } else missing.push('commits (no repo, branch or base_sha)');

  const prUrl = str('pr');
  const forge = deps.forge?.(where) ?? 'GitHub';
  let pr: Trace['pr'] = null;
  let merge: Trace['merge'] = null;
  const people: string[] = [];
  if (!prUrl) missing.push('pull request');
  else {
    const info = await deps.pr(prUrl, where);
    pr = { url: prUrl, state: info?.state ?? null };
    if (info?.mergeCommit?.oid) merge = { sha: info.mergeCommit.oid, by: info.mergedBy?.login ?? null };
    if (!info) missing.push(`pull request state (${forge === 'GitHub' ? 'gh' : forge} unavailable)`);
  }
  if (!merge && String(fm.status) === 'done' && prUrl) missing.push('merge commit');
  if (!merge && String(fm.status) !== 'done') missing.push('merge (not merged yet)');

  const ci = { state: str('ci_state'), rounds: Number(fm.ci_round) || 0 };
  if (!ci.state) missing.push('CI state');

  const runs: TraceRun[] = [];
  const events = eventsOf(t.name, deps.eventsFile);
  for (const e of events) {
    if (!e.type.endsWith('_finished')) continue;
    const u = (e.usage ?? null) as null | {
      models?: string[];
      in?: number;
      out?: number;
      is_error?: boolean;
      subtype?: string | null;
      result?: string | null;
      permission_denials?: string[];
      cost_usd?: number | null;
    };
    runs.push({
      role: e.type.replace(/_finished$/, '').replace('worker', 'builder'),
      at: e.t,
      seconds: typeof e.wall_ms === 'number' ? Math.round(e.wall_ms / 1000) : null,
      models: u?.models ?? [],
      tokensIn: u?.in ?? 0,
      tokensOut: u?.out ?? 0,
      ...(u?.is_error !== undefined ? { isError: u.is_error } : {}),
      ...(u?.subtype ? { subtype: u.subtype } : {}),
      ...(u?.result != null ? { result: u.result } : {}),
      ...(u?.permission_denials?.length ? { permissionDenials: u.permission_denials } : {}),
      ...(typeof u?.cost_usd === 'number' ? { costUsd: u.cost_usd } : {}),
    });
  }
  if (!runs.length) missing.push('agent runs (no events)');
  const totals = runs.reduce(
    (a, r) => ({ in: a.in + r.tokensIn, out: a.out + r.tokensOut, usd: a.usd + (r.costUsd ?? 0) }),
    { in: 0, out: 0, usd: 0 },
  );

  if (t.project) {
    const ptext = fs.readFileSync(t.project.file, 'utf8');
    const line = ptext.match(/^- .*(?:status: planning|change approved).*$/m)?.[0];
    if (line) people.push(`project approved by a person (project approve): ${line.slice(2).trim()}`);
  }
  for (const e of events)
    if (e.type === 'done' && e.via === 'done_by_hand') people.push('task closed by a person (task done)');
  if (fm.human_merge || fm.human_hold)
    people.push(`PR held for a human merge (${str('human_hold') || 'protected path'})`);
  if (str('done_via') === 'merged_by_person') people.push(`PR merged by ${merge?.by ?? 'a person'} on ${forge}`);

  return {
    task: t.name,
    title: t.title,
    status: String(fm.status ?? ''),
    doneVia: str('done_via'),
    project,
    acceptance,
    repo,
    branch,
    baseSha,
    pr,
    ci,
    reviews,
    commits,
    merge,
    runs,
    totals,
    people,
    ...(findingsOfText(text) ? { audit: auditOf(text) } : {}),
    missing,
  };
}

function auditOf(text: string): NonNullable<Trace['audit']> {
  const f = findingsOfText(text)!;
  return {
    lens: f.lens,
    counts: formatCounts(f.counts),
    runs: f.runs.map((r) => ({
      ...r,
      findings: r.findings.map((x) => ({ ...x, evidence: redact(x.evidence), fix: redact(x.fix) })),
    })),
  };
}

export const realDeps = (): TraceDeps => ({
  git: (repo, args) => runSync('git', ['-C', repo, ...args], { stderr: 'ignore' }).trim(),
  pr: (url, repo) => forgeFor(repo).mergeInfo(url),
  forge: forgeName,
  eventsFile: EVENTS,
});

const k = (n: number): string => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));

export function formatTrace(r: Trace): string {
  const out: string[] = [`${r.task}: ${r.title}`, `status: ${r.status}${r.doneVia ? ` (done via ${r.doneVia})` : ''}`];
  out.push('', `project: ${r.project ? `${r.project.id} ${r.project.title}` : '-'}`);
  if (r.project?.goal) out.push(`goal: ${r.project.goal.replace(/\s+/g, ' ')}`);
  out.push('', 'acceptance criteria:', ...(r.acceptance.length ? r.acceptance.map((a) => `  - ${a}`) : ['  -']));
  out.push('', `repo: ${r.repo ?? '-'}  branch: ${r.branch ?? '-'}  base: ${r.baseSha?.slice(0, 7) ?? '-'}`);
  out.push(`PR: ${r.pr ? `${r.pr.url}${r.pr.state ? ` (${r.pr.state})` : ''}` : '-'}`);
  out.push(`CI: ${r.ci.state ?? '-'}, ${r.ci.rounds} failed round${r.ci.rounds === 1 ? '' : 's'}`);
  out.push('', 'reviews:');
  if (!r.reviews.length) out.push('  -');
  for (const v of r.reviews)
    out.push(`  round ${v.round ?? '?'} ${v.date} ${v.source}: ${v.verdict || 'no verdict'}, ${v.mustFix} must-fix`);
  out.push('', 'commits:');
  if (!r.commits.length) out.push('  -');
  for (const c of r.commits)
    out.push(`  ${c.sha.slice(0, 7)} ${c.subject}  [Factory-Task: ${c.factoryTask.join(',') || 'none'}]`);
  out.push('', `merge: ${r.merge ? `${r.merge.sha.slice(0, 7)}${r.merge.by ? ` by ${r.merge.by}` : ''}` : '-'}`);
  out.push('', 'runs:');
  if (!r.runs.length) out.push('  -');
  for (const u of r.runs) {
    const cost = typeof u.costUsd === 'number' ? `, $${u.costUsd.toFixed(2)}` : '';
    const err = u.isError ? `, ERROR${u.subtype ? ` (${u.subtype})` : ''}` : '';
    out.push(
      `  ${u.role} ${u.seconds ?? '?'}s: ${u.models.join(',') || 'unknown model'}, ${k(u.tokensIn)} in / ${k(u.tokensOut)} out${cost}${err}`,
    );
    if (u.permissionDenials?.length) out.push(`    permission denials: ${u.permissionDenials.join('; ')}`);
    if (u.result) out.push(`    result: ${u.result.replace(/\s+/g, ' ').slice(0, 200)}`);
  }
  if (r.runs.length)
    out.push(`  total: ${k(r.totals.in)} in / ${k(r.totals.out)} out, ${'$' + r.totals.usd.toFixed(2)}`);
  if (r.audit) {
    out.push('', `audit: ${r.audit.lens ?? '-'}, ${r.audit.counts}`);
    for (const a of r.audit.runs) {
      out.push(
        `  audit run ${a.run} (${a.date})${a.lens ? ` - ${a.lens}` : ''}: ${a.findings.length} finding${a.findings.length === 1 ? '' : 's'}`,
      );
      for (const f of a.findings) out.push(...formatFinding(f, '    '));
    }
  }
  out.push('', 'people:', ...(r.people.length ? r.people.map((p) => `  - ${p}`) : ['  -']));
  if (r.missing.length) out.push('', `missing: ${r.missing.join('; ')}`);
  return out.join('\n');
}

/** The trace of a task by name or id; throws for an unknown task. */
export async function traceOf(ref: string | undefined, deps: TraceDeps = realDeps()): Promise<Trace> {
  const t = findTask(String(ref), WITH_GARDENER);
  if (!t) throw new Error(`no task "${ref}"`);
  return traceTask(t, deps, repoOf(t));
}
