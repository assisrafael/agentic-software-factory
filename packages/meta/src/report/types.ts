// The shape of a report: titled sections of metrics and tables, plus notes.

export type MetricValue = number | string | null;

export interface Metric {
  name: string;
  value: MetricValue;
  unit?: string;
  /** Required when `value` is null: why the metric could not be computed. */
  unavailable?: string;
}

export interface Table {
  title?: string;
  columns: string[];
  rows: (string | number | null)[][];
}

export interface Section {
  title: string;
  metrics?: Metric[];
  tables?: Table[];
  notes?: string[];
}

export interface Report {
  title: string;
  /** Notes about the whole report, such as the window used or a heuristic's false-positive caveat. */
  notes?: string[];
  sections: Section[];
}

/** A metric that could not be computed. */
export function unavailable(name: string, reason: string, unit?: string): Metric {
  return unit === undefined
    ? { name, value: null, unavailable: reason }
    : { name, value: null, unit, unavailable: reason };
}

export function isUnavailable(m: Metric): boolean {
  return m.value === null;
}

/** The reason of an unavailable metric; a null value without a reason still gets a generic one, so none is dropped silently. */
export function reasonOf(m: Metric): string {
  return m.unavailable ?? 'no reason given';
}

/** Every unavailable metric with the section it belongs to. */
export function unavailableMetrics(r: Report): { section: string; metric: Metric }[] {
  const out: { section: string; metric: Metric }[] = [];
  for (const s of r.sections)
    for (const m of s.metrics ?? []) if (isUnavailable(m)) out.push({ section: s.title, metric: m });
  return out;
}
