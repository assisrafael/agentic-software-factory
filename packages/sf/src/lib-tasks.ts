// Task listing, task-file writes with the agent snapshot shadow, locks and the direct-edit backstop.

import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import {
  listProjects as coreListProjects,
  listTasks as coreListTasks,
  findTask as coreFindTask,
  setFields as coreSetFields,
  appendLog as coreAppendLog,
  appendLogOnce as coreAppendLogOnce,
  updateTask as coreUpdateTask,
  createTaskFile as coreCreateTaskFile,
  fileTaskStore,
  TASK_SOURCES,
} from '@software-factory/core';
import type { Project, Scalar, Task, TaskReadOptions, TaskStore } from '@software-factory/core';
import { priorityOf } from '@software-factory/core';
import { CONTROL, STATE, event, errMessage } from './lib-config.ts';
import type { Say } from './lib-config.ts';
import { AGENT_ROLES, readRecord, recordFile } from './lib-procs.ts';

// ---------------------------------------------------------------- task files

export {
  ts,
  PRIORITIES,
  PROJECT_STATUSES,
  fmtValue,
  runnable,
  priorityOf,
  depRefs,
  resolveDep,
  readTask,
  parseFrontmatter,
  TASK_SOURCES,
} from '@software-factory/core';

// The factory folder is passed to core explicitly; these keep the engine's call signatures.
const ctx = { control: CONTROL };
export const listProjects = (): Project[] => coreListProjects(ctx);
export const listTasks = (opts?: TaskReadOptions): Task[] => coreListTasks(ctx, opts);
/** Like listTasks, with each file's text on `Task.text` (one read per file for a caller that needs the text). */
export const listTasksWithText = (opts?: TaskReadOptions): Task[] => coreListTasks(ctx, { ...opts, withText: true });
export const findTask = (ref: string | number, opts?: TaskReadOptions): Task | null =>
  coreFindTask(ctx, String(ref), opts);
// Callers that also handle gardener tasks (review, merge, CI retries, accounting, plumbing, look-ups) pass this;
// every other caller keeps the default of project and ad hoc tasks.
export const WITH_GARDENER: TaskReadOptions = { sources: TASK_SOURCES };

// Task files of tasks with a journal-bound agent are shadowed in .dispatcher/snapshots/: every write the factory
// makes refreshes the copy, so the copy is "what the factory last wrote" and a difference is an agent's own edit.
export const SNAPSHOTS = path.join(STATE, 'snapshots');
const snapshotOf = (file: string): string => path.join(SNAPSHOTS, path.basename(file));
const hashOf = (text: string): string => createHash('sha256').update(text).digest('hex');
// Writes the snapshot as a fresh 644 file: a copy would carry the task file's 444 mode and the next copy over it
// fails with EACCES on some mounts. Returns the hash of what was written.
export const writeSnapshot = (file: string, text: string): string => {
  const snap = snapshotOf(file);
  fs.rmSync(snap, { force: true });
  fs.writeFileSync(snap, text, { mode: 0o644 });
  return hashOf(text);
};
// A failed refresh is loud: the snapshot is stale, so the backstop must not trust it.
let snapshotSay: Say = (line) => console.error(line);
export const setSnapshotSay = (say: Say): void => {
  snapshotSay = say;
};
export const refreshSnapshot = (file: string): void => {
  if (!fs.existsSync(snapshotOf(file))) return;
  const name = path.basename(file, '.md');
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    return; /* the task file is gone */
  }
  try {
    // the last factory write, kept in the agent records first (independent of the snapshot write): the backstop
    // compares against it, so a snapshot that fails to refresh is seen as stale instead of reverting the write
    const h = hashOf(text);
    for (const kind of Object.keys(AGENT_ROLES)) {
      const r = readRecord(kind, name);
      if (r) fs.writeFileSync(recordFile(kind, name), JSON.stringify({ ...r, snapHash: h }));
    }
    writeSnapshot(file, text);
  } catch (e) {
    event('task_edit_reverted', name, {
      fields: [],
      role: null,
      error: `snapshot refresh failed: ${errMessage(e)}`,
    });
    snapshotSay(`${name}: could not refresh the task snapshot: ${errMessage(e)}`);
  }
};

/** Why a task is `blocked` (frontmatter `blocked_reason`); see docs/TAXONOMY.md. */
export const BLOCKED_REASONS = [
  'dep_cancelled',
  'builder_failed',
  'builder_timeout',
  'auditor_timeout',
  'auditor_failed',
  'no_commits',
  'branch_gone',
  'pr_closed',
  'conflict_limit',
  'merge_attempts',
  'rework_limit',
  'ci_limit',
  'dep_ci_fix',
  'repo_unusable',
  'start_failed',
  'publish_failed',
  'needs_human',
] as const;

export function setFields(file: string, fields: Record<string, Scalar | undefined>): void {
  if (fields.status && path.basename(file) !== 'project.md') {
    const before = (fs.readFileSync(file, 'utf8').match(/^status:\s*(.*)$/m) || [])[1];
    if (fields.status !== before)
      event('status', path.basename(file, '.md'), {
        from: before ?? null,
        to: fields.status,
      });
  }
  // leaving `blocked` drops its reason
  if (
    fields.status &&
    fields.status !== 'blocked' &&
    (!('blocked_reason' in fields) || !('blocked_detail' in fields))
  ) {
    const text = fs.readFileSync(file, 'utf8');
    if (!('blocked_reason' in fields) && /^blocked_reason:/m.test(text)) fields = { ...fields, blocked_reason: '' };
    if (!('blocked_detail' in fields) && /^blocked_detail:/m.test(text)) fields = { ...fields, blocked_detail: '' };
  }
  coreSetFields(file, fields);
  refreshSnapshot(file);
}

export function appendLog(file: string, msg: string): void {
  coreAppendLog(file, msg);
  refreshSnapshot(file);
}
export function appendLogOnce(file: string, msg: string): void {
  coreAppendLogOnce(file, msg);
  refreshSnapshot(file);
}
export const updateTask: typeof coreUpdateTask = (file, change) => {
  coreUpdateTask(file, change);
  refreshSnapshot(file);
};
export const createTaskFile = coreCreateTaskFile;

// The store the engine reads and writes tasks through: the file store's reads, with the engine's write wrappers
// (status events, the blocked-reason reset and the agent snapshot refresh).
const fileStore = fileTaskStore(ctx);
export const taskStore: TaskStore = {
  ...fileStore,
  list: (opts) => listTasks(opts),
  find: (ref, opts) => findTask(ref, opts),
  setFields,
  appendLog,
  appendLogOnce,
  update: updateTask,
  create: createTaskFile,
};

// Tasks by name. Callers that handle many tasks build it once instead of parsing every task file per task.
export const taskMap = (tasks: Task[] = listTasks(WITH_GARDENER)): Map<string, Task> =>
  new Map(tasks.map((t) => [t.name, t]));

// The task file is read-only (mode 444) while an agent runs on it. The factory writes by rename into the folder,
// which a read-only file does not block, and the write module keeps the file's mode. Root ignores the mode bits.
const taskFile = (name: string, byName?: Map<string, Task>): string | undefined =>
  (byName ?? taskMap()).get(name)?.file;
export function lockTask(name: string, byName?: Map<string, Task>): void {
  const f = taskFile(name, byName);
  if (f) fs.chmodSync(f, 0o444);
}
export function unlockTask(name: string, byName?: Map<string, Task>): void {
  const f = taskFile(name, byName);
  if (f && !(fs.statSync(f).mode & 0o200)) fs.chmodSync(f, 0o644);
}
// A killed dispatcher or agent can leave a task locked with no agent record: the next pass makes it writable.
export function unlockIdleTasks(): void {
  for (const t of listTasks(WITH_GARDENER)) {
    try {
      if (fs.statSync(t.file).mode & 0o200) continue;
      if (!Object.keys(AGENT_ROLES).some((k) => readRecord(k, t.name))) fs.chmodSync(t.file, 0o644);
    } catch {
      /* gone */
    }
  }
}

const fmLines = (text: string): string[] => (/^---\n([\s\S]*?)\n---/.exec(text)?.[1] ?? '').split('\n');

// Backstop: a task file an agent edited directly (instead of using its role CLI) is restored from the snapshot
// and the edit is logged. Runs at the start of every pass, before the journals are applied. A task with a
// running agent from before the journal existed (its record has no `run`) is left alone: that agent still
// writes the file the old way and is read once. Remove this compatibility one release after RVW-0015 ships.
export function restoreAgentEdits(say: Say, tasks: Task[] = listTasks(WITH_GARDENER)): void {
  const byName = taskMap(tasks);
  let names: string[];
  try {
    names = fs.readdirSync(SNAPSHOTS).filter((f) => f.endsWith('.md'));
  } catch {
    return;
  }
  for (const f of names) {
    const name = f.replace(/\.md$/, '');
    const t = byName.get(name);
    if (!t) {
      fs.rmSync(path.join(SNAPSHOTS, f), { force: true });
      continue;
    }
    const snap = fs.readFileSync(path.join(SNAPSHOTS, f), 'utf8');
    const now = fs.readFileSync(t.file, 'utf8');
    const rec = Object.keys(AGENT_ROLES)
      .map((k) => readRecord(k, name))
      .find((r) => r);
    const expected = typeof rec?.snapHash === 'string' ? rec.snapHash : hashOf(snap);
    if (hashOf(now) === expected) continue;
    if (hashOf(snap) !== expected) {
      // the copy is stale (a failed refresh): reverting to it would undo the factory's own writes
      say(`${name}: the task snapshot is stale; not reverting, taking the file as it is`);
      refreshSnapshot(t.file);
      continue;
    }
    const legacy = Object.keys(AGENT_ROLES).some((k) => {
      const r = readRecord(k, name);
      return r && typeof r.run !== 'string';
    });
    if (legacy) {
      refreshSnapshot(t.file);
      continue;
    }
    const was = new Set(fmLines(snap));
    const changed = [
      ...new Set(
        fmLines(now)
          .filter((l) => !was.has(l))
          .map((l) => l.split(':')[0] as string),
      ),
    ];
    const agent = Object.entries(AGENT_ROLES).find(([kind]) => readRecord(kind, name))?.[1];
    const by = agent ? `a ${agent}` : 'an agent';
    coreUpdateTask(t.file, () => snap);
    coreAppendLog(
      t.file,
      `dispatcher: reverted a direct edit of the task file by ${by}${changed.length ? ` (frontmatter: ${changed.join(', ')})` : ''}; agents report through their sf-<role> CLI`,
    );
    refreshSnapshot(t.file);
    event('task_edit_reverted', name, { fields: changed, role: agent ?? null });
    say(`${name}: reverted a direct edit of the task file by ${by}${changed.length ? ` (${changed.join(', ')})` : ''}`);
  }
}

/** Tasks highest priority first; equal priority keeps the given (filename) order. Decides only who gets a free slot first. */
export function byPriority<T extends Task>(tasks: T[]): T[] {
  return tasks
    .map((t, i) => ({ t, i }))
    .sort((a, b) => priorityOf(b.t) - priorityOf(a.t) || a.i - b.i)
    .map((x) => x.t);
}
