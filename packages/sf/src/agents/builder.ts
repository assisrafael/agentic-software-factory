// Builder agent: implements a task in its own git worktree and branch. This file builds
// the prompt, prepares the worktree and starts the run (startBuilder), and watches
// running builders (collectBuilders).

import fs from 'node:fs';
import path from 'node:path';
import {
  LOGS,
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
  readRecord,
  listRecords,
  repoOf,
  WORKSPACE,
  portablePath,
  blockedDetail,
  setCmdTask,
} from '../lib.ts';
import type { TaskStore } from '@software-factory/core';
import { rulesLines, provenanceLine, provenanceTrailers } from './rules.ts';
import { fixBranchProvenance } from './provenance.ts';
import { publishTask } from './publish.ts';
import { runSetup } from './repocmds.ts';
import { installTrailerHook } from './trailerhook.ts';
import { overlapsGap, ranMs } from '../lib-procs.ts';
import type { Task } from '../lib.ts';
import type { Config } from '@software-factory/core';
import {
  spawnClaude,
  endRun,
  readLimit,
  holdForLimit,
  hhmm,
  classifyRun,
  retryable,
  retriesLeft,
  backoffMs,
  breakerFailure,
  readSessionId,
} from './run.ts';
import type { RunClass } from './run.ts';

type Say = (msg: string) => void;
type Act = (fn: () => void) => void;
type TaskWithResume = Task & { resuming?: boolean };

export const liveBuilders = (): number =>
  listRecords('builders').filter((n) => {
    const r = readRecord('builders', n);
    return r && isAlive(r);
  }).length;

export const readBuilder = (name: string) => readRecord('builders', name);

const SUMMARY_FORMAT_PROMPT =
  '"## What changed" (a few bullets), "## How it was checked" (the commands you ran and their results; say plainly what you did not run) and optionally "## Notes for the reviewer" (risks, follow-ups, what to look at first), in this order, no text before the first heading, up to 2000 characters in all. A report after review feedback uses the same format.';

export function workerPrompt(task: TaskWithResume, cfg: Config, wt: string | null): string {
  const repo = repoOf(task);
  const lines: string[] = [
    'You are a builder for the software factory task pool.',
    ...rulesLines('builder'),
    `Read ${CONFIG_FILE} (the settings) first.`,
    `Your task file is ${task.file}. Implement it according to its Goal, Details and acceptance criteria.`,
    'Report with `sf-builder` (on your PATH, bound to this task): `result` when done, `blocked` if you cannot go on, `log`, `assumption` and `decision` along the way (see the rules).',
    '',
  ];
  if (repo) {
    lines.push(
      `The dispatcher already created your git worktree at ${wt} on branch ${String(task.fm.branch)}, based on ${String(task.fm.base_sha)}. Your working directory is that worktree. The main checkout is ${repo}.`,
      cfg.workers.run_tests
        ? "Run the repository's existing tests and checks before finishing."
        : 'Do not spend time on running tests.',
      provenanceLine('builder', task.name, cfg.workers.model, cfg.workers.effort),
    );
    if (task.resuming) {
      lines.push('', 'This task was paused and is resuming (see the rework and resume rules).');
    }
    if (Number(task.fm.rework_round) > 0 || task.fm.rework_reason === 'ci') {
      const round = Number(task.fm.rework_round || 0) + Number(task.fm.ci_round || 0);
      const source =
        task.fm.rework_reason === 'ci' || task.fm.rework_reason === 'human' ? task.fm.rework_reason : 'review';
      lines.push('', `This is rework round ${round}, source: ${String(source)} (see the rework rules).`);
      if (cfg.recovery.sync_base_before_rework) {
        lines.push(
          'The dispatcher merged the base branch into this branch before starting you (when it was not already in).',
        );
      }
    }
  } else {
    lines.push('This task has no repo: the task is done when you report the output.');
  }
  lines.push(
    '',
    cfg.workers.on_ambiguity === 'block'
      ? 'Setting on_ambiguity is block: if anything is unclear, run `sf-builder blocked --reason "<the question>"`.'
      : 'Setting on_ambiguity is assume: if anything is unclear, assume and record it (see the rules).',
  );
  return lines.join('\n');
}

// Where a task's branch and worktree live: `<branch_prefix><name>` and `<workspace>/<worktree_dir>/<name>`:
// one shared folder for every repo (task names are unique), not one per repo.
export function worktreePlan(workspace: string, cfg: Config, name: string): { branch: string; wt: string } {
  return { branch: `${cfg.git.branch_prefix}${name}`, wt: path.resolve(workspace, cfg.git.worktree_dir, name) };
}

// What to do with a builder that ended while its task is still `doing` (and not on the usage limit):
// go back to todo for another try when the failure is transient and retries are left, else block.
export function builderExitDecision(cls: RunClass, cfg: Config, t: Task): 'retry' | 'blocked' {
  return retryable(cls) && retriesLeft(cfg, t) ? 'retry' : 'blocked';
}

// A timeout whose run overlapped a frozen-box gap is transient: retried like a crash while retries are left.
export function timeoutDecision(rec: object, cfg: Config, t: Task): 'retry' | 'blocked' {
  return overlapsGap(rec) && retriesLeft(cfg, t) ? 'retry' : 'blocked';
}

export async function startBuilder(task: TaskWithResume, cfg: Config, store: TaskStore = taskStore): Promise<void> {
  const name = task.name;
  const resuming = !!task.fm.resume;
  const fields: Record<string, string | number> = {
    status: 'doing',
    started: ts(),
    updated: ts(),
    ...(resuming ? { resume: '' } : {}),
  };
  let cwd = ROOT;
  let wt: string | null = null;
  let warn: string | undefined;
  const repo = repoOf(task);
  if (repo) {
    if (!fs.existsSync(repo) || !(await gitOk(repo, 'rev-parse', '--git-dir')))
      throw new Error(`repo is not a git repository: ${String(task.fm.repo)}`);
    const base = await baseBranch(repo, cfg);
    const plan = worktreePlan(WORKSPACE, cfg, name);
    const branch = plan.branch;
    wt = plan.wt;
    const branchExists = await gitOk(repo, 'rev-parse', '--verify', `refs/heads/${branch}`);
    let from = base;
    if (!fs.existsSync(wt)) {
      fs.mkdirSync(path.dirname(wt), { recursive: true });
      if (branchExists) await git(repo, 'worktree', 'add', wt, branch);
      else {
        const sp = await startPoint(repo, cfg, base);
        from = sp.ref;
        warn = sp.warn;
        await git(repo, 'worktree', 'add', '-b', branch, wt, from);
      }
      await installTrailerHook(wt, provenanceTrailers('builder', name, cfg.workers.model, cfg.workers.effort));
      try {
        await runSetup(task, cfg, wt); // the repo's `setup:` command, once per new worktree
      } catch (e) {
        // undo the worktree (and the branch just made) so the next start runs setup again
        await gitOk(repo, 'worktree', 'remove', '--force', wt);
        if (!branchExists) await gitOk(repo, 'branch', '-D', branch);
        throw new Error(`setup failed: ${(e as Error).message}`);
      }
    } else await installTrailerHook(wt, provenanceTrailers('builder', name, cfg.workers.model, cfg.workers.effort)); // refresh on resume
    fields.branch = branch;
    if (!branchExists || !task.fm.base_sha) fields.base_sha = await git(repo, 'rev-parse', from);
    cwd = wt;
    task.fm = { ...task.fm, ...fields }; // for the prompt
  }
  task.resuming = resuming;
  store.setFields(task.file, fields);
  if (warn) store.appendLog(task.file, `dispatcher: ${warn}`);
  store.appendLog(task.file, `dispatcher ${resuming ? 'resumed' : 'started'} builder${wt ? ' in <worktree>' : ''}`);

  spawnClaude({
    kind: 'builders',
    name,
    cwd,
    cfg,
    model: cfg.workers.model,
    effort: cfg.workers.effort,
    prompt: workerPrompt(task, cfg, wt),
    addDirs: repo ? [ROOT, CONTROL, repo] : [ROOT, CONTROL],
    logName: `${name}.log`,
    ...(repo ? { env: { FACTORY_PR_SUMMARY: '1' } } : {}),
    onError: (e: Error) => {
      const why = `builder failed to start: ${e.message}`;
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

export async function checkProvenance(t: Task, cfg: Config, store: TaskStore = taskStore): Promise<boolean> {
  const { branch, base_sha: base } = t.fm as Record<string, string | undefined>;
  const dir = repoOf(t);
  if (!dir || !branch || !base) return true;
  try {
    const r = await fixBranchProvenance(dir, branch, base, t.name, await baseBranch(dir, cfg));
    if (r.rewritten.length)
      store.appendLog(t.file, `dispatcher fixed the provenance trailers of ${r.rewritten.join(', ')} (message only)`);
    if (r.pushedBad.length) {
      const why = `commits ${r.pushedBad.join(', ')} are already pushed and lack a valid Factory-Task trailer in the last block; the dispatcher does not rewrite published commits, a person must fix them`;
      store.appendLogOnce(t.file, why);
      if (t.fm.status !== 'done' && t.fm.status !== 'blocked')
        store.setFields(t.file, {
          status: 'blocked',
          blocked_reason: 'needs_human',
          blocked_detail: blockedDetail(why),
          updated: ts(),
        });
      return false;
    }
  } catch (e) {
    store.appendLogOnce(t.file, `provenance check failed: ${String((e as Error).message).split('\n')[0]}`);
  }
  return true;
}

export async function collectBuilders(
  tasks: Task[],
  cfg: Config,
  say: Say,
  act: Act,
  store: TaskStore = taskStore,
): Promise<void> {
  for (const t of tasks) {
    if (t.fm.audit) continue; // an audit task is the auditor's (agents/auditor.ts)
    setCmdTask(t.name);
    if (t.fm.status !== 'doing') {
      const w0 = readBuilder(t.name);
      if (w0 && !isAlive(w0)) {
        let pending: Promise<void> | undefined;
        act(() => {
          // the engine publishes what the builder committed: normalise, push, open or update the PR, record `pr`.
          // A failure is logged and retried next pass: the finished builder's record stays until it succeeds.
          pending = (async () => {
            if ((await checkProvenance(t, cfg)) && t.fm.status === 'review' && !(await publishTask(t, cfg))) return;
            endRun('builders', t.name, w0, { outcome: t.fm.status });
            if (Number(t.fm.retries) > 0 && t.fm.status === 'review') store.setFields(t.file, { retries: 0 });
            if (t.fm.nudged && t.fm.status === 'review') store.setFields(t.file, { nudged: '' });
          })();
        });
        await pending;
      }
      continue;
    }
    const w = readBuilder(t.name);
    if (w) {
      if (isAlive(w)) {
        if (ranMs(w) > cfg.workers.max_task_hours * 3600e3) {
          say(`${t.name}: builder exceeded ${cfg.workers.max_task_hours}h, stopping it`);
          act(() => {
            try {
              process.kill(-w.pid, 'SIGTERM');
            } catch {
              /* gone */
            }
            if (timeoutDecision(w, cfg, t) === 'retry') {
              const n = (Number(t.fm.retries) || 0) + 1;
              breakerFailure(cfg, 'timeout overlapping a frozen-box gap');
              store.setFields(t.file, {
                status: 'todo',
                retries: n,
                retry_after: Date.now() + backoffMs(cfg, n),
                updated: ts(),
              });
              store.appendLog(
                t.file,
                `builder timed out (${cfg.workers.max_task_hours}h) while the box was frozen; back to todo, retry ${n} of ${cfg.recovery.max_retries}`,
              );
              endRun('builders', t.name, w, { outcome: 'transient' });
              return;
            }
            const why = `builder stopped after exceeding max_task_hours (${cfg.workers.max_task_hours}h)`;
            store.setFields(t.file, {
              status: 'blocked',
              blocked_reason: 'builder_timeout',
              blocked_detail: blockedDetail(why),
              updated: ts(),
            });
            store.appendLog(t.file, why);
            endRun('builders', t.name, w, { outcome: 'timeout' });
          });
        }
        continue;
      }
      const limit = w.out ? readLimit(w.out) : null;
      if (limit) {
        say(`${t.name}: builder hit the usage limit -> todo, retried after the reset`);
        act(() => {
          const until = holdForLimit(limit);
          store.setFields(t.file, { status: 'todo', updated: ts() });
          store.appendLog(
            t.file,
            `builder hit the usage limit (${limit}); back to todo, new agents wait until ${hhmm(until)}`,
          );
          endRun('builders', t.name, w, { outcome: 'limit' });
        });
        continue;
      }
      const cls: RunClass = w.out ? classifyRun(w.out) : ({ kind: 'crash', message: 'no output' } satisfies RunClass);
      if (builderExitDecision(cls, cfg, t) === 'retry') {
        const n = (Number(t.fm.retries) || 0) + 1;
        say(`${t.name}: builder ended on a ${cls.kind} failure -> todo, retry ${n} of ${cfg.recovery.max_retries}`);
        act(() => {
          breakerFailure(cfg, `${cls.kind}: ${cls.message}`);
          store.setFields(t.file, {
            status: 'todo',
            retries: n,
            retry_after: Date.now() + backoffMs(cfg, n),
            updated: ts(),
          });
          store.appendLog(
            t.file,
            `builder ended on a ${cls.kind} failure (${cls.message}); back to todo, retry ${n} of ${cfg.recovery.max_retries}`,
          );
          endRun('builders', t.name, w, { outcome: cls.kind });
        });
        continue;
      }
      const session = cls.kind === 'ok' && !t.fm.nudged && w.out ? readSessionId(w.out) : null;
      if (session && w.cwd) {
        // ended ok but reported neither `result` nor `blocked`: resume the same session once with a nudge
        say(`${t.name}: builder ended without reporting -> resumed once with a nudge`);
        act(() => {
          store.setFields(t.file, { nudged: true, updated: ts() });
          store.appendLog(t.file, 'builder ended ok without calling `sf-builder result` or `blocked`; resumed it once');
          endRun('builders', t.name, w, { outcome: 'no_result_resumed' });
          spawnClaude({
            kind: 'builders',
            name: t.name,
            cwd: w.cwd as string,
            cfg,
            model: cfg.workers.model,
            effort: cfg.workers.effort,
            prompt:
              'You ended without reporting. Call `sf-builder result --summary -` (summary on stdin, ' +
              (repoOf(t) ? SUMMARY_FORMAT_PROMPT : 'free-form') +
              ') if the work is done, or `sf-builder blocked --reason "<why>"` if progress is impossible. Do nothing else.',
            addDirs: repoOf(t) ? [ROOT, CONTROL, repoOf(t) as string] : [ROOT, CONTROL],
            logName: `${t.name}.log`,
            ...(repoOf(t) ? { env: { FACTORY_PR_SUMMARY: '1' } } : {}),
            resumeSession: session,
            onError: (e: Error) => {
              const why = `builder failed to resume: ${e.message}`;
              store.setFields(t.file, {
                status: 'blocked',
                blocked_reason: 'start_failed',
                blocked_detail: blockedDetail(why),
                updated: ts(),
              });
              store.appendLog(t.file, why);
            },
          });
        });
        continue;
      }
      say(
        `${t.name}: builder exited without finishing -> blocked (${cls.kind}: ${cls.message || 'no message'}; log: ${portablePath(w.log)})`,
      );
      act(() => {
        breakerFailure(cfg, `${t.name}: ${cls.kind}: ${cls.message || 'no message'}`);
        const why = `builder exited without setting a final status (${cls.kind}: ${cls.message || 'no message'}; log: ${portablePath(w.log)})`;
        store.setFields(t.file, {
          status: 'blocked',
          blocked_reason: 'builder_failed',
          blocked_detail: blockedDetail(why),
          updated: ts(),
        });
        store.appendLog(t.file, why);
        endRun('builders', t.name, w, { outcome: 'no_result' });
      });
    } else {
      // doing, but no worker record: stale if untouched for too long
      const stamp = Date.parse(String(t.fm.updated ?? t.fm.started ?? '').replace(' ', 'T'));
      const age = Number.isNaN(stamp) ? Infinity : Date.now() - stamp;
      if (age > cfg.dispatcher.stale_doing_hours * 3600e3) {
        say(`${t.name}: stale doing with no builder -> todo`);
        act(() => {
          store.setFields(t.file, { status: 'todo', updated: ts() });
          store.appendLog(t.file, 'no builder found for a stale doing task, back to todo');
        });
      }
    }
  }
}

// Recovery for failures a person would only have to undo: a task `blocked`, or a review `failed`,
// only because its last agent run died on the usage limit, a transient API error or a crash, or
// because the dispatcher could not start it (repo or `claude` not reachable yet). Each goes
// back to work by itself, within `recovery.max_retries` and after a backoff. A task a person
// touched after the failure is left alone.
export async function recoverFailures(
  tasks: Task[],
  cfg: Config,
  say: Say,
  act: Act,
  store: TaskStore = taskStore,
): Promise<void> {
  if (!cfg.recovery.enabled) return;
  const ranAt = (file: string): number => {
    try {
      return fs.statSync(file).mtimeMs;
    } catch {
      return 0;
    }
  };
  const stamp = (t: Task): number => Date.parse(String(t.fm.updated ?? '').replace(' ', 'T'));
  const untouched = (t: Task, endedMs: number): boolean => Number.isNaN(stamp(t)) || stamp(t) <= endedMs + 2 * 60e3;
  const lastLog = (t: Task): string => {
    const l = fs
      .readFileSync(t.file, 'utf8')
      .split('\n')
      .filter((x) => x.startsWith('- '));
    return l[l.length - 1] ?? '';
  };
  for (const t of tasks) {
    setCmdTask(t.name);
    const n = (Number(t.fm.retries) || 0) + 1;
    if (t.fm.status === 'blocked') {
      if (readBuilder(t.name)) continue;
      const out = path.join(LOGS, `${t.name}.out.json`);
      const cls: RunClass = fs.existsSync(out) ? classifyRun(out) : { kind: 'error', message: '' };
      const startFailure = /dispatcher could not start the task|builder failed to start/.test(lastLog(t));
      if (cls.kind === 'limit' && untouched(t, ranAt(out))) {
        say(`${t.name}: was blocked by the usage limit -> todo`);
        act(() => {
          store.setFields(t.file, { status: 'todo', updated: ts() });
          store.appendLog(t.file, `blocked only by the usage limit (${cls.message}); back to todo automatically`);
        });
      } else if (
        (retryable(cls) && untouched(t, ranAt(out))) ||
        (startFailure && Date.now() - stamp(t) > backoffMs(cfg, n))
      ) {
        if (!retriesLeft(cfg, t)) continue;
        const why = startFailure ? 'could not start' : `${cls.kind} failure`;
        say(`${t.name}: blocked by a ${why} -> todo, retry ${n} of ${cfg.recovery.max_retries}`);
        act(() => {
          store.setFields(t.file, {
            status: 'todo',
            retries: n,
            retry_after: Date.now() + backoffMs(cfg, n),
            updated: ts(),
          });
          store.appendLog(
            t.file,
            `blocked by a ${why}; back to todo automatically, retry ${n} of ${cfg.recovery.max_retries}`,
          );
        });
      }
    } else if (t.fm.status === 'review' && t.fm.review_verdict === 'failed') {
      if (readRecord('reviewers', t.name)) continue;
      const out = path.join(LOGS, `${t.name}.review.out.json`);
      const cls: RunClass = fs.existsSync(out) ? classifyRun(out) : { kind: 'error', message: '' };
      const r = (Number(t.fm.review_retries) || 0) + 1;
      if (
        !(cls.kind === 'limit' || (retryable(cls) && retriesLeft(cfg, t, 'review_retries'))) ||
        !untouched(t, ranAt(out))
      )
        continue;
      say(`${t.name}: review failed on a ${cls.kind} failure -> reviewed again`);
      act(() => {
        store.setFields(t.file, {
          review_verdict: '',
          reviewed_sha: '',
          ...(cls.kind === 'limit' ? {} : { review_retries: r }),
          updated: ts(),
        });
        store.appendLog(
          t.file,
          `review failed on a ${cls.kind} failure (${cls.message}); reviewed again automatically`,
        );
      });
    }
  }
}
