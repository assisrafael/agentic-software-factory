// A frozen box: a long gap between passes extends every running agent's time limit by the gap.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const control = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-freeze-'));
process.env.FACTORY_CONTROL = control;
const { noteFreeze, ranMs, readRecord, recordFile, AGENT_KINDS } = await import('../src/lib-procs.ts');
const { loadConfig } = await import('../src/lib.ts');

const cfg = loadConfig();
const MIN = 60e3;
const T0 = Date.UTC(2026, 0, 1);

function seed(): void {
  for (const k of AGENT_KINDS) {
    fs.mkdirSync(path.dirname(recordFile(k, 'x')), { recursive: true });
    // this process is alive, so the record counts as a running agent
    fs.writeFileSync(recordFile(k, 'x'), JSON.stringify({ pid: process.pid, started: T0 }));
  }
}

test('the first pass and a normal interval trigger nothing', () => {
  seed();
  assert.equal(noteFreeze(cfg, T0), 0);
  assert.equal(noteFreeze(cfg, T0 + MIN), 0);
  assert.equal(noteFreeze(cfg, T0 + 11 * MIN), 0, 'a long poll is no freeze');
  for (const k of AGENT_KINDS) assert.equal(readRecord(k, 'x')?.frozen_ms, undefined);
});

test('a long gap extends every kind of running agent by the gap', () => {
  const gap = 5 * 60 * MIN;
  assert.equal(noteFreeze(cfg, T0 + 11 * MIN + gap), gap);
  for (const k of AGENT_KINDS) {
    const r = readRecord(k, 'x')!;
    assert.equal(r.frozen_ms, gap, k);
    const now = T0 + 11 * MIN + gap;
    assert.equal(ranMs(r as { started: number; frozen_ms?: number }, now), 11 * MIN, `${k} has not run during the gap`);
  }
  assert.equal(noteFreeze(cfg, T0 + 12 * MIN + gap), 0, 'the next normal pass triggers nothing');
});

test('the gap is kept across a restart and gaps add up', () => {
  const gap = 40 * MIN;
  const at = T0 + 12 * MIN + 5 * 60 * MIN;
  assert.equal(noteFreeze(cfg, at + gap), gap);
  assert.equal(readRecord('builders', 'x')!.frozen_ms, 5 * 60 * MIN + gap);
});
