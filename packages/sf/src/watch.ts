#!/usr/bin/env node
// Live dashboard for the software factory task pool, for a terminal sidebar. The data and the
// actions come from src/view.ts, which the Claude Code mod uses too.
//
//   node src/watch.ts [seconds] [--ascii] [--no-color] [--line]
//     seconds     refresh interval, default 3
//     --ascii     plain ASCII icons and bar (also WATCH_ASCII=1)
//     --no-color  no colors or styles (also NO_COLOR=1); the bar then uses distinct fill characters
//     --line      print one status line and exit (for a tmux status bar)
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
  agentsLine: View['agentsLine'];
try {
  ({ buildView, setPaused, requestStop, startDispatcher, age, fit, agentsLine } = await import('./view.ts'));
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
for (const a of args) {
  if (a === '--ascii') ascii = true;
  else if (a === '--no-color') noColor = true;
  else if (a === '--line') line = true;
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

function draw() {
  const v = buildView();
  if (line) {
    console.log(oneLine(v));
    return;
  }
  const cols = process.stdout.columns || 44;
  const lines = process.stdout.rows || 24;
  const c = v.counts;
  const cn = (k: string): number => (c as Record<string, number>)[k] ?? 0;
  const out: string[] = [];

  const dotc = v.paused ? YEL : v.running ? GRN : RED;
  out.push(
    `${B('factory')} ${dotc(ascii ? '*' : '●')} ${v.paused ? 'paused' : v.running ? 'running' : 'stopped'}${v.heartbeatAge >= 0 ? ` ${D(`hb ${v.heartbeatAge}s`)}` : ''}  ${D(agentsLine(v))}`,
  );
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
  process.stdout.write(`\x1b[H\x1b[J${out.slice(0, lines - 1).join('\n')}`);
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

if (line) {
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
