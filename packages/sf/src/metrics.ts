#!/usr/bin/env node
// Metrics report for the software factory task pool, built from .dispatcher/events.jsonl.
//   node dist/metrics.mjs            table + summary (markdown)
//   node dist/metrics.mjs --json     the same numbers as JSON
//   node dist/metrics.mjs <task>     one task's timeline
// The dispatcher also rewrites .dispatcher/metrics.md after every pass, so it can be
// read from the host without node (cat ~/ai-workspace/software-factory-poc/factory-control/.dispatcher/metrics.md);
// it also writes .dispatcher/metrics.tsv, which dist/watch.mjs reads.

import fs from 'node:fs';
import path from 'node:path';
import { WITH_GARDENER, METRICS_MD, STATE, listProjects, loadConfig, taskStore } from './lib.ts';
import { logRecords, parseReview, recordCounts, reviewCounts } from '@software-factory/core';
import { readEventLines } from './prune.ts';
import { isHuman } from './human.ts';
import { projectSpend, projectLimit, projectUsdLimit, usd } from './budget.ts';

interface Usage {
  cost_usd?: number | null;
  in: number;
  cache_read: number;
  cache_create: number;
  out: number;
  turns: number;
  models?: string[];
}
export interface FactoryEvent {
  t: number;
  at: string;
  type: string;
  task: string;
  usage?: Usage;
  wall_ms?: number;
  to?: string;
  reason?: string;
  commits?: number;
  files?: number;
  added?: number;
  removed?: number;
  [key: string]: unknown;
}
interface Tokens {
  usd: number;
  in: number;
  out: number;
  turns: number;
}
export interface Row {
  task: string;
  project: string;
  status: string;
  work_ms: number;
  review_ms: number;
  queue_ms: number | null;
  lead_ms: number | null;
  builder_runs: number;
  review_runs: number;
  rework: number;
  conflicts: number;
  /** Findings in the task's `## Review`, by severity (parsed from the task file). */
  must_fix: number;
  nits: number;
  review_rounds: number;
  /** `assumption:` and `decision:` lines in the task's Log. */
  assumptions: number;
  decisions: number;
  rounds_with_must_fix: number;
  blocked: number;
  builder: Tokens;
  reviewer: Tokens;
  auditor: Tokens;
  audit_runs: number;
  commits: number | null;
  files: number | null;
  added: number | null;
  removed: number | null;
  is_done: boolean;
  human: boolean;
}
export interface Summary {
  tasks: number;
  done: number;
  in_progress: number;
  blocked: number;
  todo: number;
  first_pass_rate: number | null;
  avg_lead_ms: number | null;
  avg_work_ms: number | null;
  avg_review_ms: number | null;
  rework_rounds: number;
  conflicts: number;
  must_fix: number;
  nits: number;
  /** Share of review rounds with at least one must-fix finding; null when there are no rounds. */
  review_yield: number | null;
  tokens_in: number;
  tokens_out: number;
  turns: number;
  cost_usd: number;
  builder_cost_usd: number;
  reviewer_cost_usd: number;
  auditor_cost_usd: number;
  auditor_tokens_in: number;
  auditor_tokens_out: number;
  builder_tokens_in: number;
  builder_tokens_out: number;
  reviewer_tokens_in: number;
  reviewer_tokens_out: number;
  lines_added: number;
  lines_removed: number;
  since: string | null;
}
export interface Metrics {
  rows: Row[];
  summary: Summary;
  events: FactoryEvent[];
}

const recordsOf = (file: string | undefined) => {
  try {
    return recordCounts(logRecords(file ? fs.readFileSync(file, 'utf8') : ''));
  } catch {
    return recordCounts([]);
  }
};
const reviewOf = (file: string | undefined) => {
  try {
    return reviewCounts(parseReview(file ? fs.readFileSync(file, 'utf8') : ''));
  } catch {
    return reviewCounts([]);
  }
};

const warnedArchives = new Set<string>();
const readEvents = (): FactoryEvent[] => {
  const { lines, skipped } = readEventLines();
  const fresh = skipped.filter((f) => !warnedArchives.has(f));
  for (const f of fresh) warnedArchives.add(f);
  if (fresh.length) console.error(`metrics: skipped unreadable event archives: ${fresh.join(', ')}`);
  return lines.map((l) => JSON.parse(l));
};

const dur = (ms: number | null | undefined): string => {
  if (ms == null || Number.isNaN(ms)) return '-';
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m${String(s % 60).padStart(2, '0')}s`;
  return `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}m`;
};
const kfmt = (n: number): string =>
  n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(n);
const sum = (a: (number | null | undefined)[]): number => a.reduce<number>((x, y) => x + (y || 0), 0);
const avg = (a: number[]): number | null => (a.length ? sum(a) / a.length : null);

export function compute(): Metrics {
  const events = readEvents();
  const all_ = taskStore.list(WITH_GARDENER);
  const status = new Map(all_.map((t) => [t.name, String(t.fm.status)]));
  const humans = new Set(all_.filter(isHuman).map((t) => t.name));
  const taskFile = new Map(all_.map((t) => [t.name, t.file]));
  const projectOf = new Map(all_.map((t) => [t.name, t.project ? t.project.id : '-']));
  // Status events for project.md files carry the project's name as subject; those are not tasks. A project
  // that is gone from disk is recognised by its name not having the `<ID>-<number>-<slug>` shape of a task.
  const projectNames = new Set(listProjects().map((p) => p.name));
  const isProjectEvent = (name: string): boolean =>
    !status.has(name) && (projectNames.has(name) || !/^[A-Za-z][A-Za-z0-9]*-\d+/.test(name));
  const names = [...new Set([...status.keys(), ...events.map((e) => e.task).filter((n) => !isProjectEvent(n))])].sort();
  const rows: Row[] = names.map((name) => {
    const ev = events.filter((e) => e.task === name);
    const first = (type: string) => ev.find((e) => e.type === type);
    const all = (type: string) => ev.filter((e) => e.type === type);
    const builders = [...all('worker_finished'), ...all('builder_finished')];
    const reviewers = all('reviewer_finished');
    const auditors = all('auditor_finished');
    const usage = (list: FactoryEvent[]): Usage[] => list.map((e) => e.usage).filter((u): u is Usage => !!u);
    const tok = (list: FactoryEvent[]): Tokens => ({
      usd: sum(usage(list).map((u) => u.cost_usd)),
      in: sum(usage(list).map((u) => u.in + u.cache_read + u.cache_create)),
      out: sum(usage(list).map((u) => u.out)),
      turns: sum(usage(list).map((u) => u.turns)),
    });
    const done = first('done');
    const eligible = first('eligible');
    const started = first('builder_started') ?? first('worker_started');
    const sentBack = all('sent_back');
    const review = reviewOf(taskFile.get(name));
    const records = recordsOf(taskFile.get(name));
    return {
      task: name,
      project: projectOf.get(name) ?? '-',
      status: status.get(name) ?? 'removed',
      work_ms: sum(builders.map((e) => e.wall_ms)),
      review_ms: sum(reviewers.map((e) => e.wall_ms)),
      queue_ms: eligible && started ? started.t - eligible.t : null,
      lead_ms: eligible && done ? done.t - eligible.t : null,
      builder_runs: builders.length,
      review_runs: reviewers.length,
      rework: sentBack.filter((e) => e.reason !== 'conflict').length,
      conflicts: all('conflict').length + sentBack.filter((e) => e.reason === 'conflict').length,
      must_fix: review.mustFix,
      nits: review.nits,
      review_rounds: review.rounds,
      assumptions: records.assumptions,
      decisions: records.decisions,
      rounds_with_must_fix: review.roundsWithMustFix,
      blocked: all('status').filter((e) => e.to === 'blocked').length,
      builder: tok(builders),
      reviewer: tok(reviewers),
      auditor: tok(auditors),
      audit_runs: auditors.length,
      commits: done?.commits ?? null,
      files: done?.files ?? null,
      added: done?.added ?? null,
      removed: done?.removed ?? null,
      is_done: !!done,
      human: humans.has(name),
    };
  });
  // Human tasks are listed (their lead time is the wait for a person) but stay out of the agent figures.
  const agentRows = rows.filter((r) => !r.human);
  const finished = agentRows.filter((r) => r.is_done);
  const total = (f: (r: Row) => number | null): number => sum(agentRows.map(f));
  const summary = {
    tasks: rows.length,
    done: rows.filter((r) => r.is_done).length,
    in_progress: rows.filter((r) => ['doing', 'review'].includes(r.status)).length,
    blocked: rows.filter((r) => r.status === 'blocked').length,
    todo: rows.filter((r) => r.status === 'todo').length,
    first_pass_rate: finished.length ? finished.filter((r) => r.rework === 0).length / finished.length : null,
    avg_lead_ms: avg(finished.map((r) => r.lead_ms).filter((x) => x != null)),
    avg_work_ms: avg(finished.map((r) => r.work_ms)),
    avg_review_ms: avg(finished.map((r) => r.review_ms)),
    rework_rounds: total((r) => r.rework),
    conflicts: total((r) => r.conflicts),
    must_fix: total((r) => r.must_fix),
    nits: total((r) => r.nits),
    review_yield:
      total((r) => r.review_rounds) > 0 ? total((r) => r.rounds_with_must_fix) / total((r) => r.review_rounds) : null,
    tokens_in: total((r) => r.builder.in + r.reviewer.in + r.auditor.in),
    tokens_out: total((r) => r.builder.out + r.reviewer.out + r.auditor.out),
    turns: total((r) => r.builder.turns + r.reviewer.turns + r.auditor.turns),
    cost_usd: total((r) => r.builder.usd + r.reviewer.usd + r.auditor.usd),
    builder_cost_usd: total((r) => r.builder.usd),
    reviewer_cost_usd: total((r) => r.reviewer.usd),
    auditor_cost_usd: total((r) => r.auditor.usd),
    auditor_tokens_in: total((r) => r.auditor.in),
    auditor_tokens_out: total((r) => r.auditor.out),
    builder_tokens_in: total((r) => r.builder.in),
    builder_tokens_out: total((r) => r.builder.out),
    reviewer_tokens_in: total((r) => r.reviewer.in),
    reviewer_tokens_out: total((r) => r.reviewer.out),
    lines_added: total((r) => r.added),
    lines_removed: total((r) => r.removed),
    since: events[0]?.at ?? null,
  };
  return { rows, summary, events };
}

export interface BudgetRow {
  project: string;
  used: number;
  limit: number | null;
  usd?: number;
  limitUsd?: number | null;
}

export function render({ rows, summary: s }: Pick<Metrics, 'rows' | 'summary'>, budgets: BudgetRow[] = []): string {
  const out: string[] = [];
  out.push(`# factory metrics`, '');
  out.push(
    `${s.done}/${s.tasks} done · ${s.in_progress} in progress · ${s.todo} todo · ${s.blocked} blocked${s.since ? ` · since ${s.since.slice(0, 16).replace('T', ' ')}` : ''}`,
    '',
  );
  out.push(
    '| task | project | status | lead | queue | work | review | b/r runs | rework | conflicts | must-fix | nits | assumptions | decisions | turns | tokens in/out (builder) | tokens in/out (reviewer) | cost | commits | files | +/- |',
  );
  out.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const r of rows) {
    out.push(
      `| ${r.task} | ${r.project} | ${r.status}${r.human ? ' (human)' : ''} | ${dur(r.lead_ms)} | ${dur(r.queue_ms)} | ${dur(r.work_ms)} | ${dur(r.review_ms)} | ${r.builder_runs}/${r.review_runs} | ${r.rework} | ${r.conflicts} | ${r.must_fix} | ${r.nits} | ${r.assumptions} | ${r.decisions} | ${r.builder.turns + r.reviewer.turns + r.auditor.turns} | ${kfmt(r.builder.in)}/${kfmt(r.builder.out)} | ${kfmt(r.reviewer.in)}/${kfmt(r.reviewer.out)} | ${usd(r.builder.usd + r.reviewer.usd + r.auditor.usd)} | ${r.commits ?? '-'} | ${r.files ?? '-'} | ${r.added == null ? '-' : `+${r.added}/-${r.removed}`} |`,
    );
  }
  const projects = [...new Set(rows.map((r) => r.project))].sort();
  if (projects.length > 1 || (projects[0] && projects[0] !== '-')) {
    out.push(
      '',
      '## By project',
      '',
      '| project | tasks | done | in progress | todo | blocked | cancelled | work | tokens in/out | cost |',
      '|---|---|---|---|---|---|---|---|---|---|',
    );
    for (const pr of projects) {
      const rs = rows.filter((r) => r.project === pr);
      const n = (st: string): number => rs.filter((r) => r.status === st).length;
      const tin = sum(rs.map((r) => r.builder.in + r.reviewer.in + r.auditor.in));
      const tout = sum(rs.map((r) => r.builder.out + r.reviewer.out + r.auditor.out));
      out.push(
        `| ${pr === '-' ? '(ad hoc)' : pr} | ${rs.length} | ${n('done')} | ${n('doing') + n('review')} | ${n('todo')} | ${n('blocked')} | ${n('cancelled')} | ${dur(sum(rs.map((r) => r.work_ms)))} | ${kfmt(tin)}/${kfmt(tout)} | ${usd(sum(rs.map((r) => r.builder.usd + r.reviewer.usd + r.auditor.usd)))} |`,
      );
    }
  }
  const budgeted = budgets.filter((b) => b.used > 0 || b.limit != null);
  if (budgeted.length) {
    out.push(
      '',
      '## Budget by project',
      '',
      '| project | tokens used | budget | share | cost | max cost | cost share |',
      '|---|---|---|---|---|---|---|',
    );
    for (const b of budgeted) {
      const usdUsed = b.usd ?? 0;
      out.push(
        `| ${b.project} | ${kfmt(b.used)} | ${b.limit == null ? 'unlimited' : kfmt(b.limit)} | ${b.limit == null ? '-' : `${Math.round((b.used / b.limit) * 100)}%`} | ${usd(usdUsed)} | ${b.limitUsd == null ? 'unlimited' : usd(b.limitUsd)} | ${b.limitUsd == null ? '-' : `${Math.round((usdUsed / b.limitUsd) * 100)}%`} |`,
      );
    }
    out.push(
      '',
      "Tokens count input + output of the project's agent runs; cache reads and writes are excluded. Cost is the summed `total_cost_usd` of those runs (cache included).",
    );
  }
  out.push('', '## Summary', '');
  out.push(
    `- First-pass approval (done tasks with no rework): ${s.first_pass_rate == null ? '-' : `${Math.round(s.first_pass_rate * 100)}%`}`,
  );
  out.push(`- Average lead time ${dur(s.avg_lead_ms)} · work ${dur(s.avg_work_ms)} · review ${dur(s.avg_review_ms)}`);
  out.push(
    `- Review findings: ${s.must_fix} must-fix, ${s.nits} nits · review yield (rounds with a must-fix): ${s.review_yield == null ? '-' : `${Math.round(s.review_yield * 100)}%`}`,
  );
  out.push(`- Rework rounds ${s.rework_rounds}, merge conflicts ${s.conflicts}`);
  out.push(
    `- Tokens: builders ${kfmt(s.builder_tokens_in)} in / ${kfmt(s.builder_tokens_out)} out, reviewers ${kfmt(s.reviewer_tokens_in)} in / ${kfmt(s.reviewer_tokens_out)} out, auditors ${kfmt(s.auditor_tokens_in)} in / ${kfmt(s.auditor_tokens_out)} out (input includes cache reads and writes) · ${s.turns} turns`,
  );
  out.push(
    `- Cost: ${usd(s.cost_usd)} (builders ${usd(s.builder_cost_usd)}, reviewers ${usd(s.reviewer_cost_usd)}, auditors ${usd(s.auditor_cost_usd)}), from the \`total_cost_usd\` of each run`,
  );
  out.push(`- Lines changed in done tasks: +${s.lines_added} / -${s.lines_removed}`);
  return out.join('\n') + '\n';
}

// Plain TSV for the host-side dashboard (bash cannot parse the events file):
// name, status, work_ms, review_ms, turns, tokens_in, tokens_out, builder_runs, review_runs, rework, conflicts, lead_ms
export function renderTsv({ rows }: Pick<Metrics, 'rows'>): string {
  return (
    rows
      .map((r) =>
        [
          r.task,
          r.status,
          r.work_ms,
          r.review_ms,
          r.builder.turns + r.reviewer.turns + r.auditor.turns,
          r.builder.in + r.reviewer.in + r.auditor.in,
          r.builder.out + r.reviewer.out + r.auditor.out,
          r.builder_runs,
          r.review_runs,
          r.rework,
          r.conflicts,
          r.lead_ms ?? '',
          (r.builder.usd + r.reviewer.usd + r.auditor.usd).toFixed(4),
        ].join('\t'),
      )
      .join('\n') + '\n'
  );
}

export function budgetRows(defaultMax: number | null, defaultMaxUsd: number | null = null): BudgetRow[] {
  const spend = projectSpend();
  return listProjects().map((p) => ({
    project: p.id,
    used: spend.get(p.id)?.tokens ?? 0,
    limit: projectLimit(p, defaultMax),
    usd: spend.get(p.id)?.usd ?? 0,
    limitUsd: projectUsdLimit(p, defaultMaxUsd),
  }));
}

export function writeMetricsFile(defaultMax: number | null = null, defaultMaxUsd: number | null = null) {
  try {
    fs.mkdirSync(STATE, { recursive: true });
    const data = compute();
    fs.writeFileSync(METRICS_MD, render(data, budgetRows(defaultMax, defaultMaxUsd)));
    fs.writeFileSync(path.join(STATE, 'metrics.tsv'), renderTsv(data));
  } catch {
    /* ignore */
  }
}

export function timeline(name: string, events: FactoryEvent[]): string {
  const rows = events.filter((e) => e.task === name);
  if (!rows.length) return `no events for ${name}\n`;
  const t0 = rows[0]?.t ?? 0;
  return (
    rows
      .map((e) => {
        const { t, at, type, task, usage, ...rest } = e;
        const u = usage
          ? ` ${(usage.models || []).join(',')} turns=${usage.turns} in=${kfmt(usage.in + usage.cache_read + usage.cache_create)} out=${kfmt(usage.out)}`
          : '';
        return `+${dur(t - t0).padEnd(7)} ${type.padEnd(18)} ${JSON.stringify(rest)}${u}`;
      })
      .join('\n') + '\n'
  );
}
