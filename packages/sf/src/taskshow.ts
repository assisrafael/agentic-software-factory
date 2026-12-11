// `dispatch task show <task>` and `dispatch task logs <task>`: why a task is blocked and what its last agent did,
// without reading `.out.json` by hand. Read-only. Output text passes through redact().

import fs from 'node:fs';
import path from 'node:path';
import { redact } from '@software-factory/core';
import {
  WITH_GARDENER,
  AGENT_KINDS,
  EVENTS,
  LOGS,
  isAlive,
  loadConfig,
  readRecord,
  worktreeOf,
  taskStore,
} from './lib.ts';
import { runSync } from './cli-sync.ts';
import { ensureOut, transcriptsOf } from './agents/run.ts';
import { findingsOfText, formatCounts, formatFinding } from './findings-view.ts';
import type { FindingsRun } from '@software-factory/core';
import { phaseLabel, phaseOf, readPrStates } from './phase.ts';

type Ev = Record<string, unknown> & { t: number; type: string };
interface UsageLike {
  is_error?: boolean;
  subtype?: string | null;
  result?: string | null;
  permission_denials?: string[];
  cost_usd?: number | null;
}

export interface LastRun {
  role: string;
  at: number;
  result: string | null;
  is_error: boolean | null;
  subtype: string | null;
  permission_denials: string[];
  cost_usd: number | null;
}

export interface TaskShow {
  task: string;
  status: string;
  phase: string | null;
  blocked_reason: string | null;
  blocked_log: string | null;
  rounds: { rework: number; ci: number; conflict: number; merge_attempts: number; retries: number };
  pr: { url: string; state: string | null } | null;
  ci_state: string | null;
  live_agents: { kind: string; pid: number | null }[];
  worktree: { path: string; exists: boolean; dirty: number | null };
  last_run: LastRun | null;
  /** audit tasks only: the lens, the counts and every run with its findings */
  audit?: { lens: string | null; counts: string; runs: FindingsRun[] };
}

function eventsOf(name: string, file: string): Ev[] {
  const out: Ev[] = [];
  let lines: string[] = [];
  try {
    lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
  } catch {
    return out;
  }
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

export function lastRunOf(name: string, eventsFile = EVENTS): LastRun | null {
  const fin = eventsOf(name, eventsFile).filter((e) => e.type.endsWith('_finished'));
  const e = fin[fin.length - 1];
  if (!e) return null;
  const u = (e.usage ?? {}) as UsageLike;
  return {
    role: e.type.replace(/_finished$/, '').replace('worker', 'builder'),
    at: e.t,
    result: u.result ?? null,
    is_error: typeof u.is_error === 'boolean' ? u.is_error : null,
    subtype: u.subtype ?? null,
    permission_denials: u.permission_denials ?? [],
    cost_usd: typeof u.cost_usd === 'number' ? u.cost_usd : null,
  };
}

/** The last `## Log` line that mentions the block, or null. */
export function blockedLogLine(text: string): string | null {
  const idx = text.indexOf('\n## Log');
  if (idx === -1) return null;
  const lines = text
    .slice(idx)
    .split('\n')
    .filter((l) => /^- \d{4}-\d{2}-\d{2} /.test(l) && /block/i.test(l));
  return lines.length ? lines[lines.length - 1]!.slice(2) : null;
}

const redactRuns = (runs: FindingsRun[]): FindingsRun[] =>
  runs.map((r) => ({
    ...r,
    findings: r.findings.map((f) => ({ ...f, evidence: redact(f.evidence), fix: redact(f.fix) })),
  }));

export function showTask(ref: string | undefined): TaskShow {
  const t = taskStore.find(String(ref), WITH_GARDENER);
  if (!t) throw new Error(`no task "${ref}"`);
  const cfg = loadConfig();
  const fm = t.fm;
  const n = (k: string): number => Number(fm[k]) || 0;
  const text = fs.readFileSync(t.file, 'utf8');
  const prUrl = fm.pr ? String(fm.pr) : null;
  const prStates = readPrStates();
  const ps = prStates[t.name] as unknown;
  const prState =
    ps == null ? null : typeof ps === 'string' ? ps : String((ps as { state?: unknown }).state ?? '') || null;
  const live: TaskShow['live_agents'] = [];
  for (const k of AGENT_KINDS) {
    const r = readRecord(k, t.name);
    if (r && isAlive(r)) live.push({ kind: k.replace(/s$/, ''), pid: r.pid ?? null });
  }
  const wt = worktreeOf(t, cfg);
  const exists = fs.existsSync(wt);
  let dirty: number | null = null;
  if (exists) {
    try {
      dirty = runSync('git', ['-C', wt, 'status', '--porcelain'], { stderr: 'ignore' })
        .split('\n')
        .filter(Boolean).length;
    } catch {
      /* not a git worktree */
    }
  }
  const status = String(fm.status ?? '');
  const fnd = findingsOfText(text);
  return {
    task: t.name,
    status,
    phase: phaseLabel(phaseOf(t, { tasks: taskStore.list(WITH_GARDENER), cfg, prStates })),
    blocked_reason: status === 'blocked' && fm.blocked_reason ? redact(String(fm.blocked_reason)) : null,
    blocked_log:
      status === 'blocked'
        ? redact(fm.blocked_detail ? String(fm.blocked_detail) : (blockedLogLine(text) ?? '')) || null
        : null,
    rounds: {
      rework: n('rework_round'),
      ci: n('ci_round'),
      conflict: n('conflict_round'),
      merge_attempts: n('merge_attempts'),
      retries: n('retries'),
    },
    pr: prUrl ? { url: prUrl, state: prState } : null,
    ci_state: fm.ci_state ? String(fm.ci_state) : null,
    live_agents: live,
    worktree: { path: wt, exists, dirty },
    last_run: lastRunOf(t.name),
    ...(fnd ? { audit: { lens: fnd.lens, counts: formatCounts(fnd.counts), runs: redactRuns(fnd.runs) } } : {}),
  };
}

export function formatShow(s: TaskShow): string {
  const o = [`${s.task}: ${s.status}${s.phase ? ` (phase ${s.phase})` : ''}`];
  if (s.blocked_reason) o.push(`blocked reason: ${s.blocked_reason}`);
  if (s.blocked_log) o.push(`blocked log line: ${s.blocked_log}`);
  const r = s.rounds;
  o.push(
    `rounds: rework ${r.rework}, CI ${r.ci}, conflict ${r.conflict}, merge attempts ${r.merge_attempts}, retries ${r.retries}`,
  );
  o.push(
    `PR: ${s.pr ? `${s.pr.url}${s.pr.state ? ` (mergeable: ${s.pr.state})` : ''}` : '-'}  CI: ${s.ci_state ?? '-'}`,
  );
  o.push(
    `live agents: ${s.live_agents.length ? s.live_agents.map((a) => `${a.kind} (pid ${a.pid})`).join(', ') : 'none'}`,
  );
  o.push(
    `worktree: ${s.worktree.exists ? `${s.worktree.path}${s.worktree.dirty === null ? '' : `, ${s.worktree.dirty} changed file(s)`}` : 'none'}`,
  );
  const l = s.last_run;
  if (!l) o.push('last run: none');
  else {
    o.push(
      `last run: ${l.role}, ${new Date(l.at).toISOString()}, is_error ${l.is_error ?? '?'}${l.subtype ? ` (${l.subtype})` : ''}, cost ${l.cost_usd === null ? '?' : `$${l.cost_usd.toFixed(2)}`}`,
    );
    o.push(`  permission denials: ${l.permission_denials.length ? l.permission_denials.join('; ') : 'none'}`);
    o.push(`  result: ${l.result ? l.result.replace(/\s+/g, ' ') : '-'}`);
  }
  if (s.audit) {
    o.push(`audit: ${s.audit.lens ?? '-'}, ${s.audit.counts}`);
    for (const r of s.audit.runs) {
      o.push(`  run ${r.run} (${r.date})${r.lens ? ` - ${r.lens}` : ''}:`);
      if (!r.findings.length) o.push('    no findings');
      for (const f of r.findings) o.push(...formatFinding(f, '   '));
    }
  }
  return o.join('\n');
}

export interface LogEntry {
  kind: string;
  file: string;
  failed: boolean;
  result: string | null;
  is_error: boolean | null;
  /** File names of the run's transcripts (`<run>.jsonl`), oldest first; current outputs only. */
  transcripts?: string[];
}

const KINDS: Record<string, string> = { builder: '', review: '.review', resolve: '.resolve' };

function finalMessage(file: string): { result: string | null; is_error: boolean | null } {
  try {
    ensureOut(file);
    const d = JSON.parse(fs.readFileSync(file, 'utf8'));
    const o = Array.isArray(d) ? d[d.length - 1] : d;
    return {
      result: o?.result == null ? null : redact(String(o.result)),
      is_error: typeof o?.is_error === 'boolean' ? o.is_error : null,
    };
  } catch {
    return { result: null, is_error: null };
  }
}

/** The run outputs of a task: the current `.out.json` per kind, plus the `.failed.json` copies with `all`. */
export function logsOf(name: string, opts: { kind?: string; all?: boolean } = {}, dir = LOGS): LogEntry[] {
  if (opts.kind && !(opts.kind in KINDS)) throw new Error('--kind must be builder, review or resolve');
  let files: string[] = [];
  try {
    files = fs.readdirSync(dir);
  } catch {
    /* none */
  }
  const out: LogEntry[] = [];
  for (const [kind, mid] of Object.entries(KINDS)) {
    if (opts.kind && opts.kind !== kind) continue;
    const cur = `${name}${mid}.out.json`;
    const failedRe = new RegExp(`^${(name + mid).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.out\\..+\\.failed\\.json$`);
    if (files.includes(cur))
      out.push({
        kind,
        file: path.join(dir, cur),
        failed: false,
        transcripts: transcriptsOf(path.join(dir, cur)).map((f) => path.basename(f)),
        ...finalMessage(path.join(dir, cur)),
      });
    for (const f of files.filter((x) => failedRe.test(x)).sort())
      out.push({ kind, file: path.join(dir, f), failed: true, ...finalMessage(path.join(dir, f)) });
  }
  return opts.all ? out : out.filter((e) => !e.failed);
}

export function formatLogs(entries: LogEntry[], failedCopies: LogEntry[]): string {
  const o: string[] = [];
  for (const e of entries) {
    o.push(
      `== ${e.kind}: ${path.basename(e.file)}${e.failed ? ' (failed copy)' : ''}${e.is_error ? ' (is_error)' : ''}`,
    );
    o.push(e.result ?? '(no readable result)');
    if (e.transcripts?.length) o.push(`transcript (redacted JSONL): ${e.transcripts[e.transcripts.length - 1]}`);
  }
  if (!entries.length) o.push('no run output');
  if (failedCopies.length) {
    o.push('', 'failed copies:');
    for (const f of failedCopies)
      o.push(
        `  ${f.kind}: ${path.basename(f.file)}${f.result ? ` - ${f.result.replace(/\s+/g, ' ').slice(0, 120)}` : ''}`,
      );
  }
  return o.join('\n');
}

export function taskLogs(
  ref: string | undefined,
  opts: { kind?: string; all?: boolean },
): { entries: LogEntry[]; failed: LogEntry[] } {
  const t = taskStore.find(String(ref), WITH_GARDENER);
  if (!t) throw new Error(`no task "${ref}"`);
  const everything = logsOf(t.name, { kind: opts.kind, all: true });
  const failed = everything.filter((e) => e.failed);
  const current = everything.filter((e) => !e.failed);
  return { entries: opts.all ? everything : current, failed: opts.all ? [] : failed };
}
