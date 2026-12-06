#!/usr/bin/env node
// Live dashboard for the software factory task pool, for a terminal sidebar. The data and the
// actions come from src/view.ts, which the Claude Code mod uses too.
//
//   node src/watch.ts [seconds] [--ascii] [--no-color] [--line]
//     seconds     refresh interval, default 3
//     --ascii     plain ASCII icons and bar (also WATCH_ASCII=1)
//     --no-color  no colors or styles (also NO_COLOR=1); the bar then uses distinct fill characters
//     --line      print one status line and exit (for a tmux status bar)
//     --once      print one full frame (every section, no screen control, no row limit) and exit
//   keys: q quit, r refresh now, d show/hide finished tasks, a toggle ASCII,
//         p pause/resume the dispatcher, x stop it (press twice), s start it
//   p, x and s write config.yml / .dispatcher/ and start a process: run it where the box may do that.

import { errorHeadline, logError } from './errorlog.ts';
import { localDate, logLine, logParts } from './logline.ts';
import type * as View from './view.ts';

type View = typeof View;
type ViewData = ReturnType<View['buildView']>;

// The view is loaded dynamically so that a failure to load the engine (a missing package, a syntax error)
// is logged and explained instead of dying with a bare stack.
let buildView: View['buildView'],
  setPaused: View['setPaused'],
  requestStop: View['requestStop'],
  startDispatcher: View['startDispatcher'],
  age: View['age'],
  fit: View['fit'],
  agentsLine: View['agentsLine'],
  createNotifier: View['createNotifier'],
  parseEvents: View['parseEvents'],
  ciHealLine: View['ciHealLine'],
  usd: (n: number) => string,
  readEventLines: () => { lines: string[] };
try {
  ({
    buildView,
    setPaused,
    requestStop,
    startDispatcher,
    age,
    fit,
    agentsLine,
    createNotifier,
    parseEvents,
    ciHealLine,
  } = await import('./view.ts'));
  ({ usd } = await import('./budget.ts'));
  ({ readEventLines } = await import('./prune.ts'));
} catch (e) {
  const file = logError('watch', e);
  console.error(`watch: cannot load the engine: ${errorHeadline(e)}${file ? `\nfull error in ${file}` : ''}`);
  process.exit(1);
}

const args = process.argv.slice(2);
let every = 3;
let ascii = !!process.env.WATCH_ASCII;
let noColor = !!process.env.NO_COLOR;
let line = false;
let once = false;
for (const a of args) {
  if (a === '--ascii') ascii = true;
  else if (a === '--no-color') noColor = true;
  else if (a === '--line') line = true;
  else if (a === '--once') once = true;
  else if (/^\d+$/.test(a)) every = Number(a);
}

const paint =
  (code: number) =>
  (s: string): string =>
    noColor ? s : `\x1b[${code}m${s}\x1b[0m`;
const B = paint(1),
  D = paint(2),
  RED = paint(31),
  GRN = paint(32),
  YEL = paint(33),
  CYA = paint(36),
  GRY = paint(90);
const COLOR: Record<string, ((s: string) => string) | undefined> = {
  doing: CYA,
  review: YEL,
  blocked: RED,
  done: GRN,
  todo: GRY,
  you: paint(35),
};
const col = (s: string): ((t: string) => string) => COLOR[s] ?? GRY;
const pick = (m: Record<string, string>, s: string): string | undefined => m[s];
const icon = (s: string): string =>
  ascii
    ? (pick({ doing: '*', review: '~', blocked: 'x', done: '+', you: '>' }, s) ?? '.')
    : (pick({ doing: '●', review: '◐', blocked: '✗', done: '✓', you: '☞' }, s) ?? '○');
// Bar fill per stage: colors tell them apart; without color the shapes do.
const barChar = (s: string): string =>
  ascii
    ? (pick({ done: '#', review: '=', doing: '>', blocked: 'x' }, s) ?? '.')
    : noColor
      ? (pick({ done: '█', review: '▓', doing: '▒', blocked: '▞' }, s) ?? '░')
      : s === 'todo'
        ? '░'
        : '█';

let showClosed = false;
let msg = '';
let confirm = '';

function oneLine(v: ViewData): string {
  const c = v.counts;
  let s = `factory ${v.paused ? 'paused' : v.running ? 'up' : 'DOWN'} ${c.done}/${c.total}`;
  if (c.doing) s += ` · ${c.doing} working`;
  if (c.review) s += ` · ${c.review} review`;
  if (v.attention.length) s += ` · ! ${v.attention.length} need you`;
  return s;
}

const DAY_MS = 86400000;

// The plan-usage line of the host status line (a copy of usageLine in hooks/shared.ts), from the reading the sidebar
// hook stored; '' when there is none and no hold.
export function usageLine(
  limits: { kind: string; percentUsed: number; resetsAt: string }[],
  hold: string,
  now: number,
): string {
  const label: Record<string, string> = { five_hour: '5h', seven_day: '7d' };
  const parts = limits
    .filter((l) => label[l.kind])
    .map((l) => {
      const pct = Math.max(0, Math.min(100, l.percentUsed));
      const filled = Math.round(pct / 20);
      const secs = l.resetsAt ? (Date.parse(l.resetsAt) - now) / 1000 : 0;
      const reset =
        !Number.isFinite(secs) || secs <= 0
          ? ''
          : secs >= 86400
            ? `${Math.floor(secs / 86400)}d${Math.floor((secs % 86400) / 3600)}h`
            : secs < 60
              ? `${Math.floor(secs)}s`
              : secs < 3600
                ? `${Math.floor(secs / 60)}m`
                : `${Math.floor(secs / 3600)}h${String(Math.floor((secs % 3600) / 60)).padStart(2, '0')}m`;
      return `${label[l.kind]} ${'█'.repeat(filled)}${'░'.repeat(5 - filled)} ${Math.round(pct)}%${reset ? ` ↻${reset}` : ''}`;
    });
  if (hold) parts.push(`⏸ usage hold until ${hold}`);
  return parts.join(' · ');
}

/**
 * The sections the sidebar mod also shows, from the view JSON: attention groups, held PRs, notifications, cost and
 * burn, the weekly summary. Each is one header line and a few body lines; empty ones are left out.
 */
function sections(v: ViewData, cols: number, max: number): string[] {
  const out: string[] = [];
  const head = (t: string, n?: number) => out.push(`${B(CYA(t))}${n === undefined ? '' : ` ${D(`(${n})`)}`}`);
  const more = (n: number) => n > max && out.push(D(`  +${n - max} more`));

  const groups = new Map<string, number>();
  for (const a of v.attentionItems) groups.set(a.action, (groups.get(a.action) ?? 0) + 1);
  if (groups.size) {
    head('ATTENTION GROUPS', v.attentionItems.length);
    out.push(D(fit([...groups].map(([k, n]) => `${k} ${n}`).join(' · '), cols)));
  }

  if (v.heldPrs.length) {
    head('HELD PRS', v.heldPrs.length);
    for (const h of v.heldPrs.slice(0, max))
      out.push(
        fit(
          `  ${h.task} ${h.pr ? `${h.pr} ` : ''}${D(`${h.why}${h.paths ? ` (${h.paths})` : ''}${h.ci ? ` · ci ${h.ci}` : ''}${h.queued ? ' · queued' : ''}`)}`,
          cols,
        ),
      );
    more(v.heldPrs.length);
  }

  // Notifications: what the event file says happened (a task blocked, a review finished) plus human tasks now yours.
  const notifier = createNotifier();
  notifier.next([], []); // the first call only primes it
  const events = parseEvents(readEventLines().lines.join('\n'));
  const notices = notifier.next(v.rows, events);
  if (notices.length) {
    head('NOTIFICATIONS', notices.length);
    for (const n of notices.slice(-max).reverse()) out.push(D(fit(`  ${n.kind}: ${n.message}`, cols)));
    more(notices.length);
  }

  // Automatic CI actions (verdict, free re-run, filed fix task, waiting, retry), newest first.
  const heals = events.flatMap((e) => {
    const l = ciHealLine(e);
    return l ? [{ at: e.t as number, l }] : [];
  });
  if (heals.length) {
    head('CI HEAL', heals.length);
    for (const h of heals.slice(-max).reverse()) out.push(D(fit(`  ${age(h.at)} ${h.l}`, cols)));
    more(heals.length);
  }

  const costly = v.projects.filter((p) => p.cost.usd > 0 || p.cost.maxUsd != null);
  if (costly.length) {
    head('COST AND BURN');
    const since = new Date(v.at - 7 * DAY_MS).toISOString().slice(0, 10);
    for (const p of costly.slice(0, max)) {
      const burn = p.cost.perDay.filter((d) => d.day >= since).reduce((a, d) => a + d.usd, 0) / 7;
      let l = `  ${p.id || p.name} ${usd(p.cost.usd)}`;
      if (p.cost.maxUsd != null) l += ` of ${usd(p.cost.maxUsd)} (${Math.round((p.cost.share ?? 0) * 100)}%)`;
      l += ` · burn ${usd(burn)}/day`;
      if (p.cost.remaining != null && burn > 0) l += ` · ~${Math.floor(p.cost.remaining / burn)}d left`;
      out.push(D(fit(l, cols)));
    }
    more(costly.length);
  }

  const weeks = v.weekly.weeks.filter((w) => w.done || w.merged || w.usd).slice(-2);
  if (weeks.length) {
    head('WEEKLY SUMMARY');
    for (const w of weeks.reverse())
      out.push(
        D(
          fit(
            `  ${w.week} ${w.done} done · ${w.merged} merged · ${usd(w.usd)} · first pass ${Math.round(w.firstPassRate * 100)}%`,
            cols,
          ),
        ),
      );
  }
  return out;
}

function draw() {
  const v = buildView();
  if (line) {
    console.log(oneLine(v));
    return;
  }
  const cols = once ? 100 : process.stdout.columns || 44;
  const lines = once ? 1000 : process.stdout.rows || 24;
  const c = v.counts;
  const cn = (k: string): number => (c as Record<string, number>)[k] ?? 0;
  const out: string[] = [];

  const dotc = v.paused ? YEL : v.running ? GRN : RED;
  out.push(
    `${B('factory')} ${dotc(ascii ? '*' : '●')} ${v.paused ? 'paused' : v.running ? 'running' : 'stopped'}${v.heartbeatAge >= 0 ? ` ${D(`hb ${v.heartbeatAge}s`)}` : ''}  ${D(agentsLine(v))}`,
  );
  const usage = usageLine(v.usageLimits, v.usageHold, Date.now());
  if (usage) out.push(D(fit(usage, cols)));
  if (msg) out.push(YEL(fit(msg, cols)));

  const bw = Math.max(10, cols - 11);
  const cell = (n: number) => (n > 0 ? Math.max(1, Math.floor((n * bw) / c.total)) : 0);
  const seg = { done: cell(c.done), review: cell(c.review), doing: cell(c.doing), blocked: cell(c.blocked), todo: 0 };
  seg.todo = Math.max(0, bw - seg.done - seg.review - seg.doing - seg.blocked);
  out.push(
    (c.total > 0
      ? ['done', 'review', 'doing', 'blocked', 'todo']
          .map((s) => col(s)(barChar(s).repeat((seg as Record<string, number>)[s] ?? 0)))
          .join('') + ' '
      : '') + `${c.done}/${c.total}`,
  );
  out.push(
    D(
      fit(
        ['doing', 'review', 'blocked', 'todo']
          .filter((s) => cn(s) > 0)
          .map((s) => `${cn(s)} ${s}`)
          .join(' · '),
        cols,
      ),
    ),
  );

  out.push('');
  if (v.attention.length) {
    out.push(`${B(YEL('NEEDS YOU'))} ${D(`(${v.attention.length})`)}`);
    for (const a of v.attention.slice(0, 3)) out.push(`${YEL('!')} ${fit(a, cols - 2)}`);
    if (v.attention.length > 3) out.push(D(`  +${v.attention.length - 3} more`));
  } else out.push(D(`${ascii ? '+' : '✓'} nothing needs you`));
  for (const n of v.notes) out.push(D(fit(`~ ${n}`, cols)));
  out.push('');

  // The extra sections need room; a short pane keeps the compact view.
  if (lines >= 30) {
    const extra = sections(v, cols, once ? 50 : 3);
    if (extra.length) out.push(...extra, '');
  }

  const longest = Math.max(0, ...v.rows.map((r) => r.name.length));
  const namew = Math.max(12, Math.min(longest, Math.floor((cols * 2) / 5) - 3));
  const infow = cols - 10 - namew - 1;
  const tailLines = lines >= 36 ? 7 : lines >= 28 ? 4 : 0;
  const footLines = lines >= 24 ? 2 : 0;
  if (lines >= 20)
    out.push(D(fit(`  ${'STAGE'.padEnd(7)} ${'TASK'.padEnd(namew)}${infow >= 8 ? ' STATE' : ''}`, cols)));
  const room = Math.max(
    3,
    lines - 1 - out.length - (footLines ? footLines + 1 : 0) - (tailLines ? tailLines + 1 : 0) - 1,
  );

  const visible = v.rows.filter((r) => r.status !== 'done');
  for (const r of visible.slice(0, room)) {
    const info =
      infow >= 32 && r.stats && r.status !== 'blocked' && r.status !== 'todo'
        ? `${r.info}${r.info ? ' · ' : ''}${r.stats}`
        : r.info;
    const nm = fit(r.name, namew);
    let l = `${col(r.stage)(`${icon(r.stage)} ${r.stage.padEnd(7)}`)} ${nm}`;
    if (infow >= 8 && info)
      l += `${' '.repeat(Math.max(0, namew - nm.length))} ${(r.status === 'blocked' ? RED : D)(fit(info, infow))}`;
    out.push(l);
  }
  if (visible.length > room) out.push(D(`  +${visible.length - room} more`));
  const closed = v.projects.filter((p) => p.status === 'done' || p.status === 'cancelled');
  if (closed.length > 0) {
    out.push(D(fit(`${showClosed ? 'c hide' : 'c show'} closed projects (${closed.length})`, cols)));
    if (showClosed)
      for (const p of closed)
        out.push(
          D(
            fit(
              `  ${p.id || p.name} ${p.status} ${p.counts.done}/${p.counts.total} · ${p.status === 'done' ? 'took' : 'worked'} ${age(p.workSeconds)}`,
              cols,
            ),
          ),
        );
  }

  if (footLines) {
    out.push('');
    if (v.totals) out.push(D(fit(v.totals, cols)));
    out.push(D(fit('t = turns, tokens in/out, finished runs only', cols)));
    out.push(D(fit('keys: p pause/resume · s start · x stop · c closed projects · q quit', cols)));
  }
  if (tailLines && v.logTail.length) {
    out.push('');
    for (const l of v.logTail.slice(-tailLines))
      out.push(
        D(
          fit(
            logLine(
              logParts(
                l,
                v.rows.map((r) => r.name),
                localDate(),
              ),
            ),
            cols,
          ),
        ),
      );
  }
  if (once) console.log(out.join('\n'));
  else process.stdout.write(`\x1b[H\x1b[J${out.slice(0, lines - 1).join('\n')}`);
}

function key(k: string): void {
  if (k !== 'x' && k !== 'q') confirm = '';
  switch (k) {
    case 'q':
    case '\x03':
      process.exit(0);
      break;
    case 'c':
      showClosed = !showClosed;
      break;
    case 'a':
      ascii = !ascii;
      break;
    case 'p':
      msg = setPaused(!buildView().paused);
      break;
    case 's':
      msg = startDispatcher();
      break;
    case 'x':
      if (!buildView().running) msg = 'dispatcher is not running';
      else if (confirm === 'x') {
        msg = requestStop();
        confirm = '';
      } else {
        confirm = 'x';
        msg = 'press x again to stop the dispatcher';
      }
      break;
    default:
      break;
  }
}

// A failed refresh keeps the last good frame on screen, marks it stale on the bottom row and logs the full error to
// .dispatcher/watch.log; the next good refresh clears the mark.
let lastError = '';
function safeDraw() {
  try {
    draw();
    lastError = '';
  } catch (e) {
    const head = errorHeadline(e);
    if (head !== lastError) logError('watch', e); // log a repeating error once, not on every refresh
    lastError = head;
    if (!line)
      process.stdout.write(
        `\x1b[${process.stdout.rows || 24};1H\x1b[2K${YEL(fit(`stale: ${head}`, process.stdout.columns || 44))}`,
      );
  }
}

if (line || once) {
  try {
    draw();
  } catch (e) {
    logError('watch', e);
    console.log(`factory ? (${errorHeadline(e)})`);
  }
  process.exit(0);
}

const restore = () => process.stdout.write('\x1b[?25h\x1b[?1049l');
process.on('exit', restore);
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(0));
process.stdout.write('\x1b[?1049h\x1b[?25l');
process.stdout.on('resize', safeDraw);
if (process.stdin.isTTY) {
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (k: string) => {
    msg = '';
    try {
      key(k);
    } catch (e) {
      msg = errorHeadline(e);
      logError('watch', e);
    }
    safeDraw();
  });
}
safeDraw();
setInterval(safeDraw, every * 1000);
