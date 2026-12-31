import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  createUpdater,
  readSnapshot,
  sourcesNewer,
  sourcesHash,
  writeRestartMark,
  confirmRestart,
  restartFailure,
  type Deps,
} from '../src/selfupdate.ts';

const mk = (over: Partial<Deps> & { snap: { version: string; hash: string; recordFormat?: number } }) => {
  const calls = { restart: 0, build: 0, logs: [] as string[] };
  const { snap, ...rest } = over;
  const deps: Deps = {
    read: () => ({ recordFormat: 1, ...snap }),
    srcNewer: () => false,
    srcStamp: () => 1,
    canBuild: () => true,
    build: async () => void calls.build++,
    liveAgents: () => 0,
    restart: () => void calls.restart++,
    restartPending: () => false,
    markRestart: () => {},
    log: (s) => void calls.logs.push(s),
    ...rest,
  };
  return { deps, calls };
};

test('an incompatible record format drains, then restarts exactly once', async () => {
  const snap: { version: string; hash: string; recordFormat?: number } = { version: '1', hash: 'a' };
  let live = 2;
  const { deps, calls } = mk({ snap, liveAgents: () => live });
  const u = createUpdater(deps);
  assert.equal((await u.step()).hold, false);
  snap.hash = 'b';
  snap.recordFormat = 2;
  assert.equal((await u.step()).hold, true);
  assert.equal(calls.restart, 0);
  live = 0;
  assert.equal((await u.step()).hold, true);
  await u.step();
  assert.equal(calls.restart, 1);
  assert.equal(calls.build, 0);
});

test('builds first when sources are newer; a failed build keeps the old process', async () => {
  const snap = { version: '1', hash: 'a' };
  const { deps, calls } = mk({
    snap,
    srcNewer: () => true,
    build: () => {
      calls.build++;
      throw new Error('boom');
    },
  });
  const u = createUpdater(deps);
  snap.version = '2';
  assert.equal((await u.step()).hold, false);
  assert.equal(calls.restart, 0);
  assert.ok(calls.logs.some((l) => /build failed/.test(l)));
});

test('after a failed build the next passes do not rebuild until the sources change', async () => {
  const snap = { version: '1', hash: 'a' };
  let stamp = 1;
  const { deps, calls } = mk({
    snap,
    srcNewer: () => true,
    srcStamp: () => stamp,
    build: () => {
      calls.build++;
      throw new Error('boom');
    },
  });
  const u = createUpdater(deps);
  snap.version = '2';
  for (let i = 0; i < 3; i++) await u.step();
  assert.equal(calls.build, 1);
  stamp = 2;
  await u.step();
  await u.step();
  assert.equal(calls.build, 2);
  assert.equal(calls.restart, 0);
});

test('after a failed build and a manual dist rebuild the updater restarts exactly once', async () => {
  const snap = { version: '1', hash: 'a' };
  let newer = true;
  const { deps, calls } = mk({
    snap,
    srcNewer: () => newer,
    build: () => {
      calls.build++;
      throw new Error('boom');
    },
  });
  const u = createUpdater(deps);
  snap.hash = 'b';
  await u.step();
  await u.step();
  assert.equal(calls.build, 1);
  newer = false;
  snap.hash = 'c';
  assert.equal((await u.step()).hold, true);
  await u.step();
  await u.step();
  assert.equal(calls.restart, 1);
  assert.equal(calls.build, 1);
});

test('without build tooling it logs and continues on the old code', async () => {
  const snap = { version: '1', hash: 'a' };
  const { deps, calls } = mk({ snap, srcNewer: () => true, canBuild: () => false });
  const u = createUpdater(deps);
  snap.hash = 'b';
  assert.equal((await u.step()).hold, false);
  assert.equal(calls.restart, 0);
  assert.equal(calls.build, 0);
});

test('readSnapshot reads the version and hashes dist; sourcesNewer compares mtimes', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-su-'));
  fs.mkdirSync(path.join(root, '.claude-plugin'));
  fs.mkdirSync(path.join(root, 'dist'));
  fs.mkdirSync(path.join(root, 'src'));
  fs.writeFileSync(path.join(root, '.claude-plugin', 'plugin.json'), '{"version":"1.2.3"}');
  fs.writeFileSync(path.join(root, 'dist', 'x.mjs'), 'a');
  fs.writeFileSync(path.join(root, 'src', 'x.ts'), 'a');
  const a = readSnapshot(root);
  assert.equal(a.version, '1.2.3');
  fs.writeFileSync(path.join(root, 'dist', 'x.mjs'), 'b');
  assert.notEqual(readSnapshot(root).hash, a.hash);
  const old = new Date(Date.now() - 10_000);
  fs.utimesSync(path.join(root, 'dist', 'x.mjs'), old, old);
  assert.equal(sourcesNewer(root), true);
  fs.utimesSync(path.join(root, 'src', 'x.ts'), old, old);
  fs.utimesSync(path.join(root, 'dist', 'x.mjs'), new Date(), new Date());
  assert.equal(sourcesNewer(root), false);
});

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'sf-restart-'));
const snaps = {
  from: { version: '1', hash: 'a', recordFormat: 1 },
  to: { version: '2', hash: 'b', recordFormat: 1 },
};

test('a restart marks restart.json first; confirming removes it', async () => {
  const dir = tmp();
  const file = path.join(dir, 'restart.json');
  const snap = { version: '1', hash: 'a' };
  const { deps, calls } = mk({
    snap,
    restart: () => {
      assert.ok(fs.existsSync(file), 'marked before the re-exec');
      calls.restart++;
    },
    markRestart: (i) => writeRestartMark(file, i),
  });
  const u = createUpdater(deps);
  snap.version = '2';
  await u.step();
  assert.equal(calls.restart, 1);
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).to.version, '2');
  confirmRestart(file);
  assert.equal(fs.existsSync(file), false);
  assert.equal(restartFailure(file, path.join(dir, 'x.log'), false), null);
});

test('a failed restart is reported with the log tail, only once stale and with no live dispatcher', async () => {
  const dir = tmp();
  const file = path.join(dir, 'restart.json');
  const logFile = path.join(dir, 'dispatcher.log');
  fs.writeFileSync(logFile, Array.from({ length: 8 }, (_, i) => `line ${i + 1}`).join('\n') + '\n');
  const t0 = new Date('2026-12-03T10:00:00Z');
  writeRestartMark(file, snaps, t0);
  const at = (min: number) => t0.getTime() + min * 60e3;
  assert.equal(restartFailure(file, logFile, false, at(1)), null, 'too fresh');
  assert.equal(restartFailure(file, logFile, true, at(5)), null, 'a live dispatcher holds the lock');
  const r = restartFailure(file, logFile, false, at(3))!;
  assert.match(r[0]!, /restart failed \(1 -> 2\)/);
  assert.deepEqual(r.slice(1), ['line 4', 'line 5', 'line 6', 'line 7', 'line 8']);
});

test('no second restart while the last one is unconfirmed', async () => {
  const snap = { version: '1', hash: 'a' };
  const { deps, calls } = mk({ snap, restartPending: () => true });
  const u = createUpdater(deps);
  snap.version = '2';
  assert.equal((await u.step()).hold, false);
  await u.step();
  assert.equal(calls.restart, 0);
  assert.equal(calls.logs.filter((l) => /not confirmed/.test(l)).length, 1);
});

test('an unchanged record format restarts at once with agents running', async () => {
  const snap = { version: '1', hash: 'a' };
  const { deps, calls } = mk({ snap, liveAgents: () => 3 });
  const u = createUpdater(deps);
  snap.hash = 'b';
  assert.equal((await u.step()).hold, true);
  assert.equal(calls.restart, 1);
  assert.ok(calls.logs.some((l) => /3 running agent\(s\) keep going/.test(l)));
});

test('readSnapshot reads recordFormat from plugin.json, default 1', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-rf-'));
  fs.mkdirSync(path.join(root, '.claude-plugin'));
  fs.mkdirSync(path.join(root, 'dist'));
  fs.writeFileSync(path.join(root, '.claude-plugin', 'plugin.json'), '{"version":"1"}');
  assert.equal(readSnapshot(root).recordFormat, 1);
  fs.writeFileSync(path.join(root, '.claude-plugin', 'plugin.json'), '{"version":"1","recordFormat":2}');
  assert.equal(readSnapshot(root).recordFormat, 2);
});

test('sourcesNewer decides by content hash: matching stamp skips the build, a mismatch builds', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-sh-'));
  fs.mkdirSync(path.join(root, 'dist'));
  fs.mkdirSync(path.join(root, 'src'));
  fs.writeFileSync(path.join(root, 'dist', 'x.mjs'), 'a');
  fs.writeFileSync(path.join(root, 'src', 'x.ts'), 'a');
  fs.writeFileSync(path.join(root, 'dist', '.src-hash'), sourcesHash(root) + '\n');
  const old = new Date(Date.now() - 10_000);
  fs.utimesSync(path.join(root, 'dist', 'x.mjs'), old, old); // sources look newer by mtime
  assert.equal(sourcesNewer(root), false);
  fs.writeFileSync(path.join(root, 'src', 'x.ts'), 'changed');
  assert.equal(sourcesNewer(root), true);
});

test('build.mjs writes the stamp sourcesHash() computes', async () => {
  const root = path.resolve(import.meta.dirname, '..');
  const stamp = path.join(root, 'dist', '.src-hash');
  if (fs.existsSync(stamp)) assert.equal(fs.readFileSync(stamp, 'utf8').trim(), sourcesHash(root));
});
