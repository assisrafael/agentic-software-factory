// The dispatcher heartbeat advances during a long synchronous command.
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

test('the heartbeat file advances while a slow command blocks the process', () => {
  enableHeartbeat();
  fs.writeFileSync(BEAT, '1');
  const seen: number[] = [];
  run('gh', ['pr', 'view']);
  seen.push(Number(fs.readFileSync(BEAT, 'utf8')));
  assert.ok(seen[0]! > 1 && Date.now() / 1000 - seen[0]! < HEARTBEAT_FRESH_S);
});

test('a command longer than the interval sees the file rewritten mid-call', () => {
  fs.writeFileSync(path.join(bin, 'gh'), `#!/bin/sh\nsleep 12\ncat ${BEAT}\n`, { mode: 0o755 });
  writeBeat();
  const start = Number(fs.readFileSync(BEAT, 'utf8'));
  fs.writeFileSync(BEAT, String(start - 100)); // old value: only the helper can refresh it while gh sleeps
  const during = Number(run('gh', ['pr', 'view']).trim());
  assert.ok(during > start - 100, 'heartbeat advanced during the call');
});

test('one freshness constant: no other 90 / BEAT_FRESH_S in the engine', () => {
  for (const f of ['dispatch.ts', 'view.ts']) {
    const s = fs.readFileSync(path.join(import.meta.dirname, '../src', f), 'utf8');
    assert.ok(!/BEAT_FRESH_S\s*=|heartbeatAge <= \d/.test(s), f);
  }
});
