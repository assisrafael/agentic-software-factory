import type { Scalar } from "../config/parse.ts";

/** The factory folder, passed in wherever files are read (no global state). */
export interface FactoryContext {
  /** Absolute path of the factory folder (holds `projects/`, `tasks/`, `config.yml`). */
  control: string;
}

export const PRIORITIES = ["low", "medium", "high", "critical"] as const; // ascending: critical is picked first
export type Priority = (typeof PRIORITIES)[number];

export const PROJECT_STATUSES = ["draft", "planning", "active", "paused", "done", "cancelled"] as const;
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

export interface Task {
  /** File name without `.md`. */
  name: string;
  file: string;
  fm: Frontmatter;
  title: string;
  /** The owning project, or null for an ad hoc task. */
  project: Project | null;
}
