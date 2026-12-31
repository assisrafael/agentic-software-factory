#!/usr/bin/env node
// software factory task dispatcher. Deterministic: no LLM involved in scheduling.
// This file is the CLI: lock, loop, status, stop. One scheduling pass is in pass.ts;
// the agents it starts (builder, reviewer, scout, resolver) are in agents/.
//
// Usage: the command table is in commands.ts (`node src/dispatch.ts` with an unknown command prints it).
//        node src/dispatch.ts status [--open] [--json] [--summary] [--project <id>]

import fs from 'node:fs';
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { formatProblem, migrateFactory } from '@software-factory/core';
import {
  ROOT,
  CONTROL,
  WORKSPACE,
  CONFIG_FILE,
  STATE,
  LOCK,
  BEAT,
  writeBeat,
  timed,
  enableHeartbeat,
  listProjects,
  loadConfig,
  migrateState,
  ts,
  isAlive,
  readRecord,
  agentsReady,
  AGENT_KINDS,
  liveAgents,
  logOnce,
  taskStore,
  WITH_GARDENER,
} from './lib.ts';
import { pass } from './pass.ts';
import { forgejoGitEnv } from './forge/git-auth.ts';
import { readControlSync, controlSyncLine } from './control-sync.ts';
import { guardedPass, readPassError, passErrorLine } from './passerror.ts';
import { isPlanning } from './agents/planner.ts';
import { sleepUntil } from './wake.ts';
import { readBuilder } from './agents/builder.ts';
import * as proj from './projects.ts';
import { runIdea } from './idea-cli.ts';
import { ideaCounts, ideaCountsLine } from './ideas.ts';
import { resolveNow, releaseTask } from './merge.ts';
import { doneHumanTask } from './human.ts';
import { taskAdd } from './task-add.ts';
import { history } from './history.ts';
import { traceOf, formatTrace } from './trace.ts';
import { costReport } from './cost.ts';
import { etaReport } from './eta.ts';
import { showTask, formatShow, taskLogs, formatLogs } from './taskshow.ts';
import { statusRows, formatRow, summarize } from './status.ts';
import { gardenerStatus, formatGardener } from './gardener-status.ts';
import { COMMANDS, usageLine } from './commands.ts';
import { lint, hasErrors, formatFindings } from './lint.ts';
import { gc, prune, pruneIfDue, sweepTmp } from './prune.ts';
import { DEFAULT_PORT, connectionFile, removeExpired, writePairing } from './pairing.ts';
import { initFactory } from './init.ts';
import { currentGraph, graphDot, graphSummary } from './graph.ts';
import { addMissingKeys } from './add-missing-keys.ts';
import { memTotalMb } from './mem.ts';
import { doctor, checkForgejo, formatChecks, exitCode, engineRange } from './doctor.ts';
import { AUDIT_LENSES } from './agents/rules.ts';
import { cloneRepo, HEARTBEAT_FRESH_S } from '@software-factory/core';
import { createUpdater, realDeps, confirmRestart, restartFailure } from './selfupdate.ts';
import { updatePlugin, realDeps as pluginDeps } from './plugin-update.ts';

// ---------------------------------------------------------------- lock + commands

// Pids are per container: a dispatcher started in one `claude-box` run is invisible by
// pid from another. So the lock records the host (container) name; from the same host the
// pid decides, from anywhere else a fresh heartbeat does.
const STOP = path.join(STATE, 'stop');
const RESTART_FILE = path.join(STATE, 'restart.json');
interface LockInfo {
  pid: number;
  started: number;
  host: string;
}
const errCode = (e: unknown): string | undefined => (e as { code?: string } | null)?.code;
const errMessage = (e: unknown): string => (e instanceof Error ? e.message : String(e));

function lockHolder(): LockInfo | null {
  let l: LockInfo;
  try {
    l = JSON.parse(fs.readFileSync(LOCK, 'utf8'));
  } catch {
    return null;
  }
  if (l.host === os.hostname()) return isAlive(l.pid) ? l : null;
  let hb = NaN;
  try {
    hb = Number(fs.readFileSync(BEAT, 'utf8'));
  } catch {
    /* none */
  }
  return !Number.isNaN(hb) && Date.now() / 1000 - hb < HEARTBEAT_FRESH_S ? l : null;
}
function acquireLock(): void {
  fs.mkdirSync(STATE, { recursive: true });
  const mine = JSON.stringify({
    pid: process.pid,
    started: Date.now(),
    host: os.hostname(),
  });
  for (let tries = 0; ; tries++) {
    try {
      fs.writeFileSync(LOCK, mine, { flag: 'wx' });
      break;
    } catch (e) {
      // atomic: only one process creates it
      if (errCode(e) !== 'EEXIST' || tries > 2) throw e;
      const h = lockHolder();
      if (h) {
        console.error(`dispatcher already running (pid ${h.pid}, since ${new Date(h.started).toISOString()})`);
        process.exit(1);
      }
      fs.rmSync(LOCK, { force: true }); // stale lock of a dead dispatcher
    }
  }
  fs.rmSync(STOP, { force: true });
  beat(); // a heartbeat from the first moment, so another container sees the lock as live
  const release = () => {
    try {
      const l = JSON.parse(fs.readFileSync(LOCK, 'utf8'));
      if (l.pid === process.pid) {
        fs.unlinkSync(LOCK);
        fs.rmSync(BEAT, { force: true });
      }
    } catch {
      /* ignore */
    }
  };
  process.on('exit', release);
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(0));
}

// Epoch seconds, so watch.mjs can tell a live dispatcher from outside the container
// (it cannot see our pid there). Refreshed while sleeping and, via run(), during long passes.
const beat = writeBeat;
const log = (s: string): void => console.log(`[${ts()}] ${s}`);
const cfgStamp = () => {
  try {
    return fs.statSync(CONFIG_FILE).mtimeMs;
  } catch {
    return 0;
  }
};
const stillOpen = () =>
  listProjects().some(isPlanning) ||
  taskStore.list().some((t) => ['todo', 'doing', 'review'].includes(String(t.fm.status)));

// Ask the dispatcher to stop: the stop file (also honored from another container) and, on this host, SIGTERM.
function requestStop(h: LockInfo): string {
  fs.mkdirSync(STATE, { recursive: true });
  fs.writeFileSync(STOP, String(Date.now()));
  if (h.host === os.hostname()) {
    try {
      process.kill(h.pid, 'SIGTERM');
    } catch {
      /* already gone */
    }
  }
  return `stop requested for the dispatcher (pid ${h.pid}${h.host === os.hostname() ? '' : `, in container ${h.host}`}); running agents keep going unless their container exits`;
}

// Start `run` detached from this process (it survives the session); returns the pid at once.
function startDetached(): number | undefined {
  fs.mkdirSync(STATE, { recursive: true });
  const out = fs.openSync(path.join(STATE, 'dispatcher.log'), 'a');
  const child = spawn(process.execPath, [...process.execArgv, process.argv[1]!, 'run'], {
    cwd: process.cwd(),
    env: process.env,
    detached: true,
    stdio: ['ignore', out, out],
  });
  child.unref();
  fs.closeSync(out);
  return child.pid;
}

const sleepMs = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

// Stop, wait for the lock to free, start, confirm by the new process holding the lock with a fresh heartbeat.
export async function restartDispatcher(waitMs: number): Promise<{ ok: boolean; message: string }> {
  const old = lockHolder();
  if (old) {
    requestStop(old);
    const until = Date.now() + waitMs;
    while (lockHolder()) {
      if (Date.now() >= until)
        return {
          ok: false,
          message: `dispatcher (pid ${old.pid}) still running after ${waitMs / 1000} s; not starting a second one`,
        };
      await sleepMs(200);
    }
  }
  const pid = startDetached();
  const until = Date.now() + Math.max(waitMs, 5000);
  while (Date.now() < until) {
    const h = lockHolder();
    let beatOk = false;
    try {
      beatOk = Date.now() / 1000 - Number(fs.readFileSync(BEAT, 'utf8')) < HEARTBEAT_FRESH_S;
    } catch {
      /* none */
    }
    if (h && h.pid === pid && beatOk)
      return {
        ok: true,
        message: `dispatcher restarted (pid ${pid}); it runs the code on disk`,
      };
    if (pid !== undefined && !isAlive(pid)) break;
    await sleepMs(200);
  }
  return {
    ok: false,
    message: `dispatcher did not start (pid ${pid}); see ${path.join(STATE, 'dispatcher.log')}`,
  };
}

import { exitWhenIdle } from './idle.ts';

async function main(): Promise<void> {
  const cmd = process.argv[2] || 'run';
  if (cmd === 'status') {
    const h = lockHolder();
    const jsonOut = process.argv.includes('--json');
    if (!jsonOut) {
      console.log(h ? `dispatcher running (pid ${h.pid})` : 'dispatcher not running');
      const pe = readPassError();
      if (pe) console.log(`ERROR: ${passErrorLine(pe)}`);
      const rf = restartFailure(RESTART_FILE, path.join(STATE, 'dispatcher.log'), h !== null);
      if (rf) console.log(`ERROR: ${rf.join('\n  ')}`);
      const cs = readControlSync(CONTROL);
      if (cs) {
        const l = controlSyncLine(cs);
        console.log(l.needsYou ? `ERROR: ${l.text}` : l.text);
      }
    }
    const args = process.argv.slice(3);
    const pi = args.indexOf('--project');
    const project = pi >= 0 ? args[pi + 1] : undefined;
    const bad = args.filter((a, i) => !['--open', '--json', '--summary', '--project'].includes(a) && i !== pi + 1);
    if (bad.length || (pi >= 0 && !project)) {
      console.error(`usage: dispatch.mjs ${COMMANDS.find((c) => c.name === 'status')!.usage}`);
      process.exit(2);
    }
    const rows = statusRows({ open: args.includes('--open'), project });
    const gs = gardenerStatus({
      cfg: loadConfig(),
      tasks: taskStore.list(WITH_GARDENER),
      gardenerDir: path.join(STATE, 'gardener'),
    });
    if (args.includes('--json'))
      console.log(
        JSON.stringify(
          {
            dispatcher: h ? { pid: h.pid } : null,
            tasks: rows,
            ideas: ideaCounts(CONTROL),
            ...(gs ? { gardener: gs } : {}),
          },
          null,
          2,
        ),
      );
    else {
      if (args.includes('--summary')) console.log(summarize(rows));
      else for (const r of rows) console.log(formatRow(r));
      const il = ideaCountsLine(ideaCounts(CONTROL));
      if (il) console.log(il);
      if (gs) console.log(formatGardener(gs));
    }
    return;
  }
  if (cmd === 'init') {
    try {
      const args = process.argv.slice(3);
      const repos: string[] = [];
      const rest: string[] = [];
      for (let i = 0; i < args.length; i++) {
        if (args[i] === '--repo') {
          if (!args[i + 1]) throw new Error('usage: dispatch.mjs init [folder] [--repo <repository url>]...');
          repos.push(args[++i]!);
        } else rest.push(args[i]!);
      }
      const done = initFactory(rest[0] || process.cwd(), ROOT, process.env, repos);
      console.log(done.length ? done.join('\n') : 'nothing to do: the factory is already set up');
    } catch (e) {
      console.error(errMessage(e));
      process.exit(2);
    }
    return;
  }
  if (cmd === 'migrate') {
    try {
      const args = process.argv.slice(3);
      const dryRun = args.includes('--dry-run');
      const addKeys = args.includes('--add-missing-keys');
      const bad = args.filter((a) => a !== '--dry-run' && a !== '--add-missing-keys');
      if (bad.length) throw new Error('usage: dispatch.mjs migrate [--dry-run] [--add-missing-keys]');
      if (addKeys) console.log(addMissingKeys(CONTROL, dryRun).join('\n'));
      else console.log(migrateFactory(CONTROL, { dryRun }).join('\n'));
    } catch (e) {
      console.error(errMessage(e));
      process.exit(2);
    }
    return;
  }
  if (cmd === 'doctor') {
    const args = process.argv.slice(3);
    if (args.some((a) => a !== '--json')) {
      console.error('usage: dispatch.mjs doctor [--json]');
      process.exit(2);
    }
    let cfg: ReturnType<typeof loadConfig> | null = null;
    let configError: string | null = null;
    try {
      cfg = loadConfig();
    } catch (e) {
      configError = errMessage(e);
    }
    const h = lockHolder();
    const checks = doctor({
      nodeVersion: process.versions.node,
      engines: engineRange(ROOT),
      claudeCommand: cfg?.workers.claude_command || 'claude',
      configWarnings: cfg?.warnings ?? [],
      configError,
      maxParallelWorkers: cfg?.dispatcher.max_parallel_workers,
      memTotalMb: memTotalMb(),
      cpus: os.cpus().length || null,
      auditor: cfg?.auditor,
      protectedPaths: cfg?.merge?.protected_paths,
      requiredChecks: cfg?.ci?.required_checks,
      forgejo: cfg?.forge.forgejo,
      controlSync: cfg?.control_sync,
      auditLenses: AUDIT_LENSES,
      pluginRoot: ROOT,
      control: CONTROL,
      workspace: WORKSPACE,
      dispatcher: {
        running: h !== null,
        pid: h?.pid,
        lockFile: fs.existsSync(LOCK),
        passError: (() => {
          const pe = readPassError();
          return pe ? passErrorLine(pe) : null;
        })(),
        restartFailure: restartFailure(RESTART_FILE, path.join(STATE, 'dispatcher.log'), h !== null),
        restartFile: fs.existsSync(RESTART_FILE),
      },
    });
    checks.push(...(await checkForgejo(cfg?.forge.forgejo ?? {})));
    console.log(
      args.includes('--json') ? JSON.stringify({ ok: exitCode(checks) === 0, checks }, null, 2) : formatChecks(checks),
    );
    process.exit(exitCode(checks));
  }
  if (cmd === 'lint') {
    const args = process.argv.slice(3);
    if (args.some((a) => a !== '--json')) {
      console.error('usage: dispatch.mjs lint [--json]');
      process.exit(2);
    }
    const findings = lint({ control: CONTROL });
    const ok = !hasErrors(findings);
    console.log(args.includes('--json') ? JSON.stringify({ ok, findings }, null, 2) : formatFindings(findings));
    process.exit(ok ? 0 : 1);
  }
  if (cmd === 'graph') {
    const args = process.argv.slice(3);
    if (args.length > 1 || args.some((a) => a !== '--json' && a !== '--dot')) {
      console.error('usage: dispatch.mjs graph [--json | --dot]');
      process.exit(2);
    }
    const cfg = loadConfig();
    if (args[0] === '--dot') process.stdout.write(graphDot(cfg));
    else if (args[0] === '--json') console.log(JSON.stringify(currentGraph(cfg), null, 2));
    else console.log(graphSummary(currentGraph(cfg)));
    return;
  }
  if (cmd === 'prune') {
    const args = process.argv.slice(3);
    if (args.some((a) => a !== '--dry-run')) {
      console.error('usage: dispatch.mjs prune [--dry-run]');
      process.exit(2);
    }
    const out = prune(loadConfig(), { dryRun: args.includes('--dry-run') });
    console.log(out.length ? out.join('\n') : 'nothing to prune');
    return;
  }
  if (cmd === 'pair') {
    // Write .dispatcher/connection.json for the control app (see "Pairing" in the README). Prints no code.
    const port = process.env.FACTORY_SERVER_PORT ? Number(process.env.FACTORY_SERVER_PORT) : DEFAULT_PORT;
    if (process.argv.length > 3 || !Number.isInteger(port) || port < 1 || port > 65535) {
      console.error('usage: dispatch.mjs pair   (port from FACTORY_SERVER_PORT, default 8787)');
      process.exit(2);
    }
    removeExpired();
    const p = writePairing({ port });
    console.log(`wrote ${connectionFile()} (valid until ${p.expires_at})`);
    return;
  }
  if (cmd === 'sweep-tmp') {
    const args = process.argv.slice(3);
    if (args.some((a) => a !== '--dry-run')) {
      console.error('usage: dispatch.mjs sweep-tmp [--dry-run]');
      process.exit(2);
    }
    const out = sweepTmp(loadConfig(), { dryRun: args.includes('--dry-run') });
    console.log(out.length ? out.join('\n') : 'no stale temp entries');
    return;
  }
  if (cmd === 'gc') {
    const args = process.argv.slice(3);
    if (args.some((a) => a !== '--dry-run')) {
      console.error('usage: dispatch.mjs gc [--dry-run]');
      process.exit(2);
    }
    const out = gc(loadConfig(), { dryRun: args.includes('--dry-run') });
    console.log(out.length ? out.join('\n') : 'nothing to clean');
    return;
  }
  if (cmd === 'repo') {
    try {
      if (process.argv[3] !== 'clone' || !process.argv[4])
        throw new Error('usage: dispatch.mjs repo clone <repository url | name>');
      const { forgejo } = loadConfig().forge;
      const r = cloneRepo(process.argv[4], WORKSPACE, {
        forgejo,
        configFile: CONFIG_FILE,
        env: forgejoGitEnv(process.env, forgejo),
      });
      console.log(r.cloned ? `cloned ${r.ref} into ${r.path}` : `already there: ${r.path}`);
    } catch (e) {
      console.error(errMessage(e));
      process.exit(2);
    }
    return;
  }
  if (cmd === 'cancel' || cmd === 'project') {
    const [a, b, c, d] = process.argv.slice(3);
    try {
      let out: string;
      if (cmd === 'project' && (a === 'new' || a === 'draft')) {
        const rest = process.argv.slice(4);
        const gi = rest.findIndex((x) => x === '--goal' || x.startsWith('--goal='));
        let goal: string | undefined;
        if (gi >= 0) {
          const g = rest[gi] as string;
          const inline = g.startsWith('--goal=');
          goal = inline ? g.slice(7) : rest[gi + 1];
          if (goal === undefined) throw new Error('--goal needs a value');
          rest.splice(gi, inline ? 1 : 2);
        }
        console.log(proj.newProject(rest[0], rest[1], rest[2], a === 'draft', goal));
        return;
      }
      if (cmd === 'cancel') out = await proj.cancelTask(a);
      else if (!a || a === 'list') out = proj.listProjectsText();
      else if (a === 'new') out = proj.newProject(b, c, d);
      else if (a === 'draft') out = proj.newProject(b, c, d, true);
      else if (a === 'pause') out = proj.pauseProject(b);
      else if (a === 'resume') out = proj.resumeProject(b);
      else if (a === 'done') out = proj.doneProject(b);
      else if (a === 'cancel') out = proj.cancelProject(b);
      else if (a === 'approve') out = proj.approveProject(b);
      else
        throw new Error(
          'usage: dispatch.mjs project [list | new|draft <name> <ID> [priority] | pause|resume|done|cancel|approve <id>]',
        );
      console.log(out);
    } catch (e) {
      console.error(errMessage(e));
      process.exit(2);
    }
    return;
  }
  if (cmd === 'idea') {
    try {
      console.log(runIdea(CONTROL, process.argv.slice(3)));
    } catch (e) {
      console.error(errMessage(e));
      process.exit(2);
    }
    return;
  }
  if (cmd === 'task') {
    try {
      const sub = process.argv[3];
      if (sub === 'retry' || sub === 'unblock') {
        const args = process.argv.slice(4);
        const resetRounds = args.includes('--reset-rounds');
        const ri = args.indexOf('--reason');
        const reason = ri >= 0 ? args[ri + 1] : undefined;
        const skip = new Set(['--reset-rounds', '--keep-branch', '--all', '--reason', reason]);
        const task = args.find((a) => !skip.has(a));
        const usage =
          'usage: dispatch.mjs task retry <task> [--reset-rounds] [--keep-branch] | --all --reason <blocked_reason>';
        if (args.includes('--all') && task) throw new Error(`--all takes no <task> (got ${task}); ${usage}`);
        if (args.includes('--all')) console.log(proj.retryAll(reason, { resetRounds }));
        else if (!task) throw new Error(usage);
        else console.log(proj.retryTask(task, { resetRounds }));
        return;
      }
      if (sub === 'add') {
        console.log(taskAdd(process.argv.slice(4), CONTROL, () => fs.readFileSync(0, 'utf8')));
        return;
      }
      if (sub === 'set') {
        console.log(proj.setTaskFields(process.argv[4], process.argv.slice(5)));
        return;
      }
      if (sub === 'push') {
        const args = process.argv.slice(4);
        const rest = args.filter((a) => a !== '--lease');
        if (rest.length !== 1) throw new Error('usage: dispatch.mjs task push <task> [--lease]');
        console.log(proj.pushTask(rest[0], { lease: args.includes('--lease') }));
        return;
      }
      if (sub === 'merge') {
        if (process.argv.length !== 5) throw new Error('usage: dispatch.mjs task merge <task>');
        console.log(await releaseTask(process.argv[4], loadConfig()));
        return;
      }
      if (sub === 'review') {
        console.log(proj.requeueReview(process.argv[4]));
        return;
      }
      if (sub === 'show' || sub === 'logs') {
        const args = process.argv.slice(4);
        const json = args.includes('--json');
        const all = args.includes('--all');
        const ki = args.indexOf('--kind');
        const kind = ki >= 0 ? args[ki + 1] : undefined;
        const rest = args.filter((a, i) => !['--json', '--all', '--kind'].includes(a) && !(ki >= 0 && i === ki + 1));
        if (rest.length !== 1 || (ki >= 0 && !kind))
          throw new Error(
            sub === 'show'
              ? 'usage: dispatch.mjs task show <task> [--json]'
              : 'usage: dispatch.mjs task logs <task> [--kind builder|review|resolve] [--all] [--json]',
          );
        if (sub === 'show') {
          const s = showTask(rest[0]);
          console.log(json ? JSON.stringify(s, null, 2) : formatShow(s));
        } else {
          const l = taskLogs(rest[0], { kind, all });
          console.log(json ? JSON.stringify(l, null, 2) : formatLogs(l.entries, l.failed));
        }
        return;
      }
      if (sub !== 'done')
        throw new Error(
          'usage: dispatch.mjs task done <task> | add (--project <p> | --adhoc) --file <draft.md> | set <task> key=value... | review <task> | push <task> [--lease] | show <task> | logs <task> | retry <task> [--reset-rounds] [--keep-branch] | retry --all --reason <r>',
        );
      console.log(doneHumanTask(process.argv[4]));
    } catch (e) {
      console.error(errMessage(e));
      process.exit(2);
    }
    return;
  }
  if (cmd === 'history') {
    try {
      console.log(history(process.argv[3]));
    } catch (e) {
      console.error(errMessage(e));
      process.exit(2);
    }
    return;
  }
  if (cmd === 'trace') {
    try {
      const args = process.argv.slice(3);
      const json = args.includes('--json');
      const rest = args.filter((a) => a !== '--json');
      if (rest.length !== 1) throw new Error('usage: dispatch.mjs trace <task> [--json]');
      const tr = await traceOf(rest[0]);
      console.log(json ? JSON.stringify(tr, null, 2) : formatTrace(tr));
    } catch (e) {
      console.error(errMessage(e));
      process.exit(2);
    }
    return;
  }
  if (cmd === 'cost') {
    try {
      console.log(costReport(process.argv.slice(3)));
    } catch (e) {
      console.error(errMessage(e));
      process.exit(2);
    }
    return;
  }
  if (cmd === 'eta') {
    try {
      console.log(etaReport(process.argv.slice(3)));
    } catch (e) {
      console.error(errMessage(e));
      process.exit(2);
    }
    return;
  }
  if (cmd === 'resolve') {
    try {
      console.log(await resolveNow(process.argv[3], loadConfig()));
    } catch (e) {
      console.error(errMessage(e));
      process.exit(2);
    }
    return;
  }
  if (cmd === 'stop') {
    const h = lockHolder();
    console.log(h ? requestStop(h) : 'dispatcher not running');
    return;
  }
  if (cmd === 'start' || cmd === 'restart') {
    const problem = formatProblem(CONTROL);
    if (problem) {
      console.error(problem);
      process.exit(1);
    }
    if (cmd === 'start') {
      const h = lockHolder();
      if (h) {
        console.log(`dispatcher already running (pid ${h.pid})`);
        return;
      }
      console.log(`dispatcher started (pid ${startDetached()})`);
      return;
    }
    const wi = process.argv.indexOf('--wait');
    const waitS = wi > 0 ? Number(process.argv[wi + 1]) : 30;
    if (!Number.isFinite(waitS) || waitS < 0) {
      console.error('usage: dispatch.mjs restart [--wait <seconds>]');
      process.exit(2);
    }
    const r = await restartDispatcher(waitS * 1000);
    (r.ok ? console.log : console.error)(r.message);
    process.exit(r.ok ? 0 : 1);
  }
  if (cmd === 'update-plugin') {
    const wi = process.argv.indexOf('--wait');
    const waitS = wi > 0 ? Number(process.argv[wi + 1]) : 300;
    if (!Number.isFinite(waitS) || waitS < 0) {
      console.error('usage: dispatch.mjs update-plugin [--dry-run] [--wait <seconds>]');
      process.exit(2);
    }
    const r = await updatePlugin(
      pluginDeps({
        pluginRoot: ROOT,
        liveAgents,
        running: () => lockHolder() !== null,
        paused: () => loadConfig().dispatcher.paused === true,
      }),
      { dryRun: process.argv.includes('--dry-run'), waitSeconds: waitS, pluginRoot: ROOT, node: process.execPath },
    );
    (r.ok ? console.log : console.error)(r.message);
    process.exit(r.ok ? 0 : 1);
  }
  const problem = formatProblem(CONTROL);
  if (problem) {
    console.error(problem);
    process.exit(1);
  }
  if (cmd === 'dry-run') {
    const r = await pass(loadConfig(), true);
    console.log(r.length ? r.join('\n') : 'nothing to do');
    return;
  }
  if (cmd !== 'run' && cmd !== 'once') {
    console.error(usageLine());
    process.exit(2);
  }
  acquireLock();
  enableHeartbeat();
  migrateState();
  log(`dispatcher started (pid ${process.pid}, ${cmd})`);
  let updater: ReturnType<typeof createUpdater> | null = null;
  if (cmd === 'run') {
    try {
      updater = createUpdater(
        realDeps({
          pluginRoot: ROOT,
          liveAgents,
          releaseLock: () => fs.rmSync(LOCK, { force: true }),
          logFile: path.join(STATE, 'dispatcher.log'),
          restartFile: RESTART_FILE,
          log,
        }),
      );
    } catch (e) {
      log(`self-update disabled: ${errMessage(e)}`);
    }
  }
  let failures = 0;
  let seenWaiting: ReadonlySet<string> = new Set();
  for (;;) {
    beat();
    let cfg = loadConfig();
    // a new plugin version or dist/: drain (no new agents), then restart onto the new code
    if (updater && (await updater.step()).hold) cfg = { ...cfg, dispatcher: { ...cfg.dispatcher, paused: true } };
    const o = await guardedPass(
      () => pass(cfg, false, { shouldStop: () => fs.existsSync(STOP) }),
      failures,
      cfg.dispatcher.max_pass_failures,
      log,
    );
    failures = o.failures;
    // also runs for `once` and a dispatcher that did not just restart: removing a missing marker is harmless
    if (o.failures === 0) confirmRestart(RESTART_FILE); // the new code got through a pass
    const once = logOnce(o.lines, seenWaiting);
    seenWaiting = once.seen;
    for (const l of once.out) log(l);
    try {
      for (const l of pruneIfDue(cfg)) log(l);
    } catch (e) {
      log(`prune failed: ${errMessage(e)}`);
    }
    if (o.stop) process.exit(1);
    if (cmd === 'once') break;
    if (fs.existsSync(STOP)) {
      fs.rmSync(STOP, { force: true });
      log('stop requested; exiting');
      break;
    }
    if (exitWhenIdle(cfg, stillOpen)) {
      log('no todo, doing or review tasks left and dispatcher.exit_when_idle is set; exiting');
      break;
    }
    const stamp = cfgStamp(); // a config change (pause, resume, limits) is applied right away
    const end = Date.now() + Math.max(1, cfg.dispatcher.poll_interval_minutes) * 60e3;
    // wakes early when any agent (builder, reviewer, scout, resolver, planner) has finished
    // and at once on a stop file, a config edit or an agent record change (fs.watch); the 15 s step is the safety net
    fs.mkdirSync(STATE, { recursive: true });
    for (const k of AGENT_KINDS) fs.mkdirSync(path.join(STATE, k), { recursive: true });
    await sleepUntil(end, {
      beat,
      shouldWake: () => agentsReady() || fs.existsSync(STOP) || cfgStamp() !== stamp,
      watch: [STATE, path.dirname(CONFIG_FILE), ...AGENT_KINDS.map((k) => path.join(STATE, k))],
    });
  }
}

main().catch((e) => {
  console.error(`dispatcher failed: ${(e instanceof Error && e.stack) || errMessage(e)}`);
  process.exit(1);
});
