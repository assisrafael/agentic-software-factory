// The publish step of a gardener run: when the agent committed a change, the engine creates the gardener's task
// record (G<number>), moves the run's worktree to the task's worktree path, marks the task in `review` with its
// branch, and publishes it (push and pull request) through the same `publishTask` every builder task uses. The
// record is `merge: manual`: a person merges the first version. A run with nothing to fix makes neither.

import { addGardenerTask } from '@software-factory/core';
import type { Config, TaskStore } from '@software-factory/core';
import { CONTROL, WORKSPACE, git, gitOk, worktreeOf, taskStore, ts } from '../lib.ts';
import { setSectionText } from '../journal.ts';
import { nestHeadings } from '../pr-summary.ts';
import { publishTask } from './publish.ts';
import type { GardenerFinding, GardenerOutcome } from './gardener.ts';

export interface GardenerPublish {
  /** The outcome of `runGardener`. */
  outcome: GardenerOutcome;
  /** Repository folder (the `repo:` field is its base name). */
  repo: string;
  /** Directory that was tidied, relative to the repo root. */
  directory: string;
  /** Hash of that directory, kept on the record. */
  dirHash: string;
  /** The findings the run was given. */
  findings: GardenerFinding[];
  cfg: Config;
  workspace?: string;
  store?: TaskStore;
  /** Factory folder holding the gardener records; default the real one. */
  control?: string;
  /** Pushes and opens the pull request; default `publishTask`. */
  publish?: typeof publishTask;
}

export type GardenerPublished =
  | { kind: 'none'; reason: string }
  | { kind: 'published'; task: string; file: string; pr: string | null; published: boolean }
  | { kind: 'failed'; error: string };

export const findingLine = (f: GardenerFinding): string =>
  `${f.tool ? `[${f.tool}] ` : ''}${f.file}${f.line ? `:${f.line}` : ''}: ${f.message}`;

const plural = (n: number, w: string): string => `${n} ${w}${n === 1 ? '' : 's'}`;

/** Creates the G record and the pull request for a committed run; does nothing for any other outcome. */
export async function publishGardenerRun(p: GardenerPublish): Promise<GardenerPublished> {
  const o = p.outcome;
  if (o.kind !== 'committed') {
    const reason = o.kind === 'failed' ? o.error : o.kind === 'rejected' ? o.reason : 'nothing to fix';
    return { kind: 'none', reason };
  }
  if (p.findings.length === 0) return { kind: 'none', reason: 'no findings to cite' };
  const store = p.store ?? taskStore;
  const workspace = p.workspace ?? WORKSPACE;
  const dir = p.directory || '.';
  const list = p.findings.map((f) => `- ${findingLine(f)}`).join('\n');
  const category = [...new Set(p.findings.map((f) => f.tool).filter(Boolean))].join('+') || 'tidy';
  const created = addGardenerTask(
    { control: p.control ?? CONTROL },
    {
      title: `Tidy ${dir}: ${plural(p.findings.length, 'finding')}`,
      repo: p.repo.replace(/\/+$/, '').split('/').pop() as string,
      merge: 'manual',
      goal: `Fix the findings the tools reported in ${dir}, with no other change.`,
      details: `The gardener fixed these findings:\n${list}\n\nThe change stays inside ${dir}. A person merges it.`,
      acceptance: 'Every cited finding is gone from the tool output.\nThe repository checks pass.',
      category,
      dir_hash: p.dirHash,
    },
  );
  if (!created.ok) return { kind: 'failed', error: created.error };
  try {
    const t = store.read(created.file, null, 'gardener');
    const wt = worktreeOf(t, p.cfg, workspace);
    if (o.worktree !== wt) await git(p.repo, 'worktree', 'move', o.worktree, wt);
    const base = (await gitOk(p.repo, 'rev-parse', '--verify', `${o.commit}^`))
      ? await git(p.repo, 'rev-parse', `${o.commit}^`)
      : undefined;
    const summary = [
      '## What changed',
      '',
      `Fixed these findings in ${dir}:`,
      list,
      ...(o.summary ? ['', o.summary] : []),
      '',
      '## How it was checked',
      '',
      `The gardener ran the repository checks on the change (${plural(o.files.length, 'file')}).`,
    ].join('\n');
    store.update(created.file, [
      { edit: (text: string) => setSectionText(text, 'Result', nestHeadings(summary)) },
      { set: { status: 'review', branch: o.branch, ...(base ? { base_sha: base } : {}), updated: ts() } },
      { log: `gardener committed ${o.commit.slice(0, 7)} on ${o.branch}` },
    ]);
  } catch (e) {
    return { kind: 'failed', error: String((e as Error).message).split('\n')[0] ?? 'error' };
  }
  const ok = await (p.publish ?? publishTask)(store.read(created.file, null, 'gardener'), p.cfg, store);
  const pr = store.read(created.file, null, 'gardener').fm.pr;
  return { kind: 'published', task: created.name, file: created.file, pr: pr ? String(pr) : null, published: ok };
}
