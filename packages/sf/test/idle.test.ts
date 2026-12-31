import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const control = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-idle-'));
process.env.FACTORY_CONTROL = control;
fs.mkdirSync(path.join(control, 'projects'), { recursive: true });
fs.writeFileSync(path.join(control, 'config.yml'), 'dispatcher:\n  paused: false\n');
// git and gh shims that record every call
const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-idle-bin-'));
const calls = path.join(bin, 'calls');
for (const c of ['git', 'gh']) {
  fs.writeFileSync(path.join(bin, c), `#!/bin/sh\necho "${c} $*" >> "${calls}"\nexit 1\n`, { mode: 0o755 });
}
process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;
const { exitWhenIdle } = await import('../src/idle.ts');
const { pass } = await import('../src/pass.ts');
const { DEFAULTS } = await import('@software-factory/core');

const cfg = (exit: boolean) => ({
  ...structuredClone(DEFAULTS),
  dispatcher: { ...DEFAULTS.dispatcher, exit_when_idle: exit },
});

test('exit_when_idle defaults to false: an idle dispatcher stays up', async () => {
  assert.equal(DEFAULTS.dispatcher.exit_when_idle, false);
  assert.equal(
    exitWhenIdle(cfg(false), () => false),
    false,
  );
});

test('exit_when_idle: true exits when nothing is open, stays while work is open', async () => {
  assert.equal(
    exitWhenIdle(cfg(true), () => false),
    true,
  );
  assert.equal(
    exitWhenIdle(cfg(true), () => true),
    false,
  );
});

test('a pass with no open task makes no git or gh calls', async () => {
  await pass(cfg(false), false);
  assert.equal(fs.existsSync(calls), false, fs.existsSync(calls) ? fs.readFileSync(calls, 'utf8') : '');
});

const { gardenerMayStart } = await import('../src/idle.ts');
const idleGate = { freeSlots: 1, readyTodo: 0, runningGardeners: 0, openGardenerPrs: 0 };

test('gardener: a free slot and nothing ready starts a run', () => {
  assert.deepEqual(gardenerMayStart(idleGate), { start: true });
});

test('gardener: a ready todo task means no run', () => {
  assert.deepEqual(gardenerMayStart({ ...idleGate, readyTodo: 1 }), { start: false, reason: 'work-ready' });
});

test('gardener: no free slot means no run', () => {
  assert.deepEqual(gardenerMayStart({ ...idleGate, freeSlots: 0 }), { start: false, reason: 'no-slot' });
});

test('gardener: a running gardener or an open gardener PR blocks a second run', () => {
  assert.deepEqual(gardenerMayStart({ ...idleGate, runningGardeners: 1 }), { start: false, reason: 'running' });
  assert.deepEqual(gardenerMayStart({ ...idleGate, openGardenerPrs: 1 }), { start: false, reason: 'pr-open' });
});

test('gardener: the decision only gates a start, so work becoming ready never stops a run', () => {
  // A running gardener is only ever answered with "do not start another"; there is no stop verdict.
  for (const readyTodo of [0, 3]) {
    const r = gardenerMayStart({ ...idleGate, runningGardeners: 1, readyTodo });
    assert.equal(r.start, false);
    assert.deepEqual(Object.keys(r).sort(), ['reason', 'start']);
  }
});
