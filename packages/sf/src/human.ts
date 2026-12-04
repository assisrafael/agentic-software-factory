// Human tasks: `assignee: human` in the frontmatter. The dispatcher never starts an agent for one, it takes no
// agent slot and holds no other task by its `touches`; it stays `todo` until its optional `check:` command exits 0
// or a person closes it with `dispatch task done <task>`.

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import type { Config } from '@software-factory/core';
import type { Act, Say, Task } from './lib.ts';
import {
  CONTROL,
  STATE,
  ts,
  runnable,
  listTasks,
  findTask,
  setFields,
  appendLog,
  event,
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

const PIPE_OK = ['grep', 'jq', 'head', 'wc'];
export const NOT_ALLOWED = 'check not allowed: close it with /sf:task:done';

// Options each probe may take; every other `-` token is refused (an attached value such as -XDELETE or
// -ofile, a quoted option such as "-X", or a program-running one such as --upload-pack all fall outside the list).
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

function optionRefusal(tokens: string[]): string | null {
  const key = Object.keys(OPTS).find((k) => tokens.slice(0, k.split(' ').length).join(' ') === k);
  if (!key) return null;
  const { flags, valued } = OPTS[key] as { flags: RegExp; valued: RegExp };
  const skip = key.split(' ').length;
  for (let i = skip; i < tokens.length; i++) {
    const t = tokens[i] as string;
    if (/^['"]+-/.test(t)) return `${key} with a quoted option (${t})`;
    if (key === 'curl' && /:\/\//.test(t) && !/^['"]?https?:\/\//.test(t)) return 'curl of a non-http URL';
    if (key === 'git ls-remote' && t.includes('::')) return 'git ls-remote with a transport helper';
    if (!t.startsWith('-') || flags.test(t)) continue;
    if (valued.test(t)) {
      i++; // its value
      if (/^-H$|^--header$/.test(t) && /^['"]?@/.test(tokens[i] ?? '')) return `${key} header read from a file`;
      continue;
    }
    if (/^--[a-z-]+=/.test(t) && valued.test(t.split('=')[0] as string)) continue;
    return `${key} with option ${t} outside the read-only set`;
  }
  return null;
}

// Why a planner-written check may not run, or null when it matches the allow-list. Deliberately conservative:
// a refused character is refused even inside quotes. Not a shell parser; it only lets known read-only probes through.
export function checkRefusal(command: string, allow: string[]): string | null {
  const cmd = command.trim();
  const bad = /;|&|`|\$|\\|<|>|\n|\r|\|\|/.exec(cmd);
  if (bad) return `contains "${bad[0] === '\n' || bad[0] === '\r' ? 'a newline' : bad[0]}"`;
  const [head, ...rest] = cmd.split('|').map((s) => s.trim());
  const first = head ?? '';
  const ok = allow.some((p) => {
    if (!p.trim() || !first.startsWith(p)) return false;
    return /\s$/.test(p) || first.length === p.length || /\s/.test(first[p.length] ?? '');
  });
  if (!ok) return 'does not start with an allowed command';
  for (const seg of rest)
    if (!PIPE_OK.includes(seg.split(/\s+/)[0] ?? '')) return `pipes into "${seg.split(/\s+/)[0]}"`;
  return optionRefusal(first.split(/\s+/));
}

export interface CheckResult {
  ok: boolean;
  line: string;
}
export function runCheck(command: string, timeoutSeconds: number): CheckResult {
  const r = spawnSync('/bin/sh', ['-c', command], {
    cwd: CONTROL,
    env: checkEnv(),
    encoding: 'utf8',
    timeout: Math.max(1, timeoutSeconds) * 1000,
    killSignal: 'SIGKILL',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const first = (s: unknown): string =>
    String(s ?? '')
      .split('\n')
      .map((l) => l.trim())
      .find(Boolean) ?? '';
  const line = first(r.stdout) || first(r.stderr);
  if (r.error)
    return {
      ok: false,
      line:
        (r.error as { code?: string }).code === 'ETIMEDOUT' ? `timed out after ${timeoutSeconds}s` : r.error.message,
    };
  return { ok: r.status === 0, line };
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
    const r = runCheck(String(t.fm.check), cfg.human.check_timeout_seconds);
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
