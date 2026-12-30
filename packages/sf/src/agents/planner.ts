// Planner stage: when a human approves a draft project (`project approve <id>`), the project
// goes to `status: planning` (or, for a change to an existing project, `change: planning`) and
// the dispatcher starts a planner, a `claude -p` run that turns the approved project.md into
// task files in the project's tasks/ folder. When it ends, the dispatcher checks the new files
// and leaves the project `paused` so a person can inspect the tasks before `project resume`.
// A planner that fails or writes nothing usable sends the project back to `draft`.

import fs from 'node:fs';
import path from 'node:path';
import {
  ROOT,
  WORKSPACE,
  CONTROL,
  ts,
  taskStore,
  isAlive,
  taskAgentAlive,
  readRecord,
  removeRecord,
  listRecords,
  event,
  listProjects,
  portablePath,
  resolveRepoRef,
} from '../lib.ts';
import { moveTaskFile } from '@software-factory/core';
import type { TaskStore } from '@software-factory/core';
import { ranMs } from '../lib-procs.ts';
import type { AgentRecord, Project } from '../lib.ts';
import type { Config } from '@software-factory/core';
import { rulesLines } from './rules.ts';
import { spawnClaude, endRun, readLimit, holdForLimit, hhmm } from './run.ts';

type Rec = AgentRecord & { out?: string; started: number; log?: string; before?: string[] };
const KIND = 'planners';
const TASK_RE = (id: string): RegExp => new RegExp(`^${id}-\\d{4}-[a-z0-9]+(-[a-z0-9]+)*\\.md$`);

// A project waiting for its tasks to be written.
export const isPlanning = (p: Project): boolean => p.status === 'planning' || String(p.fm.change) === 'planning';
const tasksDir = (p: Project): string => path.join(p.dir, 'tasks');
const taskFiles = (p: Project): string[] =>
  fs.existsSync(tasksDir(p))
    ? fs
        .readdirSync(tasksDir(p))
        .filter((f) => f.endsWith('.md'))
        .sort()
    : [];

export const livePlanners = (): number =>
  listRecords(KIND).filter((n) => {
    const r = readRecord(KIND, n);
    return r && isAlive(r);
  }).length;
export const plannersReady = (): boolean =>
  listRecords(KIND).some((n) => {
    const r = readRecord(KIND, n);
    return r && !isAlive(r);
  });

// Files that usually collide between tasks; the planner must declare `touches` for any task editing one.
export const SHARED_FILES = [
  'package.json',
  'the lockfile (pnpm-lock.yaml, package-lock.json, yarn.lock)',
  'shared type or index files (types.ts, index.ts, barrel files)',
  'the app shell (main entry, router, root layout)',
];
const SHARED_FILES_RULE = `every task that edits one of these files MUST list it in \`touches\`: ${SHARED_FILES.join('; ')}. Without \`touches\` the dispatcher cannot tell that tasks collide and they merge-conflict.`;

function history(p: Project, line: string, store: TaskStore): void {
  store.update(p.file, [{ history: line }]);
}

export function plannerPrompt(p: Project, existing: string[]): string {
  return [
    'You are the planner of the software factory task pool. Your only job is to turn an approved project plan into task files.',
    ...rulesLines('planner'),
    `Read the project plan ${p.file}. Everything under "## Goal", "## Non-goals", "## Milestones", "## Repos and stack" and "## Decisions" is approved by the human and is authoritative; "## Open questions" are not decided: do not plan around a guess, mention them in a task's Details only when they affect it.`,
    String(p.fm.change) === 'planning'
      ? `This project already has tasks (${existing.length ? existing.join(', ') : 'none'}). The plan has a section "## Change ..." marked as awaiting planning: write tasks only for that change, continuing the numbering, and never edit or delete an existing task file.`
      : `The project has no tasks yet: write the full set.`,
    `The target repositories are listed in the plan (and the frontmatter \`repos:\`). Read them (read-only) so the tasks fit the code that exists: structure, stack, conventions, tests.`,
    '',
    'Create every task with `sf-planner task add` (already on your PATH, bound to this project) and in no other way:',
    '  sf-planner task add --title "<title>" [--repo <name|.>] [--depends-on <task,task>] [--touches <path,path>] [--assignee human] [--check "<cmd>"] --goal "<text>" --details "<text>" --acceptance "<text>"',
    "For long text use `--body -` with a heredoc on stdin holding the sections `## Goal`, `## Details`, `## Acceptance criteria` and, where it adds something for the builder, a last `## Implementation notes` (the only place for file paths, function names and line numbers; Goal and Details carry no code terms; a human task has no notes). `--repo` is a folder name under .repos/ or `.` for the workspace root (omit it for research, writing and human tasks); `--depends-on` takes task names (or ids) of this project, or another project's task by name. The command builds the file name and number itself (" +
      (existing.length ? `continuing after ${existing[existing.length - 1]}` : 'starting at 0001') +
      "), always writes `status: todo` and refuses a task that breaks a rule, naming the reason: fix the flags and run it again. Add tasks in dependency order, so a task's dependencies exist when you add it.",
    'Also available: `sf-planner log "<one line>"` `sf-planner assumption "<what you assumed>"` (Log line `assumption: <text>`) and `sf-planner decision "<a planning choice and why>"` (Log line `decision: <text>`). Do not edit project.md yourself: a decision that shapes the plan is reported with `sf-planner decision`, and the human-approved `## Decisions` section stays authoritative.',
    '',
    'Rules for good tasks:',
    '- Each task is one coherent change a builder can finish and a reviewer can check on its own, roughly 15 to 90 minutes of work. Split bigger ones, merge trivial ones.',
    '- Follow the milestone order through `depends_on`. Tasks that do not depend on each other must not share files when you can avoid it; declare `touches` for files several tasks edit, so the dispatcher serializes them.',
    `- Shared files: ${SHARED_FILES_RULE}`,
    '- Prefer splitting the work so independent tasks own separate files; a task that does not need a shared file should not edit it.',
    '- Write each section as "Task sections" in the common rules defines it: Goal and Details in plain words with no code terms (no file paths, function names or line numbers), code names only in an Implementation notes section, which you add only where it helps a builder.',
    '- Do not invent scope: every task must trace to the plan\'s goal or milestones, and nothing in "Non-goals" may be planned.',
    '- Human steps: a step only a person can do (repository or organization settings, enabling a service such as GitHub Pages, secrets and tokens or their permissions, DNS, accounts, approvals) becomes its own task with `assignee: human`, placed before the work that needs it. Its Details are a clear numbered instruction list. When it can be tested from a shell, add a `--check` command that exits 0 once the step is done (for example `--check "gh api repos/<owner>/<repo>/pages"`). A check runs without a shell, only if it matches the allow-list `human.check_allow`: it starts with `gh api` (reads only), `gh repo view`, `gh run list`, `git ls-remote`, `test`, `[`, `curl -fsS` (add other flags after it, for example `curl -fsS -L <url>`), `dig` or `nslookup`, or is a committed script `./probe.sh`. Write plain words and simple single or double quotes only: no `;`, `&&`, `||`, `&`, pipes, `$`, backtick, backslash, braces, globs (`*`, `?`), `~`, `!`, `#`, redirection or newline; pipes and `&&` are not available (put such a probe in a committed script). Those commands take only read-only options (`gh api`: `--jq`, `-H`, `--paginate`; `curl`: `-L`, `-I`, `-H`, `--max-time`, http(s) URLs; `git ls-remote`: `--heads`, `--tags`, `--refs`); a header value never starts with `@`. Otherwise leave the check out: the person closes the task by hand. A check does not see `GH_TOKEN` or `GITHUB_TOKEN` (minimal environment): when the `gh` auth of this factory is env-based (`doctor` warns about it), do not use `gh` in a `--check`. Tasks that need the step list it in `depends_on`. Do not invent human steps the plan does not require, and never give a human task a `repo`.',
    '',
    'Rules:',
    `- Allowed: read files in the repos, ${ROOT} and ${CONTROL}, and create tasks with \`sf-planner task add\`. Do not write or edit any file yourself (not the tasks folder, not project.md), do not run git commands that change anything, do not create worktrees or branches.`,
    '- Your final message must be ONE line: how many tasks you wrote and the first and last file name. If the plan is too vague to plan, write no files and say what is missing in that line.',
    '- Do not use the asf plugin. Do not write memories.',
  ].join('\n');
}

// Directories the planner may read besides the repos: those the plan lists, as absolute paths that exist.
export const plannerRepos = (
  p: Project,
  exists: (f: string) => boolean = fs.existsSync,
  workspace: string = WORKSPACE,
): string[] =>
  ([] as unknown[])
    .concat(p.fm.repos ?? [])
    .map((r) => resolveRepoRef(String(r), workspace).path)
    .filter((r) => r && exists(r));

export const plannerAddDirs = (p: Project, exists?: (f: string) => boolean): string[] => [
  ROOT,
  CONTROL,
  ...plannerRepos(p, exists),
];

// Task files the planner wrote that are not valid: wrong name, or a status other than `todo`.
export const badTaskFiles = (p: Project, fresh: string[], statusOf: (f: string) => string): string[] =>
  fresh.filter((f) => !TASK_RE(p.id).test(f) || statusOf(f) !== 'todo');

export function startPlanner(p: Project, cfg: Config, store: TaskStore = taskStore): void {
  if (taskAgentAlive(p.name)) throw new Error('another agent of this project is still running');
  fs.mkdirSync(tasksDir(p), { recursive: true });
  const before = taskFiles(p);
  history(p, 'planner started', store);
  event('planner_started', p.name, {});
  spawnClaude({
    kind: KIND,
    name: p.name,
    cwd: p.dir,
    cfg,
    model: cfg.planner.model ?? cfg.workers.model,
    effort: cfg.planner.effort ?? cfg.workers.effort,
    prompt: plannerPrompt(
      p,
      before.map((f) => f.replace(/\.md$/, '')),
    ),
    addDirs: plannerAddDirs(p),
    logName: `${p.name}.planner.log`,
    meta: { before },
    onError: (e: Error) => revert(p, `planner failed to start: ${e.message}`, store),
  });
}

// The task files of a run that did not succeed leave tasks/ (kept in the project's rejected/ for a person to
// read), so nothing starts them and the next run does not take them for existing tasks.
function setAside(p: Project, fresh: string[], store: TaskStore): void {
  if (!fresh.length) return;
  for (const f of fresh) moveTaskFile(path.join(tasksDir(p), f), path.join(p.dir, 'rejected'));
  history(p, `moved the planner's ${fresh.length} task file(s) to rejected/`, store);
}

// Back to draft: a status `planning` returns to `draft`, a `change: planning` to `change: draft`.
function revert(p: Project, why: string, store: TaskStore): void {
  if (p.status === 'planning') store.setFields(p.file, { status: 'draft' });
  else store.setFields(p.file, { change: 'draft' });
  history(p, `planning failed: ${why}; fix the plan and run \`project approve ${p.id}\` again`, store);
}

// Planners that finished (or ran too long): check what they wrote.
export function collectPlanners(
  cfg: Config,
  say: (msg: string) => void,
  act: (fn: () => void) => void,
  store: TaskStore = taskStore,
): void {
  const byName = new Map(listProjects().map((p) => [p.name, p]));
  for (const name of listRecords(KIND)) {
    const rec = readRecord(KIND, name) as Rec | null;
    const p = byName.get(name);
    if (!rec || !p) {
      act(() => removeRecord(KIND, name));
      continue;
    }
    let timedOut = false;
    if (isAlive(rec)) {
      if (ranMs(rec) <= cfg.planner.max_minutes * 60e3) continue;
      timedOut = true;
      act(() => {
        try {
          // SIGKILL: the planner must not write another task file after its files are set aside
          process.kill(-rec.pid, 'SIGKILL');
        } catch {
          /* gone */
        }
      });
    }
    const limit = !timedOut && rec.out ? readLimit(rec.out) : null;
    const fresh = taskFiles(p).filter((f) => !(rec.before || []).includes(f));
    if (limit) {
      say(`${name}: planner hit the usage limit; planned again after the reset`);
      act(() => {
        const until = holdForLimit(limit);
        setAside(p, fresh, store); // before the record goes: it is what holds these tasks back
        endRun(KIND, name, rec, { limit: true });
        history(p, `planner hit the usage limit (${limit}); it starts again at ${hhmm(until)}`, store);
      });
      continue;
    }
    const bad = badTaskFiles(p, fresh, (f) => String(store.read(path.join(tasksDir(p), f), p).fm.status));
    const failed = timedOut || !fresh.length || bad.length > 0;
    act(() => {
      if (failed) setAside(p, fresh, store); // before the record goes: it is what holds these tasks back
      endRun(KIND, name, rec, { timed_out: timedOut, tasks: fresh.length });
    });
    if (failed) {
      const why = timedOut
        ? 'timed out'
        : !fresh.length
          ? 'wrote no task files'
          : `bad task file(s): ${bad.join(', ')}`;
      say(`${name}: planning failed (${why}) -> back to draft`);
      act(() => revert(p, `${why} (log: ${portablePath(rec.log)})`, store));
      continue;
    }
    say(`${name}: planner wrote ${fresh.length} task(s) -> paused for your review`);
    act(() => {
      store.setFields(p.file, p.fm.change ? { status: 'paused', change: '' } : { status: 'paused' });
      history(
        p,
        `planner wrote ${fresh.length} task(s) (${fresh[0]!.replace(/\.md$/, '')} .. ${fresh[fresh.length - 1]!.replace(/\.md$/, '')}); project paused: inspect the tasks, then \`project resume ${p.id}\``,
        store,
      );
    });
  }
}

// Projects that need a planner and have none running.
export function planningWaiting(): Project[] {
  return listProjects().filter((p) => isPlanning(p) && !readRecord(KIND, p.name));
}
