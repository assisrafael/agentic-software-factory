// Reads a factory folder into the input of `computeDelivery`. `assignee` and `rework_reason` are not in the
// shared task reader, so the frontmatter is read through core as well.
import { listTasks } from '@software-factory/core';
import { readEvents } from '../data/factory/events.ts';
import type { DeliveryInput, DeliveryTask } from './compute.ts';

const num = (v: unknown): number => (Number.isFinite(Number(v)) ? Number(v) : 0);
const str = (v: unknown): string | null => (v === undefined || v === null || v === '' ? null : String(v));

export function readDeliveryInput(factory: string): DeliveryInput {
  const tasks: DeliveryTask[] = listTasks({ control: factory }).map((t) => ({
    name: t.name,
    project: t.project ? t.project.name : null,
    status: str(t.fm.status) ?? 'todo',
    human:
      String(t.fm.assignee ?? 'agent')
        .trim()
        .toLowerCase() === 'human',
    pr: str(t.fm.pr),
    reworkRound: num(t.fm.rework_round),
    ciRound: num(t.fm.ci_round),
    reworkReason: str(t.fm.rework_reason),
  }));
  const ev = readEvents(factory);
  return { tasks, events: ev.events, malformed: ev.malformed, eventsReason: ev.reason };
}
