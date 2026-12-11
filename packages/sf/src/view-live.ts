// Which agents are alive and whether a human task is the person's turn: shared by the details and the actions.

import { AGENT_KINDS, readRecord, isAlive, depRefs, resolveDep, taskStore } from './lib.ts';
import type { Task, Project } from './lib.ts';
import { isHuman } from './human.ts';

export const liveOf = (t: Task): string[] =>
  AGENT_KINDS.filter((k) => {
    const r = readRecord(k, t.name);
    return r && isAlive(r);
  }).map((k) => k.replace(/s$/, ''));

// Live agents working on a project: its planner or any agent of its tasks.
export const liveOfProject = (p: Project): string[] => {
  const out: string[] = [];
  const pl = readRecord('planners', p.name);
  if (pl && isAlive(pl)) out.push('planner');
  for (const t of taskStore.list().filter((x: Task) => x.project?.id === p.id)) {
    const l = liveOf(t);
    if (l.length) out.push(`${t.name}: ${l.join(', ')}`);
  }
  return out;
};

// The person's turn: an open human task whose dependencies are all done (the NEEDS YOU condition).
export function canMarkDone(t: Task, tasks: Task[]): boolean {
  return isHuman(t) && t.fm.status === 'todo' && depRefs(t).every((d) => resolveDep(tasks, d)?.fm.status === 'done');
}
