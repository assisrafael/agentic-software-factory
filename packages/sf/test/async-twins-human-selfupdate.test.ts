// The async twins of the human-task check and the self-update build give the same results as the blocking ones, and
// timers keep firing while a slow command runs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-twins-hs-'));
const control = path.join(root, 'control');
fs.mkdirSync(path.join(control, '.dispatcher'), { recursive: true });
process.env.FACTORY_CONTROL = control;

const { runCheck, runCheckAsync } = await import('../src/human.ts');
const { createUpdater } = await import('../src/selfupdate.ts');

const script = (name: string, body: string) => {
  fs.writeFileSync(path.join(control, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  return `./${name}`;
};
const allow: string[] = [];

// a timer must fire while `f` runs
async function withTicks<T>(f: () => Promise<T>): Promise<{ value: T; ticks: number }> {
  let ticks = 0;
  const t = setInterval(() => ticks++, 50);
  try {
    return { value: await f(), ticks };
  } finally {
    clearInterval(t);
  }
}

test('a slow check lets timers fire and gives the same result as runCheck', async () => {
  const slow = script('slow.sh', 'sleep 1; echo fine');
  const { value, ticks } = await withTicks(() => runCheckAsync(slow, 10, allow));
  assert.ok(ticks >= 5, `ticks ${ticks}`);
  assert.deepEqual(value, runCheck(slow, 10, allow));
  assert.deepEqual(value, { ok: true, line: 'fine' });
});

test('failing, timed out, refused and missing checks report like runCheck', async () => {
  const cases = [
    script('fail.sh', 'echo nope >&2; exit 3'),
    script('failout.sh', 'echo out; echo err >&2; exit 1'),
    script('hang.sh', 'sleep 30'),
    './missing.sh',
    'rm -rf x',
  ];
  for (const c of cases) {
    const a = await runCheckAsync(c, 1, allow);
    const b = runCheck(c, 1, allow);
    assert.equal(a.ok, b.ok, c);
    assert.equal(a.ok, false);
    if (c !== './missing.sh') assert.equal(a.line, b.line, c);
    else assert.ok(a.line);
  }
});

const mkDeps = (over: Record<string, unknown>) => {
  const calls = { restart: 0, logs: [] as string[] };
  let snap = { version: '1', hash: 'a', recordFormat: 1 };
  const deps = {
    read: () => snap,
    srcNewer: () => true,
    srcStamp: () => 1,
    canBuild: () => true,
    build: () => {},
    liveAgents: () => 0,
    restart: () => void calls.restart++,
    restartPending: () => false,
    markRestart: () => {},
    log: (s: string) => void calls.logs.push(s),
    ...over,
  };
  const u = createUpdater(deps as never);
  snap = { version: '2', hash: 'b', recordFormat: 1 };
  return { u, calls };
};

test('a slow build lets timers fire, then restarts', async () => {
  const { u, calls } = mkDeps({ buildAsync: () => new Promise<void>((r) => setTimeout(r, 400)) });
  const { value, ticks } = await withTicks(() => u.stepAsync());
  assert.ok(ticks >= 4, `ticks ${ticks}`);
  assert.deepEqual(value, { hold: true });
  assert.equal(calls.restart, 1);
});

test('a failing async build is reported as before and not retried until the sources change', async () => {
  let builds = 0;
  const { u, calls } = mkDeps({
    buildAsync: async () => {
      builds++;
      throw new Error('boom\nmore');
    },
  });
  assert.deepEqual(await u.stepAsync(), { hold: false });
  assert.deepEqual(await u.stepAsync(), { hold: false });
  assert.equal(builds, 1);
  assert.equal(calls.restart, 0);
  assert.ok(calls.logs.some((l) => /build failed, the old dispatcher keeps running \(boom\)/.test(l)));
});
