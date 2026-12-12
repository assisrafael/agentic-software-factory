// The agent journal: an append-only JSON-lines file per task (`.dispatcher/journal/<task>.jsonl`) that an
// agent writes through its role CLI, and that only the dispatcher turns into changes of the task file.
// This module is shared by the CLI (agent-cli.ts, bundled into dist/agent.mjs) and the dispatcher, so it
// depends on nothing but the task write module.

import fs from 'node:fs';
import path from 'node:path';
import {
  appendFindingsText,
  appendReviewText,
  parseFindings,
  redact,
  renderFindingsRun,
  fileTaskStore,
  ts,
} from '@software-factory/core';
import { CONTROL } from './lib-config.ts';
import { findingsSummary } from './findings-view.ts';
import { nestHeadings } from './pr-summary.ts';
import type { AuditFinding, FindingSeverity, TaskOp } from '@software-factory/core';

// Applies a journal to the task file without the engine's snapshot refresh (the caller refreshes it).
const store = fileTaskStore({ control: CONTROL });

export const ROLES = ['builder', 'reviewer', 'resolver', 'planner', 'auditor', 'gardener'] as const;
export type Role = (typeof ROLES)[number];
export const isRole = (s: unknown): s is Role => (ROLES as readonly string[]).includes(String(s));

export const MAX_LINE_BYTES = 4096; // one journal line, as written
export const MAX_TEXT = 2000; // any free-text field, in characters
export const MAX_REF = 300; // file path, url, sha

export const SEVERITIES = ['must-fix', 'nit', 'info'] as const;
export const AUDIT_SEVERITIES = ['critical', 'high', 'medium', 'low', 'info'] as const;
export const VALIDATION_STATES = ['confirmed', 'unverified'] as const;
export const VERDICTS = ['approved', 'changes_requested'] as const;

type FieldKind = 'text' | 'ref' | 'line' | 'severity' | 'verdict' | 'state';
interface Spec {
  required: string[];
  optional: string[];
}
/** First line of a block detail, redacted and capped: stored as `blocked_detail` when a task is blocked. */
export function blockedDetail(msg: string): string {
  const line = redact(String(msg))
    .split('\n')[0]!
    .replace(/[\x00-\x1f\x7f]/g, '')
    .trim();
  return line.length > 200 ? `${line.slice(0, 199)}…` : line;
}

/** Entry types and their fields (besides the `type`, `ts`, `run` and `role` the library adds). */
export const ENTRY_TYPES: Record<string, Spec> = {
  log: { required: ['text'], optional: [] },
  assumption: { required: ['text'], optional: [] },
  decision: { required: ['text'], optional: [] },
  finding: { required: ['severity', 'text'], optional: ['file', 'line'] },
  // an auditor's `finding` verb (VERB_TYPE): a structured finding that ends up in the task's `## Findings`
  audit_finding: { required: ['severity', 'file', 'evidence', 'fix'], optional: ['line'] },
  // a reviewer's `validate` verb (VERB_TYPE): the state of one audit finding, by its number in `## Findings`
  finding_validation: { required: ['finding', 'state', 'reason'], optional: [] },
  verdict: { required: ['verdict', 'sha'], optional: [] },
  result: { required: ['summary'], optional: [] },
  blocked: { required: ['reason'], optional: [] },
};
const FIELD_KIND: Record<string, FieldKind> = {
  text: 'text',
  summary: 'text',
  reason: 'text',
  file: 'ref',
  evidence: 'text',
  fix: 'text',
  sha: 'ref',
  line: 'line',
  severity: 'severity',
  verdict: 'verdict',
  finding: 'line',
  state: 'state',
};
const ENVELOPE = ['type', 'ts', 'run', 'role'];
// Fields an older CLI wrote that are accepted and ignored, never trusted: `result --pr` (the engine opens and records the PR).
const LEGACY: Record<string, string[]> = { result: ['pr'] };

/** The verbs each role may use: the one place a role CLI declares what its agent can report. */
export const ROLE_VERBS: Record<Role, string[]> = {
  builder: ['log', 'assumption', 'decision', 'result', 'blocked'],
  reviewer: ['log', 'finding', 'validate', 'verdict'],
  resolver: ['log', 'blocked'],
  planner: ['log', 'assumption', 'decision'],
  auditor: ['log', 'finding', 'assumption', 'decision', 'result', 'blocked'],
  gardener: ['log', 'assumption', 'decision', 'result', 'blocked'],
};

/** Verbs whose entry type differs from the verb (the auditor's `finding` is not the reviewer's). */
export const VERB_TYPE: Partial<Record<Role, Record<string, string>>> = {
  auditor: { finding: 'audit_finding' },
  reviewer: { validate: 'finding_validation' },
};
export const entryTypeOf = (role: Role, verb: string): string => VERB_TYPE[role]?.[verb] ?? verb;
/** The entry types a role may write. */
export const roleTypes = (role: Role): string[] => ROLE_VERBS[role].map((v) => entryTypeOf(role, v));

/**
 * Everything each role may use through its CLI: its journal verbs (ROLE_VERBS, read by the journal CLIs and the
 * consolidation) and the verbs that act outside the journal (the planner's
 * `task add`, which creates a task file in its own project). No role has a verb that edits an existing task,
 * a project or the config. docs/GUARDRAILS.md describes it.
 */
export const ROLE_REGISTRY: Record<Role, { journal: string[]; direct: string[] }> = {
  builder: { journal: ROLE_VERBS.builder, direct: [] },
  reviewer: { journal: ROLE_VERBS.reviewer, direct: [] },
  resolver: { journal: ROLE_VERBS.resolver, direct: [] },
  planner: { journal: ROLE_VERBS.planner, direct: ['task add'] },
  auditor: { journal: ROLE_VERBS.auditor, direct: [] },
  gardener: { journal: ROLE_VERBS.gardener, direct: [] },
};

export interface Entry {
  type: string;
  ts: string;
  run: string;
  role: Role;
  [field: string]: unknown;
}

/** Checks the shape of an entry (types, fields, sizes); returns the reason it is invalid, or null. */
export function validateEntry(e: unknown): string | null {
  if (!e || typeof e !== 'object' || Array.isArray(e)) return 'not an object';
  const o = e as Record<string, unknown>;
  const spec = typeof o.type === 'string' ? ENTRY_TYPES[o.type] : undefined;
  if (!spec) return `unknown entry type ${JSON.stringify(o.type)}`;
  for (const k of ['ts', 'run']) if (typeof o[k] !== 'string' || !o[k]) return `missing ${k}`;
  if (!isRole(o.role)) return 'missing or unknown role';
  for (const k of Object.keys(o))
    if (
      !ENVELOPE.includes(k) &&
      !LEGACY[o.type as string]?.includes(k) &&
      !spec.required.includes(k) &&
      !spec.optional.includes(k)
    )
      return `unknown field ${k} for ${o.type}`;
  for (const k of spec.required) if (o[k] === undefined || o[k] === '') return `${o.type} needs ${k}`;
  for (const k of [...spec.required, ...spec.optional]) {
    const v = o[k];
    if (v === undefined) continue;
    switch (FIELD_KIND[k]) {
      case 'text':
        if (typeof v !== 'string' || v.length > MAX_TEXT) return `${k} is not text of at most ${MAX_TEXT} characters`;
        break;
      case 'ref':
        if (typeof v !== 'string' || v.length > MAX_REF) return `${k} is not text of at most ${MAX_REF} characters`;
        break;
      case 'line':
        if (!Number.isInteger(v) || (v as number) < 1 || (v as number) > 1e7) return 'line is not a positive integer';
        break;
      case 'severity':
        {
          const allowed: readonly string[] = o.type === 'audit_finding' ? AUDIT_SEVERITIES : SEVERITIES;
          if (!allowed.includes(v as string)) return `severity must be ${allowed.join('|')}`;
        }
        break;
      case 'state':
        if (!(VALIDATION_STATES as readonly unknown[]).includes(v))
          return `state must be ${VALIDATION_STATES.join('|')}`;
        break;
      case 'verdict':
        if (!(VERDICTS as readonly unknown[]).includes(v)) return `verdict must be ${VERDICTS.join('|')}`;
        break;
    }
  }
  if (o.type === 'audit_finding' && /[`\r\n]/.test(String(o.file)))
    return 'file must not contain a backtick or a line break';
  // A location is a file, a folder (written with a trailing slash) or the whole repo (a single dot); a line only fits a file.
  if (o.type === 'audit_finding' && o.line !== undefined && (o.file === '.' || /\/$/.test(String(o.file))))
    return 'line is only allowed with a file, not with a folder or the whole repo (.)';
  return null;
}

/** Appends one entry as one line (a single write, so concurrent appends do not interleave). */
export function appendEntry(journal: string, entry: Entry): void {
  const line = JSON.stringify(entry);
  if (Buffer.byteLength(line) > MAX_LINE_BYTES) throw new Error(`entry is larger than ${MAX_LINE_BYTES} bytes`);
  fs.mkdirSync(path.dirname(journal), { recursive: true });
  let prefix = '';
  try {
    const fd = fs.openSync(journal, 'r');
    try {
      const size = fs.fstatSync(fd).size;
      if (size > 0) {
        const b = Buffer.alloc(1);
        fs.readSync(fd, b, 0, 1, size - 1);
        if (b[0] !== 10) prefix = '\n'; // a killed agent left a half line: do not glue onto it
      }
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    /* no journal yet */
  }
  fs.appendFileSync(journal, `${prefix}${line}\n`, { mode: 0o644 });
}

// ---------------------------------------------------------------- consolidation (dispatcher side)

export interface RunInfo {
  role: Role;
  /** The sha a reviewer was started on. */
  sha?: string;
  /** The review round a reviewer was started for (1-based). */
  round?: number;
  /** A reviewer started to validate the findings of an audit task (not to review a branch). */
  findings?: boolean;
  /** The audit run number (`### Run N` in `## Findings`) an auditor's findings go under; default: the next one. */
  auditRun?: number;
  /** The lens an auditor was started with, shown in the run heading. */
  lens?: string;
}
export interface ConsolidateOptions {
  taskFile: string;
  journal: string;
  offsetFile: string;
  /** The agent runs the dispatcher started for this task, by run id. */
  runs: Record<string, RunInfo>;
  /** Whether the task has a repo: a builder's `result` ends in `review` with one, in `done` without. */
  hasRepo?: boolean;
}
export interface ConsolidateResult {
  applied: number;
  dropped: number;
  reasons: string[];
}

const oneLine = (s: string): string => s.replace(/\s+/g, ' ').trim();

/** Replaces the body of the `## <heading>` section (created at the end if missing). */
export function setSectionText(text: string, heading: string, body: string): string {
  const idx = text.search(new RegExp(`^## ${heading}[ \\t]*$`, 'm'));
  if (idx === -1) return `${text.trimEnd()}\n\n## ${heading}\n\n${body}\n`;
  const rest = text.slice(idx + 1);
  const m = rest.search(/\n## /);
  const end = m === -1 ? text.length : idx + 1 + m;
  return `${text.slice(0, idx)}## ${heading}\n\n${body}\n${end < text.length ? '\n' : ''}${text.slice(end).replace(/^\n+/, '')}`;
}

/** Sets the validation of the `n`th finding (1-based, over all runs in document order); null when there is none. */
export function setFindingValidation(
  text: string,
  n: number,
  validation: { state: 'confirmed' | 'unverified'; reason: string },
): string | null {
  const runs = parseFindings(text);
  let i = 0;
  for (const r of runs)
    for (const f of r.findings)
      if (++i === n) {
        f.validation = validation;
        return setSectionText(text, 'Findings', runs.map(renderFindingsRun).join('\n\n'));
      }
  return null;
}

/** True when the task text has a finding that is still pending validation. */
export const hasPendingFindings = (text: string): boolean =>
  parseFindings(text).some((r) => r.findings.some((f) => f.validation.state === 'pending'));

/** Appends a review line, under a `### Round N` heading the first time this run writes to `## Review`. */
function reviewOp(e: Entry, round: number | undefined, line: string): TaskOp {
  const marker = `run ${e.run.slice(0, 8)}`;
  return {
    edit: (t) => {
      const heading = `### Round ${round ?? '?'} (${ts()}) - reviewer ${marker}`;
      return appendReviewText(t.includes(marker) ? t : appendReviewText(t, heading), line);
    },
  };
}

function toOps(e: Entry, run: RunInfo, hasRepo: boolean, auditReview = false): TaskOp[] {
  // an audit run is read-only and opens no pull request: its result ends the task, or sends it to a reviewer
  // to validate its findings
  if (run.role === 'auditor') hasRepo = auditReview;
  const s = (k: string): string => String(e[k]);
  switch (e.type) {
    case 'log':
      return [{ log: oneLine(s('text')) }];
    case 'assumption':
      return [{ log: `assumption: ${oneLine(s('text'))}` }];
    case 'decision':
      return [{ log: `decision: ${oneLine(s('text'))}` }];
    case 'finding': {
      const where = e.file ? ` \`${s('file')}${e.line ? `:${s('line')}` : ''}\`` : '';
      return [reviewOp(e, run.round, `- **${s('severity')}**${where} ${oneLine(s('text'))}`)];
    }
    case 'audit_finding':
      return []; // grouped per run by consolidateJournal
    case 'finding_validation':
      return [
        {
          edit: (t) =>
            setFindingValidation(t, Number(e.finding), {
              state: e.state as 'confirmed' | 'unverified',
              reason: oneLine(redact(s('reason'))),
            }) ?? t,
        },
      ];
    case 'verdict':
      return [
        { set: { review_verdict: s('verdict'), reviewed_sha: s('sha'), updated: ts() } },
        reviewOp(e, run.round, `**Verdict: ${s('verdict')}** (${s('sha').slice(0, 7)})`),
      ];
    case 'result':
      return [
        {
          edit: (t) =>
            setSectionText(
              t,
              'Result',
              hasRepo ? nestHeadings(redact(s('summary').trim())) : redact(s('summary').trim()),
            ),
        },
        {
          set: {
            status: hasRepo ? 'review' : 'done',
            ...(hasRepo ? { review_verdict: '' } : { done_via: 'delivered' }),
            updated: ts(),
          },
        },
      ];
    default: // blocked: a builder blocks its task, a resolver only reports (its task stays in review)
      return run.role === 'builder' || run.role === 'auditor'
        ? [
            {
              set: {
                status: 'blocked',
                blocked_reason: 'needs_human',
                blocked_detail: blockedDetail(`blocked: ${oneLine(s('reason'))}`),
                updated: ts(),
              },
            },
            { log: `blocked: ${oneLine(s('reason'))}` },
          ]
        : [{ log: `${run.role} blocked: ${oneLine(s('reason'))}` }];
  }
}

// An audit result goes to review when the run reported findings, now or earlier, that nobody validated yet.
function auditNeedsReview(taskFile: string, batch: Map<string, AuditFinding[]>, runId: string): boolean {
  if (batch.get(runId)?.length) return true;
  try {
    return hasPendingFindings(fs.readFileSync(taskFile, 'utf8'));
  } catch {
    return false;
  }
}

function readOffset(file: string): number {
  try {
    const n = Number(fs.readFileSync(file, 'utf8').trim());
    return Number.isInteger(n) && n >= 0 ? n : 0;
  } catch {
    return 0;
  }
}

/**
 * Applies the complete lines the journal gained since its stored offset to the task file, in order.
 * An entry is applied only when it passes the shape check, comes from a run the dispatcher started for
 * this task, its verb is in that role's allow-list and (a verdict) it names the sha the reviewer started
 * on; anything else is dropped and counted (and noted in the task's Log). The offset moves only after the
 * task file is written, so a replay never applies an entry twice.
 */
export function consolidateJournal(o: ConsolidateOptions): ConsolidateResult {
  const out: ConsolidateResult = { applied: 0, dropped: 0, reasons: [] };
  let buf: Buffer;
  try {
    buf = fs.readFileSync(o.journal);
  } catch {
    return out;
  }
  const start = readOffset(o.offsetFile);
  const end = buf.lastIndexOf(10) + 1; // a half line at the end is still being written
  if (end <= start) return out;
  const ops: TaskOp[] = [];
  let auditResult: { summary: string; lens?: string } | null = null;
  const auditFindings = new Map<string, AuditFinding[]>();
  const drop = (why: string): void => {
    out.dropped++;
    if (!out.reasons.includes(why)) out.reasons.push(why);
  };
  for (const raw of buf.subarray(start, end).toString('utf8').split('\n')) {
    if (!raw.trim()) continue;
    if (Buffer.byteLength(raw) > MAX_LINE_BYTES) {
      drop('oversize entry');
      continue;
    }
    let e: unknown;
    try {
      e = JSON.parse(raw);
    } catch {
      drop('not valid JSON');
      continue;
    }
    const bad = validateEntry(e);
    if (bad) {
      drop(bad);
      continue;
    }
    const entry = e as Entry;
    const run = o.runs[entry.run];
    if (!run) drop(`${entry.type} from run ${entry.run}, which the dispatcher did not start for this task`);
    else if (run.role !== entry.role) drop(`${entry.type} claims role ${entry.role}, the run was a ${run.role}`);
    else if (!roleTypes(run.role).includes(entry.type)) drop(`${run.role} may not write ${entry.type}`);
    else if (entry.type === 'finding_validation' && !run.findings)
      drop('validate from a reviewer that was not started to validate findings');
    else if (entry.type === 'verdict' && (!run.sha || entry.sha !== run.sha))
      drop(`verdict for ${String(entry.sha).slice(0, 7)}, the reviewer was started on ${(run.sha ?? '?').slice(0, 7)}`);
    else {
      if (entry.type === 'audit_finding') {
        const list = auditFindings.get(entry.run) ?? [];
        list.push({
          severity: entry.severity as FindingSeverity,
          file: String(entry.file),
          ...(entry.line !== undefined ? { line: Number(entry.line) } : {}),
          evidence: redact(String(entry.evidence)),
          fix: redact(String(entry.fix)),
          validation: { state: 'pending' },
        });
        auditFindings.set(entry.run, list);
      }
      if (entry.type === 'result' && run.role === 'auditor')
        auditResult = { summary: redact(String(entry.summary).trim()), ...(run.lens ? { lens: run.lens } : {}) };
      ops.push(
        ...toOps(
          entry,
          run,
          !!o.hasRepo,
          entry.type === 'result' && auditNeedsReview(o.taskFile, auditFindings, entry.run),
        ),
      );
      out.applied++;
    }
  }
  // one `### Run N` entry per audit run and consolidation batch
  for (const [runId, findings] of auditFindings) {
    const info = o.runs[runId] as RunInfo;
    ops.push({
      edit: (t) =>
        appendFindingsText(t, {
          run: info.auditRun ?? Math.max(0, ...parseFindings(t).map((r) => r.run)) + 1,
          date: ts(),
          ...(info.lens ? { lens: info.lens } : {}),
          findings,
        }),
    });
  }
  // an audit's result is its findings summary (the latest run's), then the auditor's own words
  const ar = auditResult as { summary: string; lens?: string } | null;
  if (ar)
    ops.push({
      edit: (t) =>
        setSectionText(
          t,
          'Result',
          [findingsSummary(parseFindings(t).at(-1), ar.lens), ar.summary].filter(Boolean).join('\n\n'),
        ),
    });
  if (out.dropped)
    ops.push({
      log: `journal: dropped ${out.dropped} entr${out.dropped === 1 ? 'y' : 'ies'} (${out.reasons.join('; ')})`,
    });
  if (ops.length) store.update(o.taskFile, ops);
  const tmp = `${o.offsetFile}.${process.pid}.tmp`;
  fs.mkdirSync(path.dirname(o.offsetFile), { recursive: true });
  fs.writeFileSync(tmp, String(end));
  fs.renameSync(tmp, o.offsetFile);
  return out;
}
