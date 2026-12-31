// Display of audit findings (`## Findings`, parsed by core) in status, task show, trace, the sidebar and an audit's
// result. A finding whose validation is still `pending` is labelled so it is not read as confirmed.

import fs from 'node:fs';
import { parseFindings } from '@software-factory/core';
import type { AuditFinding, FindingsRun } from '@software-factory/core';

const SEVERITY_ORDER = ['critical', 'high', 'medium', 'low', 'info'] as const;
const STATE_ORDER = ['pending', 'confirmed', 'unverified'] as const;

export interface FindingCounts {
  total: number;
  bySeverity: Record<string, number>;
  byState: Record<string, number>;
}

export function countFindings(findings: AuditFinding[]): FindingCounts {
  const c: FindingCounts = { total: findings.length, bySeverity: {}, byState: {} };
  for (const f of findings) {
    c.bySeverity[f.severity] = (c.bySeverity[f.severity] ?? 0) + 1;
    c.byState[f.validation.state] = (c.byState[f.validation.state] ?? 0) + 1;
  }
  return c;
}

const part = (o: Record<string, number>, order: readonly string[]): string =>
  order
    .filter((k) => o[k])
    .map((k) => `${o[k]} ${k}`)
    .join(', ');

/** `3 findings: 1 high, 2 medium; 2 pending validation, 1 confirmed` (the pending ones first, so they stand out). */
export function formatCounts(c: FindingCounts): string {
  if (!c.total) return '0 findings';
  const states = STATE_ORDER.filter((k) => c.byState[k])
    .map((k) => `${c.byState[k]} ${k === 'pending' ? 'pending validation' : k}`)
    .join(', ');
  return `${c.total} finding${c.total === 1 ? '' : 's'}: ${part(c.bySeverity, SEVERITY_ORDER)}; ${states}`;
}

/** The lens and the findings of every run of a task file's text; null when the task has no findings runs. */
export function findingsOfText(
  text: string,
): { lens: string | null; runs: FindingsRun[]; counts: FindingCounts } | null {
  const runs = parseFindings(text);
  if (!runs.length) return null;
  const lens = [...runs].reverse().find((r) => r.lens)?.lens ?? null;
  return { lens, runs, counts: countFindings(runs.flatMap((r) => r.findings)) };
}

export function findingsOfFile(file: string): ReturnType<typeof findingsOfText> {
  try {
    return findingsOfText(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

/** One line for the status output, e.g. `[audit security: 2 findings: 2 high; 2 pending validation]`. */
export function statusNote(lens: string | null, counts: FindingCounts): string {
  return `[audit${lens ? ` ${lens}` : ''}: ${formatCounts(counts)}]`;
}

/** The sidebar mark of an audit task: `audit security: 3 findings (2 pending)`; `audit security` before any finding. */
export function auditNote(file: string, lens: string, text?: string): string {
  const f = text !== undefined ? findingsOfText(text) : findingsOfFile(file);
  const l = f?.lens ?? lens;
  if (!f) return `audit ${l}`;
  const pending = f.counts.byState.pending ?? 0;
  return `audit ${l}: ${f.counts.total} finding${f.counts.total === 1 ? '' : 's'}${pending ? ` (${pending} pending)` : ''}`;
}

/** A finding's location for people: `file:line`, `file`, `dir/ (folder)` or `whole repo` (written as `.`). */
export function findingLocation(f: { file: string; line?: number }): string {
  if (f.file === '.') return 'whole repo';
  if (f.file.endsWith('/')) return `${f.file} (folder)`;
  return f.line !== undefined ? `${f.file}:${f.line}` : f.file;
}

const where = findingLocation;

/** One finding with all its fields, as lines (the task view and the trace). */
export function formatFinding(f: AuditFinding, indent = '  '): string[] {
  const v = f.validation;
  return [
    `${indent}- ${f.severity} ${where(f)}`,
    `${indent}  evidence: ${f.evidence}`,
    `${indent}  fix: ${f.fix}`,
    `${indent}  validation: ${v.state === 'pending' ? 'pending (not yet validated)' : v.state}${v.reason ? ` - ${v.reason}` : ''}`,
  ];
}

/** The result text of a finished audit run: the counts, then one line per finding. */
export function findingsSummary(run: FindingsRun | undefined, lens?: string): string {
  const l = run?.lens ?? lens;
  const head = `Audit${l ? ` (${l})` : ''}: ${formatCounts(countFindings(run?.findings ?? []))}.`;
  if (!run?.findings.length) return head;
  const lines = run.findings.map(
    (f) =>
      `- ${f.severity} \`${where(f)}\` (${f.validation.state === 'pending' ? 'pending validation' : f.validation.state})`,
  );
  return [head, ...lines].join('\n');
}
