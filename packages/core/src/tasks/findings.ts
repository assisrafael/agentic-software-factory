// Structured audit findings in a task's `## Findings` section: one `### Run N (date) - lens` entry per audit run,
// one bullet per finding. renderFindingsRun writes the readable form, parseFindings reads it back.

export type FindingSeverity = 'critical' | 'high' | 'medium' | 'low' | 'info';
export type ValidationState = 'pending' | 'confirmed' | 'unverified';

export interface FindingValidation {
  state: ValidationState;
  /** Why the state holds; required in practice for `unverified`, optional otherwise. */
  reason?: string;
}

export interface AuditFinding {
  severity: FindingSeverity;
  file: string;
  line?: number;
  evidence: string;
  fix: string;
  validation: FindingValidation;
}

export interface FindingsRun {
  run: number;
  date: string;
  lens?: string;
  findings: AuditFinding[];
}

const SEVERITIES: readonly string[] = ['critical', 'high', 'medium', 'low', 'info'];
const STATES: readonly string[] = ['pending', 'confirmed', 'unverified'];

const oneLine = (s: string): string => s.replace(/\s+/g, ' ').trim();

function sectionBody(markdown: string): string {
  const m = /^## Findings[ \t]*$/m.exec(markdown);
  if (!m) return '';
  const rest = markdown.slice(m.index + m[0].length);
  const end = rest.search(/\n## /);
  return end === -1 ? rest : rest.slice(0, end);
}

/** Markdown of one run entry (without the `## Findings` heading). Text fields are collapsed to one line. */
export function renderFindingsRun(run: FindingsRun): string {
  const head = `### Run ${run.run} (${run.date})${run.lens ? ` - ${run.lens}` : ''}`;
  const items = run.findings.map((f) => {
    const loc = f.line !== undefined ? `${f.file}:${f.line}` : f.file;
    const reason = f.validation.reason ? ` - ${oneLine(f.validation.reason)}` : '';
    return [
      `- ${f.severity} \`${loc}\``,
      `  - evidence: ${oneLine(f.evidence)}`,
      `  - fix: ${oneLine(f.fix)}`,
      `  - validation: ${f.validation.state}${reason}`,
    ].join('\n');
  });
  return [head, ...items].join('\n');
}

/** Reads every run of the `## Findings` section; no section gives []. Entries that do not parse are skipped. */
export function parseFindings(markdown: string): FindingsRun[] {
  const body = sectionBody(markdown);
  const runs: FindingsRun[] = [];
  for (const part of body.split(/^(?=### )/m)) {
    const lines = part.split('\n');
    const head = /^### Run (\d+) \(([^)]*)\)(?: - (.+))?$/.exec((lines[0] ?? '').trimEnd());
    if (!head) continue;
    const run: FindingsRun = { run: Number(head[1]), date: head[2] ?? '', findings: [] };
    if (head[3]) run.lens = head[3].trim();
    let cur: Partial<AuditFinding> | null = null;
    const flush = (): void => {
      if (cur?.severity && cur.file !== undefined && cur.validation) {
        run.findings.push({
          severity: cur.severity,
          file: cur.file,
          ...(cur.line !== undefined ? { line: cur.line } : {}),
          evidence: cur.evidence ?? '',
          fix: cur.fix ?? '',
          validation: cur.validation,
        });
      }
      cur = null;
    };
    for (const l of lines.slice(1)) {
      const item = /^- (\w+) `([^`]+)`\s*$/.exec(l);
      if (item) {
        flush();
        if (!SEVERITIES.includes(item[1] ?? '')) continue;
        const loc = /^(.*?)(?::(\d+))?$/.exec(item[2] ?? '');
        cur = {
          severity: item[1] as FindingSeverity,
          file: loc?.[1] ?? '',
          ...(loc?.[2] ? { line: Number(loc[2]) } : {}),
        };
        continue;
      }
      const field = /^ {2}- (evidence|fix|validation): ?(.*)$/.exec(l);
      if (!field || !cur) continue;
      const value = (field[2] ?? '').trim();
      if (field[1] === 'evidence') cur.evidence = value;
      else if (field[1] === 'fix') cur.fix = value;
      else {
        const v = /^(\w+)(?: - (.*))?$/.exec(value);
        if (v && STATES.includes(v[1] ?? ''))
          cur.validation = { state: v[1] as ValidationState, ...(v[2] ? { reason: v[2] } : {}) };
      }
    }
    flush();
    runs.push(run);
  }
  return runs;
}

/** Returns `text` with `run` appended to the `## Findings` section (created at the end if missing). */
export function appendFindingsText(text: string, run: FindingsRun): string {
  const entry = renderFindingsRun(run);
  const idx = text.search(/^## Findings[ \t]*$/m);
  if (idx === -1) return `${text.trimEnd()}\n\n## Findings\n\n${entry}\n`;
  const rest = text.slice(idx + 1);
  const m = rest.search(/\n## /);
  const end = m === -1 ? text.length : idx + 1 + m;
  return `${text.slice(0, end).trimEnd()}\n\n${entry}\n${text.slice(end)}`;
}
