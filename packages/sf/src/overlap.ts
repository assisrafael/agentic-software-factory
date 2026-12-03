// Overlap-aware scheduling: don't start a task that would edit files an in-flight
// task (doing or review, not yet merged) is also editing; that is what causes merge
// conflicts. A task's footprint is its declared `touches` (frontmatter: paths,
// directories ending in /, or globs with * and **) plus what its branch and worktree
// actually changed so far. A held task starts once the task it overlaps has landed.

import fs from 'node:fs';
import { git, gitOk, baseBranch, repoOf, worktreeOf } from './lib.ts';
import type { Task } from './lib.ts';
import type { Config, Scalar } from '@software-factory/core';

// The overlap mode that applies to a task: its own `overlap:`, else its project's, else
// `scheduler.overlap` (the same precedence as `merge:`). Only the exact value `off` switches
// serialization off; anything else, an unknown value included, serializes like the global setting.
export const overlapMode = (t: Task, cfg: Config): 'serialize' | 'off' =>
  String(t.fm.overlap ?? t.project?.fm.overlap ?? cfg.scheduler.overlap) === 'off' ? 'off' : 'serialize';

export interface Inflight {
  name: string;
  repo: string;
  files: string[];
}

const asList = (v: Scalar | undefined): string[] =>
  (Array.isArray(v) ? v : v ? [v] : []).map((s) => String(s).trim().replace(/^\.\//, '')).filter(Boolean);

// The part of a pattern before its first wildcard, with a directory marker.
const stem = (p: string): string => p.split('*')[0] ?? '';
const isGlob = (p: string): boolean => p.includes('*');

// Do two footprint entries (a file, a directory or a glob) possibly touch the same file?
export function entriesOverlap(a: string, b: string): boolean {
  if (!isGlob(a) && !isGlob(b)) {
    const x = a.replace(/\/$/, '');
    const y = b.replace(/\/$/, '');
    return x === y || x.startsWith(`${y}/`) || y.startsWith(`${x}/`);
  }
  const x = stem(a);
  const y = stem(b); // conservative: compare the fixed prefixes
  return x.startsWith(y) || y.startsWith(x);
}

export const firstOverlap = (as: string[], bs: string[]): string | null => {
  for (const a of as) for (const b of bs) if (entriesOverlap(a, b)) return a === b ? a : `${a} ~ ${b}`;
  return null;
};

// Files the task's branch and worktree have changed so far.
function changedFiles(t: Task, cfg: Config): Set<string> {
  const { branch } = t.fm as Record<string, string | undefined>;
  const repo = repoOf(t);
  const worktree = worktreeOf(t, cfg);
  const out = new Set<string>();
  if (!repo || !branch || !fs.existsSync(repo) || !gitOk(repo, 'rev-parse', '--verify', `refs/heads/${branch}`))
    return out;
  try {
    const mb = git(repo, 'merge-base', baseBranch(repo, cfg), branch);
    for (const f of git(repo, 'diff', '--name-only', mb, branch).split('\n')) if (f) out.add(f);
    if (worktree && fs.existsSync(worktree)) {
      for (const l of git(worktree, 'status', '--porcelain').split('\n'))
        if (l.length > 3) out.add(l.slice(3).replace(/^.* -> /, ''));
    }
  } catch {
    /* unreadable branch: declared touches only */
  }
  return out;
}

export function footprint(t: Task, cfg: Config): string[] {
  return [...new Set([...asList(t.fm.touches), ...changedFiles(t, cfg)])];
}

// A task is gated when it is about to start fresh work. Rework after a review
// continues work that is already in flight, so it is not.
export const gated = (t: Task): boolean => !t.fm.branch;

// In-flight footprints: tasks that hold a branch which has not landed yet.
export function inflightFootprints(tasks: Task[], cfg: Config): Inflight[] {
  return tasks
    .filter((t) => (t.fm.status === 'doing' || t.fm.status === 'review') && t.fm.repo && overlapMode(t, cfg) !== 'off')
    .map((t) => ({ name: t.name, repo: repoOf(t) as string, files: footprint(t, cfg) }));
}

// → { by, on } when `t` overlaps an in-flight task in the same repo, else null.
export function blockedBy(t: Task, inflight: Inflight[], cfg: Config): { by: string; on: string } | null {
  if (overlapMode(t, cfg) === 'off' || !t.fm.repo || !gated(t)) return null;
  const mine = footprint(t, cfg);
  if (!mine.length) return null;
  for (const o of inflight) {
    if (o.repo !== repoOf(t) || o.name === t.name) continue;
    const on = firstOverlap(mine, o.files);
    if (on) return { by: o.name, on };
  }
  return null;
}
