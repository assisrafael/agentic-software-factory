import type { Scalar } from '../config/parse.ts';
import { findTask, listTasks, readTask } from './files.ts';
import type { FactoryContext, Project, Task, TaskReadOptions, TaskSource } from './types.ts';
import type { TaskChange } from './write.ts';
import { appendLog, appendLogOnce, createTaskFile, setFields, updateTask } from './write.ts';

/**
 * The one way to read and change task content and fields. Engine state (events, locks, journals)
 * is not part of it. Writes address a task by its `Task.file`.
 */
export interface TaskStore {
  list(opts?: TaskReadOptions): Task[];
  read(file: string, project?: Project | null, source?: TaskSource, withText?: boolean): Task;
  find(ref: string, opts?: TaskReadOptions): Task | null;
  setFields(file: string, fields: Record<string, Scalar | undefined>): void;
  appendLog(file: string, msg: string): void;
  /** Skips the entry when the latest Log line is the same message. */
  appendLogOnce(file: string, msg: string): void;
  update(file: string, change: TaskChange): void;
  /** Fails when the task already exists. */
  create(file: string, content: string): void;
}

/** The store over task files: each operation is the existing helper, so the write lock and atomic writes apply. */
export function fileTaskStore(ctx: FactoryContext): TaskStore {
  return {
    list: (opts) => listTasks(ctx, opts),
    read: (file, project, source, withText) => readTask(file, project, source, withText),
    find: (ref, opts) => findTask(ctx, ref, opts),
    setFields,
    appendLog,
    appendLogOnce,
    update: updateTask,
    create: createTaskFile,
  };
}
