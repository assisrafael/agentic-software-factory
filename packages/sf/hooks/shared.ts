import type { DispatcherView } from '../types';

export const CONFIRM_MS = 5000; // a Stop left unconfirmed falls back to `Stop`
export const NEXT = 5; // tasks listed after the ones in progress

// The one colour table of the sidebar: every tab and the legend take a status's look from here, so a status has the
// same colour everywhere. Colour is kept for meaning: green running, yellow waiting on a person, red blocked, orange the
// one next action. Finished work and plain information are dim (no colour). The selected tab and open item are bold.
export const ORANGE = '#ff8800';
export type Look = { color?: string; dim?: boolean };
export const LOOK: Record<string, Look> = {
  doing: { color: 'green' },
  review: { color: 'yellow' },
  you: { color: 'yellow' },
  waiting: { color: 'yellow' },
  blocked: { color: 'red' },
  next: { color: ORANGE },
  done: { dim: true },
  todo: { dim: true },
  cancelled: { dim: true },
};
/** Text props for a status: `<Text {...look('blocked')}>`. Unknown statuses are dim. */
export const look = (status: string) => {
  const l = LOOK[status] ?? { dim: true };
  return { ...(l.color ? { color: l.color } : {}), ...(l.dim ? { dimColor: true } : {}) };
};
export const colorOf = (status: string) => LOOK[status]?.color;
export const ICON: Record<string, string> = {
  doing: '●',
  review: '◐',
  blocked: '✗',
  done: '✓',
  todo: '○',
  you: '☞',
  cancelled: '–',
};

export const LIMIT_LABEL: Record<string, string> = {
  five_hour: '5h',
  seven_day: '7d',
  spend_limit: '$',
};
export const until = (iso: string, now: number) => {
  const s = (Date.parse(iso) - now) / 1000;
  if (!Number.isFinite(s) || s <= 0) return '';
  // From 24 hours: days and hours (`4d19h`); minutes add nothing at that scale.
  return s >= 86400 ? `${Math.floor(s / 86400)}d${Math.floor((s % 86400) / 3600)}h` : age(s);
};
export const hot = (p: number) => (p >= 90 ? colorOf('blocked') : p >= 70 ? colorOf('waiting') : colorOf('doing'));
// The host status line: `5h ███░░ 62% ↻1h20m · 7d ██░░░ 38% ↻3d0h`, then `⏸ usage hold until 14:05 UTC` while the
// dispatcher holds new agents for the limit. Plain text (a status line takes no colours); '' clears it. A copy of
// usageLine in src/watch.ts. The spend limit is left out: it is not plan usage.
export const usageLine = (
  limits: { kind: string; percentUsed: number; resetsAt: string }[],
  hold: string,
  now: number,
  /** when set, the 7-day window shows only above this percentage (the 5-hour one always shows) */
  sevenDayAbovePct?: number,
) => {
  const ok = (l: { percentUsed: number }) => typeof l.percentUsed === 'number' && Number.isFinite(l.percentUsed);
  const list = limits ?? [];
  // An unreadable window prints `?` (it cannot be proven below its threshold); a 5-hour window missing from a
  // non-empty reading is `5h ?` too. No reading at all (no list) shows nothing.
  const missing5h = list.length > 0 && !list.some((l) => l.kind === 'five_hour');
  const parts = list
    .filter(
      (l) =>
        l.kind === 'five_hour' ||
        (l.kind === 'seven_day' && (!ok(l) || sevenDayAbovePct === undefined || l.percentUsed > sevenDayAbovePct)),
    )
    .map((l) => {
      if (!ok(l)) return `${LIMIT_LABEL[l.kind]} ?`;
      const pct = Math.max(0, Math.min(100, l.percentUsed));
      const filled = Math.round(pct / 20);
      const reset = l.resetsAt ? until(l.resetsAt, now) : '';
      return `${LIMIT_LABEL[l.kind]} ${'█'.repeat(filled)}${'░'.repeat(5 - filled)} ${Math.round(pct)}%${reset ? ` ↻${reset}` : ''}`;
    });
  if (missing5h) parts.unshift('5h ?');
  if (hold) parts.push(`⏸ usage hold until ${hold}`);
  return parts.join(' · ');
};

export const PROJECT_ICON: Record<string, { icon: string; status: string }> = {
  active: { icon: '▸', status: 'doing' },
  paused: { icon: '‖', status: 'waiting' },
  draft: { icon: '✎', status: 'todo' },
  planning: { icon: '⟳', status: 'doing' },
  done: { icon: '✓', status: 'done' },
  cancelled: { icon: '✕', status: 'cancelled' },
};
// The attention list's groups, in display order: what each entry asks the person to do.
export const ATTENTION_GROUPS: [string, string][] = [
  ['merge', 'merge'],
  ['review', 'review'],
  ['close', 'close'],
  ['do', 'do'],
  ['unblock', 'unblock'],
  ['resume', 'resume'],
  ['dispatcher', 'dispatcher'],
];

export const TASK_ID = /^(?:[A-Z][A-Z0-9]*-\d+|T\d+)(?=-|$)/;
export const PR_URL = /(?:\bPR )?https:\/\/github\.com\/[^\s/]+\/[^\s/]+\/pull\/(\d+)\S*/g;
// Display-only shortening of a log line (a copy of src/logline.ts): [<time-or-date> <task-id>] <message>.
export const logParts = (line: string, names: string[], today: string) => {
  const m = /^\[(\d{4})-(\d\d-\d\d)(?: (\d\d:\d\d)(?::\d\d)?)?\] ?(.*)$/.exec(line);
  if (!m)
    return {
      stamp: '',
      id: '',
      name: '',
      text: line.replace(PR_URL, 'PR #$1'),
    };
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
export const localDate = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const fit = (t: string, w: number) => (t.length > w ? `${t.slice(0, Math.max(1, w - 1))}…` : t);
// The parts of the one header every section of every tab uses (rendered by SectionHeader.tsx): the title, a line
// filling the row and the count at the right edge. The line takes what title and count leave over, so a narrow pane
// shortens the line, never the count; the whole header is at most `cols` wide, so it never wraps.
export const SECTION_COLOR = undefined; // titles are bold, not coloured
export const sectionParts = (cols: number, title: string, count?: number | string) => {
  const n = count === undefined ? '' : String(count);
  const tail = n ? n.length + 1 : 0;
  const t = fit(title, Math.max(1, cols - 3 - tail));
  return {
    title: t,
    line: '─'.repeat(Math.max(1, cols - t.length - 2 - tail)),
    count: n,
  };
};
export const age = (s: number) =>
  s < 60
    ? `${Math.floor(s)}s`
    : s < 3600
      ? `${Math.floor(s / 60)}m`
      : `${Math.floor(s / 3600)}h${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m`;

// A duration for an estimate as [number, unit]: 45 m, 1.5 h, 3 d.
const short = (sec: number): [number, string] => {
  const m = Math.max(1, Math.round(sec / 60));
  if (m < 60) return [m, 'm'];
  const h = m / 60;
  if (h < 24) return [Math.round(h * 10) / 10, 'h'];
  return [Math.round((h / 24) * 10) / 10, 'd'];
};
// 45–90m, 1.5–3h, 2h–1.5d: the unit is written once when both ends share it
export const timeRange = (r: { optimistic: number; pessimistic: number }) => {
  const [a, ua] = short(r.optimistic);
  const [b, ub] = short(r.pessimistic);
  return ua === ub ? `${a}–${b}${ub}` : `${a}${ua}–${b}${ub}`;
};
// 1234 -> 1.2k, 2500000 -> 2.5M
export const tokenCount = (n: number) =>
  n >= 1e6 ? `${Math.round(n / 1e5) / 10}M` : n >= 1e3 ? `${Math.round(n / 100) / 10}k` : String(n);
export const usdRange = (r: { optimistic: number; pessimistic: number }) =>
  `$${Math.round(r.optimistic)}–${Math.round(r.pessimistic)}`;

// The estimate shown beside a project's activity, or '' when it has none (only active projects have one).
export const estimateText = (
  status: string,
  e:
    | {
        noData: boolean;
        timeSeconds: { optimistic: number; pessimistic: number } | null;
        usd: { optimistic: number; pessimistic: number } | null;
        stoppedByBudget: boolean;
        needsPeople: boolean;
      }
    | null
    | undefined,
) => {
  if (status !== 'active' || !e) return '';
  if (e.noData) return 'no data yet';
  if (e.needsPeople) return 'waiting';
  const out: string[] = [];
  if (e.timeSeconds) out.push(timeRange(e.timeSeconds));
  // a trailing ! marks a project whose budget would stop it
  if (e.usd) out.push(usdRange(e.usd) + (e.stoppedByBudget ? '!' : ''));
  else if (e.stoppedByBudget) out.push('!budget');
  return out.join(' ');
};

// The combined estimate of all pending tasks, or '' when nothing is pending or it could not be computed.
// People's waits and a budget stop are written alongside the range: "1.5–3h $3–8! · 2 waits".
export const overallEstimateText = (
  pending: number,
  e:
    | {
        noData: boolean;
        timeSeconds: { optimistic: number; pessimistic: number } | null;
        usd: { optimistic: number; pessimistic: number } | null;
        stoppedByBudget: boolean;
        waits: number;
      }
    | null
    | undefined,
) => {
  if (pending <= 0 || !e) return '';
  if (e.noData) return 'no data yet';
  const out: string[] = [];
  if (e.timeSeconds) out.push(timeRange(e.timeSeconds));
  if (e.usd) out.push(usdRange(e.usd) + (e.stoppedByBudget ? '!' : ''));
  else if (e.stoppedByBudget) out.push('!budget');
  const range = out.join(' ');
  const wait = e.waits > 0 ? `${e.waits} wait${e.waits === 1 ? '' : 's'}` : '';
  return [range, wait].filter(Boolean).join(' · ');
};

export const isClosed = (status: string) => status === 'done' || status === 'cancelled';

export type Tab = 'overview' | 'projects' | 'metrics';
export const TABS: [Tab, string][] = [
  ['overview', 'Overview'],
  ['projects', 'Projects'],
  ['metrics', 'Metrics'],
];

/** What a tab component gets from the sidebar: the engine, the pane's widgets, the view and the actions on it. */
export type TabCtx = {
  /** run a callback after a delay on the engine clock */
  after: (ms: number, fn: () => unknown) => unknown;
  ui: { Box: any; Text: any; Button: any };
  v: DispatcherView;
  cols: number;
  /** terminal rows available to the pane */
  rows: number;
  openItem: (kind: 'task' | 'project', name: string) => unknown;
  mergeHeld: (task: string) => unknown;
  /** put text in the prompt box without running it */
  fillPrompt: (text: string) => unknown;
  setView: (fn: (s: DispatcherView) => DispatcherView) => unknown;
  /** run a project command (approve, resume, pause, close, cancel) and show its answer */
  projectAction: (action: string, id: string) => unknown;
};

// The box part of the status line: only the gauges in alert, `mem 2.5/2.9 GB · cpu 4/3 · disk 19G`, '' when none is
// (or the box is unreadable). mem: free memory below the dispatcher's hold threshold (min_free_mb), red below half of
// it; cpu: load above the CPUs; disk: free disk below `status_line.disk_warn_mb`, red below `disk_alert_mb`.
export const DISK_YELLOW_MB = 50 * 1024; // default of status_line.disk_warn_mb
export const DISK_RED_MB = 20 * 1024; // default of status_line.disk_alert_mb
export const USAGE_7D_PCT = 70; // default of status_line.usage_7d_pct
export type StatusThresholds = { diskWarnMb: number; diskAlertMb: number; usage7dPct: number };
export const STATUS_DEFAULTS: StatusThresholds = {
  diskWarnMb: DISK_YELLOW_MB,
  diskAlertMb: DISK_RED_MB,
  usage7dPct: USAGE_7D_PCT,
};
const paint = (code: number, t: string) => `\u001b[${code}m${t}\u001b[0m`;
export const boxLine = (
  b:
    | {
        memUsedMb: number;
        memTotalMb: number;
        load: number;
        cpus: number;
        minFreeMb: number;
        diskFreeMb?: number | null;
      }
    | null
    | undefined,
  th: Partial<StatusThresholds> | null | undefined = STATUS_DEFAULTS,
) => {
  if (!b) return '';
  const warn = th?.diskWarnMb ?? DISK_YELLOW_MB;
  const alert = th?.diskAlertMb ?? DISK_RED_MB;
  const free = b.memTotalMb - b.memUsedMb;
  const gb = (mb: number) => (mb / 1024).toFixed(1);
  const parts: string[] = [];
  const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
  // A value that cannot be read prints `?`: it cannot be proven healthy.
  if (!num(b.memTotalMb) || !(b.memTotalMb > 0) || !num(b.memUsedMb)) parts.push(paint(33, 'mem ?'));
  else if (b.minFreeMb > 0 && free < b.minFreeMb) {
    const mem = `mem ${gb(b.memUsedMb)}/${gb(b.memTotalMb)} GB`;
    parts.push(paint(free < b.minFreeMb / 2 ? 31 : 33, mem));
  }
  if (!num(b.load) || !num(b.cpus)) parts.push(paint(33, 'cpu ?'));
  else if (b.load > b.cpus) parts.push(paint(33, `cpu ${b.load}/${b.cpus}`));
  const d = b.diskFreeMb;
  if (!num(d) || d < 0) parts.push(paint(33, 'disk ?'));
  else if (d < warn) {
    const disk = `disk ${d < 1024 ? `${Math.floor(d)}MB` : `${Math.floor(d / 1024)}G`}`;
    parts.push(paint(d < alert ? 31 : 33, disk));
  }
  return parts.join(' · ');
};

// The task bar of the status line: one symbol per stage, blocked marked apart. Cells are shared out by count (largest
// remainder), every stage present keeps at least one cell while there is room. '' with no tasks or no cells.
export const BAR_SYMBOL = { done: '█', review: '▓', doing: '▒', todo: '░', blocked: '✗' } as const;
const BAR_ORDER = ['done', 'review', 'doing', 'blocked', 'todo'] as const;
export const taskBar = (counts: Partial<Record<keyof typeof BAR_SYMBOL, number>>, cells: number) => {
  const n = (k: (typeof BAR_ORDER)[number]) => Math.max(0, counts[k] ?? 0);
  const total = BAR_ORDER.reduce((s, k) => s + n(k), 0);
  if (total === 0 || cells <= 0) return '';
  const present = BAR_ORDER.filter((k) => n(k) > 0);
  const alloc: Record<string, number> = {};
  let left = cells;
  for (const k of present) {
    alloc[k] = cells >= present.length ? 1 : 0;
    left -= alloc[k];
  }
  // the rest by largest remainder of the exact share
  const rest = Math.max(0, left);
  const exact = present.map((k) => ({ k, x: (n(k) / total) * rest }));
  for (const e of exact) {
    alloc[e.k] += Math.floor(e.x);
    left -= Math.floor(e.x);
  }
  exact.sort((a, b) => b.x - Math.floor(b.x) - (a.x - Math.floor(a.x)));
  for (let i = 0; left > 0 && i < exact.length; i++, left--) alloc[exact[i].k]++;
  return BAR_ORDER.map((k) => BAR_SYMBOL[k].repeat(alloc[k] ?? 0)).join('');
};

// The parts to draw in colour, or null when the plain string must stay: a colourless viewport (NO_COLOR, a dumb
// terminal) or nothing to show.
export const colourParts = <P>(viewport: { isColorless?: boolean } | null | undefined, parts: P[]) =>
  viewport?.isColorless || parts.length === 0 ? null : parts;

// One piece of the status line and what it means: the colour follows the tone. `sep` is what goes before it
// (default ` · `; the cells of the task bar join with '').
export type Tone = 'plain' | 'dim' | 'working' | 'attention' | 'warn' | 'alert';
export type Part = { text: string; tone: Tone; sep?: string };
export const partsText = (parts: Part[]) => parts.map((p, i) => (i === 0 ? '' : (p.sep ?? ' · ')) + p.text).join('');
// Tone to terminal colour: blue = the machine is working, pink = needs the person, yellow/red = resource pressure.
export const TONE_COLOR: Record<Tone, string | undefined> = {
  plain: undefined,
  dim: undefined,
  working: 'blue',
  attention: 'magenta',
  warn: 'yellow',
  alert: 'red',
};

// The whole factory status line, plain text: `▒▒░░ 3/9 · agents 1/3 · 5h … · mem … · cpu …`.
// Three groups joined by ' │ ': the work (task bar, done/total, agent slots), what waits on the person (attention items, dispatcher state), the resources (plan usage: 5h always, 7d above its threshold, the hold marker; then the memory, CPU and disk gauges that are in alert). Too wide for
// `width`, parts drop in this order: the bar (20 cells, 5, none), 5h, the gauges in alert (mem, cpu, disk, 7d).
// Never dropped: done/total, agents, attention, dispatcher state, stale markers, the usage hold marker.
export const HEARTBEAT_FRESH_S = 90; // mirrors HEARTBEAT_FRESH_S of core (a hooks module cannot import it): the threshold that sets `running`
export const READING_STALE_S = 30; // a reading older than this is marked `⚠ stale`
const clock = (s: number) => {
  const t = Math.max(0, Math.floor(s));
  return t < 60 ? `${t}s` : t < 3600 ? `${Math.floor(t / 60)}m${String(t % 60).padStart(2, '0')}s` : age(t);
};
export const BAR_FULL = 20;
export const BAR_SHORT = 5;
export const statusParts = (
  v: Pick<DispatcherView, 'counts' | 'agents' | 'maxAgents' | 'limits' | 'box'> &
    Partial<
      Pick<
        DispatcherView,
        'running' | 'paused' | 'heldPrs' | 'attentionItems' | 'statusLine' | 'heartbeatAge' | 'stale' | 'at'
      >
    > & {
      usageHold?: string;
    },
  now: number,
  width = Infinity,
) => {
  const c = v.counts ?? ({} as typeof v.counts);
  const strip = (s: string) => s.replace(/\u001b\[[0-9;]*m/g, '');
  const th = { ...STATUS_DEFAULTS, ...v.statusLine };
  const q = (x: unknown) => (typeof x === 'number' ? (Number.isFinite(x) ? String(x) : '?') : x ? String(x) : '?');
  // The plan usage and gauge parts, kept apart so a narrow terminal can drop them in order: 5h, then the gauges in
  // alert (7d, mem, cpu, disk). The usage hold marker is never dropped.
  const usage = usageLine(v.limits ?? [], v.usageHold ?? '', now, th.usage7dPct)
    .split(' · ')
    .filter(Boolean);
  const five = usage.filter((p) => p.startsWith('5h'));
  const seven = usage.filter((p) => p.startsWith('7d'));
  const hold = usage.filter((p) => p.startsWith('⏸'));
  const gauges: Part[] = boxLine(v.box ?? {}, th)
    .split(' · ')
    .filter(Boolean)
    .map((g) => ({ text: strip(g), tone: g.startsWith('\u001b[31m') ? 'alert' : 'warn' }));
  const usageTone = (t: string): Tone => {
    const m = /(\d+)%/.exec(t);
    if (!m) return t.startsWith('⏸') || t.includes('?') ? 'warn' : 'plain';
    const p = Number(m[1]);
    return p >= 90 ? 'alert' : p >= 70 ? 'warn' : 'plain';
  };
  const usagePart = (t: string): Part => ({ text: t, tone: usageTone(t) });
  // What waits on the person: blocked tasks, approved PRs held for a merge (a queued one is already handed to the
  // dispatcher), human steps (the 'do' attention items; a blocked task is 'unblock', so nothing counts twice).
  const toMerge = (v.heldPrs ?? []).filter((h) => !h.queued).length;
  const human = (v.attentionItems ?? []).filter((a) => a.action === 'do').length;
  const attn = [
    c.blocked > 0 ? `◆ ${c.blocked} blocked` : '',
    toMerge > 0 ? `${toMerge} to merge` : '',
    human > 0 ? `${human} human step${human === 1 ? '' : 's'}` : '',
  ].filter(Boolean);
  const running = (v.agents?.total ?? 0) > 0;
  // Dispatcher state: nothing when it runs normally. Unknown (field absent) shows nothing.
  // No heartbeat = stopped; a heartbeat older than the `running` threshold = stale (hung or dead); paused only counts
  // with a live dispatcher. Without heartbeatAge (older view) the `running` flag decides.
  const hb = v.heartbeatAge;
  const state =
    typeof hb === 'number'
      ? hb < 0
        ? '⏹ stopped'
        : hb > HEARTBEAT_FRESH_S
          ? `⚠ dispatcher stale ${clock(hb)}`
          : v.paused
            ? '⏸ paused'
            : ''
      : v.running === false
        ? '⏹ stopped'
        : v.paused
          ? '⏸ paused'
          : '';
  const mid: Part[] = [
    ...attn.map((text) => ({ text, tone: 'attention' as Tone })),
    { text: state, tone: 'attention' },
  ];
  // The reading: the last poll failed (an old view is shown) or the view is older than READING_STALE_S.
  const old = typeof v.at === 'number' && Number.isFinite(v.at) && (now - v.at) / 1000 > READING_STALE_S;
  const stale = v.stale || old ? '⚠ stale' : '';
  const BAR_TONE = { done: 'plain', review: 'working', doing: 'working', blocked: 'attention', todo: 'dim' } as const;
  const build = (cells: number, with5h: boolean, withGauges: boolean): Part[] => {
    const bar = taskBar(c, cells);
    // the bar is drawn one run per stage, each run in its own tone; the runs join with no separator
    const runs: Part[] = [];
    for (const ch of bar) {
      const stage =
        (Object.keys(BAR_SYMBOL) as (keyof typeof BAR_SYMBOL)[]).find((k) => BAR_SYMBOL[k] === ch) ?? 'todo';
      const last = runs[runs.length - 1];
      if (last && last.text.endsWith(ch)) last.text += ch;
      else runs.push({ text: ch, tone: BAR_TONE[stage], sep: runs.length ? '' : undefined });
    }
    const total: Part = { text: `${q(c?.done)}/${q(c?.total)}`, tone: 'plain', sep: bar ? ' ' : undefined };
    // three groups: the work (bar, done/total, agents), what waits on the person, the resources (usage, gauges)
    const work: Part[] = [
      { text: stale, tone: 'warn' as Tone },
      ...runs,
      total,
      { text: `agents ${q(v.agents?.total)}/${q(v.maxAgents)}`, tone: running ? 'working' : 'plain' },
    ];
    const res: Part[] = [
      ...(with5h ? five.map(usagePart) : []),
      ...(withGauges ? seven.map(usagePart) : []),
      ...hold.map(usagePart),
      ...(withGauges ? gauges : []),
    ];
    return [work, mid, res]
      .map((g) => g.filter((p) => p.text))
      .filter((g) => g.length > 0)
      .flatMap((g, gi) => g.map((p, i) => (gi > 0 && i === 0 ? { ...p, sep: ' │ ' } : p)));
  };
  // Drop order: the bar (full, short, none), then 5h, then the alert gauges. `Array.from(s).length` counts characters
  // (code points), not UTF-16 units. What is never dropped is printed in full even when it does not fit.
  const steps: [number, boolean, boolean][] = [
    [BAR_FULL, true, true],
    [BAR_SHORT, true, true],
    [0, true, true],
    [0, false, true],
    [0, false, false],
  ];
  let s: Part[] = [];
  for (const [cells, with5h, withGauges] of steps) {
    s = build(cells, with5h, withGauges);
    if (Array.from(partsText(s)).length <= width) return s;
  }
  return s;
};

/** The plain status line string: what `$.ui.status` shows and what a colourless terminal gets. */
export const statusLine = (...a: Parameters<typeof statusParts>) => partsText(statusParts(...a));

export const MIN_LOG_LINES = 4;
export const MAX_LOG_LINES = 20;

/**
 * Splits the sidebar height between the task rows and the log lines. `fixedLines` is what the other sections use;
 * the lines the Tasks and Log sections themselves add (headers, "more waiting", blanks) are counted here. Tasks come
 * first, up to every task in progress or waiting (at least 3 rows); the rest goes to the log (4 to 20 lines).
 */
export function overviewRooms(rows: number, fixedLines: number, taskCount: number, hasLog: boolean) {
  const own = 2 + 1 + 2 + (hasLog ? 2 : 0); // Tasks header + column header, "+N more", blanks, blank + Log header
  const spare = Math.max(0, rows - fixedLines - own);
  const taskRows = Math.max(3, Math.min(spare - MIN_LOG_LINES, taskCount));
  const logLines = Math.min(MAX_LOG_LINES, Math.max(MIN_LOG_LINES, spare - Math.min(taskRows, taskCount)));
  return { taskRows, logLines };
}
