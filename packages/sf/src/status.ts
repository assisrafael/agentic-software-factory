// `dispatch status`: the task overview. Read-only. Rows are built once; text, --json and --summary print them.

import { loadConfig, isAlive, readRecord, taskStore } from './lib.ts';
import fs from 'node:fs';
import { redact } from '@software-factory/core';
import { readBuilder } from './agents/builder.ts';
import { overlapMode, inflightFootprintsSync } from './overlap.ts';
import { phaseOf, phaseLabel, readPrStates } from './phase.ts';
import { queuePosition } from './queue.ts';
import { blockedLogLine } from './taskshow.ts';
import { findingsOfFile, statusNote } from './findings-view.ts';

export interface StatusRow {
  task: string;
  project: string | null;
  status: string;
  phase: string;
  note: string;
  blocked_reason: string | null;
  blocked_detail: string | null;
  check: string | null;
  /** audit tasks only: the lens and the finding counts */
  audit?: {
    lens: string | null;
    findings: number;
    by_severity: Record<string, number>;
    by_state: Record<string, number>;
  };
}

export interface StatusOpts {
  open?: boolean;
  project?: string;
}

const firstLine = (s: string): string => redact(s.split('\n')[0] ?? '').trim();

export function statusRows(opts: StatusOpts = {}): StatusRow[] {
  const cfg = loadConfig();
  const all = taskStore.list();
  const prStates = readPrStates();
  const inflight = inflightFootprintsSync(all, cfg);
  const rows: StatusRow[] = [];
  for (const t of all) {
    const status = String(t.fm.status);
    if (opts.open && (status === 'done' || status === 'cancelled')) continue;
    if (opts.project && t.project?.id !== opts.project && t.project?.name !== opts.project) continue;
    const p = phaseOf(t, { tasks: all, cfg, prStates, inflight });
    const w = readBuilder(t.name);
    const r = readRecord('reviewers', t.name);
    const pid = (x: { pid?: number } | null) => (x?.pid != null ? `, pid ${x.pid}` : '');
    let note = '';
    if (p.phase === 'building') note = w && isAlive(w) ? `  [building${pid(w)}]` : '  [builder ended]';
    else if (p.phase === 'reviewing') note = r && isAlive(r) ? `  [reviewing${pid(r)}]` : '  [reviewing]';
    else if (p.phase === 'approved_waiting_merge') note = '  [review: approved]';
    else if (p.phase === 'rework_queued')
      note = t.fm.rework_round ? `  [rework ${t.fm.rework_round}]` : `  [${phaseLabel(p)}]`;
    else if (p.phase === 'resolving') note = '  [resolving conflicts]';
    else if (p.phase === 'awaiting_review' && t.fm.review_verdict) note = `  [review: ${t.fm.review_verdict}]`;
    else if (p.phase === 'waiting_deps' || p.phase === 'eligible') note = '';
    else if (p.phase !== 'done' && p.phase !== 'cancelled' && p.phase !== 'blocked') note = `  [${phaseLabel(p)}]`;
    const q = status === 'review' ? queuePosition(t.name) : null;
    if (q && q.total > 1) note += `  [queue ${q.pos}/${q.total}]`;
    if (overlapMode(t, cfg) === 'off' && (t.fm.overlap != null || t.project?.fm.overlap != null))
      note += '  [overlap off]';
    let reason: string | null = null;
    let detail: string | null = null;
    if (status === 'blocked') {
      reason = t.fm.blocked_reason ? firstLine(String(t.fm.blocked_reason)) : null;
      const line = blockedLogLine(fs.readFileSync(t.file, 'utf8'));
      detail = t.fm.blocked_detail
        ? firstLine(String(t.fm.blocked_detail)) || null
        : line
          ? firstLine(line.replace(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}\s*/, '')) || null
          : null;
      if (t.fm.blocked_reason === 'dep_ci_fix' && t.fm.ci_heal_fix)
        detail = `waiting on CI fix task ${firstLine(String(t.fm.ci_heal_fix))}${t.fm.ci_heal_key ? ` (signature ${firstLine(String(t.fm.ci_heal_key))})` : ''}`;
      note = `  ${reason ? `[${reason}] ` : ''}${detail ?? ''}`.replace(/\s+$/, '');
      if (!reason && !detail) note = '';
    }
    const check =
      t.fm.assignee === 'human' && t.fm.check && status !== 'done' && status !== 'cancelled'
        ? firstLine(String(t.fm.check))
        : null;
    if (check) note += `  [check: ${check}]`;
    const fnd = findingsOfFile(t.file);
    if (fnd) note += `  ${statusNote(fnd.lens ?? (t.fm.audit ? String(t.fm.audit) : null), fnd.counts)}`;
    else if (t.fm.audit && status !== 'done' && status !== 'cancelled') note += `  [audit ${String(t.fm.audit)}]`;
    rows.push({
      task: t.name,
      project: t.project?.id ?? null,
      status,
      phase: phaseLabel(p),
      note,
      blocked_reason: reason,
      blocked_detail: detail,
      check,
      ...(fnd
        ? {
            audit: {
              lens: fnd.lens ?? (t.fm.audit ? String(t.fm.audit) : null),
              findings: fnd.counts.total,
              by_severity: fnd.counts.bySeverity,
              by_state: fnd.counts.byState,
            },
          }
        : {}),
    });
  }
  return rows;
}

export const formatRow = (r: StatusRow): string =>
  `${r.status.padEnd(9)} ${r.task}${r.project ? '' : '  (ad hoc)'}${r.note}`;

/** Deterministic one-glance summary: counts per status, then what needs a person. */
export function summarize(rows: StatusRow[]): string {
  const counts: Record<string, number> = {};
  for (const r of rows) counts[r.status] = (counts[r.status] ?? 0) + 1;
  const out = [
    `tasks: ${
      Object.entries(counts)
        .map(([k, v]) => `${v} ${k}`)
        .join(', ') || 'none'
    }`,
  ];
  for (const r of rows) {
    if (r.status === 'blocked') out.push(`blocked: ${r.task}${r.note}`);
    else if (r.check || r.status === 'review' || r.status === 'doing') out.push(`${r.status}: ${r.task}${r.note}`);
  }
  return out.join('\n');
}
