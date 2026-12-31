// `dispatch lint`: checks the projects and task files of a factory folder against the field registry
// (@software-factory/core) and the graph rules. Pure: reads files, writes nothing. `project list` reuses it.

import fs from 'node:fs';
import path from 'node:path';
import { IDEA_SECTIONS, IDEA_STATUSES, ideasDir, listIdeas } from './ideas.ts';
import { loadConfig, repoOf, ROOT } from './lib.ts';
import { gardenerSettingProblems } from './doctor.ts';
import { baseBranchSync, gitSync } from './cli-sync.ts';
import {
  FIELDS,
  PROJECT_STATUSES,
  TASK_SOURCES,
  TASK_STATUSES,
  depRefs,
  fieldSpec,
  listProjects,
  fileTaskStore,
  resolveDep,
} from '@software-factory/core';
import type { FactoryContext, Task } from '@software-factory/core';

export type LintLevel = 'error' | 'warning';
export interface Finding {
  level: LintLevel;
  /** The project or task the finding is about. */
  where: string;
  message: string;
}

const PROJECT_ID = /^[A-Z]{2,6}$/;
const PROJECT_NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const TASK_NAME = /^([A-Z]{2,6})-(\d{4})-[a-z0-9]+(-[a-z0-9]+)*$/;
const GARDENER_NAME = /^G\d{5}-[a-z0-9]+(-[a-z0-9]+)*$/;
const AD_HOC_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const ISSUE_URL = /^https:\/\/github\.com\/[^/\s]+\/[^/\s]+\/issues\/\d+$/;
const PR_URL = /^https:\/\/github\.com\/[^/\s]+\/[^/\s]+\/pull\/\d+$/;
/** A pull request link on GitHub, or on the web address of a declared Forgejo host. */
const isPrUrl = (url: string, webUrls: string[]): boolean =>
  PR_URL.test(url) ||
  webUrls.some((web) => url.startsWith(`${web}/`) && /^[^/\s]+\/[^/\s]+\/pulls\/\d+$/.test(url.slice(web.length + 1)));

function distance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++)
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length]!;
}

/** The registered field a near-miss key most likely means (`depends-on` for `depends_on`), or null. */
export function didYouMean(key: string, names: Iterable<string>): string | null {
  const norm = (s: string) => s.toLowerCase().replace(/[-\s]+/g, '_');
  let best: string | null = null;
  let bestD = Infinity;
  for (const n of names) {
    const d = norm(key) === norm(n) ? 0 : distance(norm(key), norm(n));
    if (d < bestD) {
      best = n;
      bestD = d;
    }
  }
  return best !== null && bestD <= Math.min(2, Math.floor(best.length / 3)) ? best : null;
}

// Frontmatter keys as written. The core parser drops a key with a hyphen or space (`depends-on`), so the
// unknown-field check reads the raw block to see them.
function rawKeys(file: string): string[] {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(fs.readFileSync(file, 'utf8'));
  if (!m) return [];
  return [...(m[1] as string).matchAll(/^([^\s#:][^:]*?)\s*:/gm)].map((x) => x[1] as string);
}

const isList = (v: unknown): v is unknown[] => Array.isArray(v);

export function lint(ctx: FactoryContext, root: string = ROOT): Finding[] {
  const out: Finding[] = [];
  const cfg = loadConfig();
  const add = (level: LintLevel, where: string, message: string) => out.push({ level, where, message });
  const projects = listProjects(ctx);
  const tasks = fileTaskStore(ctx).list({ sources: TASK_SOURCES });

  const checkFields = (where: string, file: string, fm: Record<string, unknown>, scope: 'task' | 'project') => {
    const names = FIELDS.filter((f) => f.scope.includes(scope)).map((f) => f.name);
    for (const key of rawKeys(file)) {
      if (!(key in fm) && fieldSpec(key)) continue;
      const value = fm[key];
      const spec = fieldSpec(key);
      if (!spec) {
        const hint = didYouMean(key, names);
        add('warning', where, `unknown field "${key}"${hint ? ` (did you mean "${hint}"?)` : ''}`);
        continue;
      }
      if (spec.type !== 'enum' || !spec.values) continue;
      const allowed: readonly string[] =
        key === 'status' ? (scope === 'task' ? TASK_STATUSES : PROJECT_STATUSES) : spec.values;
      if (typeof value === 'string' && !allowed.includes(value))
        add('error', where, `${key} "${value}" is not one of ${allowed.join(', ')}`);
    }
  };

  // projects
  const projectIds = new Map<string, string>();
  for (const p of projects) {
    if (!PROJECT_NAME.test(p.name)) add('error', p.name, 'project folder name must be lowercase kebab-case');
    if (!PROJECT_ID.test(p.id)) add('error', p.name, `id "${p.id}" must be 2 to 6 capital letters`);
    const other = projectIds.get(p.id);
    if (other) add('error', p.name, `id ${p.id} is also used by ${other}`);
    else projectIds.set(p.id, p.name);
    checkFields(p.name, p.file, p.fm, 'project');
  }

  // tasks
  const names = new Map<string, Task>();
  const numbers = new Map<string, string>();
  for (const t of tasks) {
    const where = t.name;
    const m = TASK_NAME.exec(t.name);
    if (t.source === 'gardener') {
      if (!GARDENER_NAME.test(t.name))
        add('error', where, 'gardener record name must be G<5 digits>-<slug> (lowercase kebab-case slug)');
      for (const key of ['category', 'dir_hash'])
        if (typeof t.fm[key] !== 'string' || !t.fm[key].trim())
          add('error', where, `gardener record needs a non-empty ${key}`);
      if (typeof t.fm.status !== 'string' || !t.fm.status)
        add('error', where, `status is missing (one of ${TASK_STATUSES.join(', ')})`);
    } else if (t.project) {
      if (!m)
        add('error', where, `task name must be ${t.project.id || '<ID>'}-NNNN-<slug> (lowercase kebab-case slug)`);
      else if (t.project.id && m[1] !== t.project.id)
        add('error', where, `a task of ${t.project.name} must be named ${t.project.id}-NNNN-<slug> (wrong folder?)`);
      if (m) {
        const key = `${m[1]}-${m[2]}`;
        const prev = numbers.get(key);
        if (prev && prev !== t.name) add('error', where, `task id ${key} is also used by ${prev}`);
        else numbers.set(key, t.name);
      }
    } else if (!AD_HOC_NAME.test(t.name))
      add('error', where, 'task name has characters outside letters, digits, . _ -');
    if (names.has(t.name)) add('error', where, 'task name used twice');
    names.set(t.name, t);

    checkFields(where, t.file, t.fm, 'task');
    if (
      t.fm.pr !== undefined &&
      t.fm.pr !== null &&
      t.fm.pr !== '' &&
      !isPrUrl(String(t.fm.pr), Object.values(cfg.forge.forgejo))
    )
      add(
        'error',
        where,
        `pr "${t.fm.pr}" is not a pull request URL (https://github.com/<owner>/<repo>/pull/<n>, or <web address>/<owner>/<repo>/pulls/<n> on a declared Forgejo host)`,
      );
    if (t.fm.issue !== undefined && t.fm.issue !== null && t.fm.issue !== '' && !ISSUE_URL.test(String(t.fm.issue)))
      add(
        'error',
        where,
        `issue "${t.fm.issue}" is not a GitHub issue URL (https://github.com/<owner>/<repo>/issues/<n>)`,
      );
    if (t.fm.project !== undefined && t.fm.project !== null && t.fm.project !== '') {
      if (typeof t.fm.project !== 'string' || !PROJECT_NAME.test(t.fm.project))
        add('error', where, `project "${t.fm.project}" must be a project folder name (lowercase kebab-case)`);
      else if (!projects.some((p) => p.name === t.fm.project))
        add('error', where, `project "${t.fm.project}" names no project`);
    }
    if (t.fm.assignee === 'human' && t.fm.repo) add('error', where, 'a human task has no repo');
    if (t.fm.audit !== undefined && t.fm.audit !== null && t.fm.audit !== '') {
      const lens = String(t.fm.audit);
      if (!t.fm.repo) add('error', where, 'an audit task needs a repo');
      if (t.fm.assignee === 'human') add('error', where, 'an audit task cannot be a human task');
      if (!fs.existsSync(path.join(root, 'rules', 'lenses', `${lens}.md`)))
        add('error', where, `audit lens "${lens}" has no rules file (rules/lenses/${lens}.md)`);
    }
    const raw = t.fm.depends_on;
    if (raw !== undefined && !isList(raw) && typeof raw !== 'string') add('error', where, 'depends_on must be a list');
    for (const ref of depRefs(t)) {
      if (ref === t.name) add('error', where, 'depends_on names the task itself');
      else if (!resolveDep(tasks, ref)) add('error', where, `depends_on "${ref}" names no task`);
    }
  }

  // stale `touches`: a non-glob entry that matches no file in the repo's base holds open tasks for nothing
  const lsCache = new Map<string, string[] | null>();
  const baseFiles = (t: Task): string[] | null => {
    let repo: string | undefined;
    try {
      repo = repoOf(t as never);
    } catch {
      /* unresolved */
    }
    if (!repo || !fs.existsSync(repo)) return null;
    if (!lsCache.has(repo))
      try {
        lsCache.set(repo, gitSync(repo, 'ls-tree', '-r', '--name-only', baseBranchSync(repo, cfg)).split('\n'));
      } catch {
        lsCache.set(repo, null);
      }
    return lsCache.get(repo) ?? null;
  };
  for (const t of tasks) {
    if (t.fm.status !== 'todo' || !t.fm.repo) continue;
    const raw = t.fm.touches;
    const entries = (isList(raw) ? raw : raw ? [raw] : []).map((e) => String(e).trim().replace(/^\.\//, ''));
    const plain = entries.filter((e) => e && !e.includes('*'));
    if (!plain.length) continue;
    const files = baseFiles(t);
    if (!files) continue;
    for (const e of plain) {
      const dir = e.replace(/\/$/, '');
      if (!files.some((f) => f === dir || f.startsWith(`${dir}/`)))
        add(
          'warning',
          t.name,
          `touches "${e}" matches no file in the base branch (stale entry; it can hold other tasks for nothing)`,
        );
    }
  }

  // dependency cycles: report each cycle once, at its first member by name
  const state = new Map<string, 'open' | 'done'>();
  const reported = new Set<string>();
  const visit = (t: Task, stack: string[]) => {
    state.set(t.name, 'open');
    stack.push(t.name);
    for (const ref of depRefs(t)) {
      const d = resolveDep(tasks, ref);
      if (!d || d.name === t.name) continue;
      if (state.get(d.name) === 'open') {
        const cycle = stack.slice(stack.indexOf(d.name));
        const key = [...cycle].sort().join('|');
        if (!reported.has(key)) {
          reported.add(key);
          add('error', [...cycle].sort()[0]!, `dependency cycle: ${[...cycle, d.name].join(' -> ')}`);
        }
      } else if (!state.has(d.name)) visit(d, stack);
    }
    stack.pop();
    state.set(t.name, 'done');
  };
  for (const t of tasks) if (!state.has(t.name)) visit(t, []);

  try {
    for (const msg of gardenerSettingProblems(fs.readFileSync(path.join(ctx.control, 'config.yml'), 'utf8')))
      add('warning', 'config.yml', msg);
  } catch {
    /* no config.yml */
  }

  lintIdeas(ctx.control, projects, add);

  return out;
}

const IDEA_STALE_DAYS = 60;

/** Days since the idea file last changed: the last git commit touching it, else the file date. */
function ideaAgeDays(dir: string, file: string): number {
  let ms: number | null = null;
  try {
    const t = Number(gitSync(dir, 'log', '-1', '--format=%ct', '--', file));
    if (t > 0) ms = t * 1000;
  } catch {
    /* not in a git repository */
  }
  if (ms === null) ms = fs.statSync(path.join(dir, file)).mtimeMs;
  return (Date.now() - ms) / 86_400_000;
}

function lintIdeas(
  root: string,
  projects: { id: string }[],
  add: (level: LintLevel, where: string, message: string) => void,
): void {
  const dir = ideasDir(root);
  if (!fs.existsSync(dir)) return;
  const ids = new Set(projects.map((p) => p.id));
  for (const idea of listIdeas(root)) {
    const where = idea.file;
    const text = fs.readFileSync(path.join(dir, idea.file), 'utf8');
    const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
    const st = fm ? /^status:\s*(.*)$/m.exec(fm[1] as string) : null;
    const status = st ? (st[1] as string).replace(/\s+#.*$/, '').trim() : '';
    if (!(IDEA_STATUSES as readonly string[]).includes(status))
      add('error', where, `status "${status}" is not one of ${IDEA_STATUSES.join(', ')}`);
    for (const sec of IDEA_SECTIONS) if (!(sec in idea.sections)) add('error', where, `missing section "${sec}"`);
    if ('History' in idea.sections) add('error', where, 'an idea has no History section');
    for (const id of idea.promoted_to) if (!ids.has(id)) add('error', where, `promoted_to "${id}" names no project`);
    if ('Summary' in idea.sections && !idea.sections.Summary) add('warning', where, 'the Summary is empty');
    if (status === 'promoted' && idea.sections['Open questions'])
      add('warning', where, 'a promoted idea still has open questions');
    let age = 0;
    try {
      age = ideaAgeDays(dir, idea.file);
    } catch {
      /* unreadable date */
    }
    if (age > IDEA_STALE_DAYS) add('warning', where, `not updated for ${Math.floor(age)} days`);
  }
}

export const hasErrors = (f: Finding[]): boolean => f.some((x) => x.level === 'error');

export function formatFindings(f: Finding[]): string {
  if (!f.length) return 'lint: no problems';
  const e = f.filter((x) => x.level === 'error').length;
  return [
    ...f.map((x) => `${x.level.padEnd(7)} ${x.where}: ${x.message}`),
    `lint: ${e} error(s), ${f.length - e} warning(s)`,
  ].join('\n');
}
