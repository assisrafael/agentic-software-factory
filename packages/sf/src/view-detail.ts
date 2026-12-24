// Read-only details: the overlay facts and buttons of a task, task and project detail, and the trace.

import fs from 'node:fs';
import { parseReview } from '@software-factory/core';
import { findingLocation, findingsOfFile, formatCounts } from './findings-view.ts';
import type { LogRecord, Config } from '@software-factory/core';
import {
  listProjects,
  parseFrontmatter,
  fmtValue,
  listTasks,
  WITH_GARDENER,
  depRefs,
  resolveDep,
  loadConfig,
  taskStore,
} from './lib.ts';
import type { Task, Project } from './lib.ts';
import { readFootprints, blockedBySync } from './overlap.ts';
import { phaseOf, phaseLabel } from './phase.ts';
import { projectSpend, projectLimit, projectUsdLimit, usd, spendBySubject } from './budget.ts';
import { readEventLines } from './prune.ts';
import { showTask } from './taskshow.ts';
import { formatTrace, traceOf } from './trace.ts';
import { isHuman, CHECK_RESULTS } from './human.ts';
import { clean, readText, recordsOf, timelineOf } from './view-format.ts';
import { liveOf, canMarkDone } from './view-live.ts';

// ---------------------------------------------------------------- details (read-only)

const MAX_BODY = 200 * 1024;
// Like clean(), but a body keeps its line breaks and tabs.
const cleanBody = (s: string): string => s.replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '').replace(/\r\n?/g, '\n');

export interface TaskFacts {
  reason: string;
  detail: string;
  rounds: { rework: number; ci: number; conflict: number };
  retries: number;
  tokens: number;
  cost: number | null;
  lastRun: string;
  /** the last Review round: its number, verdict and findings; null when the task has no Review section */
  review: {
    round: number | null;
    verdict: string;
    findings: { severity: string; where: string; text: string }[];
  } | null;
  /** audit tasks only: the lens, the counts line and the findings (latest runs last); null without findings */
  audit: {
    lens: string;
    counts: string;
    findings: { severity: string; where: string; evidence: string; fix: string; validation: string }[];
  } | null;
  /** one entry per recorded agent run, oldest first (the last 20); `round` counts the runs of that role */
  runs: { role: string; round: number; tokens: number; cost: number | null; secs: number | null }[];
  /** the status chip text: `review · awaiting review` */
  chip: string;
  /** the one problem line, '' when the task has no problem */
  problem: string;
  /** set when the latest review differs from the last review block: `latest review failed (round 1 approved earlier)` */
  reviewNote: string;
}

export const OVERLAY_ACTIONS = ['retry', 'review', 'resolve', 'cancel', 'merge', 'pr', 'lastrun'] as const;

const FINISHED = ['done', 'cancelled'];

// Which overlay buttons apply to a task now; the actions themselves check again and refuse.
export function actionsOf(t: Task): string[] {
  const fm = t.fm as Record<string, unknown>;
  const st = String(fm.status ?? '');
  const out: string[] = [];
  const agentTask = !isHuman(t);
  const idle = liveOf(t).length === 0;
  if (agentTask && st === 'blocked' && idle) out.push('retry');
  if (st === 'review' && fm.review_verdict === 'failed' && idle) out.push('review');
  if (st === 'review' && fm.branch && fm.repo && idle) out.push('resolve');
  if (!FINISHED.includes(st) && idle) out.push('cancel');
  if (fm.pr) out.push('pr');
  if (!['todo', ''].includes(st) || fm.rework_round || fm.retries) out.push('lastrun');
  return out;
}

export const PROJECT_ACTIONS = ['approve', 'resume', 'pause', 'close', 'cancel'] as const;

// Which project actions apply to a status; the action itself checks again and refuses.
export function projectActionsOf(p: Project): string[] {
  switch (p.status) {
    case 'draft':
    case 'planning':
      return ['approve'];
    case 'active':
      return ['pause', 'close'];
    case 'paused':
      return ['resume', 'close'];
    default:
      return [];
  }
}

function auditOf(file: string): TaskFacts['audit'] {
  const f = findingsOfFile(file);
  if (!f) return null;
  return {
    lens: clean(f.lens ?? ''),
    counts: formatCounts(f.counts),
    findings: f.runs
      .flatMap((r) => r.findings)
      .slice(0, 50)
      .map((x) => ({
        severity: x.severity,
        where: clean(findingLocation(x)),
        evidence: clean(x.evidence).slice(0, 300),
        fix: clean(x.fix).slice(0, 300),
        validation: clean(
          x.validation.state === 'pending'
            ? 'pending validation'
            : `${x.validation.state}${x.validation.reason ? ` - ${x.validation.reason}` : ''}`,
        ),
      })),
  };
}

function lastReviewOf(file: string): TaskFacts['review'] {
  try {
    const r = parseReview(fs.readFileSync(file, 'utf8')).at(-1);
    if (!r) return null;
    return {
      round: r.round,
      verdict: clean(r.verdict),
      findings: r.findings.slice(0, 30).map((f) => ({
        severity: f.severity,
        where: f.file ? clean(f.line ? `${f.file}:${f.line}` : f.file) : '',
        text: clean(f.text).replace(/\s+/g, ' ').slice(0, 300),
      })),
    };
  } catch {
    return null;
  }
}

// Tokens and cost of each agent run of a task, from the `*_finished` events (read-only).
function runsOf(name: string): TaskFacts['runs'] {
  const out: TaskFacts['runs'] = [];
  try {
    for (const l of readEventLines().lines) {
      let e: {
        task?: string;
        type?: string;
        wall_ms?: number;
        usage?: { in?: number; out?: number; cost_usd?: number | null };
      };
      try {
        e = JSON.parse(l);
      } catch {
        continue;
      }
      if (e.task !== name || !e.usage || !String(e.type).endsWith('_finished')) continue;
      const role = clean(
        String(e.type)
          .replace(/_finished$/, '')
          .replace('worker', 'builder'),
      );
      out.push({
        role,
        round: 0,
        tokens: (e.usage.in || 0) + (e.usage.out || 0),
        cost: typeof e.usage.cost_usd === 'number' ? e.usage.cost_usd : null,
        secs: typeof e.wall_ms === 'number' && e.wall_ms >= 0 ? Math.round(e.wall_ms / 1000) : null,
      });
    }
  } catch {
    /* none */
  }
  const seen = new Map<string, number>();
  for (const r of out) {
    r.round = (seen.get(r.role) ?? 0) + 1;
    seen.set(r.role, r.round);
  }
  return out.slice(-20);
}

// A text cut at a word boundary, with an ellipsis, never mid-word.
export function cutWords(s: string, max: number): string {
  const t = s.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const head = t.slice(0, max);
  const sp = head.lastIndexOf(' ');
  return `${(sp > max / 2 ? head.slice(0, sp) : head).replace(/[\s,;:.-]+$/, '')}…`;
}

// The one problem line of a task (a blocked task, a failed review) and the note on a review that contradicts an
// earlier one. Both are '' for a task with no problem.
export function problemOf(
  fm: Record<string, unknown>,
  last: TaskFacts['review'],
  reason: string,
  detail: string,
): { problem: string; reviewNote: string } {
  const verdict = String(fm.review_verdict ?? '');
  let reviewNote = '';
  if (verdict && last && last.verdict && last.verdict !== verdict) {
    reviewNote = `latest review ${verdict} (round ${last.round ?? '?'} ${last.verdict} earlier)`;
  }
  let problem = '';
  if (fm.status === 'blocked')
    problem = `Blocked: ${cutWords(reason || 'no reason recorded', 80)}${detail ? ` — ${cutWords(detail, 120)}` : ''}`;
  else if (verdict === 'failed') problem = 'Review failed: the reviewer could not record its verdict';
  if (problem && reviewNote) problem = `${problem}; ${reviewNote}`;
  return { problem, reviewNote };
}

export function factsOf(t: Task): TaskFacts {
  const fm = t.fm as Record<string, unknown>;
  const n = (k: string): number => Number(fm[k]) || 0;
  let lastRun = '';
  try {
    const s = showTask(t.name);
    const r = s.last_run;
    if (r) lastRun = clean(`${r.role}${r.is_error ? ' (error)' : ''}: ${cutWords(r.result ?? '', 200)}`);
  } catch {
    /* none */
  }
  const sp = spendBySubject().get(t.name);
  const blocked = fm.status === 'blocked';
  const reason = blocked ? clean(fm.blocked_reason ?? '') : '';
  const detail = blocked ? clean(fm.blocked_detail ?? '').slice(0, 300) : '';
  const review = lastReviewOf(t.file);
  const { problem, reviewNote } = problemOf(fm, review, reason, detail);
  return {
    reason,
    detail,
    chip: '',
    problem,
    reviewNote,
    rounds: { rework: n('rework_round'), ci: n('ci_round'), conflict: n('conflict_round') },
    retries: n('retries'),
    tokens: sp?.tokens ?? 0,
    cost: sp && sp.usd > 0 ? sp.usd : null,
    lastRun,
    review,
    audit: auditOf(t.file),
    runs: runsOf(t.name),
  };
}

// Why a todo task is not running: unfinished dependencies, an overlap with an in-flight task, a paused project
// (and the budget that paused it). Read-only; the overlap comes from the footprints the pass wrote, no git calls.
export function waitsFor(t: Task, tasks: Task[], cfg: Config): string[] {
  if (t.fm.status !== 'todo') return [];
  const out: string[] = [];
  const unmet = depRefs(t).filter((d) => resolveDep(tasks, d)?.fm.status !== 'done');
  if (unmet.length) out.push(`dependencies not done: ${unmet.map((d) => clean(String(d))).join(', ')}`);
  const hold = blockedBySync(t, readFootprints(), cfg);
  if (hold) out.push(`overlaps ${clean(hold.by)} on ${clean(hold.on)}`);
  const p = t.project;
  if (p && p.status === 'paused') {
    const spent = projectSpend().get(p.id);
    const usdLimit = projectUsdLimit(p, cfg.budget.default_max_usd);
    const tokLimit = projectLimit(p, cfg.budget.default_max_tokens);
    const why =
      usdLimit != null && (spent?.usd ?? 0) >= usdLimit
        ? ` (dollar budget reached: ${usd(spent?.usd ?? 0)} of ${usd(usdLimit)})`
        : tokLimit != null && (spent?.tokens ?? 0) >= tokLimit
          ? ` (token budget reached: ${spent?.tokens ?? 0} of ${tokLimit})`
          : '';
    out.push(`project ${clean(p.id)} is paused${why}`);
  }
  return out;
}

type Detail =
  | {
      kind: 'task' | 'project';
      name: string;
      title: string;
      project: string;
      frontmatter: Record<string, string>;
      body: string;
      updated: number;
      /** tasks only: the DONE button shows (an open human task whose dependencies are done) */
      canDone?: boolean;
      /** tasks only: what the task is waiting for (taskPhase) */
      phase?: string;
      /** tasks only: what a todo task waits for (unfinished dependencies, overlap, paused project), [] otherwise */
      waitsFor?: string[];
      /** tasks only: the output line of a failing `check:`, '' when it passes or has none */
      checkFailing?: string;
      /** tasks only: the task's assumptions and decisions (from its Log) */
      records?: LogRecord[];
      /** tasks only: Log lines and events merged oldest first (the last 100) */
      timeline?: { at: number; source: 'event' | 'log'; text: string }[];
      /** tasks only: the facts row (blocked reason, rounds, retries, tokens, cost, last agent run) */
      facts?: TaskFacts;
      /** tasks only: the overlay buttons that apply now (retry, review, resolve, cancel, pr, lastrun) */
      actions?: string[];
      /** projects only: the actions that apply to its status (approve, resume, pause, close) */
      projectActions?: string[];
    }
  | { error: string };

function detail(kind: 'task' | 'project', name: string, title: string, project: string, file: string): Detail {
  let text: string;
  let mtime = 0;
  try {
    text = fs.readFileSync(file, 'utf8');
    mtime = fs.statSync(file).mtimeMs;
  } catch {
    return { error: `cannot read ${kind} "${name}"` };
  }
  const m = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  const frontmatter: Record<string, string> = {};
  for (const [k, v] of Object.entries(m ? parseFrontmatter(`---\n${m[1]}\n---\n`) : {}))
    frontmatter[clean(k)] = clean(fmtValue(v));
  let body = cleanBody(m ? text.slice(m[0].length) : text);
  if (Buffer.byteLength(body) > MAX_BODY)
    body = `${Buffer.from(body)
      .subarray(0, MAX_BODY)
      .toString('utf8')
      .replace(/\uFFFD$/, '')}\n\n[… cut: the file is larger than ${MAX_BODY / 1024} KB]`;
  return {
    kind,
    name: clean(name),
    title: clean(title),
    project: clean(project),
    frontmatter,
    body,
    updated: Math.floor(mtime),
  };
}

const plainName = (q: unknown): q is string =>
  typeof q === 'string' &&
  q.length > 0 &&
  q.length <= 200 &&
  /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(q) &&
  !q.includes('..');

// One task by full name or unique prefix (an id such as SF-0042), only among the tasks listTasks knows.
export function taskDetail(query: unknown): Detail {
  if (!plainName(query)) return { error: `not a task name: "${clean(query)}"` };
  const tasks = taskStore.list(WITH_GARDENER);
  const q = query.toLowerCase();
  let hits = tasks.filter((t: Task) => t.name.toLowerCase() === q);
  if (!hits.length) hits = tasks.filter((t: Task) => t.name.toLowerCase().startsWith(q));
  if (!hits.length) return { error: `no task "${query}"` };
  if (hits.length > 1) return { error: `"${query}" is ambiguous: ${hits.map((t: Task) => t.name).join(', ')}` };
  const t = hits[0] as Task;
  const d = detail('task', t.name, t.title, t.project ? t.project.id : '', t.file);
  if ('error' in d) return d;
  d.records = recordsOf(t.file);
  d.timeline = timelineOf(t.name, t.file);
  d.phase = phaseLabel(phaseOf(t, { tasks, cfg: loadConfig() }));
  d.waitsFor = waitsFor(t, tasks, loadConfig());
  d.canDone = canMarkDone(t, tasks);
  d.checkFailing = d.canDone ? failingCheck(t) : '';
  d.facts = factsOf(t);
  d.facts.chip = d.phase ? `${String(t.fm.status ?? '')} · ${d.phase}` : String(t.fm.status ?? '');
  d.actions = actionsOf(t);
  return d;
}

// The Trace section, read on demand (it runs git and gh, so taskDetail does not).
export async function traceText(query: unknown): Promise<{ trace: string } | { error: string }> {
  if (!plainName(query)) return { error: `not a task name: "${clean(query)}"` };
  try {
    return { trace: formatTrace(await traceOf(String(query))) };
  } catch (e) {
    return { error: clean((e as Error).message) };
  }
}

function failingCheck(t: Task): string {
  if (!t.fm.check) return '';
  try {
    const r = JSON.parse(readText(CHECK_RESULTS));
    return t.name in r ? clean(r[t.name]) || 'failed' : '';
  } catch {
    return '';
  }
}

// One project.md by id or folder name.
export function projectDetail(query: unknown): Detail {
  if (!plainName(query)) return { error: `not a project id or name: "${clean(query)}"` };
  const q = query.toLowerCase();
  const ps = listProjects();
  const p = ps.find((x: Project) => x.id.toLowerCase() === q) ?? ps.find((x: Project) => x.name.toLowerCase() === q);
  if (!p) return { error: `no project "${query}"` };
  const d = detail('project', p.name, p.title, p.id, p.file);
  if ('error' in d) return d;
  d.projectActions = projectActionsOf(p);
  return d;
}
