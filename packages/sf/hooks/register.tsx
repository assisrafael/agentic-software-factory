import { atom, read, update } from 'claude-code';
import type { EngineInterface, Register } from 'claude-code';

import type { AddFormState, DetailView, DispatcherView, TaskViewState, ViewProject, ViewRow } from '../types';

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
const CONFIRM_MS = 5000; // a Stop left unconfirmed falls back to `Stop`
const WIDTH = 46;
const NEXT = 5; // tasks listed after the ones in progress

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
  showClosed: false,
  showAllAttention: false,
};

// Change the tag when DispatcherView's fields change.
const view = atom({ plugin: 'sf', key: 'view' } as const, empty, { shape: 'view-14' });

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
};
// Change the tag when TaskViewState's fields change.
const taskView = atom({ plugin: 'sf', key: 'taskView' } as const, noItem, { shape: 'task-view-6' });

const noForm: AddFormState = {
  open: false,
  title: '',
  description: '',
  project: '',
  priority: '',
  busy: false,
  notice: '',
  failed: false,
};
// Change the tag when AddFormState's fields change.
const addForm = atom({ plugin: 'sf', key: 'addForm' } as const, noForm, { shape: 'add-form-1' });
const PRIORITIES = ['', 'low', 'medium', 'high', 'critical'];
const cycle = <T,>(list: T[], cur: T) => list[(list.indexOf(cur) + 1) % list.length] as T;

// Submit the form through view.mjs add-task; the answer is the new task id or the refusal (shown, the fields kept).
async function submitForm($: EngineInterface) {
  const f = await read($, addForm);
  if (f.busy) return;
  await update($, addForm, (s) => ({ ...s, busy: true, notice: '', failed: false }));
  const input: Record<string, string> = { title: f.title.trim(), description: f.description.trim() };
  if (f.project) input.project = f.project;
  else if (f.priority) input.priority = f.priority;
  let message = '';
  try {
    const ran = await runView($, ['add-task', JSON.stringify(input)], 30000);
    message = ran.stderr.trim().slice(0, 300);
    try {
      message = JSON.parse(ran.stdout).message;
    } catch {
      /* keep stderr */
    }
  } catch (error) {
    message = String(error).slice(0, 200);
  }
  const m = /^added (\S+?):/.exec(message);
  if (m) {
    await update($, addForm, () => ({ ...noForm, open: true, notice: `Added ${m[1]}` }));
    await poll($);
  } else
    await update($, addForm, (s) => ({
      ...s,
      busy: false,
      failed: true,
      notice: String(message || 'no answer').slice(0, 300),
    }));
}

const COLOR: Record<string, string> = {
  doing: 'cyan',
  review: 'yellow',
  blocked: 'red',
  done: 'green',
  todo: 'gray',
  you: 'magenta',
  cancelled: 'gray',
};
const ICON: Record<string, string> = {
  doing: '●',
  review: '◐',
  blocked: '✗',
  done: '✓',
  todo: '○',
  you: '☞',
  cancelled: '–',
};

const LIMIT_LABEL: Record<string, string> = { five_hour: '5h', seven_day: '7d', spend_limit: '$' };
const until = (iso: string, now: number) => {
  const s = (Date.parse(iso) - now) / 1000;
  if (!Number.isFinite(s) || s <= 0) return '';
  // From 24 hours: days and hours (`4d19h`); minutes add nothing at that scale.
  return s >= 86400 ? `${Math.floor(s / 86400)}d${Math.floor((s % 86400) / 3600)}h` : age(s);
};
const hot = (p: number) => (p >= 90 ? 'red' : p >= 70 ? 'yellow' : 'green');

const PROJECT_ICON: Record<string, { icon: string; color: string }> = {
  active: { icon: '▸', color: 'cyan' },
  paused: { icon: '‖', color: 'yellow' },
  draft: { icon: '✎', color: 'gray' },
  planning: { icon: '⟳', color: 'cyan' },
  done: { icon: '✓', color: 'green' },
  cancelled: { icon: '✕', color: 'gray' },
};
// 'agents 2/3 · 1 builder · 1 resolver': running agent processes of every kind against the slot limit.
const KIND = {
  builders: 'builder',
  reviewers: 'reviewer',
  scouts: 'scout',
  resolvers: 'resolver',
  planners: 'planner',
} as const;
// The attention list's groups, in display order: what each entry asks the person to do.
const ATTENTION_GROUPS: [string, string][] = [
  ['merge', 'merge'],
  ['review', 'review'],
  ['close', 'close'],
  ['do', 'do'],
  ['unblock', 'unblock'],
  ['resume', 'resume'],
  ['dispatcher', 'dispatcher'],
];

const agentsLine = (v: DispatcherView) => {
  const parts = (Object.keys(KIND) as (keyof typeof KIND)[])
    .filter((k) => v.agents[k] > 0)
    .map((k) => `${v.agents[k]} ${KIND[k]}${v.agents[k] > 1 ? 's' : ''}`);
  return [`agents ${v.agents.total}/${v.maxAgents}`, ...parts].join(' · ');
};
const TASK_ID = /^(?:[A-Z][A-Z0-9]*-\d+|T\d+)(?=-|$)/;
const PR_URL = /(?:\bPR )?https:\/\/github\.com\/[^\s/]+\/[^\s/]+\/pull\/(\d+)\S*/g;
// Display-only shortening of a log line (a copy of src/logline.ts): [<time-or-date> <task-id>] <message>.
const logParts = (line: string, names: string[], today: string) => {
  const m = /^\[(\d{4})-(\d\d-\d\d)(?: (\d\d:\d\d)(?::\d\d)?)?\] ?(.*)$/.exec(line);
  if (!m) return { stamp: '', id: '', name: '', text: line.replace(PR_URL, 'PR #$1') };
  const [, year = '', md = '', hm = '', rest = ''] = m;
  const stamp = `${year}-${md}` === today && hm ? hm : year === today.slice(0, 4) ? md : `${year}-${md}`;
  let text = rest;
  let id = '';
  let name = '';
  const t = /^([A-Za-z0-9][\w.-]*): (.*)$/.exec(rest);
  const tok = t?.[1] ?? '';
  if (t) {
    const full = names.find((n) => n === tok) ?? names.find((n) => n.startsWith(tok));
    const idm = TASK_ID.exec(tok);
    if (full || idm) {
      name = full ?? '';
      id = idm ? idm[0] : (full ?? tok);
      text = t[2] ?? '';
    }
  }
  return { stamp, id, name, text: text.replace(PR_URL, 'PR #$1') };
};
const localDate = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const fit = (t: string, w: number) => (t.length > w ? `${t.slice(0, Math.max(1, w - 1))}…` : t);
const age = (s: number) =>
  s < 60
    ? `${Math.floor(s)}s`
    : s < 3600
      ? `${Math.floor(s / 60)}m`
      : `${Math.floor(s / 3600)}h${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m`;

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

async function poll($: EngineInterface) {
  const keep = await read($, view);
  let next: DispatcherView = {
    ...empty,
    limits: keep.limits,
    notice: keep.notice,
    alerts: keep.alerts,
    confirm: keep.confirm,
    mergeConfirm: keep.mergeConfirm,
    mergeNotice: keep.mergeNotice,
    showClosed: keep.showClosed,
    showAllAttention: keep.showAllAttention,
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
type Fresh = { key: string; kind: string; task: string; message: string; alert: string; alertKey: string; at: number };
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
        at: e.t,
      });
    else if (e.type === 'reviewer_finished') {
      const name = e.task;
      found.push({
        key: `review:${name}:${e.t}`,
        kind: 'review',
        task: name,
        message: `review finished: ${name}`,
        alert: reviewAlert(name, rows.find((r) => r.name === name)?.verdict ?? ''),
        alertKey: `review:${name}`,
        at: e.t,
      });
    }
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
      const all = [...list.map((n) => ({ task: n.task, kind: n.kind, message: n.alert, at: n.at })), ...v.alerts]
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
  // the Start answer goes away by itself, like the Stop confirm
  if (action === 'start')
    void $.clock.after(CONFIRM_MS, () => update($, view, (v) => (v.notice === notice ? { ...v, notice: '' } : v)));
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

export const register: Register = (on) => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'dispatcher-status',
      description: 'Show the software factory dispatcher and its tasks in a sidebar',
    });
    void $.ui.open({ id: PANE, title: 'factory', columns: WIDTH });
    void poll($);
    $.clock.every(EVERY_MS, () => poll($));
    return next(e);
  });

  on('command.run', { command: 'dispatcher-status' }, async ($) => {
    await $.ui.open({ id: PANE, title: 'factory', columns: WIDTH });
    void poll($);
    return { text: 'Dispatcher pane opened.' };
  });

  // The person's close (Escape) forgets the item too.
  on('ui.close', async ($, e, next) => {
    if (e.id === OVERLAY) await update($, taskView, () => noItem);
    return next(e);
  });

  on('ui.render', { component: 'Pane', requestId: OVERLAY }, async ($, e) => {
    const { Box, Text, Button, Markdown } = $.ui.resolve(e);
    const t = await read($, taskView);
    const d = t.detail;
    const fm = d?.frontmatter ?? {};
    const summary = [
      fm.status && `status ${fm.status}${d?.phase ? ` (${d.phase})` : ''}`,
      d?.project && `project ${d.project}`,
      fm.review_verdict && `review ${fm.review_verdict}`,
      fm.branch && `branch ${fm.branch}`,
      fm.pr && `PR ${fm.pr}`,
    ].filter(Boolean);
    return (
      <Box flexDirection="column">
        <Box justifyContent="space-between">
          <Text bold>{d?.title || d?.name || t.name}</Text>
          <Button key="close" label="✕" plain onPress={() => closeItem($)} />
        </Box>
        {summary.length > 0 && <Text dimColor>{summary.join(' · ')}</Text>}
        {t.gone && (
          <Text color="yellow">
            This {t.kind} no longer exists ({t.error}). Showing its last content.
          </Text>
        )}
        {!t.gone && t.error !== '' && <Text color="red">{t.error}</Text>}
        {d === null && t.error === '' && <Text dimColor>Loading…</Text>}
        {d?.kind === 'task' && d.facts && (
          <Box flexDirection="column">
            <Text>
              {[
                d.facts.reason && `blocked: ${d.facts.reason}${d.facts.detail ? ` — ${d.facts.detail}` : ''}`,
                `rounds rework ${d.facts.rounds.rework} · CI ${d.facts.rounds.ci} · conflict ${d.facts.rounds.conflict}`,
                d.facts.retries > 0 && `retries ${d.facts.retries}`,
                d.facts.tokens > 0 && `tokens ${d.facts.tokens}`,
                d.facts.cost !== null && `cost $${d.facts.cost.toFixed(2)}`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
            {d.facts.lastRun !== '' && <Text dimColor>last run {d.facts.lastRun}</Text>}
            {d.facts.review && (d.facts.review.findings.length > 0 || d.facts.review.verdict !== '') && (
              <Box flexDirection="column">
                <Text bold>
                  {`Last review${d.facts.review.round !== null ? ` (round ${d.facts.review.round})` : ''}${d.facts.review.verdict !== '' ? ` - ${d.facts.review.verdict}` : ''}`}
                </Text>
                {d.facts.review.findings.map((f, i) => (
                  <Text key={i} color={f.severity === 'must-fix' ? 'red' : undefined}>
                    {`${f.severity}${f.where !== '' ? ` ${f.where}` : ''}: ${f.text}`}
                  </Text>
                ))}
              </Box>
            )}
            {d.facts.runs && d.facts.runs.length > 0 && (
              <Box flexDirection="column">
                <Text bold>Runs</Text>
                {d.facts.runs.map((r, i) => (
                  <Text key={i} dimColor>
                    {`${r.role} · tokens ${r.tokens}${r.cost !== null ? ` · cost $${r.cost.toFixed(2)}` : ''}`}
                  </Text>
                ))}
              </Box>
            )}
          </Box>
        )}
        {d?.kind === 'task' && d.waitsFor && d.waitsFor.length > 0 && (
          <Box flexDirection="column">
            <Text bold>Waiting for</Text>
            {d.waitsFor.map((w, i) => (
              <Text key={i} color="yellow">
                {w}
              </Text>
            ))}
          </Box>
        )}
        {d?.kind === 'task' && d.actions && d.actions.length > 0 && (
          <Box flexDirection="row">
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
          <Box flexDirection="row">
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
              <Box key={`field-${field}`} flexDirection="row">
                <Text dimColor>{field}: </Text>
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
        {t.actionNotice !== '' && <Text color="yellow">{t.actionNotice}</Text>}
        {d?.kind === 'task' && d.canDone && (
          <Box flexDirection="column">
            {d.checkFailing ? <Text color="yellow">check failing: {d.checkFailing}</Text> : null}
            {t.confirmDone ? (
              <Button
                key="done-confirm"
                label={`Mark ${d.name} as done? Press to confirm`}
                onPress={async () => {
                  await update($, taskView, (s) => ({ ...s, confirmDone: false }));
                  await act($, 'done', '', d.name);
                  await loadItem($);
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
            <Text bold>Timeline</Text>
            {d.timeline.map((e, i) => (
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
    const { Box, Text, Button, TextInput } = $.ui.resolve(e) as ReturnType<typeof $.ui.resolve> & { TextInput: any };
    const v = await read($, view);
    const form = await read($, addForm);
    if (v.state === 'none') return <Text dimColor>{noneText()}</Text>;
    if (v.state === 'error') return <Text color="red">Status failed: {v.message}</Text>;

    const cols = Math.max(24, e.props.bodyColumns ?? WIDTH);
    const c = v.counts;
    const dot = v.paused ? 'yellow' : v.running ? 'green' : 'red';

    // Progress bar: each stage at least one cell when present.
    const bw = Math.max(10, cols - 11);
    const cell = (n: number) => (n > 0 ? Math.max(1, Math.floor((n * bw) / Math.max(1, c.total))) : 0);
    const cDone = cell(c.done),
      cReview = cell(c.review),
      cDoing = cell(c.doing),
      cBlocked = cell(c.blocked);
    const cTodo = Math.max(0, bw - cDone - cReview - cDoing - cBlocked);
    const seg = (n: number, color: string, ch: string) => (n > 0 ? <Text color={color}>{ch.repeat(n)}</Text> : null);
    const counts = (['doing', 'review', 'blocked', 'todo'] as const)
      .filter((s) => c[s] > 0)
      .map((s) => `${c[s]} ${s}`)
      .join(' · ');

    const visible = v.rows.filter((r) => r.status !== 'cancelled' && r.status !== 'done');
    const longest = Math.max(0, ...v.rows.map((r) => r.name.length));
    const namew = Math.max(12, Math.min(longest, Math.floor((cols * 2) / 5) - 3));
    const infow = cols - 10 - namew - 1;
    const isClosed = (status: string) => status === 'done' || status === 'cancelled';
    const closedCount = v.projects.filter((p) => isClosed(p.status)).length;
    const projs = v.projects.filter((p) => !isClosed(p.status) || v.showClosed || p.counts.total > p.counts.done);
    const room = Math.max(
      3,
      (e.viewport?.rows ?? 30) -
        24 -
        (v.showAllAttention ? v.attention.length : Math.min(3, v.attention.length)) -
        (projs.length ? projs.length + 5 : 0) -
        (closedCount > 0 ? 1 : 0),
    );
    const inProgress = visible.filter((r) => r.status === 'doing' || r.status === 'review');
    const upcoming = visible.filter((r) => r.status === 'blocked' || r.status === 'todo').slice(0, NEXT);
    const all = [...inProgress, ...upcoming];
    const shown = all.slice(0, Math.max(room, inProgress.length));

    return (
      <Box flexDirection="column">
        <Text>
          <Text bold>factory </Text>
          <Text color={dot}>● {v.paused ? 'paused' : v.running ? 'running' : 'stopped'}</Text>
          {v.heartbeatAge >= 0 && <Text dimColor> hb {v.heartbeatAge}s</Text>}
        </Text>
        <Text dimColor>{fit(agentsLine(v), cols)}</Text>
        {v.notice !== '' && <Text color="yellow">{fit(v.notice, cols)}</Text>}
        {v.alerts.map((a, i) => (
          <Button
            key={v.alerts.findIndex((o) => o.task === a.task) === i ? `alert:${a.task}` : `alert:${a.task}:${a.kind}`}
            label={fit(`${a.message} · ${age(Math.max(0, (Date.now() - a.at) / 1000))}`, cols)}
            plain
            onPress={() => openItem($, 'task', a.task)}
          />
        ))}
        {v.alerts.length > 0 && (
          <Button
            key="alerts-clear"
            label="Clear"
            plain
            onPress={() => update($, view, (s) => ({ ...s, alerts: [] }))}
          />
        )}
        {v.stale !== '' && (
          <Text color="yellow" dimColor>
            {fit(`stale: ${v.stale}`, cols)}
          </Text>
        )}

        <Text>
          {c.total > 0 && seg(cDone, 'green', '█')}
          {c.total > 0 && seg(cReview, 'yellow', '█')}
          {c.total > 0 && seg(cDoing, 'cyan', '█')}
          {c.total > 0 && seg(cBlocked, 'red', '█')}
          {c.total > 0 && seg(cTodo, 'gray', '░')}
          {c.total > 0 ? ' ' : ''}
          {c.done}/{c.total}
        </Text>
        <Text dimColor>{fit(counts, cols)}</Text>
        <Text> </Text>

        <Box flexDirection="column">
          {v.limits.length === 0 ? (
            <Text dimColor>plan usage: no reading yet</Text>
          ) : (
            v.limits.map((l) => {
              const pct = Math.max(0, Math.min(100, l.percentUsed));
              const lw = Math.max(6, cols - 16);
              const filled = Math.round((pct * lw) / 100);
              const reset = l.resetsAt ? until(l.resetsAt, Date.now()) : '';
              return (
                <Text>
                  <Text dimColor>{(LIMIT_LABEL[l.kind] ?? l.kind).padEnd(3)}</Text>
                  <Text color={hot(pct)}>{'█'.repeat(filled)}</Text>
                  <Text dimColor>{'░'.repeat(lw - filled)}</Text> {String(Math.round(pct)).padStart(3)}%
                  <Text dimColor>{reset ? ` ↻${reset}` : ''}</Text>
                </Text>
              );
            })
          )}
        </Box>
        <Text> </Text>

        {v.attention.length > 0 ? (
          <Box flexDirection="column">
            <Text>
              <Text bold color="yellow">
                NEEDS YOU
              </Text>
              <Text color="yellow" bold>
                {' '}
                [{v.attention.length}]
              </Text>
            </Text>
            {ATTENTION_GROUPS.map(([action, label]) => {
              const items = (v.showAllAttention ? v.attentionItems : v.attentionItems.slice(0, 3)).filter(
                (a) => a.action === action,
              );
              if (items.length === 0) return null;
              return (
                <Box key={`attn-group:${action}`} flexDirection="column">
                  <Text dimColor>
                    {label} ({items.length})
                  </Text>
                  {items.map((a) =>
                    a.target ? (
                      <Button
                        key={`attn:${a.kind}:${a.target}:${a.text}`}
                        plain
                        onPress={() => openItem($, a.kind as 'task' | 'project', a.target)}
                      >
                        {fit(`! ${a.text}${a.pr ? ` · ${a.pr}` : ''}`, cols)}
                      </Button>
                    ) : (
                      <Text>
                        <Text color="yellow">!</Text> {fit(a.text, cols - 2)}
                      </Text>
                    ),
                  )}
                </Box>
              );
            })}
            {v.attention.length > 3 && (
              <Button
                key="attention"
                hotkey="a"
                onPress={() => update($, view, (s) => ({ ...s, showAllAttention: !s.showAllAttention }))}
              >
                {v.showAllAttention ? 'a show less' : `a +${v.attention.length - 3} more`}
              </Button>
            )}
          </Box>
        ) : (
          <Text dimColor>✓ nothing needs you</Text>
        )}
        {v.notes.map((n) => (
          <Text dimColor>{fit(`~ ${n}`, cols)}</Text>
        ))}
        <Text> </Text>

        {projs.length > 0 && (
          <Box flexDirection="column">
            {(() => {
              // A bordered table spanning the pane: status icon + ID | P (priority icon) | progress bar + done/total | STATE (activity;
              // the status is the icon). The progress bar is dropped when STATE would get too narrow.
              const idw = Math.max(2, ...projs.map((p) => (p.id || p.name).length));
              const dw = Math.max(4, ...projs.map((p) => `${p.counts.done}/${p.counts.total}`.length));
              const c1 = 2 + idw;
              const fixed = 5 + 8 + c1 + 1; // five vertical bars, the cells' padding, the ID and P cells
              // the done/total label is drawn inside the bar, centered; below 4 spare cells the bar becomes a plain DONE column
              let barw = Math.min(12, Math.max(0, cols - fixed - 18));
              if (barw < dw + 2) barw = 0;
              const c3 = barw || dw;
              const c4 = Math.max(0, cols - fixed - c3);
              const line = (l: string, m: string, r: string) => (
                <Text dimColor>
                  {l}
                  {'─'.repeat(c1 + 2)}
                  {m}
                  {'─'.repeat(3)}
                  {m}
                  {'─'.repeat(c3 + 2)}
                  {m}
                  {'─'.repeat(c4 + 2)}
                  {r}
                </Text>
              );
              const bar = <Text dimColor>│</Text>;
              return (
                <Box flexDirection="column">
                  {line('┌', '┬', '┐')}
                  <Text
                    dimColor
                  >{`│ ${'ID'.padEnd(c1)} │ P │ ${(barw >= 8 ? 'PROGRESS' : 'DONE').padStart(Math.floor((c3 + (barw >= 8 ? 8 : 4)) / 2)).padEnd(c3)} │ ${'STATE'.padEnd(c4)} │`}</Text>
                  {line('├', '┼', '┤')}
                  {projs.map((p) => {
                    const pc = p.counts;
                    const si = PROJECT_ICON[p.status] ?? { icon: '▸', color: 'gray' };
                    // priority as an icon: critical ▲ red, high ▲ yellow, low ▽ dim, medium blank
                    const prio =
                      p.priority === 'critical'
                        ? { icon: '▲', color: 'red' }
                        : p.priority === 'high'
                          ? { icon: '▲', color: 'yellow' }
                          : p.priority === 'low'
                            ? { icon: '▽', color: 'gray' }
                            : { icon: ' ', color: 'gray' };
                    const parts = isClosed(p.status)
                      ? [`${p.status === 'done' ? 'took' : 'cancelled ·'} ${age(p.workSeconds)}`]
                      : [
                          p.planning !== ''
                            ? `planner · ${p.planning}`
                            : p.status === 'planning'
                              ? 'planner queued'
                              : '',
                          pc.doing + pc.review ? `${pc.doing + pc.review} active` : '',
                          pc.blocked ? `${pc.blocked} blocked` : '',
                        ].filter(Boolean);
                    const filled = pc.total > 0 ? Math.round((pc.done / pc.total) * barw) : 0;
                    const label = `${pc.done}/${pc.total}`;
                    const lpad = Math.floor((barw - label.length) / 2);
                    const cells = (' '.repeat(lpad) + label).padEnd(barw);
                    const row = (
                      <Text>
                        {bar} <Text color={si.color}>{si.icon}</Text> {(p.id || p.name).padEnd(idw)} {bar}{' '}
                        <Text color={prio.color}>{prio.icon}</Text> {bar}{' '}
                        {barw > 0 ? (
                          <Text>
                            <Text backgroundColor="green" color="black">
                              {cells.slice(0, filled)}
                            </Text>
                            <Text backgroundColor="gray" color="white">
                              {cells.slice(filled)}
                            </Text>
                          </Text>
                        ) : (
                          label.padStart(dw)
                        )}{' '}
                        {bar} <Text dimColor>{fit(parts.join(' · '), c4).padEnd(c4)}</Text> {bar}
                      </Text>
                    );
                    return p.id ? (
                      <Button key={`project:${p.id}`} plain onPress={() => openItem($, 'project', p.id)}>
                        {row}
                      </Button>
                    ) : (
                      row
                    );
                  })}
                  {line('└', '┴', '┘')}
                </Box>
              );
            })()}
          </Box>
        )}
        {closedCount > 0 && (
          <Button
            key="closed"
            label={v.showClosed ? 'Hide closed projects' : 'Show closed projects'}
            onPress={() => update($, view, (s) => ({ ...s, showClosed: !s.showClosed }))}
          />
        )}
        {(projs.length > 0 || closedCount > 0) && <Text> </Text>}
        <Text dimColor>{fit(`  ${'STAGE'.padEnd(7)} ${'TASK'.padEnd(namew)}${infow >= 8 ? ' STATE' : ''}`, cols)}</Text>
        {shown.map((r) => {
          const wide = infow >= 32 && r.stats !== '' && r.status !== 'blocked' && r.status !== 'todo';
          const info = fit(wide ? `${r.info}${r.info ? ' · ' : ''}${r.stats}` : r.info, infow);
          return (
            <Button key={`task:${r.name}`} plain onPress={() => openItem($, 'task', r.name)}>
              <Text color={COLOR[r.stage] ?? 'gray'}>
                {ICON[r.stage] ?? '○'} {r.stage.padEnd(7)}
              </Text>{' '}
              {fit(r.name, namew).padEnd(namew)}{' '}
              <Text color={r.status === 'blocked' ? 'red' : undefined} dimColor={r.status !== 'blocked'}>
                {infow >= 8 ? info : ''}
              </Text>
            </Button>
          );
        })}
        {visible.length > shown.length && <Text dimColor> +{visible.length - shown.length} more waiting</Text>}
        {(() => {
          const costs = v.projects.filter((p) => p.cost && (p.cost.usd > 0 || p.cost.maxUsd != null));
          if (costs.length === 0) return null;
          const days = new Map<string, number>();
          for (const p of costs) for (const d of p.cost?.perDay ?? []) days.set(d.day, (days.get(d.day) ?? 0) + d.usd);
          const recent = [...days].sort(([a], [b]) => a.localeCompare(b)).slice(-5);
          const barw = Math.max(4, Math.min(12, cols - 24));
          return (
            <Box flexDirection="column">
              <Text> </Text>
              <Text bold>Cost</Text>
              {costs.map((p) => {
                const c = p.cost as NonNullable<ViewProject['cost']>;
                const share = c.share ?? 0;
                const warn = c.maxUsd != null && share >= 0.8;
                const filled = Math.min(barw, Math.round(share * barw));
                return (
                  <Text key={`cost:${p.id}`} color={warn ? 'red' : undefined}>
                    {fit(`${(p.id || p.name).padEnd(8)} $${c.usd.toFixed(2)}`, cols - barw - 12)}
                    {c.maxUsd != null
                      ? ` ${'█'.repeat(filled)}${'░'.repeat(barw - filled)} ${Math.round(share * 100)}% of $${c.maxUsd}${warn ? ' ⚠' : ''}`
                      : ''}
                  </Text>
                );
              })}
              {recent.length > 0 && (
                <Text dimColor>{fit(recent.map(([d, u]) => `${d.slice(5)} $${u.toFixed(2)}`).join(' · '), cols)}</Text>
              )}
            </Box>
          );
        })()}
        {(() => {
          const weeks = (v.weekly?.weeks ?? []).slice(-4).reverse();
          if (!weeks.some((w) => w.done > 0 || w.usd > 0)) return null;
          const spark = (a: number[]): string => {
            const max = Math.max(...a);
            return a.map((x) => (max > 0 ? '▁▂▃▄▅▆▇█'[Math.min(7, Math.floor((x / max) * 7.999))] : '▁')).join('');
          };
          return (
            <Box flexDirection="column">
              <Text> </Text>
              <Text bold>Looking back</Text>
              {weeks.map((w) => (
                <Text key={`week:${w.week}`} dimColor>
                  {fit(
                    `${w.week.slice(5)} ${w.done} done · ${w.merged} merged · $${w.usd.toFixed(2)} · ${Math.round(w.firstPassRate * 100)}% first pass`,
                    cols,
                  )}
                </Text>
              ))}
              {(v.weekly?.costPerProject ?? []).map((p) => (
                <Text key={`trend:${p.project}`}>
                  {fit(`${(p.project || 'ad hoc').padEnd(8)} ${spark(p.usd.slice(-12))}`, cols)}
                </Text>
              ))}
            </Box>
          );
        })()}
        {v.heldPrs.length > 0 && (
          <Box flexDirection="column">
            <Text> </Text>
            <Text bold>Held PRs ({v.heldPrs.length})</Text>
            {v.heldPrs.map((hp) => (
              <Box key={`held:${hp.task}`} flexDirection="column">
                <Button key={`held-open:${hp.task}`} plain onPress={() => openItem($, 'task', hp.task)}>
                  {fit(hp.task, cols)}
                </Button>
                <Text dimColor>
                  {fit(`  CI ${hp.ci || '?'} · ${hp.verdict} · ${hp.why}${hp.pr ? ` · ${hp.pr}` : ''}`, cols)}
                </Text>
                {hp.queued ? (
                  <Text color="green"> merge queued</Text>
                ) : v.mergeConfirm === hp.task ? (
                  <Button
                    key={`merge-confirm:${hp.task}`}
                    label={`Merge ${hp.task}? Click to confirm`}
                    onPress={() => mergeHeld($, hp.task)}
                  />
                ) : (
                  <Button
                    key={`merge:${hp.task}`}
                    label="MERGE"
                    onPress={() => {
                      void update($, view, (s) => ({ ...s, mergeConfirm: hp.task }));
                      void $.clock.after(CONFIRM_MS, () =>
                        update($, view, (s) => (s.mergeConfirm === hp.task ? { ...s, mergeConfirm: '' } : s)),
                      );
                    }}
                  />
                )}
                {v.mergeNotice[hp.task] ? (
                  <Text color={hp.queued ? 'green' : 'yellow'}>{fit(v.mergeNotice[hp.task] as string, cols)}</Text>
                ) : null}
              </Box>
            ))}
          </Box>
        )}
        <Text> </Text>
        <Box flexDirection="column">
          <Button
            key="add-toggle"
            label={form.open ? '▾ Add a task' : '▸ Add a task'}
            plain
            onPress={() => update($, addForm, (s) => ({ ...s, open: !s.open }))}
          />
          {form.open && (
            <Box flexDirection="column">
              <Text dimColor>
                {fit('Title, description, project (or ad hoc), priority. Overlap and merge: /sf:task:add.', cols)}
              </Text>
              <TextInput
                key="add-title"
                placeholder="title"
                value={form.title}
                onChange={(t: string) => update($, addForm, (s) => ({ ...s, title: t }))}
                onSubmit={() => submitForm($)}
              />
              <TextInput
                key="add-description"
                placeholder="description"
                value={form.description}
                onChange={(t: string) => update($, addForm, (s) => ({ ...s, description: t }))}
                onSubmit={() => submitForm($)}
              />
              <Button
                key="add-project"
                label={`project: ${form.project || 'ad hoc'}`}
                onPress={() =>
                  update($, addForm, (s) => ({
                    ...s,
                    project: cycle(
                      ['', ...v.projects.filter((p) => p.id && !isClosed(p.status)).map((p) => p.id)],
                      s.project,
                    ),
                  }))
                }
              />
              {form.project === '' && (
                <Button
                  key="add-priority"
                  label={`priority: ${form.priority || 'default'}`}
                  onPress={() => update($, addForm, (s) => ({ ...s, priority: cycle(PRIORITIES, s.priority) }))}
                />
              )}
              <Button key="add-submit" label={form.busy ? 'Adding…' : 'Add task'} onPress={() => submitForm($)} />
              {form.notice !== '' && <Text color={form.failed ? 'red' : 'green'}>{fit(form.notice, cols)}</Text>}
            </Box>
          )}
        </Box>
        <Text> </Text>

        {v.totals !== '' && <Text dimColor>{fit(v.totals, cols)}</Text>}
        <Text dimColor>{fit('t = turns, tokens in/out, finished runs only', cols)}</Text>
        <Box>
          {v.running ? (
            <Box>
              <Button
                key="pause"
                label={v.paused ? 'Resume' : 'Pause'}
                onPress={() => act($, v.paused ? 'resume' : 'pause')}
              />
              <Text> </Text>
              <Button
                key="stop"
                label={v.confirm === 'x' ? 'Stop the dispatcher? Click to confirm' : 'Stop'}
                onPress={() =>
                  v.confirm === 'x'
                    ? act($, 'stop')
                    : (update($, view, (s) => ({ ...s, confirm: 'x' as const })),
                      void $.clock.after(CONFIRM_MS, () => update($, view, (s) => ({ ...s, confirm: '' as const }))))
                }
              />
            </Box>
          ) : (
            <Button key="start" label="Start" onPress={() => act($, 'start')} />
          )}
        </Box>

        {v.logTail.length > 0 && <Text> </Text>}
        {v.logTail.slice(-4).map((l, i) => {
          const p = logParts(
            l,
            v.rows.map((r) => r.name),
            localDate(),
          );
          const tail = `] ${p.text}`;
          const head = `[${p.stamp}${p.id ? ' ' : ''}`;
          const room = Math.max(1, cols - head.length - p.id.length);
          return (
            <Box key={`log:${i}`}>
              <Text dimColor>{head}</Text>
              {p.id && p.name ? (
                <Button key={`log:${i}:${p.name}`} plain onPress={() => openItem($, 'task', p.name)}>
                  {p.id}
                </Button>
              ) : (
                <Text dimColor>{p.id}</Text>
              )}
              <Text dimColor>{fit(tail, room)}</Text>
            </Box>
          );
        })}
      </Box>
    );
  });
};
