// Project and task commands of the dispatch CLI: project new|list|pause|resume|done|cancel and
// cancel <task>. Rules:
//   - a paused project starts no new agents; pausing stops its running ones (a stopped builder's
//     worktree and branch are kept, so `resume` continues from them);
//   - a project is `done` or `cancelled` only when none of its tasks is unfinished (cancel them first);
//   - cancelling a task stops its agents, removes its worktree and branch and closes its pull request;
//     tasks that depend on it are blocked by the dispatcher until their depends_on is fixed.

import fs from 'node:fs';
import path from 'node:path';
import {
  PROJECTS_DIR,
  PROJECT_STATUSES,
  PRIORITIES,
  AGENT_KINDS,
  listProjects,
  ts,
  readRecord,
  isAlive,
  WORKSPACE,
  CONTROL,
  CONFIG_FILE,
  loadConfig,
  worktreeOf,
  repoOf,
  taskStore,
} from './lib.ts';
import type { Project, Task } from './lib.ts';
import { ideaCounts, ideaCountsLine } from './ideas.ts';
import { gitSync, gitOkSync, pushBranchSync } from './cli-sync.ts';
import { lint } from './lint.ts';
import { forgeFor } from './forge/index.ts';
import { forgejoGitEnv } from './forge/git-auth.ts';
import { endRun } from './agents/run.ts';
import { projectSpend, projectLimit, projectUsdLimit, usd } from './budget.ts';
import type { Config } from '@software-factory/core';
import type { Act, Say } from './lib.ts';
import { cloneMissingRepos, setFieldsText, fieldSpec, splitList } from '@software-factory/core';
import type { Scalar } from '@software-factory/core';

const FINISHED = ['done', 'cancelled'];
const ID_RE = /^[A-Z]{2,6}$/;

const errMessage = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const errStderr = (e: unknown): string => String((e as { stderr?: unknown } | null)?.stderr ?? '');

export function findProject(ref: unknown): Project {
  const r = String(ref ?? '').toLowerCase();
  const p = listProjects().find((x) => x.id.toLowerCase() === r || x.name.toLowerCase() === r);
  if (!p)
    throw new Error(
      `no project "${ref}" (known: ${
        listProjects()
          .map((x) => `${x.id} ${x.name}`)
          .join(', ') || 'none'
      })`,
    );
  return p;
}

const tasksOf = (p: Project): Task[] => taskStore.list().filter((t) => t.project && t.project.name === p.name);

// Stop every live agent of a task and drop its run records. Returns what it stopped.
function stopAgents(t: Task, outcome: string): string[] {
  const stopped: string[] = [];
  for (const kind of AGENT_KINDS) {
    const rec = readRecord(kind, t.name);
    if (!rec) continue;
    if (isAlive(rec)) {
      try {
        process.kill(-rec.pid, 'SIGTERM');
      } catch {
        try {
          process.kill(rec.pid, 'SIGTERM');
        } catch {
          /* gone */
        }
      }
      stopped.push(kind.replace(/s$/, ''));
    }
    endRun(kind, t.name, rec, { outcome });
    const wt = t.fm.repo ? worktreeOf(t) : undefined;
    if (kind === 'resolvers' && wt && fs.existsSync(wt)) {
      try {
        gitSync(wt, 'merge', '--abort');
      } catch {
        /* none in progress */
      }
    }
  }
  return stopped;
}

const liveAgentsOf = (t: Task): string[] =>
  AGENT_KINDS.filter((k) => {
    const r = readRecord(k, t.name);
    return r && isAlive(r);
  }).map((k) => k.replace(/s$/, ''));

export async function cancelTask(ref: string | undefined): Promise<string> {
  const t = taskStore.find(String(ref));
  if (!t) throw new Error(`no task "${ref}"`);
  if (FINISHED.includes(String(t.fm.status))) throw new Error(`${t.name} is already ${t.fm.status}`);
  const notes: string[] = [];
  const stopped = stopAgents(t, 'cancelled');
  if (stopped.length) notes.push(`stopped ${stopped.join(', ')}`);
  const { branch, pr } = t.fm as Record<string, string | undefined>;
  const repo = repoOf(t);
  const worktree = repo ? worktreeOf(t) : undefined;
  if (pr) {
    try {
      await forgeFor(repo).close(String(pr), 'Task cancelled in the factory.');
      notes.push('closed the PR');
    } catch (e) {
      notes.push(`could not close the PR (${String(errStderr(e) || errMessage(e)).split('\n')[0]})`);
    }
  }
  if (repo && worktree && fs.existsSync(worktree)) {
    try {
      gitSync(repo, 'worktree', 'remove', '--force', worktree);
      notes.push('removed the worktree');
    } catch (e) {
      notes.push(`could not remove the worktree (${String(errMessage(e)).split('\n')[0]})`);
    }
  }
  if (repo && branch && gitOkSync(repo, 'rev-parse', '--verify', `refs/heads/${branch}`)) {
    try {
      gitSync(repo, 'branch', '-D', branch);
      notes.push('deleted the branch');
    } catch (e) {
      notes.push(`could not delete the branch (${String(errMessage(e)).split('\n')[0]})`);
    }
  }
  taskStore.setFields(t.file, { status: 'cancelled', updated: ts() });
  taskStore.appendLog(t.file, `cancelled by a human${notes.length ? `: ${notes.join('; ')}` : ''}`);
  return `${t.name} cancelled${notes.length ? ` (${notes.join('; ')})` : ''}`;
}

const RETRY_COUNTERS = ['rework_round', 'ci_round', 'conflict_round', 'merge_attempts', 'retries'];
const RETRY_CLEARED = ['blocked_reason', 'blocked_detail', 'blocked_dep', 'retry_after'];

/** Puts one blocked task back to `todo` (cleared block fields; `reset` also zeroes the round counters). */
export function retryTask(ref: string | undefined, opts: { resetRounds?: boolean } = {}): string {
  const t = taskStore.find(String(ref));
  if (!t) throw new Error(`no task "${ref}"`);
  if (
    String(t.fm.assignee ?? 'agent')
      .trim()
      .toLowerCase() === 'human'
  )
    throw new Error(`${t.name} is a human task; close it with task done`);
  if (FINISHED.includes(String(t.fm.status))) throw new Error(`${t.name} is already ${t.fm.status}`);
  const live = liveAgentsOf(t);
  if (live.length) throw new Error(`${t.name} has a live agent (${live.join(', ')}); stop it first`);
  if (t.fm.status !== 'blocked') throw new Error(`${t.name} is ${t.fm.status}, not blocked`);
  const keys = [...RETRY_CLEARED, ...(opts.resetRounds ? RETRY_COUNTERS : [])];
  taskStore.update(t.file, [
    {
      edit: (text) => {
        const m = text.match(/^---\n([\s\S]*?)\n---/);
        const fm = m ? (m[1] as string) : '';
        if (!/^status: blocked$/m.test(fm)) throw new Error(`${t.name} changed status meanwhile; retry again`);
        const present = Object.fromEntries(
          keys
            .filter((k) => new RegExp(`^${k}:`, 'm').test(fm))
            .map((k) => [k, opts.resetRounds && RETRY_COUNTERS.includes(k) ? 0 : '']),
        );
        return setFieldsText(text, { ...present, status: 'todo', updated: ts() });
      },
    },
    { log: `retried by a person${opts.resetRounds ? ' (rounds reset)' : ''}` },
  ]);
  return `${t.name} back to todo${opts.resetRounds ? ' (rounds reset)' : ''}`;
}

/** Validates one `key=value` for `task set` against the field registry and returns the typed value. */
function parseSetValue(key: string, raw: string): Scalar {
  const spec = fieldSpec(key);
  if (!spec || !spec.scope.includes('task')) throw new Error(`unknown task field "${key}"`);
  if (key === 'status') throw new Error('status is not set by hand: use task retry, cancel or done');
  const v = raw.trim();
  switch (spec.type) {
    case 'number':
      if (!/^\d+$/.test(v)) throw new Error(`${key} must be a non-negative integer (got "${raw}")`);
      return Number(v);
    case 'boolean':
      if (v !== 'true' && v !== 'false') throw new Error(`${key} must be true or false (got "${raw}")`);
      return v === 'true';
    case 'enum':
      if (spec.values && !spec.values.includes(v))
        throw new Error(`${key} is one of ${spec.values.join(', ')} (got "${raw}")`);
      return v;
    case 'list':
      return splitList(v.replace(/^\[|\]$/g, '')).map((x) => x.trim());
    case 'timestamp':
      if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(v)) throw new Error(`${key} must be YYYY-MM-DD HH:MM (got "${raw}")`);
      return v;
    default:
      if (/[\n\r]/.test(v)) throw new Error(`${key} must be one line`);
      return v;
  }
}

/** `task set <task> key=value...`: hand edit of registry fields (not `status`), refused while an agent is live. */
export function setTaskFields(ref: string | undefined, pairs: string[]): string {
  const t = taskStore.find(String(ref));
  if (!t) throw new Error(`no task "${ref}"`);
  if (!pairs.length) throw new Error('usage: dispatch.mjs task set <task> key=value...');
  const fields: Record<string, Scalar> = {};
  for (const p of pairs) {
    const i = p.indexOf('=');
    if (i < 1) throw new Error(`"${p}" is not key=value`);
    const key = p.slice(0, i);
    fields[key] = parseSetValue(key, p.slice(i + 1));
  }
  const live = liveAgentsOf(t);
  if (live.length) throw new Error(`${t.name} has a live agent (${live.join(', ')}); stop it first`);
  taskStore.update(t.file, [
    { set: { ...fields, updated: ts() } },
    { log: `set by a person: ${Object.keys(fields).join(', ')}` },
  ]);
  return `${t.name}: set ${Object.keys(fields).join(', ')}`;
}

/** `task review <task>`: re-queues a failed review of a `review` task (clears `review_verdict` and `reviewed_sha`). */
export function requeueReview(ref: string | undefined): string {
  const t = taskStore.find(String(ref));
  if (!t) throw new Error(`no task "${ref}"`);
  if (t.fm.status !== 'review') throw new Error(`${t.name} is ${t.fm.status}, not review`);
  if (t.fm.review_verdict !== 'failed')
    throw new Error(`${t.name} has no failed review (verdict: ${t.fm.review_verdict ?? 'none'})`);
  const live = liveAgentsOf(t);
  if (live.length) throw new Error(`${t.name} has a live agent (${live.join(', ')}); stop it first`);
  taskStore.update(t.file, [
    {
      edit: (text) => {
        const fm = /^---\n([\s\S]*?)\n---/.exec(text)?.[1] ?? '';
        if (!/^status: review$/m.test(fm) || !/^review_verdict: failed$/m.test(fm))
          throw new Error(`${t.name} changed meanwhile; try again`);
        const present = Object.fromEntries(
          ['review_verdict', 'reviewed_sha'].filter((k) => new RegExp(`^${k}:`, 'm').test(fm)).map((k) => [k, '']),
        );
        return setFieldsText(text, { ...present, updated: ts() });
      },
    },
    { log: 'review re-queued by a person' },
  ]);
  return `${t.name}: review re-queued`;
}

/** Pushes a task's branch to its PR by hand. A diverged branch is refused unless `lease`, which allows
 *  `--force-with-lease` pinned to the remote head observed now, for `task/*` branches only. Logs both SHAs. */
export function pushTask(ref: string | undefined, opts: { lease?: boolean } = {}): string {
  const t = taskStore.find(String(ref));
  if (!t) throw new Error(`no task "${ref}"`);
  const branch = String(t.fm.branch ?? '');
  const repo = repoOf(t);
  if (!branch || !repo) throw new Error(`${t.name} has no branch or repo to push`);
  const live = liveAgentsOf(t);
  if (live.length) throw new Error(`${t.name} has a live agent (${live.join(', ')}); stop it first`);
  if (opts.lease && !branch.startsWith('task/'))
    throw new Error(`--lease only applies to task/* branches; ${branch} is never force-pushed`);
  const wt = worktreeOf(t);
  const dir = fs.existsSync(wt) ? wt : repo;
  if (!gitOkSync(dir, 'rev-parse', '--verify', `refs/heads/${branch}`))
    throw new Error(`no local branch ${branch} in ${dir}`);
  const local = gitSync(dir, 'rev-parse', branch);
  const before = gitSync(dir, 'ls-remote', 'origin', `refs/heads/${branch}`).split(/\s/)[0] || '(none)';
  try {
    pushBranchSync(dir, branch, { lease: !!opts.lease });
  } catch (e) {
    const first = (e instanceof Error ? e.message : String(e)).split('\n')[0];
    const msg = `push of ${branch} failed (local ${local.slice(0, 7)}, remote ${before.slice(0, 7)}): ${first}`;
    taskStore.appendLog(t.file, msg);
    throw new Error(
      `${msg}${opts.lease || !branch.startsWith('task/') ? '' : '; if the branch diverged, retry with --lease'}`,
    );
  }
  const after = gitSync(dir, 'ls-remote', 'origin', `refs/heads/${branch}`).split(/\s/)[0] || '(none)';
  const out = `${t.name}: pushed ${branch} (local ${local.slice(0, 7)}, remote ${before.slice(0, 7)} -> ${after.slice(0, 7)})${opts.lease ? ' [lease allowed]' : ''}`;
  taskStore.appendLog(t.file, out.slice(t.name.length + 2));
  return out;
}

/** Retries every blocked task whose blocked_reason is `reason`. */
export function retryAll(reason: string | undefined, opts: { resetRounds?: boolean } = {}): string {
  if (!reason) throw new Error('--all needs --reason <blocked_reason>');
  const out: string[] = [];
  for (const t of taskStore.list()) {
    if (t.fm.status !== 'blocked' || String(t.fm.blocked_reason ?? '') !== reason) continue;
    try {
      out.push(retryTask(t.name, opts));
    } catch (e) {
      out.push(`${t.name}: skipped (${e instanceof Error ? e.message : String(e)})`);
    }
  }
  return out.length ? out.join('\n') : `no blocked task with reason ${reason}`;
}

function setProjectStatus(p: Project, status: string): void {
  taskStore.update(p.file, [{ set: { status } }, { history: `status: ${status}` }]);
}

export function pauseProject(ref: string | undefined): string {
  const p = findProject(ref);
  if (p.status !== 'active') throw new Error(`${p.name} is ${p.status}; only an active project can be paused`);
  setProjectStatus(p, 'paused'); // first, so the dispatcher starts nothing while we stop agents
  const lines: string[] = [];
  for (const t of tasksOf(p)) {
    const stopped = stopAgents(t, 'paused');
    if (!stopped.length) continue;
    if (t.fm.status === 'doing') {
      taskStore.setFields(t.file, { status: 'todo', resume: true, updated: ts() });
      taskStore.appendLog(
        t.file,
        `project ${p.name} paused: builder stopped; worktree and branch kept, it resumes from them`,
      );
    } else {
      taskStore.appendLog(t.file, `project ${p.name} paused: stopped ${stopped.join(', ')}; it restarts on resume`);
    }
    lines.push(`${t.name}: stopped ${stopped.join(', ')}`);
  }
  return [`${p.name} paused`, ...lines].join('\n');
}

// Token budget: an active project whose agent runs used its limit is paused (running agents finish, nothing
// stops); the History line and the NEEDS YOU entry tell the person. `project resume` after raising `max_tokens`
// continues; resuming without raising it pauses the project again on the next pass.
export function enforceTokenBudgets(cfg: Config, say: Say, act: Act): void {
  const used = projectSpend();
  for (const p of listProjects()) {
    if (p.status !== 'active') continue;
    const spent = used.get(p.id);
    const usdLimit = projectUsdLimit(p, cfg.budget.default_max_usd);
    const dollars = spent?.usd ?? 0;
    if (usdLimit != null && dollars >= usdLimit) {
      say(`${p.name}: dollar budget reached (${usd(dollars)} of ${usd(usdLimit)}) -> paused`);
      act(() =>
        taskStore.update(p.file, [
          { set: { status: 'paused' } },
          {
            history: `status: paused (dollar budget reached: ${usd(dollars)} of ${usd(usdLimit)}; raise max_usd, then project resume ${p.id})`,
          },
        ]),
      );
      continue;
    }
    const limit = projectLimit(p, cfg.budget.default_max_tokens);
    const n = spent?.tokens ?? 0;
    if (limit == null || n < limit) continue;
    say(`${p.name}: token budget reached (${n} of ${limit}) -> paused`);
    act(() =>
      taskStore.update(p.file, [
        { set: { status: 'paused' } },
        {
          history: `status: paused (token budget reached: ${n} of ${limit} input+output tokens; raise max_tokens, then project resume ${p.id})`,
        },
      ]),
    );
  }
}

export function resumeProject(ref: string | undefined): string {
  const p = findProject(ref);
  if (p.status !== 'paused') throw new Error(`${p.name} is ${p.status}; only a paused project can be resumed`);
  setProjectStatus(p, 'active');
  return `${p.name} resumed`;
}

function closeProject(ref: string | undefined, status: string): string {
  const p = findProject(ref);
  if (['done', 'cancelled'].includes(p.status)) throw new Error(`${p.name} is already ${p.status}`);
  if (p.status === 'planning') throw new Error(`${p.name} is being planned; wait for the planner`);
  const open = tasksOf(p).filter((t) => !FINISHED.includes(String(t.fm.status)));
  if (open.length) {
    const live = open
      .filter((t) => liveAgentsOf(t).length)
      .map((t) => `${t.name} (${liveAgentsOf(t).join(', ')} running)`);
    throw new Error(
      `${p.name} cannot be ${status}: ${open.length} unfinished task(s): ${open.map((t) => `${t.name} [${t.fm.status}]`).join(', ')}` +
        (live.length ? `\nrunning agents: ${live.join(', ')}` : '') +
        `\nfinish or \`cancel <task>\` each of them first`,
    );
  }
  setProjectStatus(p, status);
  return `${p.name} ${status}`;
}
// Approve a plan: a draft project (or an active/paused one with `change: draft`) goes to the
// dispatcher's planner, which writes the task files and leaves the project paused for review.
// Planning step: clone the project's `repos:` URLs that are missing from .repos/ before the planner reads them.
// Runs in the human's `project approve`, never in the dispatcher's pass.
function cloneProjectRepos(p: Project): string {
  const { forgejo } = loadConfig().forge;
  const done = cloneMissingRepos(([] as unknown[]).concat(p.fm.repos ?? []), WORKSPACE, {
    forgejo,
    configFile: CONFIG_FILE,
    env: forgejoGitEnv(process.env, forgejo),
  }).filter((r) => r.cloned);
  return done.map((r) => `cloned ${r.ref} into ${r.path}\n`).join('');
}

export function approveProject(ref: string | undefined): string {
  const p = findProject(ref);
  const body = fs.readFileSync(p.file, 'utf8');
  if (/^## Open questions[\s\S]*?^- \[ \]/m.test(body))
    throw new Error(`${p.name} still has unchecked open questions; settle them (or tick them off) in project.md first`);
  if (p.status === 'draft') {
    if (!/^## Goal\n(?!What should be true)/m.test(body)) throw new Error(`${p.name} has no real "## Goal" yet`);
    const cloned = cloneProjectRepos(p);
    setProjectStatus(p, 'planning');
    return `${cloned}${p.name} approved: the dispatcher's planner will write its tasks; the project ends paused so you can review them (project resume ${p.id}). Start the dispatcher if it is not running.`;
  }
  if (String(p.fm.change) === 'draft') {
    const cloned = cloneProjectRepos(p);
    taskStore.update(p.file, [{ set: { change: 'planning' } }, { history: 'change approved' }]);
    return `${cloned}${p.name}: change approved; the planner will add tasks and the project is paused afterwards (project resume ${p.id}).`;
  }
  throw new Error(
    `${p.name} is ${p.status}${p.status === 'planning' ? ' (already approved, waiting for the planner)' : ''}; only a draft project, or one with change: draft in project.md, can be approved`,
  );
}

export const doneProject = (ref: string | undefined): string => closeProject(ref, 'done');
export const cancelProject = (ref: string | undefined): string => closeProject(ref, 'cancelled');

export function newProject(
  name: string | undefined,
  id: string | undefined,
  priority = 'medium',
  draft = false,
  goal?: string,
): string {
  if (goal !== undefined && (!goal.trim() || /^#{1,2}\s/m.test(goal)))
    throw new Error('--goal must be non-empty text without "#" or "##" headings');
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name || ''))
    throw new Error('project name: lowercase kebab-case, e.g. todo-app-poc');
  if (!ID_RE.test(id || '')) throw new Error('project id: 2 to 6 capital letters, e.g. TODO');
  if (!(PRIORITIES as readonly string[]).includes(priority))
    throw new Error(`priority is one of ${PRIORITIES.join(', ')}`);
  if (listProjects().some((p) => p.id === id || p.name === name))
    throw new Error('a project with that name or id exists already');
  const dir = path.join(PROJECTS_DIR, name as string);
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  taskStore.create(
    path.join(dir, 'project.md'),
    `---\nid: ${id}\nstatus: ${draft ? 'draft' : 'active'}\npriority: ${priority}\n---\n\n# ${name}\n\n## Goal\n${goal?.trim() || 'What should be true when this project is done.'}\n`,
  );
  return `${draft ? 'draft ' : ''}project ${name} (${id}) created in ${dir}; its tasks go in ${path.join(dir, 'tasks')} as ${id}-0001-<slug>.md`;
}

// Problems in the projects and task files, for `project list`: the errors of `dispatch lint`.
export function projectProblems(): string[] {
  return lint({ control: CONTROL })
    .filter((f) => f.level === 'error')
    .map((f) => `${f.where}: ${f.message}`);
}

export function listProjectsText(): string {
  const lines: string[] = [];
  for (const p of listProjects()) {
    const ts_ = tasksOf(p);
    const n = (s: string) => ts_.filter((t) => t.fm.status === s).length;
    lines.push(
      `${p.id.padEnd(6)} ${p.name.padEnd(24)} ${p.status.padEnd(9)} ${p.priority.padEnd(8)} ${ts_.length} tasks: ${n('done')} done, ${n('doing') + n('review')} in progress, ${n('todo')} todo, ${n('blocked')} blocked, ${n('cancelled')} cancelled`,
    );
  }
  const adhoc = taskStore.list().filter((t) => !t.project);
  if (adhoc.length) lines.push(`(ad hoc) ${adhoc.length} task(s) in tasks/`);
  const il = ideaCountsLine(ideaCounts(CONTROL));
  return [
    ...(lines.length ? lines : ['no projects']),
    ...(il ? [il] : []),
    ...projectProblems().map((x) => `! ${x}`),
  ].join('\n');
}
