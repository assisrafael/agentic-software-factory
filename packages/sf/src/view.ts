// The dashboard's data and actions, shared by the terminal dashboard (watch.ts) and the
// Claude Code mod (mods/dispatcher-status), so both show the same thing.
//
//   node src/view.ts json     the view as JSON
//   node src/view.ts graph    the graph projection (.dispatcher/graph.json) as JSON
//   node src/view.ts pause | resume | start | stop      -> { "message": "..." }
//   node src/view.ts task <name | id prefix>             one task file, read-only -> DetailView or { "error" }
//   node src/view.ts done <task>                        close a human task (the sidebar's DONE button) -> { "message" }
//   node src/view.ts project <id | name>                 one project.md, the same shape
//
// Everything read from files is untrusted (agents write into them): control characters
// are stripped before anything leaves this module.

import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  HEARTBEAT_FRESH_S,
  fieldSpec,
  formatProblem,
  logRecords,
  parseReview,
  reviewCounts,
} from '@software-factory/core';
import type { LogRecord, ReviewRound } from '@software-factory/core';
import {
  ROOT,
  CONTROL,
  CONFIG_FILE,
  STATE,
  BEAT,
  listProjects,
  parseFrontmatter,
  fmtValue,
  PRIORITIES,
  listTasks,
  depRefs,
  resolveDep,
  readRecord,
  isAlive,
  loadConfig,
  liveAgentCounts,
  AGENT_KINDS,
  findTask,
  updateTask,
} from './lib.ts';
import type { Task, Project } from './lib.ts';
import type { Config, Priority, TaskPhase } from '@software-factory/core';
import { overlapMode, readFootprints, blockedBySync } from './overlap.ts';
import { phaseOf, phaseLabel, readPrStates } from './phase.ts';
import { projectSpend, projectLimit, projectUsdLimit, usd, spendBySubject, spendByDay } from './budget.ts';
import { readEventLines } from './prune.ts';
import {
  retryTask,
  requeueReview,
  cancelTask,
  approveProject,
  pauseProject,
  resumeProject,
  doneProject,
  setTaskFields,
} from './projects.ts';
import { resolveNow, releaseTask, isReleased } from './merge.ts';
import { historyOf } from './history.ts';
import { showTask, taskLogs, formatLogs } from './taskshow.ts';
import { activeHold, hhmm, limitHold } from './agents/run.ts';
import { readPassError, passErrorLine } from './passerror.ts';
import { restartFailure } from './selfupdate.ts';
import { taskAdd } from './task-add.ts';
import { currentGraph, readGraphFile } from './graph.ts';
import { formatTrace, traceOf } from './trace.ts';
import { isHuman, CHECK_RESULTS, NOT_ALLOWED, doneHumanTask } from './human.ts';

const STOP = path.join(STATE, 'stop');
const USAGE = path.join(STATE, 'usage.json');
const USAGE_FRESH_MS = 2 * 3600 * 1000;

export interface UsageLimit {
  kind: string;
  percentUsed: number;
  resetsAt: string;
}
/** The plan-usage reading the sidebar hook last stored (`view usage <json>`); none once it is older than two hours. */
export function readUsage(now = Date.now()): UsageLimit[] {
  try {
    const u = JSON.parse(fs.readFileSync(USAGE, 'utf8'));
    if (typeof u.at !== 'number' || now - u.at > USAGE_FRESH_MS || !Array.isArray(u.limits)) return [];
    return u.limits.filter((l: UsageLimit) => l && typeof l.percentUsed === 'number');
  } catch {
    return [];
  }
}
/** Stores the reading the hook sends; an empty list removes it. */
export function saveUsage(raw: string | undefined): string {
  try {
    const limits = JSON.parse(raw ?? '[]');
    if (!Array.isArray(limits) || limits.length === 0) fs.rmSync(USAGE, { force: true });
    else fs.writeFileSync(USAGE, JSON.stringify({ at: Date.now(), limits }));
    return 'ok';
  } catch (e) {
    return clean((e as Error).message);
  }
}
const LOG = path.join(STATE, 'dispatcher.log');
export const clean = (s: unknown): string => String(s ?? '').replace(/[\x00-\x1f\x7f]/g, '');
const short = (n: string) => (/^\d+/.exec(n) || [n])[0];

// 'agents 2/3 · 1 builder · 1 resolver': running agent processes of every kind against the slot limit.
const KIND: Record<string, string> = {
  builders: 'builder',
  reviewers: 'reviewer',
  scouts: 'scout',
  resolvers: 'resolver',
  planners: 'planner',
};
export const agentsLine = (v: { agents?: Record<string, number>; maxAgents: string }): string => {
  const a: Record<string, number> = v.agents ?? { total: 0 };
  const parts = Object.entries(KIND)
    .filter(([k]) => (a[k] ?? 0) > 0)
    .map(([k, w]) => `${a[k]} ${w}${(a[k] ?? 0) > 1 ? 's' : ''}`);
  return [`agents ${a.total}/${v.maxAgents}`, ...parts].join(' · ');
};
export const age = (s: number): string =>
  s < 60
    ? `${Math.floor(s)}s`
    : s < 3600
      ? `${Math.floor(s / 60)}m`
      : `${Math.floor(s / 3600)}h${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m`;
export const kf = (n: number): string =>
  n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : `${n}`;
export const fit = (t: string, w: number): string => (t.length > w ? `${t.slice(0, Math.max(1, w - 1))}…` : t);

const readText = (f: string): string => {
  try {
    return fs.readFileSync(f, 'utf8');
  } catch {
    return '';
  }
};

/** The last `bytes` of a file (whole file if smaller), cut at a line start: the view never reads a large log whole. */
export const readTail = (f: string, bytes = 64 * 1024): string => {
  let fd: number | undefined;
  try {
    fd = fs.openSync(f, 'r');
    const size = fs.fstatSync(fd).size;
    const start = Math.max(0, size - bytes);
    const buf = Buffer.alloc(size - start);
    fs.readSync(fd, buf, 0, buf.length, start);
    const text = buf.toString('utf8');
    return start > 0 ? text.slice(text.indexOf('\n') + 1) : text;
  } catch {
    return '';
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
};

interface Row {
  name: string;
  project: string;
  status: string;
  /** what the task is waiting for (core's taskPhase) */
  phase: string;
  /** what the table's stage column shows: `you` for a ready human task, else the status */
  stage: string;
  /** 'human' | 'agent' */
  assignee: string;
  rank: number;
  conflict: string;
  humanMerge: string;
  verdict: string;
  merge: string;
  overlap: string;
  unmet: string;
  last: string;
  blockedReason: string;
  info: string;
  stats: string;
  workSeconds: number;
  /** the task's `## Review` parsed into rounds with their findings (for the sidebar overlay) */
  review: { mustFix: number; nits: number; rounds: ReviewRound[] };
  /** the `assumption:` and `decision:` lines of the task's `## Log`, with their timestamps */
  records: LogRecord[];
}
interface Metric {
  work: number;
  turns: number;
  in: number;
  out: number;
  usd: number;
}

function metricsByTask() {
  // name, status, work_ms, review_ms, turns, tokens_in, tokens_out, ... (metrics.ts renderTsv)
  const by = new Map<string, Metric>();
  const total = { work: 0, turns: 0, in: 0, out: 0, usd: 0 };
  for (const l of readText(path.join(STATE, 'metrics.tsv')).split('\n')) {
    const f = l.split('\t');
    if (f.length < 7) continue;
    const m = {
      work: Number(f[2]) + Number(f[3]),
      turns: Number(f[4]),
      in: Number(f[5]),
      out: Number(f[6]),
      usd: Number(f[12]) || 0,
    };
    by.set(clean(f[0]), m);
    total.work += m.work;
    total.turns += m.turns;
    total.in += m.in;
    total.out += m.out;
    total.usd += m.usd;
  }
  return { by, total };
}

function recordsOf(file: string): LogRecord[] {
  try {
    return logRecords(fs.readFileSync(file, 'utf8')).map((r) => ({ ...r, text: clean(r.text) }));
  } catch {
    return [];
  }
}

function timelineOf(name: string, file: string) {
  try {
    return historyOf(name, fs.readFileSync(file, 'utf8'))
      .slice(-100)
      .map((i) => ({ at: i.at, source: i.source, text: clean(i.text).slice(0, 300) }));
  } catch {
    return [];
  }
}

function reviewOf(file: string): Row['review'] {
  const rounds = (() => {
    try {
      return parseReview(fs.readFileSync(file, 'utf8'));
    } catch {
      return [];
    }
  })();
  const c = reviewCounts(rounds);
  return { mustFix: c.mustFix, nits: c.nits, rounds };
}

// How long the project's planner has been running, e.g. '3m', or '' when none is.
function planningFor(name: string, now: number): string {
  const r = readRecord('planners', name);
  return r && r.started && isAlive(r) ? age(Math.floor((now - r.started) / 1000)) : '';
}

// The state of a task as one line (without the token stats, which the renderer adds when wide).
// The merge mode that applies to a task: its own `merge:`, else its project's, else `merge.mode` in config.yml (as merge.ts decides).
const mergeMode = (t: Task, cfg: Config): string => String(t.fm.merge ?? t.project?.fm.merge ?? cfg.merge.mode);

function describe(t: Task, p: TaskPhase, now: number, mtime: number, cfg: Config): string | null {
  const fm = t.fm;
  const a = age((now - mtime) / 1000);
  const started = (kind: string): number | null => {
    const r = readRecord(kind, t.name);
    return r && r.started ? Math.floor((now - r.started) / 1000) : null;
  };
  switch (p.phase) {
    case 'building': {
      const run = started('builders') ?? started('workers');
      const s = run != null ? `working ${age(run)}` : 'starting';
      return fm.rework_round ? `rework ${fm.rework_round} · ${s}` : s;
    }
    case 'reviewing': {
      const run = started('reviewers');
      return run != null ? `reviewing ${age(run)}` : 'reviewing';
    }
    case 'approved_waiting_merge':
      return mergeMode(t, cfg) !== 'auto' ? `approved · held for you · ${a}` : `approved · merging · ${a}`;
    case 'rework_queued':
      return fm.status === 'review'
        ? `rework queued · ${a}`
        : p.reason === 'ci'
          ? phaseLabel(p)
          : `${p.reason === 'human' ? '✎ feedback · ' : ''}rework ${fm.rework_round} queued`;
    case 'awaiting_ci':
      return `awaiting CI · ${a}`;
    case 'awaiting_review':
      return fm.review_verdict === 'failed' ? `review failed · ${a}` : `awaiting review · ${a}`;
    case 'resolving':
      return `⚠ ${phaseLabel(p)}`;
    case 'done':
      return null;
    default:
      return phaseLabel(p);
  }
}

export function buildView(now = Date.now()) {
  const cfg = loadConfig();
  const beat = Number(readText(BEAT).trim());
  const heartbeatAge = Number.isFinite(beat) && beat > 0 ? Math.floor(now / 1000 - beat) : -1;
  const running = heartbeatAge >= 0 && heartbeatAge <= HEARTBEAT_FRESH_S;
  const paused = cfg.dispatcher.paused === true;
  const { by, total } = metricsByTask();
  const agentCounts = liveAgentCounts();

  const tasks = listTasks();
  const prStates = readPrStates();
  const inflight = readFootprints(); // written by the pass: no git calls per poll
  const logOf = (t: Task): string => {
    let sec = '';
    let last = '';
    for (const line of readText(t.file).split('\n')) {
      if (line.startsWith('## ')) sec = line;
      else if (sec === '## Log' && line.startsWith('- ')) last = line;
    }
    return clean(last.replace(/^- [0-9-]+ [0-9:]+ /, ''));
  };

  let checkResults: Record<string, string> = {};
  try {
    checkResults = JSON.parse(readText(CHECK_RESULTS));
  } catch {
    /* none yet */
  }
  const humanLines: { name: string; text: string }[] = [];
  const RANK: Record<string, number> = { doing: 1, review: 2, blocked: 3, todo: 4, done: 6, cancelled: 7 };
  const rows: Row[] = tasks
    .map((t): Row => {
      const st = String(t.fm.status ?? '');
      const unmet = depRefs(t)
        .filter((d) => resolveDep(tasks, d)?.fm.status !== 'done')
        .map(short)
        .join(',');
      let mtime = 0;
      try {
        mtime = fs.statSync(t.file).mtimeMs;
      } catch {
        /* gone */
      }
      const m = by.get(t.name);
      const last = logOf(t);
      const ph = phaseOf(t, { tasks, cfg, prStates, inflight, now });
      let info = describe(t, ph, now, mtime, cfg);
      if (ph.phase === 'blocked')
        info = `! ${t.fm.blocked_reason ? `[${clean(String(t.fm.blocked_reason))}] ` : ''}${t.fm.blocked_detail ? clean(String(t.fm.blocked_detail)) : last}`;
      else if (st === 'todo' && t.project && t.project.status === 'paused') info = 'project paused';
      else if (ph.phase === 'done') info = m && m.work > 0 ? `took ${age(m.work / 1000)}` : '';
      else if (info == null) info = st;
      // `overlap off` set on the task or its project (not just the global setting) is worth showing.
      const overlap = overlapMode(t, cfg);
      if (
        overlap === 'off' &&
        (t.fm.overlap != null || t.project?.fm.overlap != null) &&
        st !== 'done' &&
        st !== 'cancelled'
      )
        info = info ? `${info} · overlap off` : 'overlap off';
      // An approved task whose PR GitHub reported as conflicting (see taskPhase).
      const conflict = ph.phase === 'resolving' ? (ph.resolverRunning ? 'resolving' : 'conflicts') : '';
      // A human task whose dependencies are met is the person's turn: its own stage, and a line in the attention list.
      const yours = ph.phase === 'human_step';
      if (yours) {
        const id = (/^[A-Za-z]+-\d+/.exec(t.name) || [t.name])[0];
        const failing = t.fm.check && t.name in checkResults ? checkResults[t.name] : undefined;
        humanLines.push({
          name: t.name,
          text: clean(
            `${id} needs you: ${t.title || t.name} · /sf:task:done ${id}${t.fm.check ? ` · check: ${String(t.fm.check)}` : ''}${failing === NOT_ALLOWED ? ` · ${failing}` : failing != null ? ` · check failing${failing ? `: ${failing}` : ''}` : ''}`,
          ),
        });
        info = t.project && t.project.status === 'paused' ? 'project paused' : 'your turn';
      }
      return {
        name: clean(t.name),
        project: t.project ? clean(t.project.id) : '',
        status: st,
        phase: ph.phase,
        stage: yours ? 'you' : st,
        assignee: isHuman(t) ? 'human' : 'agent',
        rank: yours ? 0 : st === 'todo' && unmet ? 5 : (RANK[st] ?? 9),
        conflict,
        humanMerge: clean(String(t.fm.human_merge ?? '')),
        verdict: clean(t.fm.review_verdict ?? ''),
        merge: clean(mergeMode(t, cfg)),
        overlap,
        unmet,
        last: st === 'blocked' && t.fm.blocked_detail ? clean(String(t.fm.blocked_detail)) : last,
        blockedReason: st === 'blocked' ? clean(String(t.fm.blocked_reason ?? '')) : '',
        info: clean(info),
        stats: m && m.turns > 0 ? `${m.turns}t ${usd(m.usd)}` : '',
        workSeconds: m ? m.work / 1000 : 0,
        review: reviewOf(t.file),
        records: recordsOf(t.file),
      };
    })
    .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));

  const logText = readTail(LOG);
  const logLinesAll = logText.split('\n');
  const logTail = logLinesAll
    .filter((l) => l.trim())
    .slice(-7)
    .map(clean);

  // Needs you / notes.
  const attention: string[] = [];
  const attentionItems: AttentionItem[] = [];
  const addAttention = (
    text: string,
    action: AttentionAction,
    target = '',
    kind: 'task' | 'project' | '' = target ? 'task' : '',
    front = false,
  ) => {
    const pr = kind === 'task' ? clean(String(tasks.find((t) => t.name === target)?.fm.pr ?? '')) : '';
    const item = { text, action, kind, target, pr };
    if (front) {
      attention.unshift(text);
      attentionItems.unshift(item);
    } else {
      attention.push(text);
      attentionItems.push(item);
    }
  };
  for (const h of humanLines) addAttention(h.text, 'do', h.name);
  const notes = [];
  for (const r of rows) {
    if (r.status === 'blocked')
      addAttention(`${r.name} blocked${r.blockedReason ? ` (${r.blockedReason})` : ''}: ${r.last}`, 'unblock', r.name);
    if (r.status !== 'review') continue;
    if (r.verdict === 'approved' && r.humanMerge)
      addAttention(`${r.name} approved, touches protected paths (${r.humanMerge}): merge it by hand`, 'merge', r.name);
    else if (r.verdict === 'approved' && r.merge !== 'auto')
      addAttention(`${r.name} approved, held for you: merge it by hand`, 'merge', r.name);
    else if (/not pushed, needs a person: run `task push /.test(r.last))
      addAttention(
        `${r.name}: PR head was not written by the factory; ${r.last.replace(/^.*needs a person: /, '')}`,
        'review',
        r.name,
      );
    else if (r.verdict === 'failed')
      addAttention(`${r.name}: review failed, read its ## Review and Log`, 'review', r.name);
    else if (r.verdict === 'approved') {
      const mine = logLinesAll
        .filter((l) => l.includes(`${r.name}:`))
        .slice(-4)
        .map(clean);
      let streak = 0;
      for (const l of mine) streak = l.includes('waiting to merge') ? streak + 1 : 0;
      const why = (mine[mine.length - 1] || '').split('waiting to merge: ')[1] ?? '';
      if (streak >= 2) addAttention(`${r.name} approved, still cannot merge: ${why}`, 'merge', r.name);
      else if (streak === 1) notes.push(`${r.name} approved, merge waiting (retries next pass): ${why}`);
    }
  }
  for (const a of ciHealAlerts(
    parseEvents(readEventLines().lines.join('\n')),
    rows,
    typeof now === 'number' ? now : Date.now(),
  ))
    addAttention(a.text, 'review', a.task);
  const active = rows.filter(
    (r) => r.status === 'doing' || r.status === 'review' || (r.status === 'todo' && !r.unmet),
  ).length;
  const hold = activeHold(cfg);
  if (hold) addAttention(`${hold.why}: no new agents until ${hhmm(hold.until ?? 0)}`, 'dispatcher');
  const passError = readPassError();
  if (passError) addAttention(passErrorLine(passError), 'dispatcher', '', '', true);
  const restartFailed = restartFailure(path.join(STATE, 'restart.json'), LOG, running, now);
  if (restartFailed) addAttention(clean(restartFailed.join(' | ')), 'dispatcher', '', '', true);
  if (paused) addAttention('dispatcher is paused (dispatcher.paused in config.yml)', 'dispatcher');
  else if (!running && active > 0) addAttention('dispatcher is not running, work is waiting', 'dispatcher');

  // The overall bar counts open work only: tasks of active, paused, draft or planning projects, plus ad hoc tasks.
  const openProjects = new Set(
    listProjects()
      .filter((p) => ['active', 'paused', 'draft', 'planning'].includes(p.status))
      .map((p) => p.id),
  );
  const openRows = rows.filter((r) => !r.project || openProjects.has(r.project));
  const n = (s: string) => openRows.filter((r) => r.status === s).length;
  const tally = (rs: Row[]) => {
    const c = (s: string) => rs.filter((r) => r.status === s).length;
    return {
      total: rs.length - c('cancelled'),
      doing: c('doing'),
      review: c('review'),
      blocked: c('blocked'),
      todo: c('todo'),
      done: c('done'),
      cancelled: c('cancelled'),
    };
  };
  const byDay = spendByDay();
  const days = (id: string) =>
    [...(byDay.get(id) ?? [])].sort(([a], [b]) => a.localeCompare(b)).map(([day, dollars]) => ({ day, usd: dollars }));
  const costOf = (id: string, maxUsd: number | null) => {
    const perDay = days(id);
    const spend = perDay.reduce((a, d) => a + d.usd, 0);
    return {
      usd: spend,
      maxUsd,
      remaining: maxUsd == null ? null : Math.max(0, maxUsd - spend),
      share: maxUsd == null ? null : spend / maxUsd,
      perDay,
    };
  };
  const projects = listProjects()
    .map((p) => ({
      cost: costOf(p.id, projectUsdLimit(p, cfg.budget.default_max_usd)),
      id: clean(p.id),
      name: clean(p.name),
      status: clean(p.status),
      priority: p.priority as Priority | '',
      planning: planningFor(p.name, now),
      counts: tally(rows.filter((r) => r.project === p.id)),
      workSeconds: rows.filter((r) => r.project === p.id).reduce((a, r) => a + r.workSeconds, 0),
    }))
    // highest priority first (critical, high, medium, low), then by name; the ad hoc row is added last
    .sort(
      (a, b) =>
        PRIORITIES.indexOf(b.priority as Priority) - PRIORITIES.indexOf(a.priority as Priority) ||
        a.name.localeCompare(b.name),
    );
  // An active project whose tasks are all done (cancelled ones aside, at least one done) is ready to close; never closed automatically.
  const ready = projects.filter((p) => p.status === 'active' && p.counts.total > 0 && p.counts.done === p.counts.total);
  const spent = projectSpend();
  for (const p of listProjects()) {
    const usdLimit = projectUsdLimit(p, cfg.budget.default_max_usd);
    const dollars = spent.get(p.id)?.usd ?? 0;
    if (p.status === 'paused' && usdLimit != null && dollars >= usdLimit)
      addAttention(
        `${clean(p.name)} paused: dollar budget reached (${usd(dollars)} of ${usd(usdLimit)}); raise max_usd in its project.md, then /sf:project:resume ${clean(p.id)}`,
        'resume',
        p.id,
        'project',
      );
    const limit = projectLimit(p, cfg.budget.default_max_tokens);
    const n = spent.get(p.id)?.tokens ?? 0;
    if (p.status === 'paused' && limit != null && n >= limit)
      addAttention(
        `${clean(p.name)} paused: token budget reached (${n} of ${limit}); raise max_tokens in its project.md, then /sf:project:resume ${clean(p.id)}`,
        'resume',
        p.id,
        'project',
      );
  }
  // Folded into one line after the blocked and failing items, so it never crowds them out.
  if (ready.length === 1) {
    const p = ready[0] as (typeof ready)[number];
    addAttention(`${p.name} complete: close it with /sf:project:done ${p.id}`, 'close', p.id, 'project');
  } else if (ready.length > 1)
    addAttention(`${ready.length} projects ready to close: ${ready.map((p) => p.id).join(', ')}`, 'close');
  const adhoc = rows.filter((r) => !r.project);
  if (adhoc.length)
    projects.push({
      cost: costOf('', null),
      id: '',
      name: 'ad hoc',
      status: 'active',
      priority: '' as Priority | '',
      planning: '',
      counts: tally(adhoc),
      workSeconds: adhoc.reduce((a, r) => a + r.workSeconds, 0),
    });
  const reviewing = rows.filter((r) => r.status === 'review' && r.verdict === 'pending').length;
  // PRs a reviewer approved that wait for a person: merge: manual, or protected paths matched (human_merge).
  const heldPrs = rows
    .filter((r) => r.status === 'review' && r.verdict === 'approved' && (r.humanMerge || r.merge !== 'auto'))
    .map((r) => {
      const t = tasks.find((x) => x.name === r.name);
      const fm = (t?.fm ?? {}) as Record<string, unknown>;
      return {
        task: r.name,
        project: r.project,
        pr: clean(String(fm.pr ?? '')),
        ci: clean(String(fm.ci_state ?? '')),
        verdict: r.verdict,
        why: r.humanMerge ? 'protected path' : 'merge: manual',
        paths: r.humanMerge,
        queued: isReleased(r.name),
      };
    });
  const usageHold = limitHold();
  return {
    at: now,
    usageLimits: readUsage(now),
    usageHold: usageHold ? hhmm(usageHold.until) : '',
    running,
    paused,
    heartbeatAge,
    maxAgents: String(cfg.dispatcher.max_parallel_workers ?? '?'),
    builders: rows.filter((r) => r.status === 'doing').length,
    reviewers: reviewing,
    agents: { ...agentCounts, total: Object.values(agentCounts).reduce((a, b) => a + b, 0) },
    counts: {
      total: openRows.length - n('cancelled'),
      cancelled: n('cancelled'),
      doing: n('doing'),
      review: n('review'),
      blocked: n('blocked'),
      todo: n('todo'),
      done: n('done'),
    },
    projects,
    rows,
    heldPrs,
    weekly: weeklySummary(
      parseEvents(readEventLines().lines.join('\n')),
      new Map([
        ...tasks.filter((t) => t.project).map((t): [string, string] => [t.name, (t.project as { id: string }).id]),
        ...listProjects().map((p): [string, string] => [p.name, p.id]),
      ]),
      typeof now === 'number' ? now : Date.now(),
    ),
    attention,
    attentionItems,
    notes,
    logTail,
    totals:
      total.turns > 0 ? `total ${total.turns}t · ${usd(total.usd)} · ${Math.floor(total.work / 60000)}m work` : '',
  };
}

// ---------------------------------------------------------------- details (read-only)

const MAX_BODY = 200 * 1024;
// Like clean(), but a body keeps its line breaks and tabs.
const cleanBody = (s: string): string => s.replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '').replace(/\r\n?/g, '\n');

/** One thing worth telling the person about. `key` is stable, so a key seen once never fires again. */
export type AttentionAction = 'merge' | 'review' | 'close' | 'do' | 'unblock' | 'resume' | 'dispatcher';
/** One attention line with the action it asks for and what opens it (a task, a project, or nothing). */
export interface AttentionItem {
  text: string;
  action: AttentionAction;
  kind: 'task' | 'project' | '';
  target: string;
  pr: string;
}

export interface Notification {
  key: string;
  kind: 'blocked' | 'review' | 'human';
  task: string;
  /** the toast text */
  message: string;
  /** the sidebar entry's text, without its age */
  alert: string;
  /** one sidebar entry per task and kind: a newer event replaces the older one */
  alertKey: string;
  /** when the event happened (ms) */
  at: number;
}

/** The slice of a snapshot row that notifications read. */
export type NotifyRow = Pick<Row, 'name' | 'stage' | 'assignee'> & Partial<Pick<Row, 'verdict' | 'status'>>;

/** A task's short id: `ASY-0017` of `ASY-0017-some-slug`. */
export const shortId = (name: string): string => /^[A-Za-z][A-Za-z0-9]*-\d+/.exec(name)?.[0] ?? name;

/** The sidebar text of a finished review, from the task's `review_verdict`. */
export function reviewAlert(task: string, verdict: string): string {
  const id = shortId(task);
  if (verdict === 'approved') return `✓ ${id} approved`;
  if (verdict === 'changes_requested') return `✎ ${id} changes requested`;
  if (verdict === 'failed') return `✗ ${id} review failed`;
  return `${id} review finished`;
}

/** How long a sidebar alert stays, and whether a task's status has moved on past what the alert said. */
export const ALERT_TTL_MS = 3600000;
export const movedOn = (status: string | undefined): boolean =>
  status === 'done' || status === 'cancelled' || status === 'merged';

/** The automatic CI heal events (`ci_verdict`, `ci_heal_rerun`, `ci_heal_fix_filed`, `ci_heal_waiting`, `ci_heal_retry`). */
export const CI_HEAL_EVENTS = ['ci_verdict', 'ci_heal_rerun', 'ci_heal_fix_filed', 'ci_heal_waiting', 'ci_heal_retry'];

/** One display line for a CI heal event, or null for any other event. */
export function ciHealLine(e: Record<string, unknown>): string | null {
  const task = shortId(String(e.task));
  const sig = e.signature ? ` (${clean(String(e.signature))})` : '';
  switch (e.type) {
    case 'ci_verdict':
      return `CI verdict ${clean(String(e.verdict))} for ${task}: ${clean(String(e.why ?? ''))}`;
    case 'ci_heal_rerun':
      return `CI re-ran failed jobs of ${task} for free (${clean(String(e.verdict))}, re-run ${Number(e.rerun) || 1})`;
    case 'ci_heal_fix_filed':
      return `CI fix task filed for ${clean(String(e.for ?? task))}${sig}, mode ${clean(String(e.mode))}: ${task}`;
    case 'ci_heal_waiting':
      return `${task} waits on CI fix task ${clean(String(e.fix))}${sig}`;
    case 'ci_heal_retry':
      return `${task} retried once after CI fix task ${clean(String(e.fix))} was done${sig}`;
    default:
      return null;
  }
}

/** The latest CI heal action of each task within the alert window, unless the task has moved on. Newest last. */
export function ciHealAlerts(
  events: Record<string, unknown>[],
  rows: { name: string; status?: string }[],
  now: number,
): { task: string; text: string; at: number }[] {
  const latest = new Map<string, { task: string; text: string; at: number }>();
  for (const e of events) {
    if (!CI_HEAL_EVENTS.includes(String(e.type)) || now - (e.t as number) > ALERT_TTL_MS) continue;
    const text = ciHealLine(e);
    const task = String(e.type === 'ci_heal_fix_filed' && e.for ? e.for : e.task);
    if (!text || movedOn(rows.find((r) => r.name === task)?.status)) continue;
    latest.set(task, { task, text, at: e.t as number });
  }
  return [...latest.values()].sort((a, b) => a.at - b.at);
}

/** Parsed lines of the event file (`.dispatcher/events.jsonl`); torn or foreign lines are skipped. */
export function parseEvents(text: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const l of text.split('\n')) {
    if (!l) continue;
    try {
      const e = JSON.parse(l);
      if (e && typeof e === 'object' && typeof e.task === 'string' && typeof e.t === 'number') out.push(e);
    } catch {
      /* torn line */
    }
  }
  return out;
}

/**
 * Notifications from the event file (a task went blocked, a review finished) and from the diff between consecutive
 * snapshots (a human task became yours). The first `next()` call only records what already exists and returns
 * nothing; later calls return each key once.
 */
export function createNotifier() {
  const seen = new Set<string>();
  let primed = false;
  let prevYours = new Set<string>();
  const turns = new Map<string, number>(); // how many times a human task became yours
  return {
    next(rows: NotifyRow[], events: Record<string, unknown>[]): Notification[] {
      const found: Notification[] = [];
      for (const e of events) {
        const task = String(e.task);
        if (e.type === 'status' && e.to === 'blocked')
          found.push({
            key: `blocked:${task}:${e.t}`,
            kind: 'blocked',
            task,
            message: `${task} is blocked`,
            alert: `${task} is blocked`,
            alertKey: `blocked:${task}`,
            at: e.t as number,
          });
        else if (e.type === 'reviewer_finished')
          found.push({
            key: `review:${task}:${e.t}`,
            kind: 'review',
            task,
            message: `review finished: ${task}`,
            alert: reviewAlert(task, rows.find((r) => r.name === task)?.verdict ?? ''),
            alertKey: `review:${task}`,
            at: e.t as number,
          });
      }
      const yours = new Set(rows.filter((r) => r.assignee === 'human' && r.stage === 'you').map((r) => r.name));
      for (const name of yours)
        if (!prevYours.has(name)) {
          const n = (turns.get(name) ?? 0) + 1;
          turns.set(name, n);
          found.push({
            key: `human:${name}:${n}`,
            kind: 'human',
            task: name,
            message: `${name} needs you`,
            alert: `${name} needs you`,
            alertKey: `human:${name}`,
            at: Date.now(),
          });
        }
      prevYours = yours;
      const out: Notification[] = [];
      for (const n of found) {
        if (!seen.has(n.key)) {
          seen.add(n.key);
          out.push(n);
        }
      }
      const first = !primed;
      primed = true;
      return first ? [] : out;
    },
  };
}

export interface WeekSummary {
  /** Monday of the week (UTC), YYYY-MM-DD */
  week: string;
  done: number;
  merged: number;
  usd: number;
  /** done tasks that were never sent back for rework (conflicts aside) */
  firstPass: number;
  /** firstPass / done, 0 when nothing was done */
  firstPassRate: number;
}
export interface DaySummary {
  /** UTC day, YYYY-MM-DD */
  day: string;
  done: number;
  usd: number;
}
export interface WeeklyTrend {
  /** weeks from the first event onward (leading empty weeks are dropped) */
  weeks: WeekSummary[];
  /** per project id ('' = ad hoc and unowned), dollars per week, aligned with `weeks` */
  costPerProject: { project: string; usd: number[] }[];
  /** days with activity, from the first event onward (the last 14), for a short history */
  days: DaySummary[];
  /** per project id, dollars per day, aligned with `days` */
  costPerProjectDay: { project: string; usd: number[] }[];
}

const DAY = 86400000;
const weekStart = (t: number): number => {
  const d = Math.floor(t / DAY) * DAY;
  return d - ((new Date(d).getUTCDay() + 6) % 7) * DAY; // back to Monday
};

/**
 * Weekly summary (tasks done, PRs merged, cost, first-pass approval rate) and cost per project per week, from the
 * event list. Covers up to `count` weeks ending with the one containing `now`, starting at the first week with an event.
 * `owner` maps an event subject (task or project name) to its project id.
 */
export function weeklySummary(
  events: Record<string, unknown>[],
  owner: Map<string, string>,
  now: number,
  count = 12,
): WeeklyTrend {
  const last = weekStart(now);
  const starts = Array.from({ length: count }, (_, i) => last - (count - 1 - i) * 7 * DAY);
  const idx = (t: number): number => starts.indexOf(weekStart(t));
  const weeks: WeekSummary[] = starts.map((s) => ({
    week: new Date(s).toISOString().slice(0, 10),
    done: 0,
    merged: 0,
    usd: 0,
    firstPass: 0,
    firstPassRate: 0,
  }));
  const reworked = new Set(events.filter((e) => e.type === 'sent_back' && e.reason !== 'conflict').map((e) => e.task));
  const perProject = new Map<string, number[]>();
  const dayMap = new Map<string, DaySummary>();
  const perProjectDay = new Map<string, Map<string, number>>();
  let first = Infinity;
  for (const e of events) {
    const t = e.t as number;
    const i = idx(t);
    if (i < 0) continue;
    first = Math.min(first, i);
    const w = weeks[i] as WeekSummary;
    const dk = new Date(t).toISOString().slice(0, 10);
    const d = (e.usage as { cost_usd?: unknown } | undefined)?.cost_usd;
    const hasCost = typeof d === 'number' && Number.isFinite(d);
    let ds = dayMap.get(dk);
    if (!ds && (e.type === 'done' || hasCost)) dayMap.set(dk, (ds = { day: dk, done: 0, usd: 0 }));
    if (e.type === 'done') {
      w.done++;
      if (ds) ds.done++;
      if (e.via === 'merged_by_dispatcher' || e.via === 'merged_by_person') w.merged++;
      if (!reworked.has(e.task)) w.firstPass++;
    }
    if (typeof d === 'number' && Number.isFinite(d)) {
      w.usd += d;
      if (ds) ds.usd += d;
      const id = owner.get(String(e.task)) ?? '';
      let a = perProject.get(id);
      if (!a) perProject.set(id, (a = starts.map(() => 0)));
      a[i] = (a[i] ?? 0) + d;
      let m = perProjectDay.get(id);
      if (!m) perProjectDay.set(id, (m = new Map()));
      m.set(dk, (m.get(dk) ?? 0) + d);
    }
  }
  for (const w of weeks) w.firstPassRate = w.done ? w.firstPass / w.done : 0;
  const from = Number.isFinite(first) ? first : weeks.length;
  const days = [...dayMap.values()].sort((a, b) => a.day.localeCompare(b.day)).slice(-14);
  const sorted = <T>(m: Map<string, T>) => [...m].sort(([a], [b]) => a.localeCompare(b));
  return {
    weeks: weeks.slice(from),
    costPerProject: sorted(perProject).map(([project, usd]) => ({ project, usd: usd.slice(from) })),
    days,
    costPerProjectDay: sorted(perProjectDay).map(([project, m]) => ({
      project,
      usd: days.map((d) => m.get(d.day) ?? 0),
    })),
  };
}

export interface TaskFacts {
  reason: string;
  detail: string;
  rounds: { rework: number; ci: number; conflict: number };
  retries: number;
  tokens: number;
  cost: number | null;
  lastRun: string;
  /** the last Review round: its number, verdict and findings; null when the task has no Review section */
  review: {
    round: number | null;
    verdict: string;
    findings: { severity: string; where: string; text: string }[];
  } | null;
  /** one entry per recorded agent run, oldest first (the last 20) */
  runs: { role: string; tokens: number; cost: number | null }[];
}

export const OVERLAY_ACTIONS = ['retry', 'review', 'resolve', 'cancel', 'merge', 'pr', 'lastrun'] as const;

const FINISHED = ['done', 'cancelled'];
const liveOf = (t: Task): string[] =>
  AGENT_KINDS.filter((k) => {
    const r = readRecord(k, t.name);
    return r && isAlive(r);
  }).map((k) => k.replace(/s$/, ''));

// Which overlay buttons apply to a task now; the actions themselves check again and refuse.
export function actionsOf(t: Task): string[] {
  const fm = t.fm as Record<string, unknown>;
  const st = String(fm.status ?? '');
  const out: string[] = [];
  const agentTask = !isHuman(t);
  const idle = liveOf(t).length === 0;
  if (agentTask && st === 'blocked' && idle) out.push('retry');
  if (st === 'review' && fm.review_verdict === 'failed' && idle) out.push('review');
  if (st === 'review' && fm.branch && fm.repo && idle) out.push('resolve');
  if (!FINISHED.includes(st) && idle) out.push('cancel');
  if (fm.pr) out.push('pr');
  if (!['todo', ''].includes(st) || fm.rework_round || fm.retries) out.push('lastrun');
  return out;
}

export const PROJECT_ACTIONS = ['approve', 'resume', 'pause', 'close'] as const;

// Which project actions apply to a status; the action itself checks again and refuses.
export function projectActionsOf(p: Project): string[] {
  switch (p.status) {
    case 'draft':
    case 'planning':
      return ['approve'];
    case 'active':
      return ['pause', 'close'];
    case 'paused':
      return ['resume', 'close'];
    default:
      return [];
  }
}

// Live agents working on a project: its planner or any agent of its tasks.
const liveOfProject = (p: Project): string[] => {
  const out: string[] = [];
  const pl = readRecord('planners', p.name);
  if (pl && isAlive(pl)) out.push('planner');
  for (const t of listTasks().filter((x: Task) => x.project?.id === p.id)) {
    const l = liveOf(t);
    if (l.length) out.push(`${t.name}: ${l.join(', ')}`);
  }
  return out;
};

function lastReviewOf(file: string): TaskFacts['review'] {
  try {
    const r = parseReview(fs.readFileSync(file, 'utf8')).at(-1);
    if (!r) return null;
    return {
      round: r.round,
      verdict: clean(r.verdict),
      findings: r.findings.slice(0, 30).map((f) => ({
        severity: f.severity,
        where: f.file ? clean(f.line ? `${f.file}:${f.line}` : f.file) : '',
        text: clean(f.text).replace(/\s+/g, ' ').slice(0, 300),
      })),
    };
  } catch {
    return null;
  }
}

// Tokens and cost of each agent run of a task, from the `*_finished` events (read-only).
function runsOf(name: string): TaskFacts['runs'] {
  const out: TaskFacts['runs'] = [];
  try {
    for (const l of readEventLines().lines) {
      let e: { task?: string; type?: string; usage?: { in?: number; out?: number; cost_usd?: number | null } };
      try {
        e = JSON.parse(l);
      } catch {
        continue;
      }
      if (e.task !== name || !e.usage || !String(e.type).endsWith('_finished')) continue;
      out.push({
        role: clean(
          String(e.type)
            .replace(/_finished$/, '')
            .replace('worker', 'builder'),
        ),
        tokens: (e.usage.in || 0) + (e.usage.out || 0),
        cost: typeof e.usage.cost_usd === 'number' ? e.usage.cost_usd : null,
      });
    }
  } catch {
    /* none */
  }
  return out.slice(-20);
}

export function factsOf(t: Task): TaskFacts {
  const fm = t.fm as Record<string, unknown>;
  const n = (k: string): number => Number(fm[k]) || 0;
  let lastRun = '';
  try {
    const s = showTask(t.name);
    const r = s.last_run;
    if (r)
      lastRun = clean(
        `${r.role}${r.is_error ? ' (error)' : ''}: ${(r.result ?? '').replace(/\s+/g, ' ').slice(0, 200)}`,
      );
  } catch {
    /* none */
  }
  const sp = spendBySubject().get(t.name);
  const blocked = fm.status === 'blocked';
  return {
    reason: blocked ? clean(fm.blocked_reason ?? '') : '',
    detail: blocked ? clean(fm.blocked_detail ?? '').slice(0, 300) : '',
    rounds: { rework: n('rework_round'), ci: n('ci_round'), conflict: n('conflict_round') },
    retries: n('retries'),
    tokens: sp?.tokens ?? 0,
    cost: sp && sp.usd > 0 ? sp.usd : null,
    lastRun,
    review: lastReviewOf(t.file),
    runs: runsOf(t.name),
  };
}

// Why a todo task is not running: unfinished dependencies, an overlap with an in-flight task, a paused project
// (and the budget that paused it). Read-only; the overlap comes from the footprints the pass wrote, no git calls.
export function waitsFor(t: Task, tasks: Task[], cfg: Config): string[] {
  if (t.fm.status !== 'todo') return [];
  const out: string[] = [];
  const unmet = depRefs(t).filter((d) => resolveDep(tasks, d)?.fm.status !== 'done');
  if (unmet.length) out.push(`dependencies not done: ${unmet.map((d) => clean(String(d))).join(', ')}`);
  const hold = blockedBySync(t, readFootprints(), cfg);
  if (hold) out.push(`overlaps ${clean(hold.by)} on ${clean(hold.on)}`);
  const p = t.project;
  if (p && p.status === 'paused') {
    const spent = projectSpend().get(p.id);
    const usdLimit = projectUsdLimit(p, cfg.budget.default_max_usd);
    const tokLimit = projectLimit(p, cfg.budget.default_max_tokens);
    const why =
      usdLimit != null && (spent?.usd ?? 0) >= usdLimit
        ? ` (dollar budget reached: ${usd(spent?.usd ?? 0)} of ${usd(usdLimit)})`
        : tokLimit != null && (spent?.tokens ?? 0) >= tokLimit
          ? ` (token budget reached: ${spent?.tokens ?? 0} of ${tokLimit})`
          : '';
    out.push(`project ${clean(p.id)} is paused${why}`);
  }
  return out;
}

type Detail =
  | {
      kind: 'task' | 'project';
      name: string;
      title: string;
      project: string;
      frontmatter: Record<string, string>;
      body: string;
      updated: number;
      /** tasks only: the DONE button shows (an open human task whose dependencies are done) */
      canDone?: boolean;
      /** tasks only: what the task is waiting for (taskPhase) */
      phase?: string;
      /** tasks only: what a todo task waits for (unfinished dependencies, overlap, paused project), [] otherwise */
      waitsFor?: string[];
      /** tasks only: the output line of a failing `check:`, '' when it passes or has none */
      checkFailing?: string;
      /** tasks only: the task's assumptions and decisions (from its Log) */
      records?: LogRecord[];
      /** tasks only: Log lines and events merged oldest first (the last 100) */
      timeline?: { at: number; source: 'event' | 'log'; text: string }[];
      /** tasks only: the facts row (blocked reason, rounds, retries, tokens, cost, last agent run) */
      facts?: TaskFacts;
      /** tasks only: the overlay buttons that apply now (retry, review, resolve, cancel, pr, lastrun) */
      actions?: string[];
      /** projects only: the actions that apply to its status (approve, resume, pause, close) */
      projectActions?: string[];
    }
  | { error: string };

function detail(kind: 'task' | 'project', name: string, title: string, project: string, file: string): Detail {
  let text: string;
  let mtime = 0;
  try {
    text = fs.readFileSync(file, 'utf8');
    mtime = fs.statSync(file).mtimeMs;
  } catch {
    return { error: `cannot read ${kind} "${name}"` };
  }
  const m = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  const frontmatter: Record<string, string> = {};
  for (const [k, v] of Object.entries(m ? parseFrontmatter(`---\n${m[1]}\n---\n`) : {}))
    frontmatter[clean(k)] = clean(fmtValue(v));
  let body = cleanBody(m ? text.slice(m[0].length) : text);
  if (Buffer.byteLength(body) > MAX_BODY)
    body = `${Buffer.from(body)
      .subarray(0, MAX_BODY)
      .toString('utf8')
      .replace(/\uFFFD$/, '')}\n\n[… cut: the file is larger than ${MAX_BODY / 1024} KB]`;
  return {
    kind,
    name: clean(name),
    title: clean(title),
    project: clean(project),
    frontmatter,
    body,
    updated: Math.floor(mtime),
  };
}

const plainName = (q: unknown): q is string =>
  typeof q === 'string' &&
  q.length > 0 &&
  q.length <= 200 &&
  /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(q) &&
  !q.includes('..');

// One task by full name or unique prefix (an id such as SF-0042), only among the tasks listTasks knows.
export function taskDetail(query: unknown): Detail {
  if (!plainName(query)) return { error: `not a task name: "${clean(query)}"` };
  const tasks = listTasks();
  const q = query.toLowerCase();
  let hits = tasks.filter((t: Task) => t.name.toLowerCase() === q);
  if (!hits.length) hits = tasks.filter((t: Task) => t.name.toLowerCase().startsWith(q));
  if (!hits.length) return { error: `no task "${query}"` };
  if (hits.length > 1) return { error: `"${query}" is ambiguous: ${hits.map((t: Task) => t.name).join(', ')}` };
  const t = hits[0] as Task;
  const d = detail('task', t.name, t.title, t.project ? t.project.id : '', t.file);
  if ('error' in d) return d;
  d.records = recordsOf(t.file);
  d.timeline = timelineOf(t.name, t.file);
  d.phase = phaseLabel(phaseOf(t, { tasks, cfg: loadConfig() }));
  d.waitsFor = waitsFor(t, tasks, loadConfig());
  d.canDone = canMarkDone(t, tasks);
  d.checkFailing = d.canDone ? failingCheck(t) : '';
  d.facts = factsOf(t);
  d.actions = actionsOf(t);
  return d;
}

// The Trace section, read on demand (it runs git and gh, so taskDetail does not).
export function traceText(query: unknown): { trace: string } | { error: string } {
  if (!plainName(query)) return { error: `not a task name: "${clean(query)}"` };
  try {
    return { trace: formatTrace(traceOf(String(query))) };
  } catch (e) {
    return { error: clean((e as Error).message) };
  }
}

// The person's turn: an open human task whose dependencies are all done (the NEEDS YOU condition).
function canMarkDone(t: Task, tasks: Task[]): boolean {
  return isHuman(t) && t.fm.status === 'todo' && depRefs(t).every((d) => resolveDep(tasks, d)?.fm.status === 'done');
}

function failingCheck(t: Task): string {
  if (!t.fm.check) return '';
  try {
    const r = JSON.parse(readText(CHECK_RESULTS));
    return t.name in r ? clean(r[t.name]) || 'failed' : '';
  } catch {
    return '';
  }
}

// One project.md by id or folder name.
export function projectDetail(query: unknown): Detail {
  if (!plainName(query)) return { error: `not a project id or name: "${clean(query)}"` };
  const q = query.toLowerCase();
  const ps = listProjects();
  const p = ps.find((x: Project) => x.id.toLowerCase() === q) ?? ps.find((x: Project) => x.name.toLowerCase() === q);
  if (!p) return { error: `no project "${query}"` };
  const d = detail('project', p.name, p.title, p.id, p.file);
  if ('error' in d) return d;
  d.projectActions = projectActionsOf(p);
  return d;
}

// ---------------------------------------------------------------- actions (each returns a message)

export function setPaused(paused: boolean): string {
  const file = CONFIG_FILE;
  const src = readText(file);
  const out = src.replace(/^(\s+paused:\s*)(true|false)/m, `$1${paused}`);
  if (out === src && !new RegExp(`paused:\\s*${paused}`).test(src))
    return `could not find dispatcher.paused in ${CONFIG_FILE}`;
  fs.writeFileSync(file, out);
  return paused ? 'paused: running agents finish, no new ones start' : 'resumed: new agents start on the next cycle';
}

// `done <task>`: the sidebar's DONE button. Same function as `dispatch task done`, plus the NEEDS YOU condition.
export function markDone(ref: string | undefined): string {
  const tasks = listTasks();
  const t = tasks.find((x: Task) => x.name === ref);
  if (!t) return `no task "${clean(ref ?? '')}"`;
  try {
    if (isHuman(t) && !['done', 'cancelled'].includes(String(t.fm.status)) && !canMarkDone(t, tasks))
      return `${t.name} is not your turn yet: its dependencies are not done`;
    return doneHumanTask(t.name);
  } catch (e) {
    return clean((e as Error).message);
  }
}

// The overlay's buttons: each runs the engine function behind the matching `dispatch` command, after the same
// live-agent refusal, and answers with a message (a refusal is a message too).
export async function taskAction(action: string | undefined, ref: string | undefined): Promise<string> {
  if (!OVERLAY_ACTIONS.includes(action as never)) return `unknown task action "${clean(action ?? '')}"`;
  const t = findTask(String(ref));
  if (!t) return `no task "${clean(ref ?? '')}"`;
  try {
    const live = liveOf(t);
    if (['retry', 'review', 'resolve', 'cancel'].includes(action as string) && live.length)
      return `${t.name} has a live agent (${live.join(', ')}); wait for it or stop it first`;
    switch (action) {
      case 'retry':
        return retryTask(t.name);
      case 'review':
        return requeueReview(t.name);
      case 'resolve':
        return await resolveNow(t.name, loadConfig());
      case 'cancel':
        return cancelTask(t.name);
      case 'merge':
        return await releaseTask(t.name, loadConfig());
      case 'pr':
        return t.fm.pr ? clean(String(t.fm.pr)) : `${t.name} has no PR`;
      default: {
        const l = taskLogs(t.name, {});
        return clean(formatLogs(l.entries.slice(-1), []).slice(0, 1500));
      }
    }
  } catch (e) {
    return clean((e as Error).message);
  }
}

// A project action runs what the matching `project` command does ('close' is `project done`), after a live-agent
// refusal, and answers with the command's message; a refusal is a message too.
export function projectAction(action: string | undefined, ref: string | undefined): string {
  if (!PROJECT_ACTIONS.includes(action as never)) return `unknown project action "${clean(action ?? '')}"`;
  const q = String(ref ?? '').toLowerCase();
  const p = listProjects().find((x: Project) => x.id.toLowerCase() === q || x.name.toLowerCase() === q);
  if (!p) return `no project "${clean(ref ?? '')}"`;
  try {
    const live = liveOfProject(p);
    if (live.length) return `${p.name} has a live agent (${live.join('; ')}); wait for it or stop it first`;
    switch (action) {
      case 'approve':
        return approveProject(p.id);
      case 'pause':
        return pauseProject(p.id);
      case 'resume':
        return resumeProject(p.id);
      default:
        return doneProject(p.id);
    }
  } catch (e) {
    return clean((e as Error).message);
  }
}

export interface AddTaskInput {
  title?: unknown;
  description?: unknown; // the Goal (alias of `goal`)
  goal?: unknown;
  details?: unknown;
  acceptance?: unknown;
  project?: unknown; // a project name or id; omit for an ad hoc task
  adhoc?: unknown;
  overlap?: unknown;
  merge?: unknown;
  priority?: unknown;
}

// The `task add` arguments for an addTask call. Every value goes in as `--key=value`, one argument, so a value that
// starts with `--` is read by the command as a value and never as a flag.
export function addTaskArgs(input: AddTaskInput): string[] {
  const args: string[] = [];
  const put = (k: string, v: unknown) => {
    if (v !== undefined && v !== null) args.push(`--${k}=${String(v)}`);
  };
  if (input.project !== undefined && input.project !== null && input.adhoc)
    throw new Error('give a project or ad hoc, not both');
  if (input.project !== undefined && input.project !== null) put('project', input.project);
  else args.push('--adhoc');
  put('title', input.title ?? '');
  put('goal', input.goal ?? input.description ?? '');
  put('details', input.details ?? '');
  put('acceptance', input.acceptance ?? '');
  put('overlap', input.overlap);
  put('merge', input.merge);
  put('priority', input.priority);
  return args;
}

// Runs the `task add` command (no LLM) and answers with its message; a refusal is a message too.
export function addTask(input: AddTaskInput): string {
  try {
    return clean(taskAdd(addTaskArgs(input ?? {}), CONTROL, () => ''));
  } catch (e) {
    return clean((e as Error).message);
  }
}

export function requestStop(): string {
  const v = buildView();
  if (!v.running) return 'dispatcher is not running';
  fs.mkdirSync(STATE, { recursive: true });
  fs.writeFileSync(STOP, String(Date.now())); // honored within ~15s, also from another container
  return 'stop requested (within 15 s); running agents keep going';
}

export function startDispatcher(): string {
  const v = buildView();
  let lockAge = Infinity;
  try {
    lockAge = Date.now() - fs.statSync(path.join(STATE, 'lock')).mtimeMs;
  } catch {
    /* none */
  }
  if (v.running || lockAge < 30000) return 'dispatcher is already running (or just started)';
  fs.mkdirSync(STATE, { recursive: true });
  const out = fs.openSync(LOG, 'a');
  // bundled (dist/) it sits next to this file as dispatch.mjs; from src/ it is dispatch.ts
  const here = path.dirname(fileURLToPath(import.meta.url));
  const dispatcher =
    [path.join(here, 'dispatch.mjs'), path.join(here, 'dispatch.ts')].find((f) => fs.existsSync(f)) ??
    path.join(here, 'dispatch.mjs');
  const child = spawn(process.execPath, [dispatcher, 'run'], {
    cwd: ROOT,
    detached: true,
    stdio: ['ignore', out, out],
  });
  child.unref();
  return 'Dispatcher started';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const cmd = process.argv[2] || 'json';
  const problem = formatProblem(CONTROL);
  if (problem) {
    console.error(problem);
    process.exit(1);
  }
  const act: Record<string, () => string> = {
    pause: () => setPaused(true),
    resume: () => setPaused(false),
    stop: requestStop,
    start: startDispatcher,
  };
  if (cmd === 'json') console.log(JSON.stringify(buildView()));
  else if (cmd === 'graph') console.log(readGraphFile()?.trim() ?? JSON.stringify(currentGraph(loadConfig())));
  else if (cmd === 'task') console.log(JSON.stringify(taskDetail(process.argv[3])));
  else if (cmd === 'trace') console.log(JSON.stringify(traceText(process.argv[3])));
  else if (cmd === 'project') console.log(JSON.stringify(projectDetail(process.argv[3])));
  else if (cmd === 'done') console.log(JSON.stringify({ message: markDone(process.argv[3]) }));
  else if ((OVERLAY_ACTIONS as readonly string[]).includes(cmd))
    console.log(JSON.stringify({ message: await taskAction(cmd, process.argv[3]) }));
  else if (cmd === 'usage') console.log(JSON.stringify({ message: saveUsage(process.argv[3]) }));
  else if (cmd === 'add-task') {
    let input: AddTaskInput = {};
    try {
      input = JSON.parse(process.argv[3] ?? '{}');
    } catch {
      /* refused below */
    }
    console.log(JSON.stringify({ message: addTask(input) }));
  } else if (cmd === 'project-action')
    console.log(JSON.stringify({ message: projectAction(process.argv[3], process.argv[4]) }));
  else if (cmd === 'set-field')
    console.log(
      JSON.stringify({ message: setField(process.argv[3], process.argv[4], process.argv[5], process.argv[6]) }),
    );
  else if (act[cmd]) console.log(JSON.stringify({ message: act[cmd]() }));
  else {
    console.error(
      'usage: view [json|graph|pause|resume|start|stop|task <name>|trace <task>|done <task>|retry|review|resolve|cancel|merge|pr|lastrun <task>|project <id or name>|project-action approve|resume|pause|close <project>|add-task <json>|usage <json>|set-field task|project <name> priority|merge <value>]',
    );
    process.exit(2);
  }
}

// Fields the sidebar may change by hand: a choice from a fixed list, never free text.
export const SET_FIELDS = ['priority', 'merge'] as const;

// Sets `priority` or `merge` on a task (the engine function behind `dispatch task set <task> key=value`) or on a
// project (same checks, written to project.md). A task with a live agent is refused; the command's own refusals
// (bad value, field not valid for a task) pass through as the answer.
export function setField(
  kind: string | undefined,
  ref: string | undefined,
  field: string | undefined,
  value: unknown,
): string {
  if (!SET_FIELDS.includes(field as never))
    return `cannot set "${clean(field ?? '')}" here: only ${SET_FIELDS.join(' and ')}`;
  const v = typeof value === 'string' ? value.trim() : '';
  try {
    if (kind === 'task') {
      const t = findTask(String(ref));
      if (!t) return `no task "${clean(ref ?? '')}"`;
      const live = liveOf(t);
      if (live.length) return `${t.name} has a live agent (${live.join(', ')}); wait for it or stop it first`;
      return clean(setTaskFields(t.name, [`${field}=${v}`]));
    }
    if (kind === 'project') {
      const q = String(ref ?? '').toLowerCase();
      const p = listProjects().find((x: Project) => x.id.toLowerCase() === q || x.name.toLowerCase() === q);
      if (!p) return `no project "${clean(ref ?? '')}"`;
      const live = liveOfProject(p);
      if (live.length) return `${p.name} has a live agent (${live.join('; ')}); wait for it or stop it first`;
      const spec = fieldSpec(field as string);
      if (!spec?.scope.includes('project')) return `unknown project field "${field}"`;
      if (!spec.values?.includes(v)) return `${field} is one of ${spec.values?.join(', ')} (got "${clean(v)}")`;
      updateTask(p.file, [{ set: { [field as string]: v } }, { history: `${field}: ${v}` }]);
      return `${p.name}: set ${field}`;
    }
    return `unknown kind "${clean(kind ?? '')}"`;
  } catch (e) {
    return clean((e as Error).message);
  }
}
