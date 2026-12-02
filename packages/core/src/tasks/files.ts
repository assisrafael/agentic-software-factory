import fs from 'node:fs';
import path from 'node:path';
import { parseFrontmatter } from './frontmatter.ts';
import { PRIORITIES } from './types.ts';
import type { FactoryContext, Priority, Project, Task } from './types.ts';

export const projectsDir = (ctx: FactoryContext): string => path.join(ctx.control, 'projects');
/** Ad hoc tasks, too small for a project. */
export const tasksDir = (ctx: FactoryContext): string => path.join(ctx.control, 'tasks');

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

export function readTask(full: string, project: Project | null = null): Task {
  const text = fs.readFileSync(full, 'utf8');
  const file = path.basename(full);
  return {
    name: file.replace(/\.md$/, ''),
    file: full,
    fm: parseFrontmatter(text),
    title: (text.match(/^# (.+)$/m) || [])[1] || file,
    project,
  };
}

/** Every task: those of each project (in project order), then the ad hoc ones. */
export function listTasks(ctx: FactoryContext): Task[] {
  const tasks: Task[] = [];
  for (const p of listProjects(ctx)) {
    const dir = path.join(p.dir, 'tasks');
    for (const f of mdFiles(dir)) tasks.push(readTask(path.join(dir, f), p));
  }
  const adhoc = tasksDir(ctx);
  for (const f of mdFiles(adhoc)) tasks.push(readTask(path.join(adhoc, f), null));
  return tasks;
}

/** New agents start only for tasks of an active project, or ad hoc ones. */
export const runnable = (t: Task): boolean => !t.project || t.project.status === 'active';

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

export const findTask = (ctx: FactoryContext, ref: string): Task | null =>
  resolveDep(listTasks(ctx), String(ref).replace(/\.md$/, ''));
