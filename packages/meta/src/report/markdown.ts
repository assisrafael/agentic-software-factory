// Markdown renderer: headings, metric lists, tables, notes and an "Unavailable" section.
import { isUnavailable, reasonOf, unavailableMetrics } from './types.ts';
import type { Metric, Report, Table } from './types.ts';

const cell = (v: string | number | null) =>
  v === null ? '—' : String(v).replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');

function metricLine(m: Metric): string {
  if (isUnavailable(m)) return `- ${m.name}: unavailable (${reasonOf(m)})`;
  return `- ${m.name}: ${m.value}${m.unit ? ` ${m.unit}` : ''}`;
}

function tableLines(t: Table): string[] {
  const out: string[] = [];
  if (t.title) out.push(`**${t.title}**`, '');
  out.push(`| ${t.columns.map(cell).join(' | ')} |`, `| ${t.columns.map(() => '---').join(' | ')} |`);
  for (const row of t.rows) out.push(`| ${row.map(cell).join(' | ')} |`);
  return out;
}

export function renderMarkdown(r: Report): string {
  const lines: string[] = [`# ${r.title}`, ''];
  for (const n of r.notes ?? []) lines.push(`> ${n}`);
  if (r.notes?.length) lines.push('');
  for (const s of r.sections) {
    lines.push(`## ${s.title}`, '');
    if (s.metrics?.length) lines.push(...s.metrics.map(metricLine), '');
    for (const t of s.tables ?? []) lines.push(...tableLines(t), '');
    for (const n of s.notes ?? []) lines.push(`> ${n}`);
    if (s.notes?.length) lines.push('');
  }
  const missing = unavailableMetrics(r);
  if (missing.length) {
    lines.push('## Unavailable', '');
    for (const { section, metric } of missing) lines.push(`- ${section} / ${metric.name}: ${reasonOf(metric)}`);
    lines.push('');
  }
  return lines.join('\n').replace(/\n+$/, '\n');
}
