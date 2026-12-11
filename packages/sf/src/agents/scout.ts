// Scout stage: a short read-only `claude -p` run that guesses which files a task will
// edit, so the overlap-aware scheduler (overlap.mjs) has a footprint to compare for
// tasks that did not declare `touches`. The scout only answers; the dispatcher
// writes `touches` and `scouted: true` into the task. The guess is conservative
// and advisory: a wrong guess costs a hold or a conflict, never correctness.

import fs from 'node:fs';
import {
  ROOT,
  CONTROL,
  ts,
  taskStore,
  isAlive,
  readRecord,
  removeRecord,
  listRecords,
  event,
  repoOf,
  portablePath,
} from '../lib.ts';
import type { TaskStore } from '@software-factory/core';
import { ranMs } from '../lib-procs.ts';
import type { AgentRecord, Task } from '../lib.ts';
import type { Config } from '@software-factory/core';
import { overlapMode } from '../overlap.ts';
import { rulesLines } from './rules.ts';
import { spawnClaude, endRun, ensureOut, readLimit, holdForLimit, hhmm } from './run.ts';

type Rec = AgentRecord & { out?: string; started: number; log?: string; before?: string[] };
const KIND = 'scouts';
const hasTouches = (t: Task): boolean => (Array.isArray(t.fm.touches) ? t.fm.touches.length > 0 : !!t.fm.touches);

// An eligible task with a repo, no declared footprint, no branch yet, not scouted before.
export const needsScout = (t: Task, cfg: Config): boolean =>
  cfg.scheduler.scout &&
  overlapMode(t, cfg) !== 'off' &&
  t.fm.status === 'todo' &&
  !!t.fm.repo &&
  !t.fm.audit &&
  !t.fm.branch &&
  !hasTouches(t) &&
  t.fm.scouted !== true;

export const liveScouts = (): number =>
  listRecords(KIND).filter((n) => {
    const r = readRecord(KIND, n);
    return r && isAlive(r);
  }).length;

// True when a scout has finished and its answer is waiting to be collected.
export const scoutsReady = (): boolean =>
  listRecords(KIND).some((n) => {
    const r = readRecord(KIND, n);
    return r && !isAlive(r);
  });

function scoutPrompt(task: Task): string {
  return [
    'You are a scout for the software factory task pool. Your only job is to predict which files a task will edit.',
    ...rulesLines('scout'),
    `Read the task file ${task.file}. The repository is your working directory (${String(repoOf(task))}).`,
    'Look at the repository (list files, read the relevant ones) and work out which files the implementation will most likely create or modify, including its tests and styles.',
    '',
    'Rules:',
    '- Read-only. Do not modify, create or delete any file, and do not run git commands that change anything.',
    '- Be quick: a few reads, not a full investigation.',
    '- Be generous, not minimal: include every file you think the task could touch. A directory ending in / or a glob such as src/**/*.tsx is fine when unsure.',
    '- Paths are relative to the repository root, no leading slash.',
    '- Your final message must be ONLY a JSON array of strings, e.g. ["src/app.tsx","public/","test/todos.test.ts"]. No prose, no code fence.',
    '- Do not use the asf plugin. Do not write memories.',
  ].join('\n');
}

export function startScout(task: Task, cfg: Config, store: TaskStore = taskStore()): void {
  store.appendLog(task.file, 'dispatcher started a scout to guess which files this task touches');
  event('scout_started', task.name, {});
  spawnClaude({
    kind: KIND,
    name: task.name,
    cwd: String(repoOf(task)),
    cfg,
    model: cfg.scheduler.scout_model ?? cfg.reviewer.model ?? cfg.workers.model,
    effort: cfg.scheduler.scout_effort ?? 'low',
    prompt: scoutPrompt(task),
    addDirs: [ROOT, CONTROL],
    logName: `${task.name}.scout.log`,
    onError: (e: Error) => {
      store.setFields(task.file, { scouted: true, updated: ts() });
      store.appendLog(task.file, `scout failed to start: ${e.message}; scheduling without a footprint`);
    },
  });
}

// Extract a clean list of repo-relative paths from the scout's answer.
export function parseTouches(text: unknown): string[] {
  const m = String(text ?? '').match(/\[[\s\S]*\]/);
  if (!m) return [];
  let arr: unknown;
  try {
    arr = JSON.parse(m[0]);
  } catch {
    return [];
  }
  if (!Array.isArray(arr)) return [];
  const clean = arr
    .filter((s): s is string => typeof s === 'string')
    .map((s) => s.trim().replace(/^\.\//, ''))
    .filter((s: string) => s && !s.startsWith('/') && !s.includes('..') && !/[,\]\[#"']/.test(s));
  return [...new Set(clean)].slice(0, 30);
}

export function answerOf(outPath: string | undefined): unknown {
  try {
    ensureOut(outPath as string);
    const d = JSON.parse(fs.readFileSync(outPath as string, 'utf8'));
    const o = Array.isArray(d) ? d[d.length - 1] : d;
    return o.result;
  } catch {
    return null;
  }
}

// Scouts that finished (or ran too long): record their answer on the task.
export function collectScouts(
  cfg: Config,
  say: (msg: string) => void,
  act: (fn: () => void) => void,
  store: TaskStore = taskStore(),
): void {
  const byName = new Map(store.list().map((t) => [t.name, t]));
  for (const name of listRecords(KIND)) {
    const rec = readRecord(KIND, name) as Rec | null;
    const t = byName.get(name);
    if (!rec || !t) {
      act(() => removeRecord(KIND, name));
      continue;
    }
    let timedOut = false;
    if (isAlive(rec)) {
      if (ranMs(rec) <= cfg.scheduler.scout_minutes * 60e3) continue;
      timedOut = true;
      act(() => {
        try {
          process.kill(-rec.pid, 'SIGTERM');
        } catch {
          /* gone */
        }
      });
    }
    const limit = !timedOut && rec.out ? readLimit(rec.out) : null;
    if (limit) {
      say(`${name}: scout hit the usage limit; scouted again after the reset`);
      act(() => {
        const until = holdForLimit(limit);
        endRun(KIND, name, rec, { limit: true });
        store.appendLog(t.file, `scout hit the usage limit (${limit}); new agents wait until ${hhmm(until)}`);
      });
      continue;
    }
    const touches = timedOut ? [] : parseTouches(answerOf(rec.out));
    act(() => endRun(KIND, name, rec, { timed_out: timedOut, files: touches.length }));
    if (touches.length) {
      say(`${name}: scout guessed ${touches.join(', ')}`);
      act(() => {
        store.setFields(t.file, { touches, scouted: true, updated: ts() });
        store.appendLog(t.file, `scout guessed touches: ${touches.join(', ')}`);
      });
    } else {
      say(`${name}: scout gave no usable answer${timedOut ? ' (timed out)' : ''}; scheduling without a footprint`);
      act(() => {
        store.setFields(t.file, { scouted: true, updated: ts() });
        store.appendLog(
          t.file,
          `scout ${timedOut ? 'timed out' : 'gave no usable answer'} (log: ${portablePath(rec.log)}); scheduling without a footprint`,
        );
      });
    }
  }
}
