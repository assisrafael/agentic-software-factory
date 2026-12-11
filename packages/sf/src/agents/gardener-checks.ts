// Repo health checks for a gardener change, run in the change's worktree before a pull request is published: the
// configured build/test/lint commands must pass, and per-file coverage of the files that remain must not drop.
// Commands run through the engine's runner; a test passes a fake `exec`.
import { run } from '../lib.ts';

export interface CheckDeps {
  /** Runs a shell command in the worktree; resolves with its output or rejects with the failure text. */
  exec: (command: string, cwd: string) => Promise<string>;
  /** Puts the worktree at a ref (detached) and back; coverage of the base is measured at the base. */
  checkout: (ref: string) => Promise<void>;
}

export interface CheckInput {
  cwd: string;
  /** Commit the change started from, and the ref the change is on (to return to). */
  base: string;
  head: string;
  checks: string[];
  coverage: string[];
  /** Files present in the change's tree (coverage of deleted files is ignored). */
  remaining: (file: string) => boolean;
  deps: CheckDeps;
}

export type CheckResult = { ok: true } | { ok: false; reasons: string[] };

const tail = (e: unknown): string => {
  const x = e as { stderr?: unknown; stdout?: unknown; message?: string };
  return (
    String(x.stderr || x.stdout || x.message || e)
      .trim()
      .split('\n')
      .slice(-3)
      .join(' ')
      .slice(0, 300) || 'failed'
  );
};

/** Reads `{"file": percent}` output; null when it is not that. */
export function parseCoverage(out: string): Record<string, number> | null {
  const start = out.indexOf('{');
  if (start < 0) return null;
  try {
    const o = JSON.parse(out.slice(start)) as unknown;
    if (o === null || typeof o !== 'object' || Array.isArray(o)) return null;
    const r: Record<string, number> = {};
    for (const [k, v] of Object.entries(o)) {
      if (typeof v !== 'number' || !Number.isFinite(v)) return null;
      r[k] = v;
    }
    return r;
  } catch {
    return null;
  }
}

/** Files whose coverage fell between `before` and `after`, among those `remaining`. A file that left the report is not a drop. */
export function coverageDrops(
  before: Record<string, number>,
  after: Record<string, number>,
  remaining: (f: string) => boolean,
): string[] {
  const out: string[] = [];
  for (const [f, b] of Object.entries(before)) {
    const a = after[f];
    if (!remaining(f) || a === undefined) continue;
    if (a < b) out.push(`${f} (${b}% to ${a}%)`);
  }
  return out;
}

export async function checkChange(i: CheckInput): Promise<CheckResult> {
  const reasons: string[] = [];
  for (const c of i.checks) {
    try {
      await i.deps.exec(c, i.cwd);
    } catch (e) {
      reasons.push(`check failed: ${c}: ${tail(e)}`);
    }
  }
  const cmd = i.coverage[0];
  if (cmd && !reasons.length) {
    let after: Record<string, number> | null = null;
    try {
      after = parseCoverage(await i.deps.exec(cmd, i.cwd));
    } catch (e) {
      reasons.push(`coverage command failed: ${cmd}: ${tail(e)}`);
    }
    if (!reasons.length && !after) reasons.push(`coverage output is not a JSON object of file to percent: ${cmd}`);
    if (!reasons.length && after) {
      let before: Record<string, number> | null = null;
      try {
        await i.deps.checkout(i.base);
        before = parseCoverage(await i.deps.exec(cmd, i.cwd));
      } catch (e) {
        reasons.push(`coverage of the base could not be measured: ${tail(e)}`);
      } finally {
        await i.deps.checkout(i.head);
      }
      if (!reasons.length && !before) reasons.push('coverage of the base is not readable');
      if (before) {
        const drops = coverageDrops(before, after, i.remaining);
        if (drops.length) reasons.push(`coverage dropped: ${drops.join(', ')}`);
      }
    }
  }
  return reasons.length ? { ok: false, reasons } : { ok: true };
}

/** The engine's real dependencies: shell commands through `run()`, checkout through git. */
export const realDeps = (git: (cwd: string, ...a: string[]) => Promise<string>, cwd: string): CheckDeps => ({
  exec: (command, dir) => run('sh', ['-c', command], { cwd: dir, long: true, maxBuffer: 64 * 1024 * 1024 }),
  checkout: async (ref) => {
    await git(cwd, 'checkout', '-q', '--detach', ref);
  },
});
