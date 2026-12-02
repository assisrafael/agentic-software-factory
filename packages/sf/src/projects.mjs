// Project and task commands of the dispatch.mjs CLI: project new|list|pause|resume|done|cancel and
// cancel <task>. Rules:
//   - a paused project starts no new agents; pausing stops its running ones (a stopped builder's
//     worktree and branch are kept, so `resume` continues from them);
//   - a project is `done` or `cancelled` only when none of its tasks is unfinished (cancel them first);
//   - cancelling a task stops its agents, removes its worktree and branch and closes its pull request;
//     tasks that depend on it are blocked by the dispatcher until their depends_on is fixed.

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  PROJECTS_DIR,
  PROJECT_STATUSES,
  PRIORITIES,
  AGENT_KINDS,
  listProjects,
  listTasks,
  findTask,
  setFields,
  appendLog,
  git,
  gitOk,
  ts,
  readRecord,
  isAlive,
} from './lib.ts';
import { endRun } from './agents/run.ts';

const FINISHED = ['done', 'cancelled'];
const ID_RE = /^[A-Z]{2,6}$/;

export function findProject(ref) {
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

const tasksOf = (p) => listTasks().filter((t) => t.project && t.project.name === p.name);

// Stop every live agent of a task and drop its run records. Returns what it stopped.
function stopAgents(t, outcome) {
  const stopped = [];
  for (const kind of AGENT_KINDS) {
    const rec = readRecord(kind, t.name);
    if (!rec) continue;
    if (isAlive(rec.pid)) {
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
    if (kind === 'resolvers' && t.fm.worktree && fs.existsSync(t.fm.worktree)) {
      try {
        git(t.fm.worktree, 'merge', '--abort');
      } catch {
        /* none in progress */
      }
    }
  }
  return stopped;
}

const liveAgentsOf = (t) =>
  AGENT_KINDS.filter((k) => {
    const r = readRecord(k, t.name);
    return r && isAlive(r.pid);
  }).map((k) => k.replace(/s$/, ''));

export function cancelTask(ref) {
  const t = findTask(ref);
  if (!t) throw new Error(`no task "${ref}"`);
  if (FINISHED.includes(String(t.fm.status))) throw new Error(`${t.name} is already ${t.fm.status}`);
  const notes = [];
  const stopped = stopAgents(t, 'cancelled');
  if (stopped.length) notes.push(`stopped ${stopped.join(', ')}`);
  const { repo, worktree, branch, pr } = t.fm;
  if (pr) {
    try {
      execFileSync(
        'gh',
        ['pr', 'close', String(pr), '--delete-branch', '--comment', 'Task cancelled in the factory.'],
        { cwd: repo || undefined, stdio: 'pipe' },
      );
      notes.push('closed the PR');
    } catch (e) {
      notes.push(`could not close the PR (${String(e.stderr || e.message).split('\n')[0]})`);
    }
  }
  if (repo && worktree && fs.existsSync(worktree)) {
    try {
      git(repo, 'worktree', 'remove', '--force', worktree);
      notes.push('removed the worktree');
    } catch (e) {
      notes.push(`could not remove the worktree (${String(e.message).split('\n')[0]})`);
    }
  }
  if (repo && branch && gitOk(repo, 'rev-parse', '--verify', `refs/heads/${branch}`)) {
    try {
      git(repo, 'branch', '-D', branch);
      notes.push('deleted the branch');
    } catch (e) {
      notes.push(`could not delete the branch (${String(e.message).split('\n')[0]})`);
    }
  }
  setFields(t.file, { status: 'cancelled', updated: ts() });
  appendLog(t.file, `cancelled by a human${notes.length ? `: ${notes.join('; ')}` : ''}`);
  return `${t.name} cancelled${notes.length ? ` (${notes.join('; ')})` : ''}`;
}

function setProjectStatus(p, status) {
  setFields(p.file, { status });
  let text = fs.readFileSync(p.file, 'utf8').replace(/\s*$/, '\n');
  if (!text.includes('\n## History')) text += '\n## History\n';
  fs.writeFileSync(p.file, `${text}- ${ts()} status: ${status}\n`);
}

export function pauseProject(ref) {
  const p = findProject(ref);
  if (p.status !== 'active') throw new Error(`${p.name} is ${p.status}; only an active project can be paused`);
  setProjectStatus(p, 'paused'); // first, so the dispatcher starts nothing while we stop agents
  const lines = [];
  for (const t of tasksOf(p)) {
    const stopped = stopAgents(t, 'paused');
    if (!stopped.length) continue;
    if (t.fm.status === 'doing') {
      setFields(t.file, { status: 'todo', resume: true, updated: ts() });
      appendLog(t.file, `project ${p.name} paused: builder stopped; worktree and branch kept, it resumes from them`);
    } else {
      appendLog(t.file, `project ${p.name} paused: stopped ${stopped.join(', ')}; it restarts on resume`);
    }
    lines.push(`${t.name}: stopped ${stopped.join(', ')}`);
  }
  return [`${p.name} paused`, ...lines].join('\n');
}

export function resumeProject(ref) {
  const p = findProject(ref);
  if (p.status !== 'paused') throw new Error(`${p.name} is ${p.status}; only a paused project can be resumed`);
  setProjectStatus(p, 'active');
  return `${p.name} resumed`;
}

function closeProject(ref, status) {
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
export function approveProject(ref) {
  const p = findProject(ref);
  const body = fs.readFileSync(p.file, 'utf8');
  if (/^## Open questions[\s\S]*?^- \[ \]/m.test(body))
    throw new Error(`${p.name} still has unchecked open questions; settle them (or tick them off) in project.md first`);
  if (p.status === 'draft') {
    if (!/^## Goal\n(?!What should be true)/m.test(body)) throw new Error(`${p.name} has no real "## Goal" yet`);
    setProjectStatus(p, 'planning');
    return `${p.name} approved: the dispatcher's planner will write its tasks; the project ends paused so you can review them (project resume ${p.id}). Start the dispatcher if it is not running.`;
  }
  if (String(p.fm.change) === 'draft') {
    setFields(p.file, { change: 'planning' });
    fs.writeFileSync(p.file, `${fs.readFileSync(p.file, 'utf8').replace(/\s*$/, '\n')}- ${ts()} change approved\n`);
    return `${p.name}: change approved; the planner will add tasks and the project is paused afterwards (project resume ${p.id}).`;
  }
  throw new Error(
    `${p.name} is ${p.status}${p.status === 'planning' ? ' (already approved, waiting for the planner)' : ''}; only a draft project, or one with change: draft in project.md, can be approved`,
  );
}

export const doneProject = (ref) => closeProject(ref, 'done');
export const cancelProject = (ref) => closeProject(ref, 'cancelled');

export function newProject(name, id, priority = 'medium', draft = false) {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name || ''))
    throw new Error('project name: lowercase kebab-case, e.g. todo-app-poc');
  if (!ID_RE.test(id || '')) throw new Error('project id: 2 to 6 capital letters, e.g. TODO');
  if (!PRIORITIES.includes(priority)) throw new Error(`priority is one of ${PRIORITIES.join(', ')}`);
  if (listProjects().some((p) => p.id === id || p.name === name))
    throw new Error('a project with that name or id exists already');
  const dir = path.join(PROJECTS_DIR, name);
  fs.mkdirSync(path.join(dir, 'tasks'), { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'project.md'),
    `---\nid: ${id}\nstatus: ${draft ? 'draft' : 'active'}\npriority: ${priority}\n---\n\n# ${name}\n\n## Goal\nWhat should be true when this project is done.\n`,
  );
  return `${draft ? 'draft ' : ''}project ${name} (${id}) created in ${dir}; its tasks go in ${path.join(dir, 'tasks')} as ${id}-0001-<slug>.md`;
}

// Problems in the projects and task files, for `project list`.
export function projectProblems() {
  const out = [];
  const ids = new Map();
  for (const p of listProjects()) {
    if (!ID_RE.test(p.id)) out.push(`${p.name}: id "${p.id}" must be 2 to 6 capital letters`);
    if (ids.has(p.id)) out.push(`${p.name}: id ${p.id} is also used by ${ids.get(p.id)}`);
    else ids.set(p.id, p.name);
    if (!PROJECT_STATUSES.includes(p.status)) out.push(`${p.name}: unknown status "${p.status}"`);
    if (p.fm.priority && !PRIORITIES.includes(String(p.fm.priority)))
      out.push(`${p.name}: priority "${p.fm.priority}" is not one of ${PRIORITIES.join(', ')}`);
    for (const t of tasksOf(p))
      if (!t.name.startsWith(`${p.id}-`)) out.push(`${t.name}: a task of ${p.name} must be named ${p.id}-NNNN-<slug>`);
  }
  const seen = new Set();
  for (const t of listTasks()) {
    if (seen.has(t.name)) out.push(`${t.name}: task name used twice`);
    seen.add(t.name);
  }
  return out;
}

export function listProjectsText() {
  const lines = [];
  for (const p of listProjects()) {
    const ts_ = tasksOf(p);
    const n = (s) => ts_.filter((t) => t.fm.status === s).length;
    lines.push(
      `${p.id.padEnd(6)} ${p.name.padEnd(24)} ${p.status.padEnd(9)} ${p.priority.padEnd(8)} ${ts_.length} tasks: ${n('done')} done, ${n('doing') + n('review')} in progress, ${n('todo')} todo, ${n('blocked')} blocked, ${n('cancelled')} cancelled`,
    );
  }
  const adhoc = listTasks().filter((t) => !t.project);
  if (adhoc.length) lines.push(`(ad hoc) ${adhoc.length} task(s) in tasks/`);
  return [...(lines.length ? lines : ['no projects']), ...projectProblems().map((x) => `! ${x}`)].join('\n');
}
