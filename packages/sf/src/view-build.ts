// The dashboard snapshot (`view json`): one row per task, projects, the attention list, held PRs and the weekly trend.

import fs from 'node:fs';
import path from 'node:path';
import { HEARTBEAT_FRESH_S, parseReview, reviewCounts } from '@software-factory/core';
import type { Config, Priority, TaskPhase } from '@software-factory/core';
import {
  STATE,
  BEAT,
  listProjects,
  PRIORITIES,
  depRefs,
  resolveDep,
  readRecord,
  isAlive,
  loadConfig,
  liveAgentCounts,
  CONTROL,
} from './lib.ts';
import type { Task } from './lib.ts';
import { listTasksWithText } from './lib-tasks.ts';
import { ideaCounts } from './ideas.ts';
import { overlapMode, readFootprints } from './overlap.ts';
import { phaseOf, phaseLabel, readPrStates } from './phase.ts';
import { projectSpend, projectLimit, projectUsdLimit, usd, spendByDay } from './budget.ts';
import { readEventLines, linesSince, VIEW_SKIP } from './prune.ts';
import { isReleased } from './merge.ts';
import { activeHold, hhmm, limitHold } from './agents/run.ts';
import { readPassError, passErrorLine } from './passerror.ts';
import { readControlSync, controlSyncLine } from './control-sync.ts';
import { restartFailure } from './selfupdate.ts';
import { isHuman, CHECK_RESULTS, NOT_ALLOWED } from './human.ts';
import { clean, short, age, readText, readTail, readUsage, recordsOf, LOG } from './view-format.ts';
import { ciHealAlerts, parseEvents } from './view-notify.ts';
import { openGardenerPrs } from './view-gardener.ts';
import { auditNote } from './findings-view.ts';
import { readBox } from './mem.ts';
import { weeklySummary, windowStart } from './view-weekly.ts';
import { viewEstimate } from './view-estimate.ts';
import type { Row, Metric, AttentionAction, AttentionItem } from './view-types.ts';

// The text of a `## <heading>` section of a markdown file, trimmed and unparsed; '' when the file or section is missing.
function sectionText(file: string, heading: string): string {
  const lines = readText(file).split('\n');
  const out: string[] = [];
  let inside = false;
  for (const l of lines) {
    if (/^## /.test(l)) {
      if (inside) break;
      inside = l.slice(3).trim() === heading;
    } else if (inside) out.push(l);
  }
  return out.join('\n').trim();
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

function reviewOf(text: string): Row['review'] {
  const rounds = (() => {
    try {
      return parseReview(text);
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

// Why an approved PR waits for a person, in the attention list's words; '' when the dispatcher merges it itself.
function heldReason(t: Task, cfg: Config): string {
  const hold = clean(String(t.fm.human_hold ?? ''));
  if (hold) return hold;
  if (t.fm.human_merge) return 'protected path';
  return mergeMode(t, cfg) !== 'auto' ? 'merge: manual' : '';
}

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
    case 'approved_waiting_merge': {
      const why = heldReason(t, cfg);
      return why ? `approved · held for you · ${why} · ${a}` : `approved · merging · ${a}`;
    }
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

  const tasks = listTasksWithText();
  const prStates = readPrStates();
  const inflight = readFootprints(); // written by the pass: no git calls per poll
  const logOf = (t: Task): string => {
    let sec = '';
    let last = '';
    for (const line of (t.text ?? '').split('\n')) {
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
  const RANK: Record<string, number> = {
    doing: 1,
    review: 2,
    blocked: 3,
    todo: 4,
    done: 6,
    cancelled: 7,
  };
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
      // An audit task is marked with its lens and finding count (`audit security: 3 findings`).
      if (t.fm.audit)
        info = info
          ? `${info} · ${auditNote(t.file, String(t.fm.audit), t.text ?? '')}`
          : auditNote(t.file, String(t.fm.audit), t.text ?? '');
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
        review: reviewOf(t.text ?? ''),
        records: recordsOf(t.file, t.text ?? ''),
      };
    })
    .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));

  // the events are read once, and only the window the weekly trend reports on (the alerts look back less far)
  const eventLines = readEventLines(VIEW_SKIP).lines;
  const events = parseEvents(linesSince(eventLines, windowStart(typeof now === 'number' ? now : Date.now())));
  const logText = readTail(LOG);
  const logLinesAll = logText.split('\n');
  const logTail = logLinesAll
    .filter((l) => l.trim())
    .slice(-20)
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
    const id = kind === 'task' ? (/^[A-Za-z]+-\d+/.exec(target) || [target])[0] : target;
    const prNumber = /\/pulls?\/(\d+)/.exec(pr)?.[1] ?? '';
    // the row shows the ID, so the long name (or the ID) at the start of the text is dropped from the title
    const lead = [target, id, ...(kind === 'project' ? [listProjects().find((p) => p.id === target)?.name ?? ''] : [])]
      .filter(Boolean)
      .sort((a, b) => b.length - a.length)
      .find((l) => text.startsWith(l));
    const title = lead ? text.slice(lead.length).replace(/^[\s:,]+/, '') : text;
    const item = { text, action, kind, target, pr, id, prNumber: prNumber ? `#${prNumber}` : '', title };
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
    const noRun = String(tasks.find((t) => t.name === r.name)?.fm.ci_no_run ?? '');
    if (noRun && noRun !== 'none')
      addAttention(`${r.name}: CI did not run on ${clean(noRun.slice(0, 7))}`, 'review', r.name);
    if (r.verdict === 'approved' && r.humanMerge)
      addAttention(
        `${r.name} approved, ${r.merge !== 'auto' ? 'merge: manual and ' : ''}touches protected paths (${r.humanMerge}): merge it by hand`,
        'merge',
        r.name,
      );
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
  for (const a of ciHealAlerts(events, rows, typeof now === 'number' ? now : Date.now()))
    addAttention(a.text, 'review', a.task);
  const active = rows.filter(
    (r) => r.status === 'doing' || r.status === 'review' || (r.status === 'todo' && !r.unmet),
  ).length;
  const hold = activeHold(cfg);
  if (hold) addAttention(`${hold.why}: no new agents until ${hhmm(hold.until ?? 0)}`, 'dispatcher');
  const passError = readPassError();
  if (passError) addAttention(passErrorLine(passError), 'dispatcher', '', '', true);
  const sync = readControlSync(CONTROL);
  if (sync) {
    const l = controlSyncLine(sync);
    if (l.needsYou) addAttention(clean(l.text), 'dispatcher');
    else notes.push(l.text);
  }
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
  const byDay = spendByDay(eventLines, tasks);
  const days = (id: string) =>
    [...(byDay.get(id) ?? [])].sort(([a], [b]) => a.localeCompare(b)).map(([day, dollars]) => ({ day, usd: dollars }));
  const tokenSpend = projectSpend(eventLines, tasks);
  const costOf = (id: string, maxUsd: number | null, maxTokens: number | null = null) => {
    const perDay = days(id);
    const spend = perDay.reduce((a, d) => a + d.usd, 0);
    return {
      usd: spend,
      maxUsd,
      tokens: tokenSpend.get(id)?.tokens ?? 0,
      maxTokens,
      remaining: maxUsd == null ? null : Math.max(0, maxUsd - spend),
      share: maxUsd == null ? null : spend / maxUsd,
      perDay,
    };
  };
  const projects = listProjects()
    .map((p) => ({
      cost: costOf(
        p.id,
        projectUsdLimit(p, cfg.budget.default_max_usd),
        projectLimit(p, cfg.budget.default_max_tokens),
      ),
      id: clean(p.id),
      name: clean(p.name),
      status: clean(p.status),
      priority: p.priority as Priority | '',
      planning: planningFor(p.name, now),
      counts: tally(rows.filter((r) => r.project === p.id)),
      workSeconds: rows.filter((r) => r.project === p.id).reduce((a, r) => a + r.workSeconds, 0),
      goal: sectionText(p.file, 'Goal'),
      milestones: sectionText(p.file, 'Milestones'),
    }))
    // highest priority first (critical, high, medium, low), then by name; the ad hoc row is added last
    .sort(
      (a, b) =>
        PRIORITIES.indexOf(b.priority as Priority) - PRIORITIES.indexOf(a.priority as Priority) ||
        a.name.localeCompare(b.name),
    );
  // An active project whose tasks are all done (cancelled ones aside, at least one done) is ready to close; never closed automatically.
  const ready = projects.filter((p) => p.status === 'active' && p.counts.total > 0 && p.counts.done === p.counts.total);
  const spent = projectSpend(eventLines, tasks);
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
      goal: '',
      milestones: '',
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
        why: clean(String(fm.human_hold ?? '')) || (r.humanMerge ? 'protected path' : 'merge: manual'),
        paths: r.humanMerge,
        queued: isReleased(r.name),
      };
    });
  const usageHold = limitHold();
  const estimate = viewEstimate(
    new Map(listProjects().map((p) => [p.id, p.status])),
    typeof now === 'number' ? now : Date.now(),
    undefined,
    eventLines,
    tasks,
  );
  return {
    at: now,
    usageLimits: readUsage(now),
    usageHold: usageHold ? hhmm(usageHold.until) : '',
    box: readBox(cfg.dispatcher.min_free_mb ?? 0),
    statusLine: {
      diskWarnMb: cfg.status_line.disk_warn_mb,
      diskAlertMb: cfg.status_line.disk_alert_mb,
      usage7dPct: cfg.status_line.usage_7d_pct,
    },
    running,
    paused,
    heartbeatAge,
    maxAgents: String(cfg.dispatcher.max_parallel_workers ?? '?'),
    builders: rows.filter((r) => r.status === 'doing').length,
    reviewers: reviewing,
    agents: {
      ...agentCounts,
      total: Object.values(agentCounts).reduce((a, b) => a + b, 0),
    },
    counts: {
      total: openRows.length - n('cancelled'),
      cancelled: n('cancelled'),
      doing: n('doing'),
      review: n('review'),
      blocked: n('blocked'),
      todo: n('todo'),
      done: n('done'),
    },
    ideas: ideaCounts(CONTROL),
    projects: estimate
      ? projects.map((p) => ({
          ...p,
          estimate: estimate.projects[p.id] ?? null,
        }))
      : projects,
    estimate,
    rows,
    heldPrs,
    gardenerPrs: openGardenerPrs(tasks).map((g) => ({ task: g.task, pr: clean(g.pr) })),
    weekly: weeklySummary(
      events,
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
