// Overlap-aware scheduling: don't start a task that would edit files an in-flight
// task (doing or review, not yet merged) is also editing; that is what causes merge
// conflicts. A task's footprint is its declared `touches` (frontmatter: paths,
// directories ending in /, or globs with * and **) plus what its branch and worktree
// actually changed so far. A held task starts once the task it overlaps has landed.

import fs from 'node:fs';
import path from 'node:path';
import { git, gitOk, baseBranch, repoOf, worktreeOf, STATE } from './lib.ts';
import { gitSync, gitOkSync, baseBranchSync } from './cli-sync.ts';
import { priorityOf } from './lib.ts';
import type { Task } from './lib.ts';
import { PRIORITIES } from '@software-factory/core';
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
  /** `doing` or `review`; a missing status counts as `doing`. */
  status?: string;
  /** Files the branch added (not in the base): a directory `touches` entry of another task does not collide with these. */
  added?: string[];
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

// The git reads below are written once, as generators that yield what they need (`git`, a yes/no `git`, the base
// branch). The dispatcher drives them with the awaited runner (`inflightFootprints`, `blockedBy`, ...); the read models
// of the CLI commands (status, graph, view, task show) drive the same code with the blocking helpers (`...Sync`).
type Op = { k: 'git' | 'ok'; repo: string; args: string[] } | { k: 'base'; repo: string; cfg: Config };
type Io<T> = Generator<Op, T, never>;
const gitOp = (repo: string, ...args: string[]): Op => ({
  k: 'git',
  repo,
  args,
});
const okOp = (repo: string, ...args: string[]): Op => ({ k: 'ok', repo, args });
const baseOp = (repo: string, cfg: Config): Op => ({ k: 'base', repo, cfg });
// `yield` has no type of its own here: what an Op answers is a string (`git`, `base`) or a boolean (`ok`).
const ask = function* <T>(op: Op): Generator<Op, T, never> {
  return (yield op) as unknown as T;
};
function driveSync<T>(g: Io<T>): T {
  let step = g.next();
  while (!step.done) {
    const op = step.value;
    try {
      const v =
        op.k === 'base'
          ? baseBranchSync(op.repo, op.cfg)
          : op.k === 'ok'
            ? gitOkSync(op.repo, ...op.args)
            : gitSync(op.repo, ...op.args);
      step = g.next(v as never);
    } catch (e) {
      step = g.throw(e);
    }
  }
  return step.value;
}
async function drive<T>(g: Io<T>): Promise<T> {
  let step = g.next();
  while (!step.done) {
    const op = step.value;
    try {
      const v =
        op.k === 'base'
          ? await baseBranch(op.repo, op.cfg)
          : op.k === 'ok'
            ? await gitOk(op.repo, ...op.args)
            : await git(op.repo, ...op.args);
      step = g.next(v as never);
    } catch (e) {
      step = g.throw(e);
    }
  }
  return step.value;
}

// Files the task's branch and worktree have changed so far; `added` collects those that are new (not in the base).
function* changedFiles(t: Task, cfg: Config, added?: Set<string>): Io<Set<string>> {
  const { branch } = t.fm as Record<string, string | undefined>;
  const repo = repoOf(t);
  const worktree = worktreeOf(t, cfg);
  const out = new Set<string>();
  if (
    !repo ||
    !branch ||
    !fs.existsSync(repo) ||
    !(yield* ask<boolean>(okOp(repo, 'rev-parse', '--verify', `refs/heads/${branch}`)))
  )
    return out;
  try {
    const mb = yield* ask<string>(gitOp(repo, 'merge-base', yield* ask<string>(baseOp(repo, cfg)), branch));
    for (const f of (yield* ask<string>(gitOp(repo, 'diff', '--name-only', mb, branch))).split('\n')) if (f) out.add(f);
    if (added)
      for (const f of (yield* ask<string>(gitOp(repo, 'diff', '--name-only', '--diff-filter=A', mb, branch))).split(
        '\n',
      ))
        if (f) added.add(f);
    if (worktree && fs.existsSync(worktree)) {
      for (const l of (yield* ask<string>(gitOp(worktree, 'status', '--porcelain'))).split('\n'))
        if (l.length > 3) {
          const f = l.slice(3).replace(/^.* -> /, '');
          out.add(f);
          if (added && (l.startsWith('??') || l[0] === 'A')) added.add(f);
        }
    }
  } catch {
    /* unreadable branch: declared touches only */
  }
  return out;
}

// A glob (`**/` = any directories, `**` = anything, `*` = within one segment) as a RegExp.
export function globRe(g: string): RegExp {
  let re = '';
  for (let i = 0; i < g.length; i++) {
    const c = g[i] as string;
    if (c === '*') {
      if (g[i + 1] === '*') {
        i++;
        if (g[i + 1] === '/') {
          i++;
          re += '(?:.*/)?';
        } else re += '.*';
      } else re += '[^/]*';
    } else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`);
}

// Which of these paths does the repo mark `linguist-generated`? Asked to git itself, one call.
function* markedGenerated(t: Task, paths: string[]): Io<Set<string>> {
  const out = new Set<string>();
  const repo = repoOf(t);
  const wt = repo ? worktreeOf(t) : undefined;
  const dir = wt && fs.existsSync(wt) ? wt : repo;
  if (!paths.length || !dir || !fs.existsSync(dir)) return out;
  try {
    const parts = (yield* ask<string>(gitOp(dir, 'check-attr', '-z', 'linguist-generated', '--', ...paths))).split(
      '\0',
    );
    for (let i = 0; i + 2 < parts.length; i += 3)
      if (!['unspecified', 'unset', 'false'].includes(parts[i + 2] as string)) out.add(parts[i] as string);
  } catch {
    /* no attributes: nothing marked */
  }
  return out;
}

// Footprint entries that match `scheduler.soft_paths`: cheap to merge, never a reason to hold a task.
export function dropSoft(cfg: Config, entries: string[]): string[] {
  const res = (cfg.scheduler.soft_paths ?? []).map(globRe);
  return entries.filter((e) => !res.some((r) => r.test(e) || r.test(e.endsWith('/') ? e : `${e}/`)));
}

// Footprint entries that are generated files: matched by `scheduler.ignore` or `linguist-generated`.
function* dropGeneratedIo(t: Task, cfg: Config, entries: string[]): Io<string[]> {
  const res = (cfg.scheduler.ignore ?? []).map(globRe);
  const byConfig = (e: string) => res.some((r) => r.test(e) || r.test(e.endsWith('/') ? e : `${e}/`));
  const rest = entries.filter((e) => !byConfig(e));
  // a directory entry is probed through a file inside it; a glob entry is not checked
  const probe = (e: string) => (e.endsWith('/') ? `${e}x` : e);
  const marked = yield* markedGenerated(t, rest.filter((e) => !isGlob(e)).map(probe));
  return rest.filter((e) => isGlob(e) || !marked.has(probe(e)));
}

export const dropGenerated = (t: Task, cfg: Config, entries: string[]): Promise<string[]> =>
  drive(dropGeneratedIo(t, cfg, entries));
export const dropGeneratedSync = (t: Task, cfg: Config, entries: string[]): string[] =>
  driveSync(dropGeneratedIo(t, cfg, entries));

function* footprintIo(t: Task, cfg: Config, added?: Set<string>): Io<string[]> {
  const all = [...new Set([...asList(t.fm.touches), ...(yield* changedFiles(t, cfg, added))])];
  return dropSoft(cfg, yield* dropGeneratedIo(t, cfg, all));
}
export const footprint = (t: Task, cfg: Config, added?: Set<string>): Promise<string[]> =>
  drive(footprintIo(t, cfg, added));
export const footprintSync = (t: Task, cfg: Config, added?: Set<string>): string[] =>
  driveSync(footprintIo(t, cfg, added));

// A task is gated when it is about to start fresh work. Rework after a review
// continues work that is already in flight, so it is not.
export const gated = (t: Task): boolean => !t.fm.branch;

// In-flight footprints: tasks that hold a branch which has not landed yet.
function* inflightIo(tasks: Task[], cfg: Config): Io<Inflight[]> {
  const out: Inflight[] = [];
  for (const t of tasks) {
    if (!(
      (t.fm.status === 'doing' || t.fm.status === 'review') &&
      t.fm.repo &&
      !t.fm.audit &&
      overlapMode(t, cfg) !== 'off'
    ))
      continue;
    const added = new Set<string>();
    const files = yield* footprintIo(t, cfg, added);
    out.push({
      name: t.name,
      repo: repoOf(t) as string,
      files,
      status: String(t.fm.status),
      ...(added.size ? { added: [...added] } : {}),
    });
  }
  return out;
}
export const inflightFootprints = (tasks: Task[], cfg: Config): Promise<Inflight[]> => drive(inflightIo(tasks, cfg));
export const inflightFootprintsSync = (tasks: Task[], cfg: Config): Inflight[] => driveSync(inflightIo(tasks, cfg));

// First overlap of my footprint with an in-flight task's. A directory entry of mine (`src/`) overlaps only a file of
// theirs that already exists in the base, not one their branch added: a new file cannot conflict with anything.
function overlapWith(mine: string[], o: Inflight): string | null {
  const added = new Set(o.added ?? []);
  for (const a of mine)
    for (const b of o.files) {
      if (a.endsWith('/') && added.has(b)) continue;
      if (entriesOverlap(a, b)) return a === b ? a : `${a} ~ ${b}`;
    }
  return null;
}

// → { by, on } when `t` overlaps an in-flight task in the same repo, else null.
type Hold = { by: string; on: string } | null;
// A critical task is not held by a task in review (it stopped writing code); `alongside`, when given, collects those.
const isCritical = (t: Task): boolean => priorityOf(t) === PRIORITIES.indexOf('critical');
function* blockedByIo(t: Task, inflight: Inflight[], cfg: Config, alongside?: NonNullable<Hold>[]): Io<Hold> {
  if (overlapMode(t, cfg) === 'off' || !t.fm.repo || !gated(t)) return null;
  const mine = yield* footprintIo(t, cfg);
  if (!mine.length) return null;
  for (const o of inflight) {
    if (o.repo !== repoOf(t) || o.name === t.name) continue;
    const on = overlapWith(mine, o);
    if (!on) continue;
    if (o.status === 'review' && isCritical(t)) {
      alongside?.push({ by: o.name, on });
      continue;
    }
    return { by: o.name, on };
  }
  return null;
}
export const blockedBy = (t: Task, inflight: Inflight[], cfg: Config, alongside?: NonNullable<Hold>[]): Promise<Hold> =>
  drive(blockedByIo(t, inflight, cfg, alongside));
export const blockedBySync = (t: Task, inflight: Inflight[], cfg: Config): Hold =>
  driveSync(blockedByIo(t, inflight, cfg));

// The pass writes the in-flight footprints here once per pass so the sidebar's poll reads a file instead of running
// git for every in-flight task: { at, inflight: Inflight[] } in .dispatcher/footprints.json.
export const FOOTPRINTS_FILE = path.join(STATE, 'footprints.json');
export function writeFootprints(inflight: Inflight[]): void {
  try {
    fs.mkdirSync(STATE, { recursive: true });
    fs.writeFileSync(`${FOOTPRINTS_FILE}.tmp`, JSON.stringify({ at: Date.now(), inflight }));
    fs.renameSync(`${FOOTPRINTS_FILE}.tmp`, FOOTPRINTS_FILE);
  } catch {
    /* the sidebar just shows no overlap holds */
  }
}
export function readFootprints(): Inflight[] {
  try {
    const j = JSON.parse(fs.readFileSync(FOOTPRINTS_FILE, 'utf8'));
    return Array.isArray(j.inflight) ? j.inflight : [];
  } catch {
    return [];
  }
}
