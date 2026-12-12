// The mechanical gate for a gardener change: a pure check of what the change touches, how big it is and whether it
// cites the tool finding it fixes. It runs before a pull request is published; a rejection carries its reasons.

/** Areas the gardener never changes, on top of the repo's `gardener.forbidden_paths`. */
export const ALWAYS_FORBIDDEN = ['.github/', '.githooks/', 'package.json', 'pnpm-lock.yaml', 'dist/'];

/** Lockfiles: their changed lines do not count toward the size cap (the files still do). */
const LOCKFILES = [
  'pnpm-lock.yaml',
  'package-lock.json',
  'yarn.lock',
  'npm-shrinkwrap.json',
  'bun.lockb',
  'Cargo.lock',
];

export const isLockfile = (file: string): boolean => LOCKFILES.some((l) => file === l || file.endsWith(`/${l}`));

const globRe = (g: string): RegExp =>
  new RegExp(
    '^' +
      g
        .replace(/[.+^${}()|[\]\\]/g, '\\$&')
        .replace(/\*\*\//g, '\u0000')
        .replace(/\*\*/g, '\u0001')
        .replace(/\*/g, '[^/]*')
        .replace(/\u0000/g, '(?:.*/)?')
        .replace(/\u0001/g, '.*') +
      '$',
  );

/** True when `file` is under a forbidden entry (a folder prefix ending in /, a file name, or a glob). */
export function isForbidden(file: string, extra: string[] = []): boolean {
  return [...ALWAYS_FORBIDDEN, ...extra].some((f) =>
    f.includes('*')
      ? globRe(f).test(file)
      : f.endsWith('/')
        ? file.startsWith(f) || file.includes(`/${f}`)
        : file === f || file.endsWith(`/${f}`),
  );
}

export interface FileChange {
  file: string;
  /** Added plus deleted lines of this file. */
  lines: number;
}

export interface GateInput {
  changes: FileChange[];
  /** The commit messages  of the change. */
  message: string;
  /** The findings the run was given; the change must cite at least one (its file, or file:line). */
  findings: { file: string; line: number }[];
  limits: { maxFiles: number; maxChangedLines: number };
  forbidden?: string[];
}

export type GateResult = { ok: true } | { ok: false; reasons: string[] };

/** True when the text names a finding: its `file:line`, or (for a finding without a line) its file. */
export function citesFinding(message: string, findings: { file: string; line: number }[]): boolean {
  return findings.some((f) => {
    const ref = f.line > 0 ? `${f.file}:${f.line}` : f.file;
    let i = message.indexOf(ref);
    while (i >= 0) {
      if (!/\d/.test(message[i + ref.length] ?? '')) return true;
      i = message.indexOf(ref, i + 1);
    }
    return false;
  });
}

export function gateChange(i: GateInput): GateResult {
  const reasons: string[] = [];
  const bad = i.changes.map((c) => c.file).filter((f) => isForbidden(f, i.forbidden ?? []));
  if (bad.length) reasons.push(`touched a forbidden path: ${bad.join(', ')}`);
  if (i.changes.length > i.limits.maxFiles)
    reasons.push(`changed ${i.changes.length} files, over the limit of ${i.limits.maxFiles}`);
  const lines = i.changes.reduce((n, c) => (isLockfile(c.file) ? n : n + c.lines), 0);
  if (lines > i.limits.maxChangedLines)
    reasons.push(`changed ${lines} lines, over the limit of ${i.limits.maxChangedLines}`);
  if (!citesFinding(i.message, i.findings)) reasons.push('does not cite the tool finding it fixes');
  return reasons.length ? { ok: false, reasons } : { ok: true };
}
