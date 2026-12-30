import type { Scalar } from '../config/parse.ts';

/** The factory folder, passed in wherever files are read (no global state). */
export interface FactoryContext {
  /** Absolute path of the factory folder (holds `projects/`, `tasks/`, `config.yml`). */
  control: string;
}

export const PRIORITIES = ['low', 'medium', 'high', 'critical'] as const; // ascending: critical is picked first
export type Priority = (typeof PRIORITIES)[number];

export const PROJECT_STATUSES = ['draft', 'planning', 'active', 'paused', 'done', 'cancelled'] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

/** Parsed frontmatter: field name to scalar or flow list. */
export type Frontmatter = Record<string, Scalar>;

export interface Project {
  /** Folder name under `projects/`. */
  name: string;
  dir: string;
  /** Path of `project.md`. */
  file: string;
  fm: Frontmatter;
  id: string;
  status: string;
  priority: Priority;
  title: string;
}

/** Where a task comes from: a project's folder, the ad hoc folder, or the gardener's own records. */
export const TASK_SOURCES = ['project', 'adhoc', 'gardener'] as const;
export type TaskSource = (typeof TASK_SOURCES)[number];

/** What a reader returns when the caller names no source: exactly the tasks that existed before sources. */
export const DEFAULT_TASK_SOURCES: readonly TaskSource[] = ['project', 'adhoc'];

/** Options of the task readers. */
export interface TaskReadOptions {
  /** The sources wanted; default project and ad hoc tasks only. */
  sources?: readonly TaskSource[];
  /** Keep each file's text on the task (`Task.text`), so a caller that needs it does not read the file again. */
  withText?: boolean;
}

export interface Task {
  /** File name without `.md`. */
  name: string;
  file: string;
  fm: Frontmatter;
  title: string;
  /** The owning project, or null for an ad hoc task. */
  project: Project | null;
  /** Where the task comes from. */
  source: TaskSource;
  /** Set on a task written by its project's planner until the dispatcher has collected that planner. */
  unplanned?: boolean;
  /** The file's text; only set when read with `withText`. */
  text?: string;
}
