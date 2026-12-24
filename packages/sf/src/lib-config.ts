// Paths, configuration, repo helpers and the event log of the software factory engine. Imports no other lib module.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig as coreLoadConfig, configureTaskWriter, resolveRepo, locate } from '@software-factory/core';
import type { Config, EventType, Task } from '@software-factory/core';

export type { Frontmatter, Project, Task } from '@software-factory/core';
// Callbacks and counters a scheduling pass hands to the agent stages.
export type Say = (line: string) => void;
export type Act = { (fn: () => void): void; dry?: boolean };
export interface Budget {
  left: number;
}
export interface AgentRecord {
  pid: number;
  started: number;
  pstart?: number; // process start time in clock ticks, to tell a recycled pid
  out?: string;
  log?: string;
  sha?: string;
  tip?: string;
  [key: string]: unknown;
}

// The factory has three parts: the plugin (rules, config template, engine), a factory folder
// with the tasks and the dispatcher's runtime state, and the product repo the tasks
// target. Where they are is decided in @software-factory/core (locate): CONTROL is $FACTORY_CONTROL, else the
// current folder if it is a factory folder, else a sibling `factory-control/`, else the monorepo's `examples/factory/`, else ROOT.
const LOC = locate({ bundleDir: path.dirname(fileURLToPath(import.meta.url)) });
export const ROOT = LOC.pluginRoot;
export const WORKSPACE = LOC.workspaceRoot ?? path.dirname(LOC.factory); // no workspace found: the folder beside the factory
export const CONTROL = LOC.factory;
export const TASKS_DIR = path.join(CONTROL, 'tasks'); // ad hoc tasks, too small for a project
export const PROJECTS_DIR = path.join(CONTROL, 'projects'); // projects/<name>/project.md + projects/<name>/tasks/
export const CONFIG_FILE = path.join(CONTROL, 'config.yml'); // this factory's settings; config.example.yml in the definition is the template
export const STATE = path.join(CONTROL, '.dispatcher');
// Every task-file write takes this lock briefly, so the dispatcher and CLI commands never interleave.
configureTaskWriter({ lockFile: path.join(STATE, 'writer.lock') });
export const BUILDERS = path.join(STATE, 'builders');
export const LOGS = path.join(STATE, 'logs');
export const LOCK = path.join(STATE, 'lock');
export const BEAT = path.join(STATE, 'heartbeat');
export const EVENTS = path.join(STATE, 'events.jsonl');
export const ELIGIBLE = path.join(STATE, 'eligible.json');
export const JOURNAL = path.join(STATE, 'journal'); // <task>.jsonl, written by agents; <task>.offset, how far the dispatcher has applied it
export const METRICS_MD = path.join(STATE, 'metrics.md');

// ---------------------------------------------------------------- repos

// resolveRepo with the declared Forgejo hosts (config.yml is read only for a reference that is a web address).
export const resolveRepoRef = (ref: string, workspace: string = WORKSPACE) =>
  resolveRepo(ref, workspace, /^\s*https?:/i.test(ref) ? loadConfig().forge.forgejo : {});

// The local path of a task's `repo:` (a name under .repos/, a repository address or an absolute path), or undefined
// without one. An unresolvable reference is returned as written, so callers fail on it like on a missing path.
export function repoOf(t: Task, workspace: string = WORKSPACE): string | undefined {
  const ref = t.fm.repo;
  if (!ref) return undefined;
  const r = resolveRepoRef(String(ref), workspace);
  return r.path || String(ref);
}

// Where a task's worktree is: `<workspace>/<git.worktree_dir>/<task name>`. It is derived, never stored in the
// task file, so task files carry no machine path.
export function worktreeOf(t: Task, cfg: Config = loadConfig(), workspace: string = WORKSPACE): string {
  return path.resolve(workspace, cfg.git.worktree_dir, t.name);
}

// A path as written into task Logs: relative to the factory folder, never an absolute machine path.
export const portablePath = (p: string | undefined): string => {
  if (!p) return '(none)';
  const rel = path.relative(CONTROL, p);
  return rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? `<factory>/${rel}` : path.basename(p);
};

// The merge mode that applies to a task: its `merge:`, else its project's, else `merge.mode` in config.yml.
export const mergeModeOf = (t: Task, cfg: Config): string =>
  // a fix task whose pull request changes engine or core source is merged by a person (`ci_heal_manual`, set by the gate)
  t.fm.ci_heal_manual ? 'manual' : String(t.fm.merge ?? t.project?.fm.merge ?? cfg.merge.mode);

// Why a task's repo cannot be used (naming the reference, the path looked at and the fix), or null when it is fine
// or the task has no repo. The engine never clones: a missing repo is for a person to clone into .repos/.
export function repoProblem(t: Task, workspace: string = WORKSPACE): string | null {
  const ref = t.fm.repo;
  if (!ref) return null;
  const r = resolveRepoRef(String(ref), workspace);
  if (r.ok) return null;
  return `repo ${String(ref)} is not usable (looked at ${r.path || 'no path'}): ${r.error ?? 'unknown problem'}. Fix it, then set status: todo`;
}

// ---------------------------------------------------------------- config

export { EFFORTS, DEFAULTS, stripComment, splitList, parseScalar } from '@software-factory/core';
export const loadConfig = () => coreLoadConfig(CONFIG_FILE);

// ---------------------------------------------------------------- events (metrics)

// One JSON object per line in .dispatcher/events.jsonl: { t, at, type, task, ...data }.
// src/metrics.ts turns it into the report.
export function event(type: EventType, task: string | null, data: Record<string, unknown> = {}): void {
  try {
    fs.mkdirSync(STATE, { recursive: true });
    const t = Date.now();
    fs.appendFileSync(
      EVENTS,
      JSON.stringify({
        t,
        at: new Date(t).toISOString(),
        type,
        task,
        ...data,
      }) + '\n',
    );
  } catch {
    /* metrics must never break the dispatcher */
  }
}

// True the first time a task is seen as eligible to start (and records the event).
export function markEligible(name: string): boolean {
  let seen: Record<string, number> = {};
  try {
    seen = JSON.parse(fs.readFileSync(ELIGIBLE, 'utf8'));
  } catch {
    /* first time */
  }
  if (seen[name]) return false;
  seen[name] = Date.now();
  try {
    fs.mkdirSync(STATE, { recursive: true });
    fs.writeFileSync(ELIGIBLE, JSON.stringify(seen));
  } catch {
    /* ignore */
  }
  event('eligible', name);
  return true;
}

export const errMessage = (e: unknown): string => (e instanceof Error ? e.message : String(e));
export const errStderr = (e: unknown): string => String((e as { stderr?: unknown } | null)?.stderr ?? '');
