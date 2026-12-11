// Agent journals: applying them to task files, task snapshots at agent start and removing agent records.

import fs from 'node:fs';
import path from 'node:path';
import type { Task } from '@software-factory/core';
import { consolidateJournal } from './journal.ts';
import type { RunInfo } from './journal.ts';
import { STATE, JOURNAL, event, errMessage } from './lib-config.ts';
import type { Say } from './lib-config.ts';
import { AGENT_ROLES, readRecord, recordFile } from './lib-procs.ts';
import {
  SNAPSHOTS,
  WITH_GARDENER,
  taskMap,
  refreshSnapshot,
  writeSnapshot,
  unlockTask,
  taskStore,
} from './lib-tasks.ts';

// Removes an agent's record. The task's journal is swept first, while the record still names the run, so the
// entries of an agent that exited since the pass began are not lost (README, "Agent journal").
export const removeRecord = (kind: string, name: string): void => {
  if (AGENT_ROLES[kind]) consolidateTaskJournal(name, () => {});
  fs.rmSync(recordFile(kind, name), { force: true });
  if (AGENT_ROLES[kind] && !Object.keys(AGENT_ROLES).some((k) => readRecord(k, name))) {
    fs.rmSync(path.join(SNAPSHOTS, `${name}.md`), { force: true });
    unlockTask(name);
  }
};

export const journalFile = (task: string): string => path.join(JOURNAL, `${task}.jsonl`);

// Applies the new lines of every task's journal to its task file (README, "Agent journal"). Runs at the start
// of every pass, before finished agents are collected, so it is also the final sweep of an agent that exited
// (or was killed) and a catch-up after the dispatcher was stopped.
export function consolidateJournals(say: Say, tasks: Task[] = taskStore.list(WITH_GARDENER)): void {
  let names: string[];
  try {
    names = fs.readdirSync(JOURNAL).filter((f) => f.endsWith('.jsonl'));
  } catch {
    return;
  }
  const byName = taskMap(tasks);
  for (const f of names) consolidateTaskJournal(f.replace(/\.jsonl$/, ''), say, byName);
}

// One task's journal: applies its new lines using the runs recorded for it right now. Called by the pass and
// before an agent record is removed or replaced (the final sweep of that run).
export function consolidateTaskJournal(name: string, say: Say, byName?: Map<string, Task>): void {
  if (!fs.existsSync(journalFile(name))) return;
  const t = (byName ?? taskMap()).get(name);
  if (!t) return; // no such task (a planner's project journal belongs to the planner CLI)
  const runs: Record<string, RunInfo> = {};
  for (const [kind, role] of Object.entries(AGENT_ROLES)) {
    const r = readRecord(kind, name);
    if (r && typeof r.run === 'string')
      runs[r.run] = {
        role,
        sha: typeof r.sha === 'string' ? r.sha : undefined,
        round: typeof r.round === 'number' ? r.round : undefined,
        auditRun: typeof r.audit_run === 'number' ? r.audit_run : undefined,
        lens: typeof r.lens === 'string' ? r.lens : undefined,
        findings: r.mode === 'findings' ? true : undefined,
      };
  }
  const statusBefore = /^status:\s*(.*)$/m.exec(fs.readFileSync(t.file, 'utf8'))?.[1];
  try {
    const res = consolidateJournal({
      taskFile: t.file,
      journal: journalFile(name),
      offsetFile: path.join(JOURNAL, `${name}.offset`),
      runs,
      hasRepo: !!t.fm.repo,
    });
    refreshSnapshot(t.file);
    const statusAfter = /^status:\s*(.*)$/m.exec(fs.readFileSync(t.file, 'utf8'))?.[1];
    if (statusAfter !== statusBefore)
      event('status', name, {
        from: statusBefore ?? null,
        to: statusAfter ?? null,
      });
    if (res.applied) event('journal_applied', name, { entries: res.applied });
    if (res.dropped) {
      event('journal_dropped', name, {
        entries: res.dropped,
        reasons: res.reasons,
      });
      say(`${name}: dropped ${res.dropped} journal entr${res.dropped === 1 ? 'y' : 'ies'} (${res.reasons.join('; ')})`);
    }
  } catch (e) {
    say(`${name}: could not apply the journal: ${errMessage(e)}`);
  }
}

// Starts shadowing a task's file for the backstop below (the agent was just started, so the file is as the
// factory wrote it).
// Throws when the snapshot cannot be written; returns the hash of the file as the factory wrote it.
export function snapshotTask(name: string, byName?: Map<string, Task>): string | null {
  const t = (byName ?? taskMap()).get(name);
  if (!t) return null;
  fs.mkdirSync(SNAPSHOTS, { recursive: true });
  return writeSnapshot(t.file, fs.readFileSync(t.file, 'utf8'));
}
