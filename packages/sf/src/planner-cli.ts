// The planner's CLI (`sf-planner`): `task add` creates one task file in the planner's own project after
// `validateNewTask` (core) accepted it; `log`, `assumption` and `decision` go to the journal like any role CLI. The project
// comes from FACTORY_TASK (the project's folder name) and the factory folder from FACTORY_CONTROL, never from an
// argument, and there is no verb that edits or deletes a task or project.md.

import { addTask } from '@software-factory/core';
import type { NewTaskInput } from '@software-factory/core';
import { runAgentCli } from './agent-cli.ts';
import type { CliIo, CliResult } from './agent-cli.ts';
import { appendEntry, ROLE_REGISTRY } from './journal.ts';
import type { Entry } from './journal.ts';

const VERBS = [...ROLE_REGISTRY.planner.direct, ...ROLE_REGISTRY.planner.journal];
export const plannerUsage = `  task add --title <title> [--repo <name|.>] [--depends-on <a,b>] [--touches <a,b>] [--assignee human] [--check <cmd>] [--audit <lens>]
           --goal <text> --details <text> --acceptance <text>   (one text may be "-": read from stdin;
           or --body - with "## Goal", "## Details" and "## Acceptance criteria" and an optional
           "## Implementation notes" sections on stdin; or --notes <text>)
  log <text>
  assumption <text>
  decision <text>`;

const FLAGS = [
  'title',
  'repo',
  'depends-on',
  'touches',
  'assignee',
  'check',
  'audit',
  'goal',
  'details',
  'acceptance',
  'notes',
  'body',
];
const IGNORED = ['task', 'project', 'role', 'run', 'journal', 'status-note'];
const list = (v: string): string[] =>
  v
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

/** Splits "## Goal / ## Details / ## Acceptance criteria" sections out of a body. */
function parseBody(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  let key: string | null = null;
  for (const line of text.split('\n')) {
    const m = /^## (Goal|Details|Acceptance criteria|Implementation notes)\s*$/.exec(line);
    if (m) {
      key =
        m[1] === 'Acceptance criteria'
          ? 'acceptance'
          : m[1] === 'Implementation notes'
            ? 'notes'
            : (m[1] as string).toLowerCase();
      out[key] = '';
    } else if (key) out[key] += `${line}\n`;
    else if (line.trim()) throw new Error(`--body: text before the first section: "${line.trim().slice(0, 40)}"`);
  }
  return out;
}

export function runPlannerCli(argv: string[], io: CliIo): CliResult {
  const refuse = (msg: string): CliResult => ({
    code: 2,
    out: `refused: ${msg}\n`,
  });
  const [a, b, ...more] = argv;
  if (a !== 'task') return runAgentCli(['planner', ...argv], io);
  if (b !== 'add') return refuse(`a planner can only "task add"; allowed:\n${VERBS.join(', ')}\n${plannerUsage}`);

  const { FACTORY_TASK: project, FACTORY_ROLE: role, FACTORY_RUN: run, FACTORY_JOURNAL: journal } = io.env;
  const control = io.env.FACTORY_CONTROL;
  if (!project || !run || !journal || !control)
    return refuse(
      'FACTORY_TASK, FACTORY_RUN, FACTORY_JOURNAL and FACTORY_CONTROL are not set; this is not a dispatched planner',
    );
  if (role !== 'planner') return refuse(`this agent is a ${role ?? '?'}, not a planner`);

  const v: Record<string, string> = {};
  const notes: string[] = [];
  for (let i = 0; i < more.length; i++) {
    const m = (more[i] as string).match(/^--([a-z-]+)(?:=([\s\S]*))?$/);
    if (!m) return refuse(`unexpected argument "${more[i]}"`);
    const name = m[1] as string;
    const value = m[2] !== undefined ? m[2] : more[++i];
    if (IGNORED.includes(name)) {
      notes.push(`--${name} ignored (the environment decides the project)`);
      continue;
    }
    if (!FLAGS.includes(name)) return refuse(`--${name} is not a flag of task add:\n${plannerUsage}`);
    if (value === undefined) return refuse(`--${name} needs a value`);
    v[name] = v[name] !== undefined && (name === 'depends-on' || name === 'touches') ? `${v[name]},${value}` : value;
  }

  let stdin: string | null = null;
  const readStdin = (): string => (stdin ??= io.stdin());
  try {
    if (v.body === '-') {
      for (const [k, t] of Object.entries(parseBody(readStdin()))) if (v[k] === undefined) v[k] = t;
      delete v.body;
    } else if (v.body !== undefined) return refuse('--body only takes "-" (stdin)');
    const dashed = ['goal', 'details', 'acceptance', 'notes'].filter((k) => v[k] === '-');
    if (dashed.length > 1)
      return refuse('only one of --goal/--details/--acceptance/--notes can be "-"; use --body - for several sections');
    for (const k of dashed) v[k] = readStdin();
  } catch (e) {
    return refuse(e instanceof Error ? e.message : String(e));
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
  };
  let r;
  try {
    r = addTask({ control }, project, input);
  } catch (e) {
    return refuse(`cannot write the task: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (!r.ok) return refuse(r.error);
  try {
    appendEntry(journal, {
      type: 'log',
      ts: new Date().toISOString(),
      run,
      role: 'planner',
      text: `added task ${r.name}`,
    } as Entry);
  } catch {
    /* the file is the record; the journal line is a courtesy */
  }
  return { code: 0, out: `${[`ok: added ${r.name}`, ...notes].join('; ')}\n` };
}
