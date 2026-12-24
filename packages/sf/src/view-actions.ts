// Actions of the sidebar and the CLI: pause/resume, stop/start, done, task and project actions, add-task and set-field.
// Each returns a message (a refusal is a message too).

import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fieldSpec } from '@software-factory/core';
import { ROOT, CONTROL, CONFIG_FILE, STATE, listProjects, loadConfig, taskStore } from './lib.ts';
import type { Task, Project } from './lib.ts';
import {
  retryTask,
  requeueReview,
  cancelTask,
  approveProject,
  pauseProject,
  resumeProject,
  doneProject,
  cancelProject,
  setTaskFields,
} from './projects.ts';
import { resolveNow, releaseTask } from './merge.ts';
import { taskLogs, formatLogs } from './taskshow.ts';
import { taskAdd } from './task-add.ts';
import { isHuman, doneHumanTask } from './human.ts';
import { clean, readText, LOG } from './view-format.ts';
import { buildView } from './view-build.ts';
import { OVERLAY_ACTIONS, PROJECT_ACTIONS } from './view-detail.ts';
import { liveOf, liveOfProject, canMarkDone } from './view-live.ts';

const STOP = path.join(STATE, 'stop');

export function setPaused(paused: boolean): string {
  const file = CONFIG_FILE;
  const src = readText(file);
  const out = src.replace(/^(\s+paused:\s*)(true|false)/m, `$1${paused}`);
  if (out === src && !new RegExp(`paused:\\s*${paused}`).test(src))
    return `could not find dispatcher.paused in ${CONFIG_FILE}`;
  fs.writeFileSync(file, out);
  return paused ? 'paused: running agents finish, no new ones start' : 'resumed: new agents start on the next cycle';
}

// `done <task>`: the sidebar's DONE button. Same function as `dispatch task done`, plus the NEEDS YOU condition.
export function markDone(ref: string | undefined): string {
  const tasks = taskStore.list();
  const t = tasks.find((x: Task) => x.name === ref);
  if (!t) return `no task "${clean(ref ?? '')}"`;
  try {
    if (isHuman(t) && !['done', 'cancelled'].includes(String(t.fm.status)) && !canMarkDone(t, tasks))
      return `${t.name} is not your turn yet: its dependencies are not done`;
    return doneHumanTask(t.name);
  } catch (e) {
    return clean((e as Error).message);
  }
}

// The overlay's buttons: each runs the engine function behind the matching `dispatch` command, after the same
// live-agent refusal, and answers with a message (a refusal is a message too).
export async function taskAction(action: string | undefined, ref: string | undefined): Promise<string> {
  if (!OVERLAY_ACTIONS.includes(action as never)) return `unknown task action "${clean(action ?? '')}"`;
  const t = taskStore.find(String(ref));
  if (!t) return `no task "${clean(ref ?? '')}"`;
  try {
    const live = liveOf(t);
    if (['retry', 'review', 'resolve', 'cancel'].includes(action as string) && live.length)
      return `${t.name} has a live agent (${live.join(', ')}); wait for it or stop it first`;
    switch (action) {
      case 'retry':
        return retryTask(t.name);
      case 'review':
        return requeueReview(t.name);
      case 'resolve':
        return await resolveNow(t.name, loadConfig());
      case 'cancel':
        return await cancelTask(t.name);
      case 'merge':
        return await releaseTask(t.name, loadConfig());
      case 'pr':
        return t.fm.pr ? clean(String(t.fm.pr)) : `${t.name} has no PR`;
      default: {
        const l = taskLogs(t.name, {});
        return clean(formatLogs(l.entries.slice(-1), []).slice(0, 1500));
      }
    }
  } catch (e) {
    return clean((e as Error).message);
  }
}

// A project action runs what the matching `project` command does ('close' is `project done`), after a live-agent
// refusal, and answers with the command's message; a refusal is a message too.
export function projectAction(action: string | undefined, ref: string | undefined): string {
  if (!PROJECT_ACTIONS.includes(action as never)) return `unknown project action "${clean(action ?? '')}"`;
  const q = String(ref ?? '').toLowerCase();
  const p = listProjects().find((x: Project) => x.id.toLowerCase() === q || x.name.toLowerCase() === q);
  if (!p) return `no project "${clean(ref ?? '')}"`;
  try {
    const live = liveOfProject(p);
    if (live.length) return `${p.name} has a live agent (${live.join('; ')}); wait for it or stop it first`;
    switch (action) {
      case 'approve':
        return approveProject(p.id);
      case 'pause':
        return pauseProject(p.id);
      case 'resume':
        return resumeProject(p.id);
      case 'cancel':
        return cancelProject(p.id);
      default:
        return doneProject(p.id);
    }
  } catch (e) {
    return clean((e as Error).message);
  }
}

export interface AddTaskInput {
  title?: unknown;
  description?: unknown; // the Goal (alias of `goal`)
  goal?: unknown;
  details?: unknown;
  acceptance?: unknown;
  project?: unknown; // a project name or id; omit for an ad hoc task
  adhoc?: unknown;
  overlap?: unknown;
  merge?: unknown;
  priority?: unknown;
}

// The `task add` arguments for an addTask call. Every value goes in as `--key=value`, one argument, so a value that
// starts with `--` is read by the command as a value and never as a flag.
export function addTaskArgs(input: AddTaskInput): string[] {
  const args: string[] = [];
  const put = (k: string, v: unknown) => {
    if (v !== undefined && v !== null) args.push(`--${k}=${String(v)}`);
  };
  if (input.project !== undefined && input.project !== null && input.adhoc)
    throw new Error('give a project or ad hoc, not both');
  if (input.project !== undefined && input.project !== null) put('project', input.project);
  else args.push('--adhoc');
  put('title', input.title ?? '');
  put('goal', input.goal ?? input.description ?? '');
  put('details', input.details ?? '');
  put('acceptance', input.acceptance ?? '');
  put('overlap', input.overlap);
  put('merge', input.merge);
  put('priority', input.priority);
  return args;
}

// Runs the `task add` command (no LLM) and answers with its message; a refusal is a message too.
export function addTask(input: AddTaskInput): string {
  try {
    return clean(taskAdd(addTaskArgs(input ?? {}), CONTROL, () => ''));
  } catch (e) {
    return clean((e as Error).message);
  }
}

export function requestStop(): string {
  const v = buildView();
  if (!v.running) return 'dispatcher is not running';
  fs.mkdirSync(STATE, { recursive: true });
  fs.writeFileSync(STOP, String(Date.now())); // honored within ~15s, also from another container
  return 'stop requested (within 15 s); running agents keep going';
}

export function startDispatcher(): string {
  const v = buildView();
  let lockAge = Infinity;
  try {
    lockAge = Date.now() - fs.statSync(path.join(STATE, 'lock')).mtimeMs;
  } catch {
    /* none */
  }
  if (v.running || lockAge < 30000) return 'dispatcher is already running (or just started)';
  fs.mkdirSync(STATE, { recursive: true });
  const out = fs.openSync(LOG, 'a');
  // bundled (dist/) it sits next to this file as dispatch.mjs; from src/ it is dispatch.ts
  const here = path.dirname(fileURLToPath(import.meta.url));
  const dispatcher =
    [path.join(here, 'dispatch.mjs'), path.join(here, 'dispatch.ts')].find((f) => fs.existsSync(f)) ??
    path.join(here, 'dispatch.mjs');
  const child = spawn(process.execPath, [dispatcher, 'run'], {
    cwd: ROOT,
    detached: true,
    stdio: ['ignore', out, out],
  });
  child.unref();
  return 'Dispatcher started';
}

// Fields the sidebar may change by hand: a choice from a fixed list, never free text.
export const SET_FIELDS = ['priority', 'merge'] as const;

// Sets `priority` or `merge` on a task (the engine function behind `dispatch task set <task> key=value`) or on a
// project (same checks, written to project.md). A task with a live agent is refused; the command's own refusals
// (bad value, field not valid for a task) pass through as the answer.
export function setField(
  kind: string | undefined,
  ref: string | undefined,
  field: string | undefined,
  value: unknown,
): string {
  if (!SET_FIELDS.includes(field as never))
    return `cannot set "${clean(field ?? '')}" here: only ${SET_FIELDS.join(' and ')}`;
  const v = typeof value === 'string' ? value.trim() : '';
  try {
    if (kind === 'task') {
      const t = taskStore.find(String(ref));
      if (!t) return `no task "${clean(ref ?? '')}"`;
      const live = liveOf(t);
      if (live.length) return `${t.name} has a live agent (${live.join(', ')}); wait for it or stop it first`;
      return clean(setTaskFields(t.name, [`${field}=${v}`]));
    }
    if (kind === 'project') {
      const q = String(ref ?? '').toLowerCase();
      const p = listProjects().find((x: Project) => x.id.toLowerCase() === q || x.name.toLowerCase() === q);
      if (!p) return `no project "${clean(ref ?? '')}"`;
      const live = liveOfProject(p);
      if (live.length) return `${p.name} has a live agent (${live.join('; ')}); wait for it or stop it first`;
      const spec = fieldSpec(field as string);
      if (!spec?.scope.includes('project')) return `unknown project field "${field}"`;
      if (!spec.values?.includes(v)) return `${field} is one of ${spec.values?.join(', ')} (got "${clean(v)}")`;
      taskStore.update(p.file, [{ set: { [field as string]: v } }, { history: `${field}: ${v}` }]);
      return `${p.name}: set ${field}`;
    }
    return `unknown kind "${clean(kind ?? '')}"`;
  } catch (e) {
    return clean((e as Error).message);
  }
}
