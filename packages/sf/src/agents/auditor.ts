// Auditor stage of the dispatcher: a task with `audit: <lens>` is run by a read-only auditor in a detached worktree of
// its repository (no branch, no pull request). `result` ends the task done, `blocked` blocks it (journal.ts applies both).
// Timeouts, recovery and budget accounting are separate work.

import fs from 'node:fs';
import path from 'node:path';
import {
  ROOT,
  CONTROL,
  CONFIG_FILE,
  ts,
  setFields,
  appendLog,
  git,
  gitOk,
  baseBranch,
  startPoint,
  isAlive,
  listRecords,
  readRecord,
  repoOf,
  worktreeOf,
  portablePath,
  blockedDetail,
  setCmdTask,
} from '../lib.ts';
import { auditorRulesLines, unknownLensReason } from './rules.ts';
import { spawnClaude, endRun, classifyRun } from './run.ts';
import type { Task } from '../lib.ts';
import type { Config } from '@software-factory/core';

const KIND = 'auditors';

type Say = (msg: string) => void;
type Act = (fn: () => void) => void;

export const readAuditor = (name: string) => readRecord(KIND, name);

/** True for a task that declares an audit lens: it goes to an auditor, never to a builder. */
export const isAuditTask = (t: Task): boolean => typeof t.fm.audit === 'string' && t.fm.audit !== '' && !!t.fm.repo;

export const liveAuditors = (): number =>
  listRecords(KIND).filter((n) => {
    const r = readAuditor(n);
    return r && isAlive(r);
  }).length;

/** Auditor slots left under `auditor.max_parallel_auditors`. */
export const auditorSlots = (cfg: Config): number => Math.max(0, cfg.auditor.max_parallel_auditors - liveAuditors());

export function auditorPrompt(task: Task, cfg: Config, wt: string): string {
  const lens = String(task.fm.audit);
  void cfg;
  return [
    `You are a read-only auditor for the software factory task pool. Your lens: ${lens}.`,
    ...auditorRulesLines(lens),
    `Read ${CONFIG_FILE} (the settings) first.`,
    `Your task file is ${task.file}. Audit the repository according to its Goal, Details and acceptance criteria. Read it freely, but it is not yours to edit: the dispatcher writes it from what you report with \`sf-auditor\` (below), and a direct edit is reverted.`,
    'Report only with `sf-auditor` (already on your PATH, bound to this task): `sf-auditor finding ...` for each finding, `sf-auditor log "<one line>"` for progress, `sf-auditor assumption "<what you assumed>"`, `sf-auditor decision "<a choice you made and why>"`, `sf-auditor result --summary "<what you covered and found>"` when done (for long text use `--summary -` and a heredoc on stdin) and `sf-auditor blocked --reason "<why>"` if progress is impossible. `result` ends the task, so call it last.',
    '',
    `The dispatcher already created a read-only checkout (a detached git worktree) of the repository at ${wt}. Your working directory is that worktree.`,
    'You audit only: do not change any file, do not commit, do not create or switch branches, do not push and do not open a pull request. No branch or pull request is made for an audit task. Do not create or remove worktrees and never touch the main checkout of the repository.',
    '',
    'If anything is unclear, make a reasonable assumption and record it with `sf-auditor assumption`; a choice between alternatives goes in with `sf-auditor decision`.',
    'If progress is truly impossible, run `sf-auditor blocked --reason "<why>"`. Do not edit any task file. Do not use the asf plugin. Do not write memories.',
  ].join('\n');
}

export async function startAuditor(task: Task, cfg: Config): Promise<void> {
  const name = task.name;
  const lens = String(task.fm.audit);
  const repo = repoOf(task);
  if (!repo || !fs.existsSync(repo) || !(await gitOk(repo, 'rev-parse', '--git-dir')))
    throw new Error(`repo is not a git repository: ${String(task.fm.repo)}`);
  const bad = unknownLensReason(lens);
  let warn: string | undefined;
  const wt = worktreeOf(task, cfg);
  if (!bad && !fs.existsSync(wt)) {
    const base = await baseBranch(repo, cfg);
    const sp = await startPoint(repo, cfg, base);
    warn = sp.warn;
    fs.mkdirSync(path.dirname(wt), { recursive: true });
    await git(repo, 'worktree', 'add', '--detach', wt, sp.ref);
  }
  setFields(task.file, { status: 'doing', started: ts(), updated: ts() });
  if (warn) appendLog(task.file, `dispatcher: ${warn}`);
  if (bad) {
    setFields(task.file, {
      status: 'blocked',
      blocked_reason: 'needs_human',
      blocked_detail: blockedDetail(bad),
      updated: ts(),
    });
    appendLog(task.file, bad);
    return;
  }
  appendLog(task.file, `dispatcher started ${lens} auditor in <worktree>`);
  spawnClaude({
    kind: KIND,
    name,
    cwd: wt,
    cfg,
    model: cfg.auditor.model,
    effort: cfg.auditor.effort,
    prompt: auditorPrompt(task, cfg, wt),
    addDirs: [ROOT, CONTROL],
    logName: `${name}.audit.log`,
    meta: { lens },
    onError: (e: Error) => {
      const why = `auditor failed to start: ${e.message}`;
      setFields(task.file, {
        status: 'blocked',
        blocked_reason: 'start_failed',
        blocked_detail: blockedDetail(why),
        updated: ts(),
      });
      appendLog(task.file, why);
    },
  });
}

// Removes the audit worktree once its run is over, so the repository is as it was (a worktree that holds changes
// is kept and named, never discarded).
export async function releaseWorktree(t: Task, cfg: Config): Promise<void> {
  const repo = repoOf(t);
  const wt = worktreeOf(t, cfg);
  if (!repo || !fs.existsSync(wt)) return;
  try {
    const dirty = (await git(wt, 'status', '--porcelain')).trim();
    if (dirty) {
      appendLog(t.file, 'auditor left changes in its worktree <worktree>; kept for a person to look at');
      return;
    }
    await git(repo, 'worktree', 'remove', wt);
  } catch (e) {
    appendLog(t.file, `could not remove the audit worktree <worktree>: ${String((e as Error).message).split('\n')[0]}`);
  }
}

/** Auditors that ended: `result` and `blocked` were already applied from the journal; an auditor that ended without either blocks the task. */
export async function collectAuditors(tasks: Task[], cfg: Config, say: Say, act: Act): Promise<void> {
  for (const t of tasks) {
    const rec = readAuditor(t.name);
    if (!rec || isAlive(rec)) continue;
    setCmdTask(t.name);
    let pending: Promise<void> | undefined;
    const noResult = t.fm.status === 'doing';
    if (noResult) {
      const cls = rec.out ? classifyRun(rec.out) : { kind: 'crash', message: 'no output' };
      const why = `auditor exited without reporting a result (${cls.kind}: ${cls.message || 'no message'}; log: ${portablePath(rec.log)})`;
      say(`${t.name}: auditor exited without finishing -> blocked`);
      act(() => {
        setFields(t.file, {
          status: 'blocked',
          blocked_reason: 'needs_human',
          blocked_detail: blockedDetail(why),
          updated: ts(),
        });
        appendLog(t.file, why);
      });
    }
    act(() => {
      pending = (async () => {
        await releaseWorktree(t, cfg);
        endRun(KIND, t.name, rec as never, {
          outcome: noResult ? 'no_result' : t.fm.status,
        });
      })();
    });
    await pending;
  }
}
