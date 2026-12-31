import { atom, read, update } from 'claude-code';
import type { EngineInterface, Register } from 'claude-code';

import { MetricsTab } from './MetricsTab.tsx';
import { OverviewTab } from './OverviewTab.tsx';
import { ProjectsTab } from './ProjectsTab.tsx';
import {
  CONFIRM_MS,
  TABS,
  TASK_ID,
  age,
  colorOf,
  fit,
  logParts,
  tokenCount,
  until,
  usageLine,
  STATUS_DEFAULTS,
  boxLine,
  statusParts,
  partsText,
  colourParts,
  TONE_COLOR,
} from './shared.ts';
import type { Part, TabCtx } from './shared.ts';
import type { DetailView, DispatcherView, TaskViewState, ViewProject, ViewRow } from '../types';

// A right sidebar that mirrors dist/watch.mjs. All data and actions come from
// packages/sf/dist/view.mjs (run with node), the same module the terminal dashboard uses; this
// file only draws. The session runs in the monorepo root or inside a factory folder (examples/factory).
const PANE = 'dispatcher-status';
const OVERLAY = 'task-view';
// Where things are, in core's order (see locateFactory in @software-factory/core): the plugin root is
// $CLAUDE_PLUGIN_ROOT, else the parent of this mod's own folder (hooks/); the factory folder is $FACTORY_CONTROL,
// else the session folder when it holds config.yml and projects/, else none (the pane says so).
let VIEW = 'dist/view.mjs';
let FACTORY = '';
let found: 'ok' | 'no-view' | 'no-factory' = 'no-view';
const own = () => {
  try {
    return decodeURIComponent(new URL('..', import.meta.url).pathname).replace(/\/$/, '');
  } catch {
    return '';
  }
};
async function envVar($: EngineInterface, name: string) {
  try {
    const r = await $.process.run(['printenv', name], { timeoutMs: 3000 });
    return r.exitCode === 0 ? r.stdout.trim() : '';
  } catch {
    return '';
  }
}
let located = false;
// Once per session: the environment does not change while the pane is open (a miss is retried on the next poll).
async function locate($: EngineInterface) {
  if (located) return found;
  const root = (await envVar($, 'CLAUDE_PLUGIN_ROOT')) || own();
  VIEW = root ? `${root}/dist/view.mjs` : 'dist/view.mjs';
  FACTORY = await envVar($, 'FACTORY_CONTROL');
  if (!FACTORY) {
    let cwd = '';
    try {
      cwd = (await $.process.run(['pwd'], { timeoutMs: 3000 })).stdout.trim();
    } catch {
      /* none */
    }
    if (cwd && (await $.fs.exists(`${cwd}/config.yml`)) && (await $.fs.exists(`${cwd}/projects`))) FACTORY = cwd;
  }
  found = !(await $.fs.exists(VIEW)) ? 'no-view' : FACTORY ? 'ok' : 'no-factory';
  located = found === 'ok';
  return found;
}
// Run a view.mjs command with the factory folder passed in its environment.
const runView = ($: EngineInterface, args: string[], timeoutMs = 10000) =>
  $.process.run(['env', `FACTORY_CONTROL=${FACTORY}`, 'node', VIEW, ...args], { timeoutMs });
const EVERY_MS = 5000;
const WIDTH = 46;

const empty: DispatcherView = {
  state: 'none',
  message: '',
  at: 0,
  running: false,
  paused: false,
  heartbeatAge: -1,
  maxAgents: '?',
  builders: 0,
  reviewers: 0,
  agents: { total: 0, builders: 0, reviewers: 0, scouts: 0, resolvers: 0, planners: 0 },
  counts: { total: 0, doing: 0, review: 0, blocked: 0, todo: 0, done: 0, cancelled: 0 },
  projects: [],
  rows: [],
  heldPrs: [],
  attention: [],
  attentionItems: [],
  notes: [],
  logTail: [],
  totals: '',
  limits: [],
  notice: '',
  alerts: [],
  stale: '',
  confirm: '',
  mergeConfirm: '',
  mergeNotice: {},
  selectedProject: '',
  projectConfirm: '',
  projectNotice: '',
  showAllAttention: false,
  tab: 'overview',
};

// Change the tag when DispatcherView's fields change.
const view = atom({ plugin: 'sf', key: 'view' } as const, empty, { shape: 'view-17' });

const noItem: TaskViewState = {
  open: false,
  kind: 'task',
  name: '',
  detail: null,
  error: '',
  gone: false,
  confirmDone: false,
  confirmCancel: false,
  confirmProject: '',
  confirmField: '',
  actionNotice: '',
  trace: '',
  traceOpen: false,
  showTimeline: false,
  showAllTimeline: false,
};
// Change the tag when TaskViewState's fields change.
const taskView = atom({ plugin: 'sf', key: 'taskView' } as const, noItem, { shape: 'task-view-8' });

// The line of a Node error worth showing (`Error [ERR_X]: message`), not the first line of the stack.
const headline = (err: string) => {
  const lines = err
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  return (
    lines.find((l) => /^\w*Error\b.*[:\[]/.test(l) || /\bERR_[A-Z_]+\b/.test(l)) ??
    lines[0] ??
    'poll failed'
  ).slice(0, 300);
};

// The full stderr goes to .dispatcher/sidebar.log, once per distinct error (the mod cannot append to a file, so errorlog.mjs does).
let lastLogged = '';
async function logFailure($: EngineInterface, err: string) {
  const head = headline(err);
  if (head === lastLogged) return;
  lastLogged = head;
  try {
    await $.process.run(
      [
        'env',
        `FACTORY_CONTROL=${FACTORY}`,
        'node',
        VIEW.replace(/view\.mjs$/, 'errorlog.mjs'),
        'sidebar',
        err.slice(0, 20000),
      ],
      { timeoutMs: 5000 },
    );
  } catch {
    /* logging must never break the poll */
  }
}

const noneText = () =>
  found === 'no-factory'
    ? 'No factory here: set FACTORY_CONTROL or start in a folder with config.yml and projects/.'
    : `No ${VIEW} (build the sf plugin).`;

// The factory line in the host status line (any sidebar tab), cleared with no reading. The reading is also stored for
// watch.mjs (`view usage`), which has no session of its own.
let lastUsage = '';
// The parts the coloured StatusLine render draws; the plain `$.ui.status` text stays the fallback.
let lastParts: Part[] = [];
// The serialised parts last drawn: the host caches the StatusLine answer and cannot see `lastParts` change, so a
// redraw is requested only when this differs.
let lastPartsKey = '';
// Builds the parts for a given width, so the coloured line fits the viewport it is drawn in.
let lastBuild: ((w: number) => Part[]) | null = null;
const LABEL = 'sf: ';
// True once the coloured StatusLine hook has drawn; the plain pinned line is then cleared so it is not shown twice.
let colourDrawn = false;
// The terminal width, when the mod's runtime exposes one; no limit otherwise.
const width = () => (typeof process !== 'undefined' && process.stdout?.columns) || Infinity;
async function showUsage($: EngineInterface, v: DispatcherView) {
  const now = Date.now();
  // With a factory reading: the whole line (tasks left first), shortened to the terminal width. Without one: only
  // plan usage, the hold marker and the machine load, so the line clears when there is nothing to show.
  let parts: Part[];
  if (v.state === 'ok') {
    parts = statusParts(v, now, width() - LABEL.length);
    lastBuild = (w) => statusParts(v, now, w);
  } else {
    const th = { ...STATUS_DEFAULTS, ...v.statusLine };
    const sub = [
      usageLine(v.limits, v.usageHold ?? '', now, th.usage7dPct),
      boxLine(v.box, th).replace(/\u001b\[[0-9;]*m/g, ''),
    ]
      .filter(Boolean)
      .join(' · ');
    parts = sub ? [{ text: sub, tone: 'plain' }] : [];
    lastBuild = null;
  }
  lastParts = parts;
  const partsKey = JSON.stringify(parts);
  if (partsKey !== lastPartsKey) {
    lastPartsKey = partsKey;
    $.ui.invalidate('ui.render');
  }
  const text = partsText(parts);
  $.ui.status(colourDrawn ? undefined : text || undefined);
  const stored = JSON.stringify(v.limits);
  if (stored === lastUsage) return;
  lastUsage = stored;
  try {
    await runView($, ['usage', stored]);
  } catch {
    /* watch just shows no usage */
  }
}

// A poll can outlive its module (a reload, a test's end): reading state then is refused. Nobody awaits a
// refresh for its result, so that refusal ends the poll quietly instead of becoming an unhandled rejection.
// One poll at a time: while a `view.mjs json` run is going, a tick or a click does not start another (a slow run,
// 350-550 MB on a big factory, otherwise piles up behind the 5 s interval). A request that arrives meanwhile is
// coalesced into one more run after the current one, so a click's poll still reads state from after the click.
let inFlight: Promise<void> | null = null;
let again = false;
const poll = ($: EngineInterface): Promise<void> => {
  if (inFlight) {
    again = true;
    return inFlight;
  }
  const run: Promise<void> = (async () => {
    try {
      do {
        again = false;
        await pollOnce($).catch(() => undefined);
      } while (again);
    } finally {
      inFlight = null;
    }
  })();
  inFlight = run;
  return run;
};
async function pollOnce($: EngineInterface) {
  const keep = await read($, view);
  let next: DispatcherView = {
    ...empty,
    limits: keep.limits,
    notice: keep.notice,
    alerts: keep.alerts,
    confirm: keep.confirm,
    mergeConfirm: keep.mergeConfirm,
    mergeNotice: keep.mergeNotice,
    selectedProject: keep.selectedProject,
    projectConfirm: keep.projectConfirm,
    projectNotice: keep.projectNotice,
    showAllAttention: keep.showAllAttention,
    tab: keep.tab,
  };
  try {
    if ((await locate($)) !== 'ok') {
      next = { ...next, state: 'none' };
    } else {
      const ran = await runView($, ['json']);
      if (ran.exitCode !== 0) {
        const err = ran.stderr.trim();
        next = { ...next, state: 'error', message: headline(err) };
        await logFailure($, err);
      } else next = { ...next, ...JSON.parse(ran.stdout), state: 'ok', message: '' };
    }
  } catch (error) {
    next = { ...next, state: 'error', message: String(error).slice(0, 200) };
  }
  // A failed poll (a file mid-edit, a slow run) keeps the last good view on screen, marked stale;
  // only a pane that never had a good read shows the error alone.
  if (next.state !== 'ok' && keep.state === 'ok')
    next = {
      ...keep,
      limits: next.limits,
      stale: next.state === 'none' ? noneText() : next.message || 'poll failed',
    };
  try {
    const u = await $.session.usage();
    next = {
      ...next,
      limits: u.rateLimits.map((l) => ({ kind: l.kind, percentUsed: l.percentUsed, resetsAt: l.resetsAt ?? '' })),
    };
  } catch {
    /* keep the last reading */
  }
  await update($, view, () => next);
  await showUsage($, next);
  await notify($, next.state === 'ok');
  await loadItem($);
}

// One toast per new notification (a task went blocked, a review finished, a human task became yours); the same
// task ids stay on the sidebar as buttons, because a toast cannot be clicked. The notifier remembers what it sent.
// A hooks module cannot import dist/view.mjs, so this mirrors createNotifier of src/view.ts (same keys and rules).
const seenKeys = new Set<string>();
let primed = false;
let prevYours = new Set<string>();
const turns = new Map<string, number>();
const shortId = (name: string): string => /^[A-Za-z][A-Za-z0-9]*-\d+/.exec(name)?.[0] ?? name;
function reviewAlert(task: string, verdict: string): string {
  const id = shortId(task);
  if (verdict === 'approved') return `✓ ${id} approved`;
  if (verdict === 'changes_requested') return `✎ ${id} changes requested`;
  if (verdict === 'failed') return `✗ ${id} review failed`;
  return `${id} review finished`;
}
const ALERT_TTL_MS = 3600000;
const movedOn = (status: string | undefined): boolean =>
  status === 'done' || status === 'cancelled' || status === 'merged';
type Fresh = {
  key: string;
  kind: string;
  task: string;
  message: string;
  alert: string;
  alertKey: string;
  error: boolean;
  at: number;
};
function fresh(rows: ViewRow[], text: string) {
  const found: Fresh[] = [];
  for (const l of text.split('\n')) {
    let e: Record<string, unknown>;
    try {
      e = JSON.parse(l);
    } catch {
      continue;
    }
    if (!e || typeof e.task !== 'string' || typeof e.t !== 'number') continue;
    if (e.type === 'status' && e.to === 'blocked')
      found.push({
        key: `blocked:${e.task}:${e.t}`,
        kind: 'blocked',
        task: e.task,
        message: `${e.task} is blocked`,
        alert: `${e.task} is blocked`,
        alertKey: `blocked:${e.task}`,
        error: true,
        at: e.t,
      });
    else if (e.type === 'reviewer_finished') {
      const name = e.task;
      const verdict = rows.find((r) => r.name === name)?.verdict ?? '';
      found.push({
        key: `review:${name}:${e.t}`,
        kind: 'review',
        task: name,
        message: `review finished: ${name}`,
        alert: reviewAlert(name, verdict),
        alertKey: `review:${name}`,
        error: verdict === 'failed',
        at: e.t,
      });
    } else if (e.type === 'auditor_finished')
      found.push({
        key: `audit:${e.task}:${e.t}`,
        kind: 'audit',
        task: e.task,
        message: `audit finished: ${e.task}`,
        alert: `${shortId(e.task)} audit finished`,
        alertKey: `audit:${e.task}`,
        error: false,
        at: e.t,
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
        error: false,
        at: Date.now(),
      });
    }
  prevYours = yours;
  const out = found.filter((n) => !seenKeys.has(n.key) && seenKeys.add(n.key));
  const first = !primed;
  primed = true;
  return first ? [] : out;
}
async function notify($: EngineInterface, ok: boolean) {
  if (!ok) return;
  try {
    const ev = await $.process.run(['tail', '-n', '500', `${FACTORY}/.dispatcher/events.jsonl`], { timeoutMs: 5000 });
    const rows = (await read($, view)).rows;
    const list = fresh(rows, ev.exitCode === 0 ? ev.stdout : '');
    for (const n of list) $.ui.toast(n.message, { timeoutMs: 8000 });
    // one entry per task and kind (the newest), none older than an hour or of a task that moved on
    const now = Date.now();
    await update($, view, (v) => {
      const all = [
        ...list.filter((n) => n.error).map((n) => ({ task: n.task, kind: n.kind, message: n.alert, at: n.at })),
        ...v.alerts,
      ]
        .filter((a) => now - a.at < ALERT_TTL_MS && !movedOn(rows.find((r) => r.name === a.task)?.status))
        .sort((a, b) => b.at - a.at);
      const seen = new Set<string>();
      const alerts = all.filter((a) => !seen.has(`${a.kind}:${a.task}`) && seen.add(`${a.kind}:${a.task}`)).slice(0, 8);
      return alerts.length === v.alerts.length && alerts.every((a, i) => a === v.alerts[i]) ? v : { ...v, alerts };
    });
  } catch (error) {
    $.ui.log(`notifications failed: ${String(error).slice(0, 200)}`);
  }
}

// Read the open task or project with view.mjs. A first failure shows the error; a failure after a good read means the item is gone.
async function loadItem($: EngineInterface) {
  const t = await read($, taskView);
  if (!t.open) return;
  let detail: DetailView = { error: 'no answer' };
  try {
    const ran = await runView($, [t.kind, t.name]);
    detail = ran.exitCode === 0 ? JSON.parse(ran.stdout) : { error: headline(ran.stderr.trim()) };
  } catch (error) {
    detail = { error: String(error).slice(0, 200) };
  }
  await update($, taskView, (s) => {
    if (!s.open || s.name !== t.name || s.kind !== t.kind) return s; // closed or switched meanwhile
    if ('error' in detail) return { ...s, error: detail.error, gone: s.detail !== null };
    return { ...s, detail, error: '', gone: false };
  });
}

// Read the Trace section only when the person opens it: it runs git and gh.
async function loadTrace($: EngineInterface, name: string) {
  let text: string;
  try {
    const ran = await runView($, ['trace', name], 60000);
    const out = ran.exitCode === 0 ? JSON.parse(ran.stdout) : { error: headline(ran.stderr.trim()) };
    text = 'trace' in out ? out.trace : `Trace failed: ${out.error}`;
  } catch (error) {
    text = `Trace failed: ${String(error).slice(0, 200)}`;
  }
  await update($, taskView, (s) => (s.open && s.name === name ? { ...s, trace: text } : s));
}

const clockOf = (ms: number): string => {
  const d = new Date(ms);
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

// Open the details overlay for a task or project; where no pane can be seated the press does nothing visible.
async function openItem($: EngineInterface, kind: 'task' | 'project', name: string) {
  await update($, taskView, () => ({ ...noItem, open: true, kind, name }));
  let placed = false;
  try {
    const r = await $.ui.open({ id: OVERLAY, title: name, focus: true, closeOnEscape: true, rows: 30, columns: 80 });
    placed = r.isPlaced;
    if (!r.isPlaced) $.ui.log(`task overlay not opened: ${r.reason}`);
  } catch (error) {
    $.ui.log(`task overlay not opened: ${String(error).slice(0, 200)}`);
  }
  if (!placed) return update($, taskView, () => noItem);
  await loadItem($);
}

// Run a task action of view.mjs from the overlay and show its answer there.
async function taskAction($: EngineInterface, action: string, name: string) {
  const ran = await runView($, [action, name], 60000);
  let message = ran.stderr.trim().slice(0, 300);
  try {
    message = JSON.parse(ran.stdout).message;
  } catch {
    /* keep stderr */
  }
  await update($, taskView, (s) => ({ ...s, confirmCancel: false, actionNotice: String(message).slice(0, 600) }));
  await loadItem($);
}

// Run a project action of view.mjs from the overlay; a refusal comes back as the message and is shown there.
async function projectAction($: EngineInterface, action: string, id: string) {
  const ran = await runView($, ['project-action', action, id], 60000);
  let message = ran.stderr.trim().slice(0, 300);
  try {
    message = JSON.parse(ran.stdout).message;
  } catch {
    /* keep stderr */
  }
  await update($, taskView, (s) => ({ ...s, confirmProject: '', actionNotice: String(message).slice(0, 600) }));
  await loadItem($);
}

// Run a project action from the Projects tab detail; the answer or refusal is shown under its buttons.
async function sidebarProjectAction($: EngineInterface, action: string, id: string) {
  const ran = await runView($, ['project-action', action, id], 60000);
  let message = ran.stderr.trim().slice(0, 300);
  try {
    message = JSON.parse(ran.stdout).message;
  } catch {
    /* keep stderr */
  }
  await update($, view, (s) => ({ ...s, projectConfirm: '', projectNotice: String(message).slice(0, 600) }));
  await poll($);
}

// Set priority or merge on the open task or project; the engine's refusal (live agent, bad value) comes back as the message.
async function setField($: EngineInterface, kind: string, name: string, field: string, value: string) {
  const ran = await runView($, ['set-field', kind, name, field, value], 60000);
  let message = ran.stderr.trim().slice(0, 300);
  try {
    message = JSON.parse(ran.stdout).message;
  } catch {
    /* keep stderr */
  }
  await update($, taskView, (s) => ({ ...s, confirmField: '', actionNotice: String(message).slice(0, 600) }));
  await loadItem($);
}

// The values a person may pick (mirrors PRIORITIES and MERGE_MODES of core: a hooks module cannot import it).
// Priority is a project field; merge applies to both.
const FIELD_VALUES: Record<string, string[]> = {
  priority: ['low', 'medium', 'high', 'critical'],
  merge: ['auto', 'manual'],
};

const PROJECT_LABEL: Record<string, string> = { approve: 'Approve', resume: 'Resume', pause: 'Pause', close: 'Close' };

const ACTION_LABEL: Record<string, string> = {
  retry: 'RETRY',
  review: 'REVIEW AGAIN',
  resolve: 'RESOLVE',
  cancel: 'CANCEL',
  pr: 'OPEN PR',
  lastrun: 'LAST RUN',
};

async function closeItem($: EngineInterface) {
  await update($, taskView, () => noItem);
  await $.ui.close({ id: OVERLAY });
}

let noticeSeq = 0;

// Run a view.mjs action (pause, resume, start, stop) and show what it answered.
async function act($: EngineInterface, action: string, confirm: DispatcherView['confirm'] = '', arg?: string) {
  const ran = await runView($, arg === undefined ? [action] : [action, arg]);
  let notice = ran.stderr.trim().slice(0, 120);
  try {
    notice = JSON.parse(ran.stdout).message;
  } catch {
    /* keep stderr */
  }
  await update($, view, (v) => ({ ...v, notice, confirm }));
  // every answer goes away by itself; a counter keeps an older timer from clearing a newer message, even an identical one
  const mine = ++noticeSeq;
  void $.clock.after(CONFIRM_MS, () => {
    if (mine === noticeSeq) return update($, view, (v) => ({ ...v, notice: '' }));
  });
  await poll($);
}

// MERGE on a held PR: the first press asks, the second runs view.mjs merge (it queues the release for the
// dispatcher; the mod never runs gh). The answer, queued or a refusal, stays under the entry.
async function mergeHeld($: EngineInterface, task: string) {
  await update($, view, (v) => ({ ...v, mergeConfirm: '' }));
  const ran = await runView($, ['merge', task], 60000);
  let message = ran.stderr.trim().slice(0, 300);
  try {
    message = JSON.parse(ran.stdout).message;
  } catch {
    /* keep stderr */
  }
  await update($, view, (v) => ({ ...v, mergeNotice: { ...v.mergeNotice, [task]: String(message).slice(0, 300) } }));
  await poll($);
}

// Whether the sidebar is open: set when the mod opens it, cleared when it closes (by the toggle or by the person).
let paneOpen = false;

export const register: Register = (on) => {
  on('session.start', async ($, e, next) => {
    // A headless session (`claude -p`, as the dispatcher starts its agents) has no sidebar or status line to
    // draw: it would only run `view.mjs json` every few seconds for nobody. Skip the whole mod there.
    if (e.isInteractive === false) return next(e);
    await $.command.register({
      name: 'sf-dispatcher-sidebar',
      description: 'Open the software factory sidebar, or close it when it is open',
    });
    await $.command.register({
      name: 'sf-dispatcher-reset',
      description: 'Reset the software factory sidebar to its first state: Overview tab, add form closed, no overlay',
    });
    paneOpen = true;
    void $.ui.open({ id: PANE, title: 'factory', columns: WIDTH });
    void poll($);
    $.clock.every(EVERY_MS, () => poll($));
    return next(e);
  });

  on('command.run', { command: 'sf-dispatcher-reset' }, async ($) => {
    await closeItem($);
    await update($, view, () => empty);
    paneOpen = true;
    await $.ui.open({ id: PANE, title: 'factory', columns: WIDTH });
    void poll($);
    return { text: 'Dispatcher pane reset.' };
  });

  on('command.run', { command: 'sf-dispatcher-sidebar' }, async ($) => {
    if (paneOpen) {
      paneOpen = false;
      await $.ui.close({ id: PANE });
      return { text: 'Dispatcher pane closed.' };
    }
    paneOpen = true;
    await $.ui.open({ id: PANE, title: 'factory', columns: WIDTH });
    void poll($);
    return { text: 'Dispatcher pane opened.' };
  });

  // The person's close (Escape) forgets the item too.
  on('ui.close', async ($, e, next) => {
    if (e.id === PANE) paneOpen = false;
    if (e.id === OVERLAY) await update($, taskView, () => noItem);
    return next(e);
  });

  // The status line in colour (terminal only). Same data as the plain text; a colourless viewport, or no reading,
  // keeps the host's own drawing of the plain string.
  on('ui.render', { component: 'StatusLine' }, async ($, e, next) => {
    if (!colourParts(e.viewport, lastParts)) {
      colourDrawn = false;
      return next(e);
    }
    if (!colourDrawn) {
      colourDrawn = true;
      $.ui.status(undefined); // clear the plain row now, not at the next poll
    }
    const { Box, Text } = $.ui.resolve(e);
    const cols = (e.viewport as { columns?: number } | undefined)?.columns;
    const parts = lastBuild && typeof cols === 'number' && cols > 0 ? lastBuild(cols - LABEL.length) : lastParts;
    return (
      <Box>
        <Text wrap="truncate-end">
          <Text dimColor>{LABEL}</Text>
          {parts.map((p, i) => (
            <Text key={i} color={TONE_COLOR[p.tone]} dimColor={p.tone === 'dim'}>
              {(i === 0 ? '' : (p.sep ?? ' · ')) + p.text}
            </Text>
          ))}
        </Text>
      </Box>
    );
  });

  on('ui.render', { component: 'Pane', requestId: OVERLAY }, async ($, e) => {
    const { Box, Text, Button, Markdown } = $.ui.resolve(e);
    const t = await read($, taskView);
    const d = t.detail;
    const fm = d?.frontmatter ?? {};
    const cols = Math.max(30, e.props.bodyColumns ?? 80);
    const taskId = d?.kind === 'task' ? (TASK_ID.exec(d.name)?.[0] ?? '') : '';
    const chip =
      d?.kind === 'task'
        ? (d.facts?.chip ?? fm.status ?? '')
        : [fm.status, d?.project && `project ${d.project}`].filter(Boolean).join(' · ');
    const prNumber = /\/pulls?\/(\d+)/.exec(fm.pr ?? '')?.[1] ?? '';
    const LABEL = 8;
    const fact = (label: string, value: string) => (
      <Text key={label}>
        <Text dimColor>{label.padEnd(LABEL)}</Text>
        {fit(value, cols - LABEL - 1)}
      </Text>
    );
    const secsText = (n: number | null | undefined) =>
      n == null ? '-' : n >= 60 ? `${Math.floor(n / 60)}m${String(n % 60).padStart(2, '0')}s` : `${n}s`;
    const runRows = (d?.facts?.runs ?? []).map((r) => [
      r.role,
      r.round ? `r${r.round}` : '',
      tokenCount(r.tokens),
      r.cost !== null ? `$${r.cost.toFixed(2)}` : '-',
      secsText(r.secs),
    ]);
    const runHead = ['role', 'round', 'tokens', 'cost', 'time'];
    const runW = runHead.map((h, i) => Math.max(h.length, ...runRows.map((r) => (r[i] ?? '').length)));
    const runLine = (r: string[]) =>
      r.map((c, i) => (i === 0 ? c.padEnd(runW[i] ?? 0) : c.padStart(runW[i] ?? 0))).join('  ');
    return (
      <Box flexDirection="column">
        <Box justifyContent="space-between">
          <Box flexShrink={1}>
            <Text bold>{fit(`${taskId ? `${taskId}  ` : ''}${d?.title || d?.name || t.name}`, cols - 6)}</Text>
          </Box>
          <Box marginLeft={2}>
            <Button key="close" label="✕" plain onPress={() => closeItem($)} />
          </Box>
        </Box>
        <Text dimColor>{'─'.repeat(cols)}</Text>
        <Text> </Text>
        {chip !== '' && <Text dimColor>{fit(chip, cols - 2)}</Text>}
        {t.gone && (
          <Text color={colorOf('waiting')}>
            This {t.kind} no longer exists ({t.error}). Showing its last content.
          </Text>
        )}
        {!t.gone && t.error !== '' && <Text color={colorOf('blocked')}>{t.error}</Text>}
        {d === null && t.error === '' && <Text dimColor>Loading…</Text>}
        {d?.kind === 'task' && d.facts && (
          <Box flexDirection="column">
            {fm.branch && fact('Branch', fm.branch)}
            {fm.pr && fact('PR', prNumber ? `#${prNumber}` : fm.pr)}
            {fm.pr && prNumber && <Text dimColor>{`  ${fm.pr}`}</Text>}
            {fact(
              'Rounds',
              `rework ${d.facts.rounds.rework} · CI ${d.facts.rounds.ci} · conflicts ${d.facts.rounds.conflict}${d.facts.retries > 0 ? ` · retries ${d.facts.retries}` : ''}`,
            )}
            {(d.facts.cost !== null || d.facts.tokens > 0) &&
              fact(
                'Cost',
                [
                  d.facts.cost !== null && `$${d.facts.cost.toFixed(2)}`,
                  d.facts.tokens > 0 && `${tokenCount(d.facts.tokens)} tokens`,
                ]
                  .filter(Boolean)
                  .join(' · '),
              )}
            {d.facts.problem && <Text color={colorOf('blocked')}>{d.facts.problem}</Text>}
            {d.facts.review && (d.facts.review.findings.length > 0 || d.facts.review.verdict !== '') && (
              <Box flexDirection="column">
                <Text bold>
                  {`Last review${d.facts.review.round !== null ? ` (round ${d.facts.review.round})` : ''}${d.facts.review.verdict !== '' ? ` - ${d.facts.review.verdict}` : ''}`}
                </Text>
                {d.facts.review.findings.map((f, i) => (
                  <Text key={i} color={f.severity === 'must-fix' ? colorOf('blocked') : undefined}>
                    {`${f.severity}${f.where !== '' ? ` ${f.where}` : ''}: ${f.text}`}
                  </Text>
                ))}
              </Box>
            )}
            {runRows.length > 0 && (
              <Box flexDirection="column">
                <Text bold>Runs</Text>
                <Text dimColor>{runLine(runHead)}</Text>
                {runRows.map((r, i) => (
                  <Text key={i}>{runLine(r)}</Text>
                ))}
              </Box>
            )}
          </Box>
        )}
        {d?.kind === 'task' && d.waitsFor && d.waitsFor.length > 0 && (
          <Box flexDirection="column">
            <Text bold>Waiting for</Text>
            {d.waitsFor.map((w, i) => (
              <Text key={i} color={colorOf('waiting')}>
                {w}
              </Text>
            ))}
          </Box>
        )}
        {d?.kind === 'task' && d.actions && d.actions.length > 0 && (
          <Box flexDirection="row" gap={1}>
            {d.actions.map((a) =>
              a === 'cancel' && t.confirmCancel ? (
                <Button
                  key="cancel-confirm"
                  label={`Cancel ${d.name}? Press to confirm`}
                  onPress={() => taskAction($, 'cancel', d.name)}
                />
              ) : (
                <Button
                  key={a}
                  label={ACTION_LABEL[a] ?? a}
                  onPress={() =>
                    a === 'cancel'
                      ? update($, taskView, (s) => ({ ...s, confirmCancel: true }))
                      : taskAction($, a, d.name)
                  }
                />
              ),
            )}
          </Box>
        )}
        {d?.kind === 'project' && d.projectActions && d.projectActions.length > 0 && (
          <Box flexDirection="row" gap={1}>
            {d.projectActions.map((a) =>
              t.confirmProject === a ? (
                <Button
                  key={`project-${a}`}
                  label={`${PROJECT_LABEL[a] ?? a}? Click to confirm`}
                  onPress={() => projectAction($, a, d.name)}
                />
              ) : (
                <Button
                  key={`project-${a}`}
                  label={PROJECT_LABEL[a] ?? a}
                  onPress={() => {
                    void update($, taskView, (s) => ({ ...s, confirmProject: a, actionNotice: '' }));
                    void $.clock.after(CONFIRM_MS, () =>
                      update($, taskView, (s) => (s.confirmProject === a ? { ...s, confirmProject: '' } : s)),
                    );
                  }}
                />
              ),
            )}
          </Box>
        )}
        {d &&
          (d.kind === 'task' || d.kind === 'project') &&
          (d.kind === 'project' ? ['priority', 'merge'] : ['merge']).map((field) => {
            const current = d.frontmatter[field] ?? '';
            return (
              <Box key={`field-${field}`} flexDirection="row" gap={1}>
                <Text dimColor>{field === 'merge' ? 'Merge:' : 'Priority:'}</Text>
                {(FIELD_VALUES[field] ?? []).map((v) => {
                  const id = `${field}:${v}`;
                  return t.confirmField === id ? (
                    <Button
                      key={`field-${id}`}
                      label={`Set ${field} to ${v}? Click to confirm`}
                      onPress={() => setField($, d.kind, d.name, field, v)}
                    />
                  ) : (
                    <Button
                      key={`field-${id}`}
                      label={v === current ? `[${v}]` : v}
                      onPress={() => {
                        void update($, taskView, (s) => ({ ...s, confirmField: id, actionNotice: '' }));
                        void $.clock.after(CONFIRM_MS, () =>
                          update($, taskView, (s) => (s.confirmField === id ? { ...s, confirmField: '' } : s)),
                        );
                      }}
                    />
                  );
                })}
              </Box>
            );
          })}
        {t.actionNotice !== '' && <Text color={colorOf('waiting')}>{t.actionNotice}</Text>}
        {d?.kind === 'task' && d.canDone && (
          <Box flexDirection="column">
            {d.checkFailing ? <Text color={colorOf('waiting')}>check failing: {d.checkFailing}</Text> : null}
            {t.confirmDone ? (
              <Button
                key="done-confirm"
                label={`Mark ${d.name} as done? Press to confirm`}
                onPress={async () => {
                  await update($, taskView, (s) => ({ ...s, confirmDone: false }));
                  await taskAction($, 'done', d.name);
                }}
              />
            ) : (
              <Button
                key="done"
                label="DONE"
                onPress={() => update($, taskView, (s) => ({ ...s, confirmDone: true }))}
              />
            )}
          </Box>
        )}
        {d?.kind === 'task' && d.timeline && d.timeline.length > 0 && (
          <Box flexDirection="column">
            <Text> </Text>
            <Box flexDirection="row" gap={2}>
              <Text bold>Timeline ({d.timeline.filter((x) => !x.minor).length})</Text>
              <Button
                key="timeline-toggle"
                plain
                label={t.showTimeline ? 'hide' : 'show'}
                onPress={() =>
                  update($, taskView, (s) => ({ ...s, showTimeline: !s.showTimeline, showAllTimeline: false }))
                }
              />
              {t.showTimeline && d.timeline.some((x) => x.minor) && (
                <Button
                  key="timeline-all"
                  plain
                  label={t.showAllTimeline ? 'show milestones' : 'show all'}
                  onPress={() => update($, taskView, (s) => ({ ...s, showAllTimeline: !s.showAllTimeline }))}
                />
              )}
            </Box>
            {t.showTimeline &&
              d.timeline
                .filter((x) => t.showAllTimeline || !x.minor)
                .map((e, i) => (
                  <Text key={i} dimColor={e.source === 'event'}>
                    {clockOf(e.at)} {e.text}
                  </Text>
                ))}
          </Box>
        )}
        {d?.kind === 'task' && d.records && d.records.length > 0 && (
          <Box flexDirection="column">
            <Text> </Text>
            <Text bold>Assumptions and decisions</Text>
            {d.records.map((r, i) => (
              <Text key={i}>
                {r.ts ? `${r.ts} ` : ''}
                {r.kind}: {r.text}
              </Text>
            ))}
          </Box>
        )}
        {d?.kind === 'task' && (
          <Box flexDirection="column">
            <Button
              key="trace"
              label={t.traceOpen ? '▾ Trace' : '▸ Trace'}
              plain
              onPress={async () => {
                const open = !t.traceOpen;
                await update($, taskView, (s) => ({ ...s, traceOpen: open }));
                if (open && t.trace === '') {
                  await update($, taskView, (s) => ({ ...s, trace: 'Loading…' }));
                  await loadTrace($, t.name);
                }
              }}
            />
            {t.traceOpen && t.trace !== '' && <Text dimColor>{t.trace}</Text>}
          </Box>
        )}
        <Text> </Text>
        {d !== null && <Markdown text={d.body} />}
      </Box>
    );
  });

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const ui = $.ui.resolve(e);
    const { Box, Text, Button } = ui;
    const v = await read($, view);
    if (v.state === 'none') return <Text dimColor>{noneText()}</Text>;
    if (v.state === 'error') return <Text color={colorOf('blocked')}>Status failed: {v.message}</Text>;

    const cols = Math.max(24, e.props.bodyColumns ?? WIDTH);
    const dot = colorOf(v.paused ? 'waiting' : v.running ? 'doing' : 'blocked');
    const ctx: TabCtx = {
      after: (ms, fn) => $.clock.after(ms, fn),
      ui: ui as TabCtx['ui'],
      v,
      cols,
      rows: e.viewport?.rows ?? 30,
      openItem: (kind, name) => openItem($, kind, name),
      mergeHeld: (task) => mergeHeld($, task),
      fillPrompt: (text) => $.prompt.fill({ text }),
      setView: (fn) => update($, view, fn),
      projectAction: (action, id) => sidebarProjectAction($, action, id),
    };
    // Header row: status text left, dispatcher buttons right; the factory name is shortened first.
    const state = v.paused ? 'paused' : v.running ? 'running' : 'stopped';
    const hb = v.heartbeatAge >= 0 ? `hb ${v.heartbeatAge}s` : '';
    const btnW = v.running ? (v.paused ? 6 : 5) + 1 + (v.confirm === 'x' ? 12 : 4) + 8 : 5 + 4;
    const room = cols - btnW - 1;
    const fixed = `● ${state}`.length + 1;
    const fullName = FACTORY.split('/').filter(Boolean).pop() ?? 'factory';
    const showHb = hb !== '' && room - fixed - hb.length - 1 >= 4;
    const headName = fit(fullName, Math.max(1, room - fixed - (showHb ? hb.length + 1 : 0)));
    const tab = TABS.some(([t]) => t === v.tab) ? v.tab : 'overview';

    return (
      <Box flexDirection="column">
        <Box>
          <Box flexGrow={1} flexShrink={1}>
            <Text>
              <Text bold>{headName} </Text>
              <Text color={dot}>● {state}</Text>
              {showHb && <Text dimColor> {hb}</Text>}
            </Text>
          </Box>
          {v.running ? (
            <Box flexShrink={0}>
              <Button
                key="pause"
                label={v.paused ? 'Resume' : 'Pause'}
                onPress={() => act($, v.paused ? 'resume' : 'pause')}
              />
              <Text> </Text>
              <Button
                key="stop"
                label={v.confirm === 'x' ? 'Confirm stop' : 'Stop'}
                onPress={() =>
                  v.confirm === 'x'
                    ? act($, 'stop')
                    : (update($, view, (s) => ({ ...s, confirm: 'x' as const })),
                      void $.clock.after(CONFIRM_MS, () => update($, view, (s) => ({ ...s, confirm: '' as const }))))
                }
              />
            </Box>
          ) : (
            <Box flexShrink={0}>
              <Button key="start" label="Start" onPress={() => act($, 'start')} />
            </Box>
          )}
        </Box>
        {v.notice !== '' && <Text color={colorOf('waiting')}>{fit(v.notice, cols)}</Text>}
        {v.stale !== '' && (
          <Text color={colorOf('waiting')} dimColor>
            {fit(`stale: ${v.stale}`, cols)}
          </Text>
        )}
        <Box>
          {TABS.map(([t, label]) => (
            <Box key={`tab-box:${t}`}>
              <Button
                key={`tab:${t}`}
                label={`${t === 'overview' && v.attention.length > 0 ? `${label} (${v.attention.length})` : label}`}
                plain
                onPress={() => update($, view, (s) => ({ ...s, tab: t }))}
              >
                <Text bold={t === tab} dimColor={t !== tab}>
                  {t === 'overview' && v.attention.length > 0 ? `${label} (${v.attention.length})` : label}
                </Text>
              </Button>
              <Text> </Text>
            </Box>
          ))}
        </Box>
        <Text> </Text>
        {tab === 'overview' && <OverviewTab {...ctx} />}
        {tab === 'projects' && <ProjectsTab {...ctx} />}
        {tab === 'metrics' && <MetricsTab {...ctx} />}
      </Box>
    );
  });
};
