// Auditor stage of the dispatcher: a task with `audit: <lens>` is run by a read-only auditor in a detached worktree of
// its repository (no branch, no pull request). `result` ends the task done, `blocked` blocks it (journal.ts applies both).
// A run is bounded by `auditor.max_minutes`, recovered from its on-disk record, retried on transient failures and
// counted in the budget through its `auditor_finished` event.

import fs from 'node:fs';
import path from 'node:path';
import {
  ROOT,
  CONTROL,
  CONFIG_FILE,
  ts,
  taskStore,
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
  event,
  consolidateTaskJournal,
} from '../lib.ts';
import type { TaskStore } from '@software-factory/core';
import { auditorRulesLines, unknownLensReason } from './rules.ts';
import {
  spawnClaude,
  endRun,
  classifyRun,
  readLimit,
  holdForLimit,
  hhmm,
  retryable,
  retriesLeft,
  breakerFailure,
  backoffMs,
} from './run.ts';
import type { RunClass } from './run.ts';
import { ranMs } from '../lib-procs.ts';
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

export async function startAuditor(task: Task, cfg: Config, store: TaskStore = taskStore()): Promise<void> {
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
  store.setFields(task.file, { status: 'doing', started: ts(), updated: ts() });
  if (warn) store.appendLog(task.file, `dispatcher: ${warn}`);
  if (bad) {
    store.setFields(task.file, {
      status: 'blocked',
      blocked_reason: 'needs_human',
      blocked_detail: blockedDetail(bad),
      updated: ts(),
    });
    store.appendLog(task.file, bad);
    return;
  }
  store.appendLog(task.file, `dispatcher started ${lens} auditor in <worktree>`);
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
      store.setFields(task.file, {
        status: 'blocked',
        blocked_reason: 'start_failed',
        blocked_detail: blockedDetail(why),
        updated: ts(),
      });
      store.appendLog(task.file, why);
    },
  });
}

// Removes the audit worktree once its run is over, so the repository is as it was (a worktree that holds changes
// is kept and named, never discarded).
export async function releaseWorktree(t: Task, cfg: Config, store: TaskStore = taskStore()): Promise<void> {
  const repo = repoOf(t);
  const wt = worktreeOf(t, cfg);
  if (!repo || !fs.existsSync(wt)) return;
  try {
    const dirty = (await git(wt, 'status', '--porcelain')).trim();
    if (dirty) {
      store.appendLog(t.file, 'auditor left changes in its worktree <worktree>; kept for a person to look at');
      return;
    }
    await git(repo, 'worktree', 'remove', wt);
  } catch (e) {
    store.appendLog(
      t.file,
      `could not remove the audit worktree <worktree>: ${String((e as Error).message).split('\n')[0]}`,
    );
  }
}

/** What happens to a `doing` audit task whose auditor ended without `result` or `blocked`. */
export function auditorExitDecision(cls: RunClass, cfg: Config, t: Task): 'retry' | 'blocked' {
  return retryable(cls) && retriesLeft(cfg, t) ? 'retry' : 'blocked';
}

/**
 * Auditors that ended, or ran too long. `result` and `blocked` are applied from the journal first (so findings recorded
 * before a crash or a restart are kept, once); an auditor that ended without either is retried on a transient failure
 * (within `recovery.max_retries`) or blocks the task. A live auditor past `auditor.max_minutes` is stopped and blocks it.
 * The run record is on disk, so after a dispatcher restart a live auditor is simply tracked again and a dead one collected.
 */
export async function collectAuditors(
  tasks: Task[],
  cfg: Config,
  say: Say,
  act: Act,
  store: TaskStore = taskStore(),
): Promise<void> {
  for (const t0 of tasks) {
    const rec = readAuditor(t0.name);
    if (!rec) continue;
    let timedOut = false;
    if (isAlive(rec)) {
      if (ranMs(rec) <= cfg.auditor.max_minutes * 60e3) continue;
      timedOut = true;
      act(() => {
        try {
          process.kill(-rec.pid, 'SIGTERM');
        } catch {
          /* gone */
        }
      });
    }
    setCmdTask(t0.name);
    // apply what the run reported before it ended, then read the task again
    act(() => consolidateTaskJournal(t0.name, say));
    const t = store.list().find((x) => x.name === t0.name) ?? t0;
    const noResult = t.fm.status === 'doing';
    let outcome: string = noResult ? 'no_result' : String(t.fm.status);
    if (noResult) {
      const limit = !timedOut && rec.out ? readLimit(rec.out) : null;
      const cls: RunClass = rec.out ? classifyRun(rec.out) : { kind: 'crash', message: 'no output' };
      if (timedOut) {
        const why = `auditor stopped after exceeding auditor.max_minutes (${cfg.auditor.max_minutes} min)`;
        say(`${t.name}: auditor exceeded ${cfg.auditor.max_minutes} min, stopped -> blocked`);
        act(() => {
          event('auditor_timeout', t.name, {
            minutes: cfg.auditor.max_minutes,
          });
          store.setFields(t.file, {
            status: 'blocked',
            blocked_reason: 'auditor_timeout',
            blocked_detail: blockedDetail(why),
            updated: ts(),
          });
          store.appendLog(t.file, why);
        });
        outcome = 'timeout';
      } else if (limit) {
        say(`${t.name}: auditor hit the usage limit -> todo, audited again after the reset`);
        act(() => {
          const until = holdForLimit(limit);
          store.setFields(t.file, { status: 'todo', updated: ts() });
          store.appendLog(
            t.file,
            `auditor hit the usage limit (${limit}); back to todo, new agents wait until ${hhmm(until)}`,
          );
        });
        outcome = 'limit';
      } else if (auditorExitDecision(cls, cfg, t) === 'retry') {
        const n = (Number(t.fm.retries) || 0) + 1;
        say(`${t.name}: auditor ended on a ${cls.kind} failure -> todo, retry ${n} of ${cfg.recovery.max_retries}`);
        act(() => {
          breakerFailure(cfg, `${cls.kind}: ${cls.message}`);
          event('auditor_retry', t.name, { kind: cls.kind, retry: n });
          store.setFields(t.file, {
            status: 'todo',
            retries: n,
            retry_after: Date.now() + backoffMs(cfg, n),
            updated: ts(),
          });
          store.appendLog(
            t.file,
            `auditor ended on a ${cls.kind} failure (${cls.message}); back to todo, retry ${n} of ${cfg.recovery.max_retries}`,
          );
        });
        outcome = cls.kind;
      } else {
        const tries = Number(t.fm.retries) || 0;
        const why = `auditor exited without reporting a result (${cls.kind}: ${cls.message || 'no message'}${
          retryable(cls) ? `; ${tries} of ${cfg.recovery.max_retries} retries used` : ''
        }; log: ${portablePath(rec.log)})`;
        say(`${t.name}: auditor exited without finishing -> blocked`);
        act(() => {
          if (retryable(cls))
            store.setFields(t.file, {
              status: 'blocked',
              blocked_reason: 'auditor_failed',
              blocked_detail: blockedDetail(why),
              updated: ts(),
            });
          else
            store.setFields(t.file, {
              status: 'blocked',
              blocked_reason: 'needs_human',
              blocked_detail: blockedDetail(why),
              updated: ts(),
            });
          store.appendLog(t.file, why);
        });
      }
    }
    let pending: Promise<void> | undefined;
    act(() => {
      pending = (async () => {
        await releaseWorktree(t, cfg);
        endRun(KIND, t.name, rec as never, {
          outcome,
          ...(timedOut ? { timed_out: true } : {}),
        });
      })();
    });
    await pending;
  }
}
