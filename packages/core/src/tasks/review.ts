// Structured view of a task's `## Review` section: one entry per `### Round N (date) - verdict` heading.
// The parser reads the markdown the dispatcher renders (journal findings, CI failures, human PR feedback) and the
// older hand-written entries in the repo's task files.

export type ReviewSource = 'reviewer' | 'human' | 'ci';
export type Severity = 'must-fix' | 'nit' | 'info';

export interface ReviewFinding {
  severity: Severity;
  file?: string;
  line?: number;
  text: string;
}

export interface ReviewRound {
  round: number | null;
  date: string;
  source: ReviewSource;
  /** `approved`, `changes_requested`, or '' when the entry carries none. */
  verdict: string;
  findings: ReviewFinding[];
}

const normVerdict = (v: string): string =>
  v
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
const VERDICT = /^(approved|changes_requested|failed|pending)$/;

function sectionBody(markdown: string): string {
  const m = /^## Review[ \t]*$/m.exec(markdown);
  if (!m) return '';
  const rest = markdown.slice(m.index + m[0].length);
  const end = rest.search(/\n## /);
  return end === -1 ? rest : rest.slice(0, end);
}

/** `path:line`, `path:~line` or `path` in backticks, or bare; the line is optional. */
function splitLocation(s: string): { file: string; line?: number } | null {
  const t = s.trim();
  if (t === '' || /[\s`]/.test(t)) return null;
  const colon = t.indexOf(':');
  const file = colon === -1 ? t : t.slice(0, colon);
  const tail = colon === -1 ? '' : t.slice(colon + 1);
  if (file === '' || !(file.includes('.') || file.includes('/'))) return null;
  if (tail !== '') {
    const m = /^~?(\d+)(?:-\d+)?$/.exec(tail);
    if (!m?.[1]) return null;
    return { file, line: Number(m[1]) };
  }
  // A bare name without a line is a mention, not a location, unless it is a path.
  return file.includes('/') ? { file } : null;
}

const SEVERITY = /^(?:\*\*)?(must[- ]fix|nit|info)(?:\*\*)?(?=[\s:,.\-–—]|$)/i;

function reviewerFinding(first: string, cont: string[]): ReviewFinding | null {
  const m = SEVERITY.exec(first);
  if (!m || !m[1]) return null;
  const severity = m[1].toLowerCase().replace(' ', '-') as Severity;
  let rest = first.slice(m[0].length);
  // `**must-fix**:` puts the colon after the closing stars; swallow separators between severity and the rest.
  rest = rest.replace(/^\s*[:,\-–—]?\s*/, '');
  let file: string | undefined;
  let line: number | undefined;
  const tick = /^`([^`]+)`/.exec(rest);
  if (tick?.[1]) {
    const loc = splitLocation(tick[1]);
    if (loc) {
      file = loc.file;
      line = loc.line;
      rest = rest.slice(tick[0].length).replace(/^\s*[:,\-–—]?\s*/, '');
    }
  }
  const text = [rest, ...cont.map((c) => c.trim())].join(' ').trim();
  return { severity, ...(file ? { file } : {}), ...(line ? { line } : {}), text };
}

function humanFindings(lines: string[]): ReviewFinding[] {
  const out: ReviewFinding[] = [];
  let cur: ReviewFinding | null = null;
  const flush = (): void => {
    if (cur) out.push({ ...cur, text: cur.text.trim() });
    cur = null;
  };
  for (const l of lines) {
    const inline = /^\s{2}- (.+?), ([^\s,:]+?)(?::(\d+))?:\s*$/.exec(l);
    if (inline?.[2]) {
      flush();
      cur = { severity: 'must-fix', file: inline[2], ...(inline[3] ? { line: Number(inline[3]) } : {}), text: '' };
      continue;
    }
    if (/^- .+\(\w+\):\s*$/.test(l)) {
      flush();
      cur = { severity: 'must-fix', text: '' };
      continue;
    }
    const q = /^\s*> ?(.*)$/.exec(l);
    if (q && cur) cur.text += `${cur.text ? ' ' : ''}${q[1]}`;
  }
  flush();
  return out.filter((f) => f.text || f.file);
}

function ciFindings(lines: string[]): ReviewFinding[] {
  const out: ReviewFinding[] = [];
  for (const l of lines) {
    const m = /^- check: (.+)$/.exec(l);
    if (m?.[1]) out.push({ severity: 'must-fix', text: `check: ${m[1].trim()}` });
  }
  return out;
}

/** `### Round N (date) - verdict`, date and verdict optional; returns [full, n, date, verdict] like the old regex. */
function parseHead(line: string): [string, string, string | undefined, string | undefined] | null {
  const prefix = '### Round ';
  if (!line.startsWith(prefix)) return null;
  let end = prefix.length;
  while (end < line.length && line.charCodeAt(end) >= 48 && line.charCodeAt(end) <= 57) end++;
  if (end === prefix.length && line[end] === '?') end++;
  const num = line.slice(prefix.length, end);
  if (!num) return null;
  let rest = line.slice(end);
  let date: string | undefined;
  if (rest.startsWith(' (')) {
    const close = rest.indexOf(')');
    if (close !== -1) {
      date = rest.slice(2, close);
      rest = rest.slice(close + 1);
    }
  }
  const t = rest.trim();
  if (t === '') return [line, num, date, undefined];
  if (!t.startsWith('- ') && t !== '-') return null;
  return [line, num, date, t.slice(1).trim()];
}

export function parseReview(markdown: string): ReviewRound[] {
  const body = sectionBody(markdown);
  const rounds: ReviewRound[] = [];
  const parts = body.split(/^(?=### )/m).filter((p) => p.startsWith('### '));
  for (const part of parts) {
    const lines = part.split('\n');
    const head = parseHead(lines[0] ?? '');
    if (!head) continue;
    const rest = lines.slice(1);
    let verdict = normVerdict(head[3] ?? '');
    if (!VERDICT.test(verdict)) {
      const v = /\*\*Verdict: ([a-z_ -]+)\*\*/i.exec(part);
      verdict = v?.[1] ? normVerdict(v[1]) : '';
    }
    const src = /^source: (ci|human)\b/m.exec(part)?.[1] as ReviewSource | undefined;
    const source: ReviewSource = src ?? 'reviewer';
    let findings: ReviewFinding[];
    if (source === 'ci') findings = ciFindings(rest);
    else if (source === 'human') findings = humanFindings(rest);
    else {
      findings = [];
      for (let i = 0; i < rest.length; i++) {
        const m = /^- (.*)$/.exec(rest[i] ?? '');
        if (!m) continue;
        const cont: string[] = [];
        while (i + 1 < rest.length && /^\s+\S/.test(rest[i + 1] ?? '')) cont.push(rest[++i] ?? '');
        const f = reviewerFinding(m[1] ?? '', cont);
        if (f) findings.push(f);
      }
    }
    rounds.push({
      round: head[1] === '?' || !head[1] ? null : Number(head[1]),
      date: head[2] ?? '',
      source,
      verdict,
      findings,
    });
  }
  return rounds;
}

export interface ReviewCounts {
  rounds: number;
  mustFix: number;
  nits: number;
  /** Rounds with at least one must-fix finding. */
  roundsWithMustFix: number;
}

export function reviewCounts(rounds: ReviewRound[]): ReviewCounts {
  let mustFix = 0;
  let nits = 0;
  let withMust = 0;
  for (const r of rounds) {
    const m = r.findings.filter((f) => f.severity === 'must-fix').length;
    mustFix += m;
    nits += r.findings.filter((f) => f.severity === 'nit').length;
    if (m > 0) withMust++;
  }
  return { rounds: rounds.length, mustFix, nits, roundsWithMustFix: withMust };
}
