// The gardener pull requests that wait for a person: a gardener record still in review that carries a pull request.
import type { Task } from './lib.ts';

export interface GardenerPr {
  task: string;
  pr: string;
}

export function openGardenerPrs(tasks: Pick<Task, 'name' | 'fm' | 'source'>[]): GardenerPr[] {
  return tasks
    .filter((t) => t.source === 'gardener' && t.fm.status === 'review' && String(t.fm.pr ?? '').trim() !== '')
    .map((t) => ({ task: t.name, pr: String(t.fm.pr).trim() }));
}
