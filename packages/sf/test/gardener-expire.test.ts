// A gardener pull request left open past the timeout is closed, its directory marked handled, and the next run
// may start; a younger one is left alone. The clock, the close call and the hash lookup are fakes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEFAULTS } from '@software-factory/core';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-ge-'));
process.env.FACTORY_CONTROL = path.join(root, 'control');
fs.mkdirSync(process.env.FACTORY_CONTROL, { recursive: true });
const { expireGardenerPrs, directoryOfTitle } = await import('../src/agents/gardener-expire.ts');
const { loadState, isDue } = await import('../src/gardener-state.ts');
const { gardenerMayStart } = await import('../src/idle.ts');

const DAY = 24 * 3600e3;
const T0 = Date.UTC(2026, 11, 1);
const cfg = () => structuredClone(DEFAULTS) as any;
const updates: any[] = [];
const store = { update: (f: string, ops: unknown) => updates.push([f, ops]) } as any;
const pr = (openedAt: number, dir = 'src') => ({
  file: `/x/G00001-${dir}.md`,
  pr: '7',
  repo: '/r',
  directory: dir,
  openedAt,
});

function setup() {
  const gardenerDir = fs.mkdtempSync(path.join(root, 'g-'));
  const closed: string[] = [];
  updates.length = 0;
  const base = {
    cfg: cfg(),
    gardenerDir,
    store,
    hash: async () => 'hash-now',
    close: async (p: any, comment: string) => void closed.push(`${p.pr}:${comment}`),
  };
  return { gardenerDir, closed, base };
}

test('a pull request older than the timeout is closed with a comment and its directory marked done', async () => {
  const { gardenerDir, closed, base } = setup();
  const r = await expireGardenerPrs({ ...base, prs: [pr(T0)], now: () => T0 + 7 * DAY });
  assert.equal(r.closed.length, 1);
  assert.equal(closed.length, 1);
  assert.match(closed[0], /7 days/);
  const s = loadState(gardenerDir);
  assert.equal(s.hashes.src, 'hash-now');
  assert.equal(isDue(s, 'src', 'hash-now'), false);
  assert.equal(isDue(s, 'src', 'hash-changed'), true);
  assert.deepEqual((updates[0][1] as any[])[0].set.status, 'cancelled');
});

test('a younger pull request is left alone', async () => {
  const { gardenerDir, closed, base } = setup();
  const r = await expireGardenerPrs({ ...base, prs: [pr(T0)], now: () => T0 + 7 * DAY - 1 });
  assert.deepEqual(r.closed, []);
  assert.equal(r.kept.length, 1);
  assert.equal(closed.length, 0);
  assert.equal(updates.length, 0);
  assert.deepEqual(loadState(gardenerDir).hashes, {});
});

test('the timeout follows the setting', async () => {
  const { base } = setup();
  const c = cfg();
  c.gardener.pr_timeout_days = 2;
  const r = await expireGardenerPrs({ ...base, cfg: c, prs: [pr(T0)], now: () => T0 + 3 * DAY });
  assert.equal(r.closed.length, 1);
});

test('a failed close changes nothing and is reported', async () => {
  const { gardenerDir, base } = setup();
  const r = await expireGardenerPrs({
    ...base,
    close: async () => {
      throw new Error('gh down');
    },
    prs: [pr(T0)],
    now: () => T0 + 8 * DAY,
  });
  assert.equal(r.failed.length, 1);
  assert.deepEqual(loadState(gardenerDir).hashes, {});
  assert.equal(updates.length, 0);
});

test('after the close, a new run may start', async () => {
  const gate = (open: number) =>
    gardenerMayStart({ freeSlots: 1, readyTodo: 0, runningGardeners: 0, openGardenerPrs: open });
  assert.deepEqual(gate(1), { start: false, reason: 'pr-open' });
  const { base } = setup();
  const r = await expireGardenerPrs({ ...base, prs: [pr(T0)], now: () => T0 + 9 * DAY });
  assert.deepEqual(gate(1 - r.closed.length), { start: true });
});

test('the directory is read from the record title', () => {
  assert.equal(directoryOfTitle('Tidy packages/sf/src: 3 findings'), 'packages/sf/src');
  assert.equal(directoryOfTitle('Tidy .: 1 finding'), '.');
  assert.equal(directoryOfTitle('Something else'), null);
});
