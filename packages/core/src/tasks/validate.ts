// The rules for a new task file, in one place: the planner CLI (`sf-planner task add`), `/sf:task:add` and a
// later `lint` command all call `validateNewTask`, so a task is accepted or refused the same way everywhere.

import fs from 'node:fs';
import path from 'node:path';
import { fileTaskStore } from './store.ts';
import { depRefs, gardenerDir, listProjects, resolveDep } from './files.ts';
import type { FactoryContext, Project, Task } from './types.ts';

export interface NewTaskInput {
  title: string;
  /** A folder name under `.repos/`, or `.` for the workspace root; never a path. Omit for research or writing tasks. */
  repo?: string;
  depends_on?: string[];
  touches?: string[];
  goal: string;
  details: string;
  acceptance: string;
  /** Optional "Implementation notes" for builders (not for human tasks); written as the last section. */
  notes?: string;
  /** Only `todo` is accepted; a new task always starts there. */
  status?: string;
  /** `human` for a step only a person can do (no repo; optional `check`). */
  assignee?: string;
  check?: string;
  /** The lens of an audit task: one lowercase word (for example `security`). Needs a repo; not for human tasks. */
  audit?: string;
  /** `serialize` or `off`; only the human `task add` sets it, the planner CLI never does. */
  overlap?: string;
  /** `auto` or `manual`; same as `overlap`. */
  merge?: string;
}

export type NewTask = { ok: true; name: string; file: string; text: string } | { ok: false; error: string };

const NAME_PART = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const FORBIDDEN_SECTION = /^##?\s+(Log|Result|Review|Findings)\b/im;
/** A lens name is a simple word: lowercase letters and digits, starting with a letter, at most 32 characters. */
const LENS = /^[a-z][a-z0-9]{0,31}$/;
const TASK_NUM = /^[A-Za-z0-9]+-(\d{4})-/;

/** Lowercase kebab-case of a title, at most 48 characters; empty when nothing usable is left. */
export function slugify(title: string): string {
  const kebab = title
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-');
  let start = 0;
  let end = kebab.length;
  while (start < end && kebab[start] === '-') start++;
  while (end > start && kebab[end - 1] === '-') end--;
  let out = kebab.slice(start, end).slice(0, 48);
  while (out.endsWith('-')) out = out.slice(0, -1);
  return out;
}

/** The next number in a project: one more than the highest `<ID>-NNNN-` among its task files (1 when none). */
export function nextTaskNumber(tasksDir: string): number {
  let max = 0;
  if (fs.existsSync(tasksDir))
    for (const f of fs.readdirSync(tasksDir)) {
      const m = TASK_NUM.exec(f);
      if (m && f.endsWith('.md')) max = Math.max(max, Number(m[1]));
    }
  return max + 1;
}

const oneLine = (s: unknown): boolean => typeof s === 'string' && s.trim() !== '' && !/[\r\n]/.test(s);

function section(label: string, v: unknown): string | null {
  if (typeof v !== 'string' || !v.trim()) return `${label} is empty`;
  if (FORBIDDEN_SECTION.test(v))
    return `${label} must not contain a "## Log", "## Result", "## Review" or "## Findings" section`;
  if (/^#{1,2}\s/m.test(v)) return `${label} must not contain "#" or "##" headings (use "###" or lower)`;
  return null;
}

/** Whether following `depends_on` from the existing tasks reaches `target` (which would close a cycle). */
function reaches(tasks: Task[], from: string[], target: string): boolean {
  const seen = new Set<string>();
  const stack = [...from];
  while (stack.length) {
    const ref = stack.pop() as string;
    if (ref === target) return true;
    const t = resolveDep(tasks, ref);
    if (!t || seen.has(t.name)) continue;
    seen.add(t.name);
    stack.push(...depRefs(t));
  }
  return false;
}

/**
 * Checks a new task of `project` against the rules and builds its file name and text; writes nothing.
 * `number` overrides the next free number (a retry after a concurrent add).
 */
export function validateNewTask(ctx: FactoryContext, project: Project, input: NewTaskInput, number?: number): NewTask {
  const fail = (error: string): NewTask => ({ ok: false, error });
  if (!project.id || !/^[A-Za-z0-9]+$/.test(project.id)) return fail(`project ${project.name} has no valid id`);
  if (!oneLine(input.title)) return fail('title is empty or has several lines');
  if (input.status !== undefined && input.status !== 'todo')
    return fail(`status is always "todo" for a new task (got "${input.status}")`);
  const human = input.assignee !== undefined;
  if (human && input.assignee !== 'human') return fail(`assignee can only be "human" (got "${input.assignee}")`);
  if (input.check !== undefined && !human) return fail('check is only for human tasks (assignee: human)');
  if (input.check !== undefined && !oneLine(input.check)) return fail('check must be one non-empty line');
  if (input.audit !== undefined) {
    if (!LENS.test(input.audit))
      return fail(`audit lens must be one simple lowercase word such as "security" (got "${input.audit}")`);
    if (human) return fail('an audit task cannot be a human task');
    if (input.repo === undefined) return fail('an audit task needs a repo');
  }
  if (input.repo !== undefined) {
    if (human) return fail('a human task has no repo');
    if (path.isAbsolute(input.repo) || /^[A-Za-z]:[\\/]/.test(input.repo) || /^[~\\]/.test(input.repo))
      return fail(`repo must be a folder name under .repos/ or ".", never a path (got "${input.repo}")`);
    if (input.repo !== '.' && !NAME_PART.test(input.repo))
      return fail(`repo must be a folder name under .repos/ or "." (got "${input.repo}")`);
    if (input.repo.includes('..')) return fail(`repo must be a folder name under .repos/ or "." (got "${input.repo}")`);
  }
  if (input.overlap !== undefined && !['serialize', 'off'].includes(input.overlap))
    return fail(`overlap is "serialize" or "off" (got "${input.overlap}")`);
  if (input.merge !== undefined && !['auto', 'manual'].includes(input.merge))
    return fail(`merge is "auto" or "manual" (got "${input.merge}")`);
  for (const t of input.touches ?? [])
    if (!oneLine(t) || /[,[\]]/.test(t))
      return fail(`touches entry "${t}" is empty or has a comma, bracket or newline`);
  for (const [label, v] of [
    ['Goal', input.goal],
    ['Details', input.details],
    ['Acceptance criteria', input.acceptance],
  ] as const) {
    const bad = section(label, v);
    if (bad) return fail(bad);
  }
  if (input.notes !== undefined && input.notes.trim() !== '') {
    if (human) return fail('a human task has no Implementation notes (its Details are the steps)');
    const bad = section('Implementation notes', input.notes);
    if (bad) return fail(bad);
  }

  const slug = slugify(input.title);
  if (!slug) return fail('title has no letters or digits to build the file name from');
  const dir = path.join(project.dir, 'tasks');
  const num = number ?? nextTaskNumber(dir);
  if (num > 9999) return fail('the project has no task numbers left');
  const name = `${project.id}-${String(num).padStart(4, '0')}-${slug}`;
  const file = path.join(dir, `${name}.md`);
  if (path.dirname(path.resolve(file)) !== path.resolve(dir)) return fail('the task file would be outside the project');

  const tasks = fileTaskStore(ctx).list();
  const own = tasks.filter((t) => t.project?.name === project.name);
  const deps: string[] = [];
  for (const ref of input.depends_on ?? []) {
    if (!NAME_PART.test(ref)) return fail(`depends_on entry "${ref}" is not a task name`);
    const hit =
      resolveDep(own, ref) ??
      tasks.find((t) => t.name === ref) ??
      (/^T\d{5,}$/.test(ref)
        ? resolveDep(
            tasks.filter((t) => !t.project),
            ref,
          )
        : null);
    if (!hit) return fail(`depends_on "${ref}" is not a task of this project nor an existing task by name`);
    if (hit.name === name) return fail(`task depends on itself ("${ref}")`);
    deps.push(ref);
  }
  if (reaches(tasks, deps, name)) return fail(`depends_on would create a cycle through ${name}`);

  const fm = [
    'status: todo',
    ...(human ? ['assignee: human'] : []),
    ...(input.repo !== undefined ? [`repo: ${input.repo}`] : []),
    `depends_on: [${deps.join(', ')}]`,
    ...(input.audit !== undefined ? [`audit: ${input.audit}`] : []),
    ...(input.touches?.length ? [`touches: [${input.touches.map((t) => t.trim()).join(', ')}]`] : []),
    ...(input.overlap !== undefined ? [`overlap: ${input.overlap}`] : []),
    ...(input.merge !== undefined ? [`merge: ${input.merge}`] : []),
    ...(input.check !== undefined ? [`check: ${input.check.trim()}`] : []),
  ];
  const notes = input.notes?.trim() ? `\n## Implementation notes\n${input.notes.trim()}\n` : '';
  const text = `---\n${fm.join('\n')}\n---\n\n# ${input.title.trim()}\n\n## Goal\n${input.goal.trim()}\n\n## Details\n${input.details.trim()}\n\n## Acceptance criteria\n${input.acceptance.trim()}\n${notes}`;
  return { ok: true, name, file, text };
}

/**
 * Validates and writes a task into the project named `projectName` (a folder under `projects/`, never a path).
 * A concurrent add that took the same number is retried with the next one. Nothing is written when refused.
 */
export function addTask(ctx: FactoryContext, projectName: string, input: NewTaskInput): NewTask {
  if (!NAME_PART.test(projectName)) return { ok: false, error: `"${projectName}" is not a project name` };
  const project = listProjects(ctx).find((p) => p.name === projectName);
  if (!project) return { ok: false, error: `no project "${projectName}"` };
  let number: number | undefined;
  for (let attempt = 0; attempt < 5; attempt++) {
    const r = validateNewTask(ctx, project, input, number);
    if (!r.ok) return r;
    try {
      fileTaskStore(ctx).create(r.file, r.text);
      return r;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
      number = nextTaskNumber(path.dirname(r.file));
    }
  }
  return { ok: false, error: 'could not find a free task number' };
}

const GARDENER_NUM = /^G(\d{5,})-.*\.md$/;

/** The next gardener number: one more than the highest `G<digits>-` file name in `dir` (1 when none). */
export function nextGardenerNumber(dir: string): number {
  let max = 0;
  if (fs.existsSync(dir))
    for (const f of fs.readdirSync(dir)) {
      const m = GARDENER_NUM.exec(f);
      if (m) max = Math.max(max, Number(m[1]));
    }
  return max + 1;
}

export interface NewGardenerTask extends NewTaskInput {
  /** The clean-up category. */
  category: string;
  /** Hash of the directory the clean-up covers. */
  dir_hash: string;
}

/**
 * Writes a gardener record `G<5 digits>-<slug>.md` into the gardener folder, with the next G number, the same
 * body as any task and the extra fields `category` and `dir_hash`. A concurrent add is retried with the next number.
 */
export function addGardenerTask(ctx: FactoryContext, input: NewGardenerTask): NewTask {
  const dir = gardenerDir(ctx);
  const stand = {
    name: '',
    dir: ctx.control,
    file: '',
    fm: {},
    id: 'G',
    status: 'active',
    priority: 'medium',
    title: '',
  };
  if (!oneLine(input.category) || /[,[\]]/.test(input.category))
    return { ok: false, error: 'category must be one simple line' };
  if (!oneLine(input.dir_hash) || /[,[\]]/.test(input.dir_hash))
    return { ok: false, error: 'dir_hash must be one simple line' };
  let number = nextGardenerNumber(dir);
  for (let attempt = 0; attempt < 5; attempt++) {
    const r = validateNewTask(ctx, stand as never, input, 1);
    if (!r.ok) return r;
    if (number > 99999) return { ok: false, error: 'the gardener has no record numbers left' };
    const name = `G${String(number).padStart(5, '0')}-${slugify(input.title)}`;
    const file = path.join(dir, `${name}.md`);
    const text = r.text.replace(
      /^status: todo\n/m,
      `status: todo\ncategory: ${input.category.trim()}\ndir_hash: ${input.dir_hash.trim()}\n`,
    );
    try {
      fileTaskStore(ctx).create(file, text);
      return { ok: true, name, file, text };
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
      number = nextGardenerNumber(dir);
    }
  }
  return { ok: false, error: 'could not find a free gardener number' };
}
