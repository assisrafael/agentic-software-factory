// A directory the gardener has finished with (nothing to fix, pull request merged, pull request closed) stores its
// hash and is due again only after a later change.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-gd-'));
process.env.FACTORY_CONTROL = path.join(root, 'control');
fs.mkdirSync(process.env.FACTORY_CONTROL, { recursive: true });
const { recordRunEnd, recordPrEnd } = await import('../src/gardener-done.ts');
const { loadState, isDue } = await import('../src/gardener-state.ts');

const dir = () => fs.mkdtempSync(path.join(root, 'g-'));
const same = (h: string | null) => async () => h;

test('a run with nothing to fix stores the current hash; a later change makes it due', async () => {
  const g = dir();
  const base = { repo: '/r', directory: 'src', gardenerDir: g };
  assert.equal(await recordRunEnd({ ...base, outcome: { kind: 'nothing', summary: '' }, hash: same('h1') }), true);
  const s = loadState(g);
  assert.equal(s.hashes.src, 'h1');
  assert.equal(isDue(s, 'src', 'h1'), false);
  assert.equal(isDue(s, 'src', 'h2'), true);
});

test('other run outcomes store nothing', async () => {
  const g = dir();
  const base = { repo: '/r', directory: 'src', gardenerDir: g, hash: same('h1') };
  for (const outcome of [
    { kind: 'failed', error: 'x' },
    { kind: 'rejected', reason: 'x', summary: '' },
  ] as any[])
    assert.equal(await recordRunEnd({ ...base, outcome }), false);
  assert.deepEqual(loadState(g).hashes, {});
});

for (const st of ['merged', 'closed'] as const)
  test(`a pull request ${st} stores the hash`, async () => {
    const g = dir();
    const r = await recordPrEnd({
      pr: '7',
      repo: '/r',
      directory: 'src',
      gardenerDir: g,
      state: async () => st,
      hash: same('h9'),
    });
    assert.equal(r, st);
    const s = loadState(g);
    assert.equal(isDue(s, 'src', 'h9'), false);
    assert.equal(isDue(s, 'src', 'h10'), true);
  });

test('an open pull request stores nothing; an unreadable hash falls back to the record', async () => {
  const g = dir();
  const base = { pr: '7', repo: '/r', directory: 'src', gardenerDir: g, hash: same(null) };
  assert.equal(await recordPrEnd({ ...base, state: async () => 'open', dirHash: 'old' }), 'open');
  assert.deepEqual(loadState(g).hashes, {});
  await recordPrEnd({ ...base, state: async () => 'closed', dirHash: 'old' });
  assert.equal(loadState(g).hashes.src, 'old');
});
