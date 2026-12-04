import { parseScalar, stripComment } from '../config/parse.ts';
import type { Scalar } from '../config/parse.ts';
import type { Frontmatter } from './types.ts';
import { redact } from '../redact.ts';

const FM = /^---\n([\s\S]*?)\n---/;

/** Parses the `---` block at the top of a markdown file; no block gives `{}`. */
export function parseFrontmatter(text: string): Frontmatter {
  const m = text.match(FM);
  const fm: Frontmatter = {};
  if (m) {
    for (const l of (m[1] as string).split('\n')) {
      const kv = stripComment(l).match(/^([A-Za-z0-9_]+):\s*(.*)$/);
      if (kv) fm[kv[1] as string] = parseScalar(kv[2] as string);
    }
  }
  return fm;
}

/** Formats a value as it is written in frontmatter: lists as `[a, b]`. */
export const fmtValue = (v: Scalar | undefined): string => (Array.isArray(v) ? `[${v.join(', ')}]` : String(v));

/**
 * Returns `text` with frontmatter fields updated. Unknown fields, comments and field order are kept;
 * missing fields are appended; null/undefined values are skipped.
 */
export function setFieldsText(text: string, fields: Record<string, Scalar | undefined>): string {
  const m = text.match(FM);
  if (!m) throw new Error('no frontmatter');
  let block = m[1] as string;
  for (const [k, v] of Object.entries(fields)) {
    if (v === null || v === undefined) continue;
    const re = new RegExp(`^${k}:.*$`, 'm');
    block = re.test(block) ? block.replace(re, () => `${k}: ${fmtValue(v)}`) : `${block}\n${k}: ${fmtValue(v)}`;
  }
  return `---\n${block}\n---${text.slice(m[0].length)}`;
}

/** Local time as `YYYY-MM-DD HH:MM`, the stamp of `updated` and Log lines. */
export function ts(d: Date = new Date()): string {
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Returns `text` with a timestamped one-line entry appended to the `## Log` section (created if missing). */
export function appendLogText(text: string, msg: string): string {
  const line = `- ${ts()} ${redact(msg)}`;
  const idx = text.indexOf('\n## Log');
  if (idx === -1) return `${text.trimEnd()}\n\n## Log\n\n${line}\n`;
  const next = text.indexOf('\n## ', idx + 1);
  const end = next === -1 ? text.length : next;
  const section = text.slice(idx, end).trimEnd();
  return `${text.slice(0, idx)}${section}\n${line}\n${text.slice(end)}`;
}

/** Like `appendLogText`, but returns `text` unchanged when the latest Log line (ignoring its timestamp) is already `msg`. */
export function appendLogOnceText(text: string, msg: string): string {
  const idx = text.indexOf('\n## Log');
  if (idx !== -1) {
    const next = text.indexOf('\n## ', idx + 1);
    const lines = text
      .slice(idx, next === -1 ? text.length : next)
      .split('\n')
      .filter((l) => l.startsWith('- '));
    const last = lines[lines.length - 1];
    if (last !== undefined && last.replace(/^- \d{4}-\d{2}-\d{2} \d{2}:\d{2} /, '- ') === `- ${redact(msg)}`)
      return text;
  }
  return appendLogText(text, msg);
}

/** Returns `text` with `- <time> line` appended at the end, under `## History` (created if missing). */
export function appendHistoryText(text: string, line: string): string {
  let out = `${text.trimEnd()}\n`;
  if (!out.includes('\n## History')) out += '\n## History\n';
  return `${out}- ${ts()} ${redact(line)}\n`;
}

/** Returns `text` with `entry` appended to the `## Review` section (created at the end if missing). */
export function appendReviewText(text: string, rawEntry: string): string {
  const entry = redact(rawEntry);
  const idx = text.search(/^## Review[ \t]*$/m);
  if (idx === -1) return `${text.trimEnd()}\n\n## Review\n\n${entry}\n`;
  const rest = text.slice(idx + 1);
  const m = rest.search(/\n## /);
  const end = m === -1 ? text.length : idx + 1 + m;
  return `${text.slice(0, end).trimEnd()}\n\n${entry}\n${text.slice(end)}`;
}
