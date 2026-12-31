/**
 * The only module that writes task and project files. Every change is one read-modify-write that
 * - holds a short writer lock (`writer.lock`: pid and start time) so other processes (CLI commands,
 *   a second dispatcher) do not interleave; a lock whose pid is dead, or that is far too old, is taken over;
 * - writes a temporary file in the same folder and renames it over the target, so a reader never sees
 *   an empty or partial file, and the file keeps its mode;
 * - is redone (up to 3 times) when the file changed under it (a person saving in an editor).
 * Inside one process the work is synchronous, so changes to a file never interleave there.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Scalar } from '../config/parse.ts';
import { appendHistoryText, appendLogOnceText, appendLogText, appendReviewText, setFieldsText } from './frontmatter.ts';

export type TextChange = (text: string) => string;
export type TaskOp =
  | { set: Record<string, Scalar | undefined> }
  | { log: string }
  | { history: string }
  | { review: string }
  | { edit: TextChange };
export type TaskChange = TextChange | TaskOp[];

const opts = { lockFile: null as string | null, timeoutMs: 5000, staleMs: 30_000 };

/** Sets where the writer lock lives (the engine passes `<factory>/.dispatcher/writer.lock`) and the wait limits. */
export function configureTaskWriter(o: { lockFile?: string | null; timeoutMs?: number; staleMs?: number }): void {
  if (o.lockFile !== undefined) opts.lockFile = o.lockFile;
  if (o.timeoutMs !== undefined) opts.timeoutMs = o.timeoutMs;
  if (o.staleMs !== undefined) opts.staleMs = o.staleMs;
}

const sleepMs = (ms: number): void => void Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}

interface Holder {
  pid: number;
  started: number;
  host: string;
}
function readHolder(lock: string): Holder | null {
  try {
    const h = JSON.parse(fs.readFileSync(lock, 'utf8')) as Holder;
    return typeof h.pid === 'number' ? h : null;
  } catch {
    return null; // missing, or being written right now
  }
}
const stale = (h: Holder | null, lock: string): boolean => {
  if (!h) {
    try {
      return Date.now() - fs.statSync(lock).mtimeMs > opts.staleMs; // unreadable for a long time
    } catch {
      return false;
    }
  }
  if (h.host === os.hostname() && !alive(h.pid)) return true;
  return Date.now() - h.started > opts.staleMs;
};

function withLock<T>(lock: string, fn: () => T): T {
  fs.mkdirSync(path.dirname(lock), { recursive: true });
  const mine = JSON.stringify({ pid: process.pid, started: Date.now(), host: os.hostname() });
  const deadline = Date.now() + opts.timeoutMs;
  for (;;) {
    try {
      fs.writeFileSync(lock, mine, { flag: 'wx' });
      break;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
      const h = readHolder(lock);
      if (stale(h, lock)) {
        // take over only if it is still the same stale lock
        const again = readHolder(lock);
        if (JSON.stringify(again) === JSON.stringify(h)) fs.rmSync(lock, { force: true });
        continue;
      }
      if (Date.now() > deadline)
        throw new Error(
          `could not write the task file: ${lock} is held by pid ${h?.pid ?? '?'} (since ${h ? new Date(h.started).toISOString() : '?'}); waited ${opts.timeoutMs / 1000}s`,
        );
      sleepMs(10 + Math.floor(Math.random() * 20));
    }
  }
  try {
    return fn();
  } finally {
    if (readHolder(lock)?.pid === process.pid) fs.rmSync(lock, { force: true });
  }
}

let seq = 0;
const apply = (text: string, change: TaskChange): string => {
  if (typeof change === 'function') return change(text);
  let out = text;
  for (const op of change) {
    if ('set' in op) out = setFieldsText(out, op.set);
    else if ('log' in op) out = appendLogText(out, op.log);
    else if ('history' in op) out = appendHistoryText(out, op.history);
    else if ('review' in op) out = appendReviewText(out, op.review);
    else out = op.edit(out);
  }
  return out;
};

const sig = (st: fs.Stats): string => `${st.mtimeMs}:${st.size}`;

/**
 * Applies `change` (a function text -> text, or a list of operations) to an existing file, atomically.
 * Throws when the file does not exist or `change` throws; nothing is written then.
 */
export function updateTask(file: string, change: TaskChange): void {
  const lock = opts.lockFile ?? path.join(path.dirname(file), `.${path.basename(file)}.lock`);
  withLock(lock, () => {
    for (let attempt = 1; ; attempt++) {
      const st = fs.statSync(file);
      const before = fs.readFileSync(file, 'utf8');
      const after = apply(before, change);
      const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.${seq++}.tmp`);
      try {
        fs.writeFileSync(tmp, after, { mode: st.mode & 0o777 });
        fs.chmodSync(tmp, st.mode & 0o777); // the umask may have narrowed it
        if (sig(fs.statSync(file)) === sig(st)) {
          fs.renameSync(tmp, file);
          return;
        }
      } finally {
        fs.rmSync(tmp, { force: true });
      }
      if (attempt >= 3) throw new Error(`${file} keeps changing while it is being updated (saved by hand?); try again`);
    }
  });
}

/** Creates a new task or project file (fails when it exists), writing it atomically. */
export function createTaskFile(file: string, content: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.${seq++}.tmp`);
  try {
    fs.writeFileSync(tmp, content, { mode: 0o644 });
    fs.linkSync(tmp, file); // fails with EEXIST instead of replacing
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

/** Moves a task file into another folder (created if needed); an earlier file of the same name there is kept. */
export function moveTaskFile(file: string, dir: string): void {
  fs.mkdirSync(dir, { recursive: true });
  const name = path.basename(file);
  const to = path.join(dir, name);
  fs.renameSync(file, fs.existsSync(to) ? path.join(dir, name.replace(/\.md$/, `.${Date.now()}.md`)) : to);
}

/** Updates frontmatter fields in place (see `setFieldsText`). */
export function setFields(file: string, fields: Record<string, Scalar | undefined>): void {
  updateTask(file, [{ set: fields }]);
}

/** Appends a timestamped one-line entry to the `## Log` section. */
export function appendLog(file: string, msg: string): void {
  updateTask(file, [{ log: msg }]);
}

/** Like `appendLog`, but skips the entry when the latest Log line is the same message (a failure repeated every pass). */
export function appendLogOnce(file: string, msg: string): void {
  updateTask(file, (text) => appendLogOnceText(text, msg));
}
