import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createUpdater, readSnapshot, sourcesNewer, type Deps } from '../src/selfupdate.ts';

const mk = (over: Partial<Deps> & { snap: { version: string; hash: string } }) => {
  const calls = { restart: 0, build: 0, logs: [] as string[] };
  const { snap, ...rest } = over;
  const deps: Deps = {
    read: () => ({ ...snap }),
    srcNewer: () => false,
    srcStamp: () => 1,
    canBuild: () => true,
    build: () => void calls.build++,
    liveAgents: () => 0,
    restart: () => void calls.restart++,
    log: (s) => void calls.logs.push(s),
    ...rest,
  };
  return { deps, calls };
};

test('a version change drains, then restarts exactly once', () => {
  const snap = { version: '1', hash: 'a' };
  let live = 2;
  const { deps, calls } = mk({ snap, liveAgents: () => live });
  const u = createUpdater(deps);
  assert.equal(u.step().hold, false);
  snap.version = '2';
  assert.equal(u.step().hold, true);
  assert.equal(calls.restart, 0);
  live = 0;
  assert.equal(u.step().hold, true);
  u.step();
  assert.equal(calls.restart, 1);
  assert.equal(calls.build, 0);
});

test('builds first when sources are newer; a failed build keeps the old process', () => {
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
  assert.equal(u.step().hold, false);
  assert.equal(calls.restart, 0);
  assert.ok(calls.logs.some((l) => /build failed/.test(l)));
});

test('after a failed build the next passes do not rebuild until the sources change', () => {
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
  for (let i = 0; i < 3; i++) u.step();
  assert.equal(calls.build, 1);
  stamp = 2;
  u.step();
  u.step();
  assert.equal(calls.build, 2);
  assert.equal(calls.restart, 0);
});

test('after a failed build and a manual dist rebuild the updater restarts exactly once', () => {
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
  u.step();
  u.step();
  assert.equal(calls.build, 1);
  newer = false;
  snap.hash = 'c';
  assert.equal(u.step().hold, true);
  u.step();
  u.step();
  assert.equal(calls.restart, 1);
  assert.equal(calls.build, 1);
});

test('without build tooling it logs and continues on the old code', () => {
  const snap = { version: '1', hash: 'a' };
  const { deps, calls } = mk({ snap, srcNewer: () => true, canBuild: () => false });
  const u = createUpdater(deps);
  snap.hash = 'b';
  assert.equal(u.step().hold, false);
  assert.equal(calls.restart, 0);
  assert.equal(calls.build, 0);
});

test('readSnapshot reads the version and hashes dist; sourcesNewer compares mtimes', () => {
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
