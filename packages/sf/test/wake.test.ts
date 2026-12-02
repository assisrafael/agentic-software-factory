import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

process.env.FACTORY_CONTROL = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-wake-'));
const { STATE, agentsReady, recordFile } = await import('../src/lib.ts');
const { sleepUntil, agentExits } = await import('../src/wake.ts');

const putRecord = (kind: string, name: string, pid: number) => {
  fs.mkdirSync(path.join(STATE, kind), { recursive: true });
  fs.writeFileSync(recordFile(kind, name), JSON.stringify({ pid, started: Date.now() }));
};

test('wakes within one heartbeat step when an agent process has exited', async () => {
  for (const kind of ['builders', 'reviewers', 'resolvers']) {
    const child = spawn(process.execPath, ['-e', 'process.exit(0)']);
    await new Promise((r) => child.on('exit', r));
    putRecord(kind, 't', child.pid!);
    assert.equal(agentsReady(), true, kind);
    const t0 = Date.now();
    let beats = 0;
    const woke = await sleepUntil(Date.now() + 60e3, { beat: () => beats++, shouldWake: agentsReady, stepMs: 200 });
    assert.equal(woke, true);
    assert.ok(Date.now() - t0 < 200 && beats === 1);
    fs.rmSync(recordFile(kind, 't'));
  }
});

test('with live agents it keeps sleeping and refreshing the heartbeat', async () => {
  putRecord('builders', 'live', process.pid);
  assert.equal(agentsReady(), false);
  let beats = 0;
  const woke = await sleepUntil(Date.now() + 700, { beat: () => beats++, shouldWake: agentsReady, stepMs: 200 });
  assert.equal(woke, false);
  assert.ok(beats >= 3, `beats ${beats}`);
  fs.rmSync(recordFile('builders', 'live'));
});

// --- event-driven wake ---
const stop = path.join(STATE, 'stop');
const cfg = path.join(process.env.FACTORY_CONTROL!, 'config.yml');
fs.writeFileSync(cfg, 'a: 1\n');
for (const k of ['builders', 'reviewers', 'scouts', 'resolvers', 'planners'])
  fs.mkdirSync(path.join(STATE, k), { recursive: true });
const watch = () => [STATE, process.env.FACTORY_CONTROL!, path.join(STATE, 'builders')];
const stamp = () => fs.statSync(cfg).mtimeMs;

let exitAt = 0;
type Case = { name: string; trigger: (s0: number) => void };
const cases: Case[] = [
  { name: 'stop file', trigger: () => fs.writeFileSync(stop, 'x') },
  { name: 'config edit', trigger: () => fs.writeFileSync(cfg, `a: ${Math.random()}\n`) },
  {
    name: 'agent record exits',
    trigger: () => {
      const c = spawn(process.execPath, ['-e', 'setTimeout(()=>{},150)']);
      putRecord('builders', 'x', c.pid!);
      c.on('exit', () => {
        exitAt = Date.now();
        agentExits.emit('exit');
      });
    },
  },
];

for (const watchers of [true, false])
  for (const c of cases) {
    test(`${c.name} ends the sleep ${watchers ? 'in under 200 ms' : 'within one safety-net step'} (watchers ${watchers ? 'on' : 'off'})`, async () => {
      fs.rmSync(stop, { force: true });
      for (const n of fs.readdirSync(path.join(STATE, 'builders'))) fs.rmSync(path.join(STATE, 'builders', n));
      const s0 = stamp();
      const step = 300;
      const t0 = Date.now();
      setTimeout(() => c.trigger(s0), 50);
      const woke = await sleepUntil(Date.now() + 30e3, {
        beat: () => {},
        stepMs: step,
        watchers,
        watch: watch(),
        shouldWake: () => agentsReady() || fs.existsSync(stop) || stamp() !== s0,
      });
      const dt = Date.now() - t0;
      const lag = c.name === 'agent record exits' ? Date.now() - exitAt : dt; // time after the process exited
      assert.equal(woke, true);
      if (watchers) assert.ok(lag < 200, `took ${lag} ms`);
      else assert.ok(dt < 50 + step + (c.name === 'agent record exits' ? 150 : 0) + 100, `took ${dt} ms`);
      fs.rmSync(stop, { force: true });
      for (const n of fs.readdirSync(path.join(STATE, 'builders'))) fs.rmSync(path.join(STATE, 'builders', n));
    });
  }

test('an agent exit event wakes the sleep at once', async () => {
  let flag = false;
  setTimeout(() => {
    flag = true;
    agentExits.emit('exit');
  }, 30);
  const t0 = Date.now();
  const woke = await sleepUntil(Date.now() + 30e3, {
    beat: () => {},
    shouldWake: () => flag,
    stepMs: 5e3,
    watchers: false,
  });
  assert.equal(woke, true);
  assert.ok(Date.now() - t0 < 200);
});

test('live agents and no events: sleeps to the deadline, heartbeat kept', async () => {
  putRecord('builders', 'live2', process.pid);
  let beats = 0;
  const woke = await sleepUntil(Date.now() + 700, {
    beat: () => beats++,
    shouldWake: agentsReady,
    stepMs: 200,
    watch: watch(),
  });
  assert.equal(woke, false);
  assert.ok(beats >= 3, `beats ${beats}`);
  fs.rmSync(recordFile('builders', 'live2'));
});

test('no watcher or timer remains after the sleep returns', async () => {
  const before = process.getActiveResourcesInfo().length;
  await sleepUntil(Date.now() + 100, { beat: () => {}, shouldWake: () => false, stepMs: 30, watch: watch() });
  await new Promise((r) => setImmediate(r));
  assert.equal(agentExits.listenerCount('exit'), 0);
  assert.ok(process.getActiveResourcesInfo().length <= before, JSON.stringify(process.getActiveResourcesInfo()));
});
