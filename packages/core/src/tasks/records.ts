// Assumptions and decisions an agent recorded in a task's `## Log`. The format is exact: a Log line
// `- YYYY-MM-DD HH:MM assumption: <text>` or `- YYYY-MM-DD HH:MM decision: <text>` (the dispatcher writes it from the
// journal verbs `assumption` and `decision`). Anything else in the Log is not a record.

export type LogRecordKind = 'assumption' | 'decision';
export const LOG_RECORD_KINDS: readonly LogRecordKind[] = ['assumption', 'decision'];

export interface LogRecord {
  kind: LogRecordKind;
  /** `YYYY-MM-DD HH:MM`, or '' when the line carries none. */
  ts: string;
  text: string;
}

function logBody(markdown: string): string[] {
  const lines = markdown.split(/\r?\n/);
  const start = lines.findIndex((l) => l.trimEnd() === '## Log');
  if (start === -1) return [];
  const out: string[] = [];
  for (const l of lines.slice(start + 1)) {
    if (l.startsWith('## ')) break;
    out.push(l);
  }
  return out;
}

const STAMP = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/;

/** Parses one Log line; null when it is not an assumption or decision record. */
export function parseLogRecord(line: string): LogRecord | null {
  if (!line.startsWith('- ')) return null;
  let rest = line.slice(2);
  let ts = '';
  const stamp = rest.slice(0, 16);
  if (STAMP.test(stamp) && rest[16] === ' ') {
    ts = stamp;
    rest = rest.slice(17);
  }
  for (const kind of LOG_RECORD_KINDS) {
    const prefix = `${kind}:`;
    if (rest.startsWith(prefix)) {
      const text = rest.slice(prefix.length).trim();
      return text === '' ? null : { kind, ts, text };
    }
  }
  return null;
}

/** The assumptions and decisions in the task file's `## Log`, in order, with their timestamps. */
export function logRecords(markdown: string): LogRecord[] {
  const out: LogRecord[] = [];
  for (const l of logBody(markdown)) {
    const r = parseLogRecord(l);
    if (r) out.push(r);
  }
  return out;
}

export function recordCounts(records: LogRecord[]): { assumptions: number; decisions: number } {
  return {
    assumptions: records.filter((r) => r.kind === 'assumption').length,
    decisions: records.filter((r) => r.kind === 'decision').length,
  };
}
