// Write-back side of the GitHub adapter: show a task's status on its source issue as a label. Only imported tasks
// (those with an `issue:` URL) are touched, and only when the status differs from the last one mirrored, which is
// kept in factory state. A failed update is logged and retried on a later pass; it never changes the task.
import fs from 'node:fs';
import path from 'node:path';
import type { Config, Task } from '@software-factory/core';
import { STATE, run } from '../lib.ts';
import { TRACKER_STATUSES } from './adapter.ts';

export const MIRROR_FILE = path.join(STATE, 'tracker-mirror.json');

export interface MirrorOptions {
  cwd: string;
  tasks: Task[];
  say: (line: string) => void;
  dry?: boolean;
  stateFile?: string;
  /** Replaceable in tests: runs `gh` with these arguments. */
  gh?: (args: string[], cwd: string) => Promise<string>;
}

const ISSUE = /^https:\/\/github\.com\/([^/\s]+)\/([^/\s]+)\/issues\/(\d+)\/?$/;

function readState(file: string): Record<string, string> {
  try {
    const v = JSON.parse(fs.readFileSync(file, 'utf8'));
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

function writeState(file: string, s: Record<string, string>): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(s, null, 2));
  fs.renameSync(tmp, file);
}

const why = (e: any): string =>
  String(e?.stderr || e?.message || e)
    .trim()
    .split('\n')[0]!
    .slice(0, 200);

/** Replace the status label on an issue with the one for `status`, creating it when missing. */
async function swapLabel(
  gh: (args: string[], cwd: string) => Promise<string>,
  cwd: string,
  repo: string,
  num: string,
  labels: Record<string, string>,
  status: string,
): Promise<void> {
  const want = labels[status];
  if (!want) throw new Error(`no label configured for status ${status}`);
  try {
    await gh(['api', '-X', 'POST', `repos/${repo}/labels`, '-f', `name=${want}`], cwd);
  } catch (e) {
    if (
      !/422|already_exists|already exists/i.test(String((e as any)?.stderr ?? '') + String((e as any)?.message ?? ''))
    )
      throw e;
  }
  for (const [s, name] of Object.entries(labels)) {
    if (s === status || name === want) continue;
    try {
      await gh(['api', '-X', 'DELETE', `repos/${repo}/issues/${num}/labels/${encodeURIComponent(name)}`], cwd);
    } catch (e) {
      // A label the issue does not carry answers 404; anything else is a real failure.
      if (!/404|not found/i.test(String((e as any)?.stderr ?? '') + String((e as any)?.message ?? ''))) throw e;
    }
  }
  await gh(['api', '-X', 'POST', `repos/${repo}/issues/${num}/labels`, '-f', `labels[]=${want}`], cwd);
}

/** Mirror changed statuses to their issues. Returns the task names updated. Never throws. */
export async function mirrorStatuses(cfg: Config, o: MirrorOptions): Promise<string[]> {
  if (!cfg.tracker.enabled || o.dry) return [];
  const file = o.stateFile ?? MIRROR_FILE;
  const gh = o.gh ?? ((args, cwd) => run('gh', args, { cwd }));
  const updated: string[] = [];
  try {
    const state = readState(file);
    let dirty = false;
    for (const t of o.tasks) {
      const m = ISSUE.exec(String(t.fm.issue ?? ''));
      const status = String(t.fm.status ?? '');
      if (!m || !(TRACKER_STATUSES as readonly string[]).includes(status)) continue;
      if (state[t.name] === status) continue;
      try {
        await swapLabel(gh, o.cwd, `${m[1]}/${m[2]}`, m[3]!, cfg.tracker.status_labels, status);
        state[t.name] = status;
        dirty = true;
        updated.push(t.name);
        o.say(
          `tracker: ${t.name} issue #${m[3]} labelled ${(cfg.tracker.status_labels as Record<string, string>)[status]}`,
        );
      } catch (e) {
        o.say(`tracker: could not label issue #${m[3]} for ${t.name} (will retry): ${why(e)}`);
      }
    }
    if (dirty) writeState(file, state);
  } catch (e) {
    o.say(`tracker: status mirror failed: ${why(e)}`);
  }
  return updated;
}
