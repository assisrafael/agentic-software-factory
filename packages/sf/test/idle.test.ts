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
