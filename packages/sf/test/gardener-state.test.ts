import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

process.env.FACTORY_CONTROL = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-gstate-'));
const g = await import('../src/gardener-state.ts');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'sf-gstate-d-'));

test('state is saved and read back unchanged', () => {
  const d = tmp();
  const s = {
    config: 'c',
    hashes: { a: 'h1', 'b/c': 'h2' },
    position: { dir: 'a', cursor: 'x.ts' },
    lastRun: '2026-12-10',
  };
  g.saveState(d, s);
  assert.deepEqual(g.loadState(d), s);
});

test('missing or damaged file gives an empty state', () => {
  const d = tmp();
  assert.deepEqual(g.loadState(d), g.emptyState());
  fs.writeFileSync(path.join(d, g.STATE_FILE), '{not json');
  assert.deepEqual(g.loadState(d), g.emptyState());
  fs.writeFileSync(path.join(d, g.STATE_FILE), JSON.stringify({ config: 'c', hashes: { a: 5 } }));
  assert.deepEqual(g.loadState(d), g.emptyState());
  fs.writeFileSync(path.join(d, g.STATE_FILE), 'null');
  assert.deepEqual(g.loadState(d), g.emptyState());
});

test('due: missing or different hash is due, same is not', () => {
  const s = { ...g.emptyState('c'), hashes: { a: 'h1' } };
  assert.equal(g.isDue(s, 'a', 'h1'), false);
  assert.equal(g.isDue(s, 'a', 'h2'), true);
  assert.equal(g.isDue(s, 'b', 'h1'), true);
  assert.equal(g.isDue(s, 'a', null), true);
});

test('changing the tools or settings makes every directory due', () => {
  const d = tmp();
  const a = { tools: { r: ['lint'] }, forbidden_paths: {} };
  const s = g.stateFor(d, a);
  s.hashes.a = 'h1';
  g.saveState(d, s);
  assert.equal(g.isDue(g.stateFor(d, { forbidden_paths: {}, tools: { r: ['lint'] } }), 'a', 'h1'), false);
  assert.equal(g.isDue(g.stateFor(d, { tools: { r: ['lint', 'fmt'] }, forbidden_paths: {} }), 'a', 'h1'), true);
  assert.deepEqual(g.stateFor(d, { tools: {} }).hashes, {});
});

test('treeHash reads the git tree hash of a directory', async () => {
  const d = tmp();
  const git = (...a: string[]) => execFileSync('git', ['-C', d, ...a], { stdio: 'pipe' });
  git('init', '-q');
  fs.mkdirSync(path.join(d, 'src'));
  fs.writeFileSync(path.join(d, 'src', 'a.txt'), 'one');
  git('add', '.');
  git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'x');
  const h1 = await g.treeHash(d, 'src');
  assert.match(h1 ?? '', /^[0-9a-f]{40}/);
  assert.equal(await g.treeHash(d, 'nope'), null);
  fs.writeFileSync(path.join(d, 'src', 'a.txt'), 'two');
  git('add', '.');
  git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'y');
  assert.notEqual(await g.treeHash(d, 'src'), h1);
});
