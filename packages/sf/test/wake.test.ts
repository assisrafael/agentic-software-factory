import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

process.env.FACTORY_CONTROL = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-wake-'));
const { STATE, agentsReady, recordFile } = await import('../src/lib.ts');
const { sleepUntil } = await import('../src/wake.ts');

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
    const t0 = Date.now(); let beats = 0;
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
