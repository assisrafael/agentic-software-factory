// JSON renderer: the same data as the markdown one, with a stable key order.
import { isUnavailable, reasonOf } from './types.ts';
import type { Report } from './types.ts';

export function toJsonValue(r: Report) {
  return {
    title: r.title,
    notes: r.notes ?? [],
    sections: r.sections.map((s) => ({
      title: s.title,
      metrics: (s.metrics ?? []).map((m) => ({
        name: m.name,
        value: m.value,
        unit: m.unit ?? null,
        unavailable: isUnavailable(m) ? reasonOf(m) : null,
      })),
      tables: (s.tables ?? []).map((t) => ({ title: t.title ?? null, columns: t.columns, rows: t.rows })),
      notes: s.notes ?? [],
    })),
  };
}

export function renderJson(r: Report): string {
  return JSON.stringify(toJsonValue(r), null, 2) + '\n';
}
