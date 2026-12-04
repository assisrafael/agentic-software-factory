// Human tasks: `assignee: human` in the frontmatter. The dispatcher never starts an agent for one, it takes no
// agent slot and holds no other task by its `touches`; it stays `todo` until its optional `check:` command exits 0
// or a person closes it with `dispatch task done <task>`.

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import type { Config } from '@software-factory/core';
import type { Act, Say, Task } from './lib.ts';
import {
  CONTROL,
  STATE,
  ts,
  runnable,
  listTasks,
  findTask,
  setFields,
  appendLog,
  event,
  depRefs,
  resolveDep,
} from './lib.ts';

export const isHuman = (t: Task): boolean =>
  String(t.fm.assignee ?? 'agent')
    .trim()
    .toLowerCase() === 'human';

const CHECKS = path.join(STATE, 'human-checks.json'); // task name -> epoch ms of its last check run
// task name -> first line of the output of its last failing check (the sidebar shows it); absent once it passed
export const CHECK_RESULTS = path.join(STATE, 'human-check-results.json');
const MIN_INTERVAL_MS = 60e3;

// Only a minimal environment: a check must not see tokens or other secrets the dispatcher was started with.
const checkEnv = (): NodeJS.ProcessEnv => {
  const env: NodeJS.ProcessEnv = {};
  for (const k of ['PATH', 'HOME', 'LANG', 'LC_ALL', 'TZ', 'USER', 'TMPDIR'])
    if (process.env[k] != null) env[k] = process.env[k];
  env.FACTORY_CONTROL = CONTROL;
  return env;
};

export interface CheckResult {
  ok: boolean;
  line: string;
}
export function runCheck(command: string, timeoutSeconds: number): CheckResult {
  const r = spawnSync('/bin/sh', ['-c', command], {
    cwd: CONTROL,
    env: checkEnv(),
    encoding: 'utf8',
    timeout: Math.max(1, timeoutSeconds) * 1000,
    killSignal: 'SIGKILL',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const first = (s: unknown): string =>
    String(s ?? '')
      .split('\n')
      .map((l) => l.trim())
      .find(Boolean) ?? '';
  const line = first(r.stdout) || first(r.stderr);
  if (r.error)
    return {
      ok: false,
      line:
        (r.error as { code?: string }).code === 'ETIMEDOUT' ? `timed out after ${timeoutSeconds}s` : r.error.message,
    };
  return { ok: r.status === 0, line };
}

// Each pass: complete the human tasks whose dependencies are met and whose `check:` passes (at most once a minute per task).
export function collectHumanChecks(cfg: Config, say: Say, act: Act): void {
  const tasks = listTasks();
  let last: Record<string, number> = {};
  try {
    last = JSON.parse(fs.readFileSync(CHECKS, 'utf8'));
  } catch {
    /* none yet */
  }
  let results: Record<string, string> = {};
  try {
    results = JSON.parse(fs.readFileSync(CHECK_RESULTS, 'utf8'));
  } catch {
    /* none yet */
  }
  const failed: string[] = [];
  const waiting: string[] = [];
  for (const t of tasks) {
    if (t.fm.status !== 'todo' || !isHuman(t) || !t.fm.check) continue;
    if (depRefs(t).some((d) => resolveDep(tasks, d)?.fm.status !== 'done')) continue;
    if (!runnable(t)) {
      // the planner wrote this command: it runs only once a person made the project active
      waiting.push(t.name);
      continue;
    }
    if (Date.now() - (last[t.name] ?? 0) < MIN_INTERVAL_MS) continue;
    if (act.dry) {
      say(`${t.name}: would run its check`);
      continue;
    }
    last[t.name] = Date.now();
    const r = runCheck(String(t.fm.check), cfg.human.check_timeout_seconds);
    if (r.ok) delete results[t.name];
    else results[t.name] = r.line;
    if (r.ok) {
      say(`${t.name}: check passed -> done`);
      event('done', t.name, { why: 'check passed', via: 'check_passed' });
      setFields(t.file, { status: 'done', done_via: 'check_passed', updated: ts() });
      appendLog(t.file, `check passed, done${r.line ? `: ${r.line}` : ''}`);
    } else failed.push(`${t.name}${r.line ? ` (${r.line})` : ''}`);
  }
  if (!act.dry) {
    try {
      fs.mkdirSync(STATE, { recursive: true });
      fs.writeFileSync(CHECKS, JSON.stringify(last));
      fs.writeFileSync(CHECK_RESULTS, JSON.stringify(results));
    } catch {
      /* ignore */
    }
  }
  if (waiting.length) say(`human check waits for its project to be active: ${waiting.join(', ')}`);
  if (failed.length) say(`human check not yet passing: ${failed.join('; ')}`);
}

// `dispatch task done <task>`: a person says the step is finished.
export function doneHumanTask(ref: string | undefined): string {
  const t = findTask(String(ref));
  if (!t) throw new Error(`no task "${ref}"`);
  if (!isHuman(t)) throw new Error(`${t.name} is not a human task (assignee: human); only those are closed by hand`);
  if (['done', 'cancelled'].includes(String(t.fm.status))) throw new Error(`${t.name} is already ${t.fm.status}`);
  event('done', t.name, { why: 'done by the human', via: 'done_by_hand' });
  setFields(t.file, { status: 'done', done_via: 'done_by_hand', updated: ts() });
  appendLog(t.file, 'done by the human');
  return `${t.name} done`;
}
