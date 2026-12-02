import fs from 'node:fs';
import { parseScalar, stripComment } from '../config/parse.ts';
import type { Scalar } from '../config/parse.ts';
import type { Frontmatter } from './types.ts';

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
 * Updates frontmatter fields of a file in place. Unknown fields, comments and field order are kept;
 * missing fields are appended; null/undefined values are skipped.
 */
export function setFields(file: string, fields: Record<string, Scalar | undefined>): void {
  const text = fs.readFileSync(file, 'utf8');
  const m = text.match(FM);
  if (!m) throw new Error(`no frontmatter in ${file}`);
  let block = m[1] as string;
  for (const [k, v] of Object.entries(fields)) {
    if (v === null || v === undefined) continue;
    const re = new RegExp(`^${k}:.*$`, 'm');
    block = re.test(block) ? block.replace(re, () => `${k}: ${fmtValue(v)}`) : `${block}\n${k}: ${fmtValue(v)}`;
  }
  fs.writeFileSync(file, `---\n${block}\n---${text.slice(m[0].length)}`);
}

/** Local time as `YYYY-MM-DD HH:MM`, the stamp of `updated` and Log lines. */
export function ts(d: Date = new Date()): string {
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Appends a timestamped one-line entry to the `## Log` section (created if missing). */
export function appendLog(file: string, msg: string): void {
  const text = fs.readFileSync(file, 'utf8');
  const line = `- ${ts()} ${msg}`;
  const idx = text.indexOf('\n## Log');
  if (idx === -1) {
    fs.writeFileSync(file, `${text.replace(/\s+$/, '')}\n\n## Log\n\n${line}\n`);
    return;
  }
  const next = text.indexOf('\n## ', idx + 1);
  const end = next === -1 ? text.length : next;
  const section = text.slice(idx, end).replace(/\s+$/, '');
  fs.writeFileSync(file, `${text.slice(0, idx)}${section}\n${line}\n${text.slice(end)}`);
}
