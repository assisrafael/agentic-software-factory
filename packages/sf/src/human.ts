// Human tasks: `assignee: human` in the frontmatter. The dispatcher never starts an agent for one, it takes no
// agent slot and holds no other task by its `touches`; it stays `todo` until its optional `check:` command exits 0
// or a person closes it with `dispatch task done <task>`.

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import type { Config } from '@software-factory/core';
import type { Act, Say, Task } from './lib.ts';
import {
  runAsync,
  CONTROL,
  STATE,
  ts,
  runnable,
  listTasks,
  findTask,
  setFields,
  appendLog,
  event,
  timed,
  setCmdTask,
  depRefs,
  resolveDep,
} from './lib.ts';

export const isHuman = (t: Task): boolean =>
  String(t.fm.assignee ?? 'agent')
    .trim()
    .toLowerCase() === 'human';

const CHECKS = path.join(STATE, 'human-checks.json'); // task name -> epoch ms of its last check run
// task name -> first line of the output of its last failing check (the sidebar shows it); absent once it passed
export const CHECK_RESULTS = path.join(STATE, 'human-check-results.json');
const MIN_INTERVAL_MS = 60e3;

// Only a minimal environment: a check must not see tokens or other secrets the dispatcher was started with.
const checkEnv = (): NodeJS.ProcessEnv => {
  const env: NodeJS.ProcessEnv = {};
  for (const k of ['PATH', 'HOME', 'LANG', 'LC_ALL', 'TZ', 'USER', 'TMPDIR'])
    if (process.env[k] != null) env[k] = process.env[k];
  env.FACTORY_CONTROL = CONTROL;
  return env;
};

export const NOT_ALLOWED = 'check not allowed: close it with /sf:task:done';

// Options each probe may take; every other `-` word is refused (an attached value such as -XDELETE or
// -ofile, or a program-running one such as --upload-pack all fall outside the list).
const OPTS: Record<string, { flags: RegExp; valued: RegExp }> = {
  'gh api': {
    flags: /^(--paginate|--slurp|-i|--include|--silent)$/,
    valued: /^(-q|--jq|-H|--header|--cache|-t|--template)$/,
  },
  curl: {
    flags: /^(-[fsSLI]+|--fail|--silent|--show-error|--location|--head)$/,
    valued: /^(-H|--header|-m|--max-time|--connect-timeout)$/,
  },
  'git ls-remote': { flags: /^(--heads|--tags|-q|--quiet|--refs)$/, valued: /^$/ },
  dig: { flags: /^(-4|-6)$/, valued: /^(-t|-x)$/ },
  nslookup: { flags: /^-(type|querytype|timeout)=\S+$/, valued: /^$/ },
};

const HEADER = /^(-H|--header)$/;

function optionRefusal(argv: string[]): string | null {
  const key = Object.keys(OPTS).find((k) => argv.slice(0, k.split(' ').length).join(' ') === k);
  if (!key) return null;
  const { flags, valued } = OPTS[key] as { flags: RegExp; valued: RegExp };
  for (let i = key.split(' ').length; i < argv.length; i++) {
    const t = argv[i] as string;
    if (key === 'curl' && /:\/\//.test(t) && !/^https?:\/\//.test(t)) return 'curl of a non-http URL';
    if (key === 'git ls-remote' && t.includes('::')) return 'git ls-remote with a transport helper';
    if (!t.startsWith('-') || flags.test(t)) continue;
    if (valued.test(t)) {
      i++; // its value
      if (HEADER.test(t) && (argv[i] ?? '').startsWith('@')) return `${key} header read from a file`;
      continue;
    }
    const eq = /^(--[a-z-]+)=(.*)$/s.exec(t);
    if (eq && valued.test(eq[1] as string)) {
      if (HEADER.test(eq[1] as string) && (eq[2] as string).startsWith('@')) return `${key} header read from a file`;
      continue;
    }
    return `${key} with option ${t} outside the read-only set`;
  }
  return null;
}

// Unquoted characters with a shell meaning; the check runs without a shell, so they are refused, never escaped.
const META = new Set(';&|<>(){}$`*?~\\!#');

// Split a check into argv words. Plain words and simple single or double quotes only (no escapes, no expansion:
// the text between quotes is literal). Refuses an unquoted metacharacter, a newline or an unterminated quote.
export function tokenize(text: string): { argv: string[] } | { refusal: string } {
  if (/[\n\r]/.test(text)) return { refusal: 'contains a newline' };
  const argv: string[] = [];
  let cur = '';
  let has = false;
  let q: string | null = null;
  for (const c of text) {
    // `$` and backtick are refused even inside quotes: no expansion happens, but a check that looks like one is not a probe
    if (c === '$' || c === '`') return { refusal: `contains "${c}"` };
    if (q) {
      if (c === q) q = null;
      else cur += c;
    } else if (c === '"' || c === "'") {
      q = c;
      has = true;
    } else if (/\s/.test(c)) {
      if (has) argv.push(cur);
      cur = '';
      has = false;
    } else if (META.has(c)) return { refusal: `contains an unquoted "${c}"` };
    else {
      cur += c;
      has = true;
    }
  }
  if (q) return { refusal: 'has an unterminated quote' };
  if (has) argv.push(cur);
  if (!argv.length) return { refusal: 'is empty' };
  return { argv };
}

const isScript = (a: string): boolean => /^\.\/[\w.-]+(\/[\w.-]+)*$/.test(a) && !a.split('/').includes('..');

// Why a planner-written check may not run (null = allowed), and the argv it runs as. Not a shell parser and not a
// sandbox: a check is words, an allowed command with allowed flags, or a committed `./script`; nothing else.
export function parseCheck(command: string, allow: string[]): { argv: string[] } | { refusal: string } {
  const t = tokenize(command.trim());
  if ('refusal' in t) return t;
  const { argv } = t;
  const ok =
    isScript(argv[0] as string) ||
    allow.some((p) => {
      const w = p.trim().split(/\s+/);
      return !!p.trim() && w.every((x, i) => argv[i] === x);
    });
  if (!ok) return { refusal: 'does not start with an allowed command' };
  const refusal = optionRefusal(argv);
  return refusal ? { refusal } : { argv };
}

export const checkRefusal = (command: string, allow: string[]): string | null => {
  const r = parseCheck(command, allow);
  return 'refusal' in r ? r.refusal : null;
};

export interface CheckResult {
  ok: boolean;
  line: string;
}
const firstLine = (s: unknown): string =>
  String(s ?? '')
    .split('\n')
    .map((l) => l.trim())
    .find(Boolean) ?? '';
export function runCheck(command: string, timeoutSeconds: number, allow: string[]): CheckResult {
  const p = parseCheck(command, allow);
  if ('refusal' in p) return { ok: false, line: `check not allowed: ${p.refusal}` };
  const r = timed('check', () =>
    spawnSync(p.argv[0] as string, p.argv.slice(1), {
      shell: false,
      cwd: CONTROL,
      env: checkEnv(),
      encoding: 'utf8',
      timeout: Math.max(1, timeoutSeconds) * 1000,
      killSignal: 'SIGKILL',
      stdio: ['ignore', 'pipe', 'pipe'],
    }),
  );
  const line = firstLine(r.stdout) || firstLine(r.stderr);
  if (r.error)
    return {
      ok: false,
      line:
        (r.error as { code?: string }).code === 'ETIMEDOUT' ? `timed out after ${timeoutSeconds}s` : r.error.message,
    };
  return { ok: r.status === 0, line };
}

/** Non-blocking twin of `runCheck`: same allow-list, environment, time limit and result rules, but timers keep firing. */
export async function runCheckAsync(command: string, timeoutSeconds: number, allow: string[]): Promise<CheckResult> {
  const p = parseCheck(command, allow);
  if ('refusal' in p) return { ok: false, line: `check not allowed: ${p.refusal}` };
  try {
    const out = await runAsync(p.argv[0] as string, p.argv.slice(1), {
      cwd: CONTROL,
      env: checkEnv(),
      timeoutMs: Math.max(1, timeoutSeconds) * 1000,
      kind: 'check',
    });
    return { ok: true, line: firstLine(out) };
  } catch (e) {
    const err = e as { code?: string; status?: number | null; stdout?: string; stderr?: string | null };
    if (err.code === 'ETIMEDOUT') return { ok: false, line: `timed out after ${timeoutSeconds}s` };
    // exited non-zero (or by a signal): the output tells; a spawn error (no such command) reports its message
    if (!err.code && 'stdout' in err) return { ok: false, line: firstLine(err.stdout) || firstLine(err.stderr) };
    return { ok: false, line: e instanceof Error ? e.message : String(e) };
  }
}

// Each pass: complete the human tasks whose dependencies are met and whose `check:` passes (at most once a minute per task).
export function collectHumanChecks(cfg: Config, say: Say, act: Act): void {
  const tasks = listTasks();
  let last: Record<string, number> = {};
  try {
    last = JSON.parse(fs.readFileSync(CHECKS, 'utf8'));
  } catch {
    /* none yet */
  }
  let results: Record<string, string> = {};
  try {
    results = JSON.parse(fs.readFileSync(CHECK_RESULTS, 'utf8'));
  } catch {
    /* none yet */
  }
  const failed: string[] = [];
  const waiting: string[] = [];
  for (const t of tasks) {
    setCmdTask(t.name);
    if (t.fm.status !== 'todo' || !isHuman(t) || !t.fm.check) continue;
    if (depRefs(t).some((d) => resolveDep(tasks, d)?.fm.status !== 'done')) continue;
    if (!runnable(t)) {
      // the planner wrote this command: it runs only once a person made the project active
      waiting.push(t.name);
      continue;
    }
    const refusal = checkRefusal(String(t.fm.check), cfg.human.check_allow);
    if (refusal) {
      if (act.dry) say(`${t.name}: its check would not run (${refusal})`);
      else if (results[t.name] !== NOT_ALLOWED) {
        // once: the stored result marks it as already said
        results[t.name] = NOT_ALLOWED;
        say(`${t.name}: check not run, ${refusal}`);
        appendLog(t.file, `check not run (${refusal}); a person closes this with /sf:task:done`);
      }
      continue;
    }
    if (Date.now() - (last[t.name] ?? 0) < MIN_INTERVAL_MS) continue;
    if (act.dry) {
      say(`${t.name}: would run its check`);
      continue;
    }
    last[t.name] = Date.now();
    const r = runCheck(String(t.fm.check), cfg.human.check_timeout_seconds, cfg.human.check_allow);
    if (r.ok) delete results[t.name];
    else results[t.name] = r.line;
    if (r.ok) {
      say(`${t.name}: check passed -> done`);
      event('done', t.name, { why: 'check passed', via: 'check_passed' });
      setFields(t.file, { status: 'done', done_via: 'check_passed', updated: ts() });
      appendLog(t.file, `check passed, done${r.line ? `: ${r.line}` : ''}`);
    } else failed.push(`${t.name}${r.line ? ` (${r.line})` : ''}`);
  }
  if (!act.dry) {
    try {
      fs.mkdirSync(STATE, { recursive: true });
      fs.writeFileSync(CHECKS, JSON.stringify(last));
      fs.writeFileSync(CHECK_RESULTS, JSON.stringify(results));
    } catch {
      /* ignore */
    }
  }
  if (waiting.length) say(`human check waits for its project to be active: ${waiting.join(', ')}`);
  if (failed.length) say(`human check not yet passing: ${failed.join('; ')}`);
}

/** Non-blocking twin of `collectHumanChecks`: the checks run one after another, the event loop stays free meanwhile. */
export async function collectHumanChecksAsync(cfg: Config, say: Say, act: Act): Promise<void> {
  const tasks = listTasks();
  let last: Record<string, number> = {};
  try {
    last = JSON.parse(fs.readFileSync(CHECKS, 'utf8'));
  } catch {
    /* none yet */
  }
  let results: Record<string, string> = {};
  try {
    results = JSON.parse(fs.readFileSync(CHECK_RESULTS, 'utf8'));
  } catch {
    /* none yet */
  }
  const failed: string[] = [];
  const waiting: string[] = [];
  for (const t of tasks) {
    setCmdTask(t.name);
    if (t.fm.status !== 'todo' || !isHuman(t) || !t.fm.check) continue;
    if (depRefs(t).some((d) => resolveDep(tasks, d)?.fm.status !== 'done')) continue;
    if (!runnable(t)) {
      // the planner wrote this command: it runs only once a person made the project active
      waiting.push(t.name);
      continue;
    }
    const refusal = checkRefusal(String(t.fm.check), cfg.human.check_allow);
    if (refusal) {
      if (act.dry) say(`${t.name}: its check would not run (${refusal})`);
      else if (results[t.name] !== NOT_ALLOWED) {
        // once: the stored result marks it as already said
        results[t.name] = NOT_ALLOWED;
        say(`${t.name}: check not run, ${refusal}`);
        appendLog(t.file, `check not run (${refusal}); a person closes this with /sf:task:done`);
      }
      continue;
    }
    if (Date.now() - (last[t.name] ?? 0) < MIN_INTERVAL_MS) continue;
    if (act.dry) {
      say(`${t.name}: would run its check`);
      continue;
    }
    last[t.name] = Date.now();
    const r = await runCheckAsync(String(t.fm.check), cfg.human.check_timeout_seconds, cfg.human.check_allow);
    if (r.ok) delete results[t.name];
    else results[t.name] = r.line;
    if (r.ok) {
      say(`${t.name}: check passed -> done`);
      event('done', t.name, { why: 'check passed', via: 'check_passed' });
      setFields(t.file, { status: 'done', done_via: 'check_passed', updated: ts() });
      appendLog(t.file, `check passed, done${r.line ? `: ${r.line}` : ''}`);
    } else failed.push(`${t.name}${r.line ? ` (${r.line})` : ''}`);
  }
  if (!act.dry) {
    try {
      fs.mkdirSync(STATE, { recursive: true });
      fs.writeFileSync(CHECKS, JSON.stringify(last));
      fs.writeFileSync(CHECK_RESULTS, JSON.stringify(results));
    } catch {
      /* ignore */
    }
  }
  if (waiting.length) say(`human check waits for its project to be active: ${waiting.join(', ')}`);
  if (failed.length) say(`human check not yet passing: ${failed.join('; ')}`);
}

// `dispatch task done <task>`: a person says the step is finished.
export function doneHumanTask(ref: string | undefined): string {
  const t = findTask(String(ref));
  if (!t) throw new Error(`no task "${ref}"`);
  if (!isHuman(t)) throw new Error(`${t.name} is not a human task (assignee: human); only those are closed by hand`);
  if (['done', 'cancelled'].includes(String(t.fm.status))) throw new Error(`${t.name} is already ${t.fm.status}`);
  event('done', t.name, { why: 'done by the human', via: 'done_by_hand' });
  setFields(t.file, { status: 'done', done_via: 'done_by_hand', updated: ts() });
  appendLog(t.file, 'done by the human');
  return `${t.name} done`;
}
