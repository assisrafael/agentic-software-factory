// `dispatch.mjs task add`: the human counterpart of `sf-planner task add`. It numbers, validates (`validateNewTask`, the
// planner's rules) and writes one `todo` task in a project, or an ad hoc one in `tasks/`, so `/sf:task:add` only interviews.

import fs from 'node:fs';
import path from 'node:path';
import { addTask, fileTaskStore, listProjects, slugify, validateNewTask } from '@software-factory/core';
import type { NewTaskInput } from '@software-factory/core';

export const taskAddUsage = `usage: dispatch.mjs task add (--project <name|ID> | --adhoc) [--priority low|medium|high|critical (ad hoc)]
  (--file <draft.md|-> | --title <t> --goal <text> --details <text> --acceptance <text>)
  [--repo <name|.>] [--depends-on a,b] [--touches a,b] [--assignee human] [--check <cmd>] [--audit <lens>]
  [--overlap serialize|off] [--merge auto|manual]
  A draft file is "# Title" plus "## Goal", "## Details", "## Acceptance criteria" sections, an optional "## Implementation notes" section and an optional
  frontmatter (repo, depends_on, touches, assignee, check, audit, overlap, merge, priority (ad hoc); any other key is refused); flags override it.`;

const FLAGS = [
  'project',
  'file',
  'priority',
  'title',
  'repo',
  'depends-on',
  'touches',
  'assignee',
  'check',
  'audit',
  'overlap',
  'merge',
  'goal',
  'details',
  'acceptance',
  'notes',
];
const list = (v: string): string[] =>
  v
    .replace(/^\[|\]$/g, '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

const SECTION_KEYS: Record<string, string> = {
  Goal: 'goal',
  Details: 'details',
  'Acceptance criteria': 'acceptance',
  'Implementation notes': 'notes',
};
const DRAFT_KEYS = [
  'status',
  'repo',
  'depends-on',
  'touches',
  'assignee',
  'check',
  'audit',
  'overlap',
  'merge',
  'priority',
];

function parseDraft(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  let body = text;
  const fm = /^---\n([\s\S]*?)\n---\n?/.exec(text);
  if (fm) {
    body = text.slice(fm[0].length);
    for (const line of (fm[1] as string).split('\n')) {
      const m = /^([a-z_]+):\s*(.*)$/.exec(line.trim());
      if (!m) continue;
      const key = (m[1] as string).replace(/_/g, '-');
      if (!DRAFT_KEYS.includes(key)) throw new Error(`the draft has an unknown frontmatter key "${m[1]}"`);
      out[key] = (m[2] as string).replace(/\s+#.*$/, '');
    }
  }
  let key: string | null = null;
  for (const line of body.split('\n')) {
    const t = /^# (.+)$/.exec(line);
    const s = /^## (Goal|Details|Acceptance criteria|Implementation notes)\s*$/.exec(line);
    if (t && key === null) out.title = (t[1] as string).trim();
    else if (s) {
      key = SECTION_KEYS[s[1] as string] as string;
      out[key] = '';
    } else if (key) out[key] += `${line}\n`;
  }
  return out;
}

/** Runs `task add`; returns the text to print, throws a refusal. */
export function taskAdd(args: string[], control: string, readStdin: () => string): string {
  const v: Record<string, string> = {};
  let adhoc = false;
  for (let i = 0; i < args.length; i++) {
    const m = /^--([a-z-]+)(?:=([\s\S]*))?$/.exec(args[i] as string);
    if (!m) throw new Error(`unexpected argument "${args[i]}"\n${taskAddUsage}`);
    const name = m[1] as string;
    if (name === 'adhoc') {
      adhoc = true;
      continue;
    }
    if (!FLAGS.includes(name)) throw new Error(`--${name} is not a flag of task add\n${taskAddUsage}`);
    const value = m[2] !== undefined ? m[2] : args[++i];
    if (value === undefined) throw new Error(`--${name} needs a value`);
    v[name] = v[name] !== undefined && (name === 'depends-on' || name === 'touches') ? `${v[name]},${value}` : value;
  }
  if (adhoc === (v.project !== undefined))
    throw new Error(`give exactly one of --project and --adhoc\n${taskAddUsage}`);
  if (v.priority !== undefined && !adhoc) throw new Error('--priority is only for an ad hoc task');
  if (v.file !== undefined) {
    const text = v.file === '-' ? readStdin() : fs.readFileSync(v.file, 'utf8');
    for (const [k, t] of Object.entries(parseDraft(text))) if (v[k] === undefined) v[k] = t;
    if (v.priority !== undefined && !adhoc) throw new Error('the draft key "priority" is only for an ad hoc task');
  }
  const input: NewTaskInput = {
    title: v.title ?? '',
    goal: v.goal ?? '',
    details: v.details ?? '',
    acceptance: v.acceptance ?? '',
    ...(v.notes !== undefined ? { notes: v.notes } : {}),
    ...(v.repo !== undefined ? { repo: v.repo } : {}),
    ...(v['depends-on'] !== undefined ? { depends_on: list(v['depends-on']) } : {}),
    ...(v.touches !== undefined ? { touches: list(v.touches) } : {}),
    ...(v.assignee !== undefined ? { assignee: v.assignee } : {}),
    ...(v.check !== undefined ? { check: v.check } : {}),
    ...(v.audit !== undefined ? { audit: v.audit } : {}),
    ...(v.overlap !== undefined ? { overlap: v.overlap } : {}),
    ...(v.merge !== undefined ? { merge: v.merge } : {}),
  };
  const ctx = { control };

  if (!adhoc) {
    const ref = v.project as string;
    const p = listProjects(ctx).find((x) => x.name === ref || x.id === ref);
    if (!p) throw new Error(`no project "${ref}"`);
    const r = addTask(ctx, p.name, input);
    if (!r.ok) throw new Error(r.error);
    return `added ${r.name}: ${r.file}`;
  }

  if (v.priority !== undefined && !['low', 'medium', 'high', 'critical'].includes(v.priority))
    throw new Error('priority is one of low, medium, high, critical');
  const dir = path.join(control, 'tasks');
  const title = slugify(input.title);
  if (!title) throw new Error('title has no letters or digits to build the file name from');
  // `T<5 digits>-<slug>`: one more than the highest ad hoc number in tasks/ (old-format names carry none).
  let max = 0;
  if (fs.existsSync(dir))
    for (const f of fs.readdirSync(dir)) {
      const n = /^T(\d{5,})-.*\.md$/.exec(f);
      if (n) max = Math.max(max, Number(n[1]));
    }
  if (max + 1 > 99999) throw new Error('no ad hoc task numbers left');
  const slug = `T${String(max + 1).padStart(5, '0')}-${title}`;
  // Same rules as a project task: validate against a stand-in project, then use the slug as the ad hoc name.
  const stand = {
    name: '',
    dir: control,
    file: '',
    fm: {},
    id: 'ADHOC',
    status: 'active',
    priority: 'medium',
    title: '',
  };
  const r = validateNewTask(ctx, stand as never, input, 1);
  if (!r.ok) throw new Error(r.error);
  if (
    fileTaskStore(ctx)
      .list()
      .some((t) => t.name === slug)
  )
    throw new Error(`a task named ${slug} exists already`);
  const text = r.text.replace(/^(---\nstatus: todo\n)/, `$1${v.priority ? `priority: ${v.priority}\n` : ''}`);
  const file = path.join(dir, `${slug}.md`);
  try {
    fileTaskStore(ctx).create(file, text);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'EEXIST') throw new Error(`a task named ${slug} exists already`);
    throw e;
  }
  return `added ${slug}: ${file}`;
}
