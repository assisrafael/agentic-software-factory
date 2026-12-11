// Generic adapter for the gardener's clean-up tools: runs one configured command in a repo (through the engine's
// runner) and reads its output into findings (file, line, message). A new tool needs settings, not code: the output
// format is either JSON lines (with the field names to read) or a regular expression with named groups.
import { run } from './lib.ts';

export interface Finding {
  file: string;
  line: number;
  message: string;
}

export type ToolFormat =
  | {
      kind: 'jsonl';
      /** Field names to read; defaults are `file`, `line`, `message`. A dotted path reaches into objects. */
      fields?: { file?: string; line?: string; message?: string };
    }
  | {
      kind: 'regex';
      /** Matched against every output line; needs the named groups `file` and `message`, and `line` (optional). */
      pattern: string;
    };

export interface ToolSpec {
  /** Command line, run with `sh -c` in the repo folder. */
  command: string;
  format: ToolFormat;
  /** Exit codes that mean the tool ran (many linters exit 1 when they find something). Default [0]. */
  okExitCodes?: number[];
  /** Time limit for the tool in milliseconds; default the engine's long limit. */
  timeoutMs?: number;
}

export type ToolResult = { ok: true; findings: Finding[] } | { ok: false; error: string; findings: [] };

const fail = (error: string): ToolResult => ({ ok: false, error, findings: [] });

const pick = (obj: unknown, pathExpr: string): unknown =>
  pathExpr
    .split('.')
    .reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), obj);

const toLine = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^\d+$/.test(v.trim()) ? Number(v) : NaN;
  return Number.isInteger(n) && n >= 0 ? n : null;
};

/** Reads tool output into findings, or returns an error text when the output cannot be read. Nothing but blank lines is "no findings". */
export function parseOutput(output: string, format: ToolFormat): Finding[] | string {
  const lines = output.split(/\r?\n/).filter((l) => l.trim() !== '');
  const findings: Finding[] = [];
  if (format.kind === 'jsonl') {
    const f = { file: 'file', line: 'line', message: 'message', ...format.fields };
    for (const [i, text] of lines.entries()) {
      let obj: unknown;
      try {
        obj = JSON.parse(text);
      } catch {
        return `output line ${i + 1} is not JSON`;
      }
      const file = pick(obj, f.file);
      const line = toLine(pick(obj, f.line));
      const message = pick(obj, f.message);
      if (typeof file !== 'string' || !file || typeof message !== 'string' || line === null)
        return `output line ${i + 1} lacks a usable ${f.file}, ${f.line} or ${f.message}`;
      findings.push({ file, line, message });
    }
    return findings;
  }
  let re: RegExp;
  try {
    re = new RegExp(format.pattern);
  } catch {
    return `the pattern is not a valid regular expression`;
  }
  for (const text of lines) {
    const g = re.exec(text)?.groups;
    if (!g?.file || g.message === undefined) continue;
    const line = g.line === undefined ? 0 : toLine(g.line);
    if (line === null) continue;
    findings.push({ file: g.file, line, message: g.message.trim() });
  }
  if (lines.length > 0 && findings.length === 0) return 'no output line matches the pattern';
  return findings;
}

/** Runs the tool in `repoDir` and returns its findings, or an error and no findings. */
export async function runTool(repoDir: string, spec: ToolSpec): Promise<ToolResult> {
  const ok = spec.okExitCodes ?? [0];
  let stdout: string;
  try {
    stdout = await run('sh', ['-c', spec.command], {
      cwd: repoDir,
      long: true,
      maxBuffer: 16 * 1024 * 1024,
      ...(spec.timeoutMs ? { timeoutMs: spec.timeoutMs } : {}),
    });
  } catch (e) {
    const err = e as { code?: unknown; status?: unknown; stdout?: unknown; stderr?: unknown; message?: string };
    const status = typeof err.status === 'number' ? err.status : null;
    if (err.code === 'ETIMEDOUT') return fail(`"${spec.command}" timed out`);
    if (status === null || !ok.includes(status)) {
      const tail = String(err.stderr ?? '')
        .trim()
        .split('\n')
        .slice(-3)
        .join(' ')
        .slice(0, 300);
      return fail(
        `"${spec.command}" failed${status === null ? '' : ` with exit code ${status}`}${tail ? `: ${tail}` : ''}`,
      );
    }
    stdout = String(err.stdout ?? '');
  }
  const parsed = parseOutput(stdout, spec.format);
  if (typeof parsed === 'string') return fail(`"${spec.command}" printed output that cannot be read: ${parsed}`);
  return { ok: true, findings: parsed };
}
