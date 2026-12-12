// Lifecycle of a gardener run around `runGardener`: a run record that survives a dispatcher restart (an
// interrupted run is cleaned up and started again, never duplicated), a time and a token limit (a run over
// either is stopped and reported `blocked`), `gardener_started` / `gardener_finished` events whose usage is
// counted in the accounting (budget.ts), and a redacted log of the agent output.

import fs from 'node:fs';
import path from 'node:path';
import { redact } from '@software-factory/core';
import { STATE, LOGS, WORKSPACE, event, gitOk, ts } from '../lib.ts';
import { isAlive } from '../lib-procs.ts';
import { runGardener, claudeAgent } from './gardener.ts';
import type { GardenerRun, GardenerOutcome } from './gardener.ts';
import type { Config } from '@software-factory/core';

export interface GardenerUsage {
  in: number;
  out: number;
  cache_read: number;
  cache_create: number;
  cost_usd: number | null;
}
export interface AgentResult {
  text: string;
  usage?: GardenerUsage;
}
export type LifecycleOutcome =
  | GardenerOutcome
  | { kind: 'blocked'; reason: string; summary: string }
  | { kind: 'running'; pid: number };

export interface ManagedRun extends Omit<GardenerRun, 'agent'> {
  agent?: (input: { prompt: string; cwd: string; cfg: Config }) => Promise<string | AgentResult>;
  /** Wall-clock limit in minutes; default `workers.max_task_hours`. */
  maxMinutes?: number;
  /** Where run records live; default the dispatcher's state folder. */
  stateDir?: string;
  /** Process id recorded for the run; default this process. */
  pid?: number;
  /** Writes a dispatcher log line; default stdout, which is dispatcher.log. */
  say?: (line: string) => void;
}

interface RunRecord {
  name: string;
  repo: string;
  directory: string;
  pid: number;
  started: number;
}

const recordDir = (m: ManagedRun): string => path.join(m.stateDir ?? STATE, 'gardener-runs');
const keyOf = (repo: string, directory: string): string =>
  `${path.basename(repo)}-${directory.replace(/[^A-Za-z0-9]+/g, '_') || 'root'}.json`;

/** Pulls the final text and usage out of `claude -p --output-format stream-json` (or plain text). */
export function parseAgentOutput(out: string): AgentResult {
  for (const l of out.split('\n').reverse()) {
    try {
      const o = JSON.parse(l) as Record<string, any>;
      if (o && o.type === 'result') {
        const u = o.usage ?? {};
        return {
          text: o.result == null ? '' : String(o.result),
          usage: {
            in: u.input_tokens ?? 0,
            out: u.output_tokens ?? 0,
            cache_read: u.cache_read_input_tokens ?? 0,
            cache_create: u.cache_creation_input_tokens ?? 0,
            cost_usd: typeof o.total_cost_usd === 'number' ? o.total_cost_usd : null,
          },
        };
      }
    } catch {
      /* not a JSON line */
    }
  }
  return { text: out };
}

/**
 * Runs the gardener with the lifecycle around it. A live record for the same directory means the run is
 * already going (`running`); a record whose process is gone is an interrupted run: its worktree and branch
 * are removed, `gardener_recovered` is recorded, and the run starts again under the one record.
 */
export async function runManagedGardener(m: ManagedRun): Promise<LifecycleOutcome> {
  const { cfg } = m;
  const dir = recordDir(m);
  const file = path.join(dir, keyOf(m.repo, m.directory));
  const me = m.pid ?? process.pid;
  fs.mkdirSync(dir, { recursive: true });
  let old: RunRecord | null = null;
  try {
    old = JSON.parse(fs.readFileSync(file, 'utf8')) as RunRecord;
  } catch {
    /* no record: a fresh start */
  }
  if (old) {
    if (isAlive(old.pid)) return { kind: 'running', pid: old.pid };
    const wt = path.resolve(m.workspace ?? WORKSPACE, cfg.git.worktree_dir, old.name);
    await gitOk(m.repo, 'worktree', 'remove', '--force', wt);
    await gitOk(m.repo, 'branch', '-D', `${cfg.git.branch_prefix}${old.name}`);
    event('gardener_recovered', old.name, { pid: old.pid, repo: path.basename(m.repo), directory: m.directory });
  }
  const rec: RunRecord = { name: m.name, repo: m.repo, directory: m.directory, pid: me, started: Date.now() };
  fs.writeFileSync(file, JSON.stringify(rec));
  event('gardener_started', m.name, { repo: path.basename(m.repo), directory: m.directory });
  const say = m.say ?? ((l: string) => console.log(`[${ts()}] ${l}`));
  say(`${m.name}: gardener started on ${path.basename(m.repo)}/${m.directory}`);

  const limitMs = (m.maxMinutes ?? cfg.workers.max_task_hours * 60) * 60e3;
  const maxTokens = cfg.gardener.max_tokens;
  let usage: GardenerUsage | undefined;
  let blocked: string | null = null;
  const log = (text: string): void => {
    try {
      fs.mkdirSync(LOGS, { recursive: true });
      fs.appendFileSync(path.join(LOGS, `${m.name}.log`), `${redact(text)}\n`);
    } catch {
      /* logging never breaks a run */
    }
  };
  const agent = async (i: { prompt: string; cwd: string; cfg: Config }): Promise<string> => {
    let timer: NodeJS.Timeout | undefined;
    try {
      const raw = await Promise.race([
        (m.agent ?? claudeAgent)(i),
        new Promise<never>((_, rej) => {
          timer = setTimeout(() => {
            blocked = `ran past its time limit of ${Math.round((limitMs / 60e3) * 100) / 100} minutes`;
            rej(new Error(blocked));
          }, limitMs);
        }),
      ]);
      const r = typeof raw === 'string' ? parseAgentOutput(raw) : raw;
      usage = r.usage;
      log(r.text);
      const used = (usage?.in ?? 0) + (usage?.out ?? 0);
      if (used > maxTokens) {
        blocked = `used ${used} tokens, over the limit of ${maxTokens}`;
        throw new Error(blocked);
      }
      return redact(r.text);
    } finally {
      clearTimeout(timer);
    }
  };

  let out: LifecycleOutcome;
  try {
    out = await runGardener({ ...m, agent });
  } finally {
    fs.rmSync(file, { force: true });
  }
  if (blocked) out = { kind: 'blocked', reason: redact(blocked), summary: '' };
  else if (out.kind === 'failed') out = { ...out, error: redact(out.error) };
  else if ('summary' in out) out = { ...out, summary: redact(out.summary) };
  event('gardener_finished', m.name, {
    outcome: out.kind,
    ...(out.kind === 'blocked' ? { reason: out.reason } : {}),
    wall_ms: Date.now() - rec.started,
    ...(usage ? { usage } : {}),
  });
  say(
    `${m.name}: gardener finished: ${out.kind}${out.kind === 'blocked' ? ` (${out.reason})` : ''} after ${Math.round((Date.now() - rec.started) / 1000)}s`,
  );
  return out;
}
