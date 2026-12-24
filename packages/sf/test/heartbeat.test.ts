// The dispatcher heartbeat stays fresh while a slow command runs: the command is awaited, no helper process is started.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-heartbeat-'));
const control = path.join(root, 'control');
const bin = path.join(root, 'bin');
fs.mkdirSync(path.join(control, '.dispatcher'), { recursive: true });
fs.mkdirSync(bin);
process.env.FACTORY_CONTROL = control;
fs.writeFileSync(path.join(bin, 'gh'), '#!/bin/sh\nexec sleep 3\n', { mode: 0o755 });
process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;

const { run, enableHeartbeat, writeBeat, BEAT } = await import('../src/lib.ts');
const { HEARTBEAT_FRESH_S } = await import('@software-factory/core');

// The pids whose parent is this process, with their command lines (Linux /proc).
const children = (): string[] =>
  fs
    .readdirSync('/proc')
    .filter((d) => /^\d+$/.test(d))
    .flatMap((d) => {
      try {
        const stat = fs.readFileSync(`/proc/${d}/stat`, 'utf8');
        const ppid = Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1]);
        return ppid === process.pid ? [fs.readFileSync(`/proc/${d}/cmdline`, 'utf8').replace(/\0/g, ' ')] : [];
      } catch {
        return [];
      }
    });

test('a slow command starts no helper process and the heartbeat stays fresh while the loop keeps running', async () => {
  enableHeartbeat();
  fs.writeFileSync(BEAT, '1');
  let ticks = 0;
  const timer = setInterval(() => ticks++, 50);
  const slow = run('gh', ['pr', 'view']);
  await new Promise((r) => setTimeout(r, 500));
  const seen = children();
  await slow;
  clearInterval(timer);
  assert.ok(ticks >= 5, `the event loop served ${ticks} timer ticks during the command`);
  assert.deepEqual(
    seen.filter((c) => !/\bsleep\b/.test(c)),
    [],
    'only the command itself runs as a child',
  );
  const beat = Number(fs.readFileSync(BEAT, 'utf8'));
  assert.ok(beat > 1 && Date.now() / 1000 - beat < HEARTBEAT_FRESH_S);
});

test('writeBeat rewrites the file with the current time', () => {
  fs.writeFileSync(BEAT, '1');
  writeBeat();
  const beat = Number(fs.readFileSync(BEAT, 'utf8'));
  assert.ok(Date.now() / 1000 - beat < HEARTBEAT_FRESH_S);
});

test('one freshness constant: no other 90 / BEAT_FRESH_S in the engine', () => {
  for (const f of ['dispatch.ts', 'view.ts']) {
    const s = fs.readFileSync(path.join(import.meta.dirname, '../src', f), 'utf8');
    assert.ok(!/BEAT_FRESH_S\s*=|heartbeatAge <= \d/.test(s), f);
  }
});
