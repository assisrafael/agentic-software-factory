// The shared library behind every role CLI (`dist/agent.mjs <role> <verb> ...`). It binds the agent to its
// task through the environment the dispatcher set (FACTORY_TASK, FACTORY_ROLE, FACTORY_RUN, FACTORY_JOURNAL),
// never through an argument, checks the verb against the role's allow-list, validates the entry and appends
// it to the journal. It needs no factory folder, so it runs from any worktree.

import { redact } from '@software-factory/core';
import { appendEntry, ENTRY_TYPES, entryTypeOf, isRole, MAX_LINE_BYTES, ROLE_VERBS, validateEntry } from './journal.ts';
import type { Entry, Role } from './journal.ts';
import { parseSummary } from './pr-summary.ts';

export { ROLE_VERBS };

export interface CliResult {
  code: number;
  out: string;
}
export interface CliIo {
  env: Record<string, string | undefined>;
  /** Reads all of stdin (only called when a text flag is `-`). */
  stdin: () => string;
  now?: () => Date;
}

// flag name -> entry field; `text` also accepts the remaining plain arguments or `-` (stdin)
const FLAGS: Record<string, string> = {
  text: 'text',
  severity: 'severity',
  file: 'file',
  line: 'line',
  evidence: 'evidence',
  fix: 'fix',
  verdict: 'verdict',
  sha: 'sha',
  summary: 'summary',
  reason: 'reason',
  finding: 'finding',
  state: 'state',
};
const TEXT_FIELDS = ['text', 'summary', 'reason', 'evidence', 'fix'];
const OBSOLETE = ['pr']; // `result --pr` of older prompts: the dispatcher opens and records the PR
const IGNORED = ['task', 'project', 'role', 'run', 'journal']; // the environment decides these

export const usage = (role: string): string =>
  isRole(role)
    ? ROLE_VERBS[role]
        .map((v) => {
          const s = ENTRY_TYPES[entryTypeOf(role, v)] as (typeof ENTRY_TYPES)[string];
          return `  ${v} ${s.required.map((f) => `--${f} <${f}>`).join(' ')}${s.optional.map((f) => ` [--${f} <${f}>]`).join('')}`;
        })
        .join('\n')
    : `roles: ${Object.keys(ROLE_VERBS).join(', ')}`;

export function runAgentCli(argv: string[], io: CliIo): CliResult {
  const refuse = (msg: string): CliResult => ({ code: 2, out: `refused: ${msg}\n` });
  const [roleArg, verb, ...rest] = argv;
  if (!roleArg || !isRole(roleArg)) return refuse(`first argument is a role (${Object.keys(ROLE_VERBS).join('|')})`);
  const role: Role = roleArg;
  if (!verb) return refuse(`give a verb:\n${usage(role)}`);
  if (!ROLE_VERBS[role].includes(verb)) return refuse(`a ${role} cannot use "${verb}"; allowed:\n${usage(role)}`);

  const { FACTORY_TASK: task, FACTORY_ROLE: envRole, FACTORY_RUN: run, FACTORY_JOURNAL: journal } = io.env;
  if (!task || !run || !journal)
    return refuse('FACTORY_TASK, FACTORY_RUN and FACTORY_JOURNAL are not set; this is not a dispatched agent');
  if (envRole !== role) return refuse(`this agent is a ${envRole ?? '?'}, not a ${role}`);

  const type = entryTypeOf(role, verb);
  const spec = ENTRY_TYPES[type] as (typeof ENTRY_TYPES)[string];
  const fields: Record<string, unknown> = {};
  const plain: string[] = [];
  const notes: string[] = [];
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i] as string;
    const m = a.match(/^--([a-z-]+)(?:=([\s\S]*))?$/);
    if (!m) {
      plain.push(a);
      continue;
    }
    const name = m[1] as string;
    const value = m[2] !== undefined ? m[2] : rest[++i];
    if (IGNORED.includes(name)) {
      notes.push(`--${name} ignored (the environment decides the task)`);
      continue;
    }
    if (OBSOLETE.includes(name) && verb === 'result') {
      notes.push(`--${name} ignored (the dispatcher opens and records the pull request)`);
      continue;
    }
    const field = FLAGS[name];
    if (!field || !(spec.required.includes(field) || spec.optional.includes(field)))
      return refuse(`--${name} is not a flag of ${verb}:\n${usage(role)}`);
    if (value === undefined) return refuse(`--${name} needs a value`);
    fields[field] = field === 'line' || field === 'finding' ? Number(value) : value;
  }
  // long text: `--text -` reads stdin; plain words are the text of log-like verbs
  for (const f of TEXT_FIELDS) if (fields[f] === '-') fields[f] = io.stdin().replace(/\s+$/, '');
  const textField = TEXT_FIELDS.find((f) => spec.required.includes(f));
  if (plain.length && textField && fields[textField] === undefined) fields[textField] = plain.join(' ');
  else if (plain.length) return refuse(`unexpected argument "${plain[0]}"`);

  // a task with a repo reports its summary as the pull request sections (the dispatcher sets FACTORY_PR_SUMMARY)
  if (role === 'builder' && verb === 'result' && io.env.FACTORY_PR_SUMMARY === '1') {
    const p = parseSummary(String(fields.summary ?? ''));
    if ('error' in p) return refuse(`--summary: ${p.error}`);
  }

  // secrets never reach the journal: scrub every free-text field here, before it is written
  for (const f of [...TEXT_FIELDS, 'file']) if (typeof fields[f] === 'string') fields[f] = redact(fields[f] as string);
  const entry = { type, ts: (io.now?.() ?? new Date()).toISOString(), run, role, ...fields } as Entry;
  const bad = validateEntry(entry);
  if (bad) return refuse(bad.replace(type, verb));
  try {
    appendEntry(journal, entry);
  } catch (e) {
    return refuse(
      e instanceof Error && /larger than/.test(e.message)
        ? `entry is larger than ${MAX_LINE_BYTES} bytes`
        : `cannot write the journal: ${e instanceof Error ? e.message : String(e)}`,
    );
  }
  return { code: 0, out: `${[`ok: ${verb} recorded`, ...notes].join('; ')}\n` };
}
