// Merge stage helpers shared by the merge-* modules: small string and process helpers, the protected-path match and the
// tip push. Imports nothing from the other merge-* modules.

import type { Config } from '@software-factory/core';
import { globRe } from './overlap.ts';
import type { Task } from './lib.ts';
import { git, pushBranch, readRecord, isAlive, taskStore } from './lib.ts';

export const errMessage = (e: unknown): string => (e instanceof Error ? e.message : String(e));
export const errStderr = (e: unknown): string => String((e as { stderr?: unknown } | null)?.stderr ?? '');
export const num = (v: unknown): number => Number(v) || 0;
export const names = (out: string): string[] => out.split('\n').filter(Boolean);
export const live = (kind: string, name: string): boolean => {
  const r = readRecord(kind, name);
  return !!r && isAlive(r);
};

// The files of the PR that sit on a protected path: `merge.protected_paths` plus the project's and the task's own
// `protected_paths:`. What the branch changed against the base (the raw list, generated files included) is matched against the globs.
const asGlobs = (v: unknown): string[] =>
  (Array.isArray(v) ? v : v ? [v] : []).map((s) => String(s).trim().replace(/^\.\//, '')).filter(Boolean);

// Every path a diff touches, unfiltered (no `scheduler.ignore`, no `linguist-generated`): the raw list the security
// matches run on. `-z` output is NUL-split so quoting never applies; a rename or copy yields both its old and new path.
export async function rawChanged(repo: string, range: string): Promise<string[]> {
  const parts = (await git(repo, 'diff', '--name-status', '-z', '--no-renames', range)).split('\0');
  const out = new Set<string>();
  for (let i = 0; i < parts.length; i++) {
    const status = parts[i];
    if (!status) continue;
    const n = /^[RC]/.test(status) ? 2 : 1;
    for (const f of parts.slice(i + 1, i + 1 + n)) if (f) out.add(f);
    i += n;
  }
  return [...out];
}

export async function pushTip(t: Task, worktree: string, branch: string): Promise<string> {
  try {
    await pushBranch(worktree, branch);
    return '';
  } catch (e) {
    const err = (errStderr(e) || errMessage(e)).trim().split('\n')[0];
    taskStore.appendLogOnce(t.file, `could not push ${branch} to PR ${t.fm.pr}: ${err}; will retry`);
    return err || 'push failed';
  }
}

export async function protectedHits(
  t: Task,
  cfg: Config,
  repo: string,
  branch: string,
  base: string,
): Promise<string[]> {
  const globs = [
    ...(cfg.merge.protected_paths ?? []),
    ...asGlobs(t.project?.fm.protected_paths),
    ...asGlobs(t.fm.protected_paths),
  ];
  if (!globs.length) return [];
  const res = globs.map(globRe);
  const changed = await rawChanged(repo, `${base}...${branch}`);
  return changed.filter((f) => res.some((r) => r.test(f)));
}
