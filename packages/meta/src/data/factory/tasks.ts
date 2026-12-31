// Read-only view of the factory's projects and tasks, built on @software-factory/core (no format parsing here).
import fs from 'node:fs';
import { listProjects, listTasks } from '@software-factory/core';
import type { FactoryContext, Project, Task } from '@software-factory/core';

export interface ProjectInfo {
  name: string;
  id: string;
  status: string;
  priority: string;
  title: string;
}

export interface TaskInfo {
  name: string;
  title: string;
  file: string;
  /** Project folder name, or null for an ad hoc task. */
  project: string | null;
  status: string;
  repo: string | null;
  pr: string | null;
  branch: string | null;
  reviewVerdict: string | null;
  reworkRound: number;
  conflictRound: number;
  ciRound: number;
  /** Raw text of the `## Review` section (without its heading), or null when absent. */
  review: string | null;
}

const str = (v: unknown): string | null => (v === undefined || v === null || v === '' ? null : String(v));
const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

/** The body of a `## <heading>` section, up to the next `## ` heading. Null when there is none. */
export function section(text: string, heading: string): string | null {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l.trim() === `## ${heading}`);
  if (start === -1) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i]!.startsWith('## ')) {
      end = i;
      break;
    }
  }
  return lines
    .slice(start + 1, end)
    .join('\n')
    .trim();
}

export function toTaskInfo(t: Task): TaskInfo {
  const fm = t.fm;
  return {
    name: t.name,
    title: t.title,
    file: t.file,
    project: t.project ? t.project.name : null,
    status: str(fm.status) ?? 'todo',
    repo: str(fm.repo),
    pr: str(fm.pr),
    branch: str(fm.branch),
    reviewVerdict: str(fm.review_verdict),
    reworkRound: num(fm.rework_round),
    conflictRound: num(fm.conflict_round),
    ciRound: num(fm.ci_round),
    review: section(fs.readFileSync(t.file, 'utf8'), 'Review'),
  };
}

const toProjectInfo = (p: Project): ProjectInfo => ({
  name: p.name,
  id: p.id,
  status: p.status,
  priority: p.priority,
  title: p.title,
});

export const readProjects = (factory: string): ProjectInfo[] =>
  listProjects({ control: factory } satisfies FactoryContext).map(toProjectInfo);

/** Every task of every project, then the ad hoc ones. */
export const readTasks = (factory: string): TaskInfo[] =>
  listTasks({ control: factory } satisfies FactoryContext).map(toTaskInfo);
