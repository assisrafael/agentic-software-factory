import fs from 'node:fs';
import path from 'node:path';
import { parseFrontmatter } from './frontmatter.ts';
import { DEFAULT_TASK_SOURCES, PRIORITIES } from './types.ts';
import type { FactoryContext, Priority, Project, Task, TaskReadOptions, TaskSource } from './types.ts';

export const projectsDir = (ctx: FactoryContext): string => path.join(ctx.control, 'projects');
/** Ad hoc tasks, too small for a project. */
export const tasksDir = (ctx: FactoryContext): string => path.join(ctx.control, 'tasks');

/** The gardener's own task records (`G00001-<slug>.md`), in the dispatcher's state folder; not part of any project. */
export const gardenerDir = (ctx: FactoryContext): string => path.join(ctx.control, '.dispatcher', 'gardener');

const mdFiles = (dir: string): string[] =>
  fs.existsSync(dir)
    ? fs
        .readdirSync(dir)
        .filter((x) => x.endsWith('.md'))
        .sort()
    : [];

/** Projects: `projects/<name>/project.md` with `id`, `status`, `priority`. */
export function listProjects(ctx: FactoryContext): Project[] {
  const root = projectsDir(ctx);
  if (!fs.existsSync(root)) return [];
  const out: Project[] = [];
  for (const d of fs.readdirSync(root).sort()) {
    const dir = path.join(root, d);
    const file = path.join(dir, 'project.md');
    if (!fs.existsSync(file)) continue;
    const text = fs.readFileSync(file, 'utf8');
    const fm = parseFrontmatter(text);
    const priority = String(fm.priority);
    out.push({
      name: d,
      dir,
      file,
      fm,
      id: String(fm.id ?? ''),
      status: String(fm.status ?? 'active'),
      priority: (PRIORITIES as readonly string[]).includes(priority) ? (priority as Priority) : 'medium',
      title: (text.match(/^# (.+)$/m) || [])[1] || d,
    });
  }
  return out;
}

/** Reads one task file. The source is `project` with a project, else `source` (default `adhoc`). */
export function readTask(
  full: string,
  project: Project | null = null,
  source: TaskSource = 'adhoc',
  withText = false,
): Task {
  const text = fs.readFileSync(full, 'utf8');
  const file = path.basename(full);
  return {
    name: file.replace(/\.md$/, ''),
    file: full,
    fm: parseFrontmatter(text),
    title: (text.match(/^# (.+)$/m) || [])[1] || file,
    project,
    source: project ? 'project' : source,
    ...(withText ? { text } : {}),
  };
}

/**
 * The task files a project had when its planner started (from the planner's agent record), or null when it has
 * no planner. The record stays until the dispatcher has collected the planner.
 */
function filesBeforePlanner(ctx: FactoryContext, project: string): Set<string> | null {
  try {
    const file = path.join(ctx.control, '.dispatcher', 'planners', `${project}.json`);
    const { before } = JSON.parse(fs.readFileSync(file, 'utf8')) as { before?: unknown };
    return Array.isArray(before) ? new Set(before.map(String)) : null;
  } catch {
    return null;
  }
}

/**
 * The tasks of the wanted sources (default project and ad hoc): those of each project (in project
 * order), then the ad hoc ones, then the gardener's.
 */
export function listTasks(ctx: FactoryContext, opts: TaskReadOptions = {}): Task[] {
  const want = new Set<TaskSource>(opts.sources ?? DEFAULT_TASK_SOURCES);
  const tasks: Task[] = [];
  if (want.has('project'))
    for (const p of listProjects(ctx)) {
      const dir = path.join(p.dir, 'tasks');
      const files = mdFiles(dir);
      // read after the listing: a planner that started in between has not written any of these files
      const before = filesBeforePlanner(ctx, p.name);
      for (const f of files) {
        const task = readTask(path.join(dir, f), p, 'adhoc', opts.withText);
        tasks.push(before && !before.has(f) ? { ...task, unplanned: true } : task);
      }
    }
  if (want.has('adhoc')) {
    const adhoc = tasksDir(ctx);
    for (const f of mdFiles(adhoc)) tasks.push(readTask(path.join(adhoc, f), null, 'adhoc', opts.withText));
  }
  if (want.has('gardener')) {
    const dir = gardenerDir(ctx);
    for (const f of mdFiles(dir)) tasks.push(readTask(path.join(dir, f), null, 'gardener', opts.withText));
  }
  return tasks;
}

/**
 * New agents start only for tasks of an active project, or ad hoc ones; never for a task written by a planner
 * that has not been collected.
 */
export const runnable = (t: Task): boolean => !t.unplanned && (!t.project || t.project.status === 'active');

/** The scheduling priority index: the project's, or the task's own `priority:` when ad hoc. */
export function priorityOf(t: Task): number {
  const i = (PRIORITIES as readonly string[]).indexOf(
    t.project ? t.project.priority : String(t.fm.priority ?? 'medium'),
  );
  return i === -1 ? PRIORITIES.indexOf('medium') : i;
}

/** `depends_on` entries as strings (a bare value counts as a one-item list). */
export const depRefs = (t: Pick<Task, 'fm'>): string[] => {
  const d = t.fm.depends_on;
  return (Array.isArray(d) ? d : d ? [d] : []).map(String);
};

/** A dependency names a task by its full name or by its id alone (`TODO-0001`). */
export const resolveDep = (tasks: Task[], ref: string): Task | null =>
  tasks.find((x) => x.name === ref) ?? tasks.find((x) => x.name.startsWith(`${ref}-`)) ?? null;

export const findTask = (ctx: FactoryContext, ref: string, opts: TaskReadOptions = {}): Task | null =>
  resolveDep(listTasks(ctx, opts), String(ref).replace(/\.md$/, ''));
