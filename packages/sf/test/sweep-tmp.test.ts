import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { DEFAULTS } from '@software-factory/core';
import { sweepTmp } from '../src/prune.ts';
import type { Config } from '@software-factory/core';

const cfg = structuredClone(DEFAULTS) as Config;
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-sweep-test-'));
const mk = (dir: string, name: string, ageH: number): string => {
  const d = path.join(dir, name);
  fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(path.join(d, 'f'), 'x');
  const t = new Date(Date.now() - ageH * 3600e3);
  fs.utimesSync(path.join(d, 'f'), t, t);
  fs.utimesSync(d, t, t);
  return d;
};
const fresh = () => fs.mkdtempSync(path.join(root, 't-'));

test('an old unused entry is removed, a fresh one and a non-matching name are kept', () => {
  const dir = fresh();
  const old = mk(dir, 'sf-old', 5);
  const young = mk(dir, 'sf-young', 0.5);
  const other = mk(dir, 'claude-old', 5);
  const plain = mk(dir, 'unrelated', 5);
  const out = sweepTmp(cfg, { dir });
  assert.ok(!fs.existsSync(old));
  assert.ok(fs.existsSync(young) && fs.existsSync(other) && fs.existsSync(plain));
  assert.match(out.at(-1) ?? '', /removed 1 stale temp entry/);
});

test('an old directory with a recent file inside is kept', () => {
  const dir = fresh();
  const d = mk(dir, 'journal-a', 5);
  fs.writeFileSync(path.join(d, 'new'), 'y');
  sweepTmp(cfg, { dir });
  assert.ok(fs.existsSync(d));
});

test('an old entry held by a live process is kept', async () => {
  const dir = fresh();
  const d = mk(dir, 'core-tasks-busy', 5);
  const child = spawn('sleep', ['30'], { cwd: d, stdio: 'ignore' });
  try {
    await new Promise((r) => setTimeout(r, 200));
    sweepTmp(cfg, { dir });
    assert.ok(fs.existsSync(d));
  } finally {
    child.kill();
    await new Promise((r) => child.once('exit', r));
  }
  sweepTmp(cfg, { dir });
  assert.ok(!fs.existsSync(d));
});

test('a symlink is not followed', () => {
  const dir = fresh();
  const target = mk(fresh(), 'precious', 5);
  const link = path.join(dir, 'sf-link');
  fs.symlinkSync(target, link);
  const inner = mk(dir, 'sf-with-link', 5);
  fs.symlinkSync(target, path.join(inner, 'out'));
  const t = new Date(Date.now() - 5 * 3600e3);
  fs.lutimesSync(path.join(inner, 'out'), t, t);
  fs.utimesSync(inner, t, t);
  sweepTmp(cfg, { dir });
  assert.ok(fs.existsSync(path.join(target, 'f')));
  assert.ok(fs.lstatSync(link).isSymbolicLink());
  assert.ok(!fs.existsSync(inner));
});

test('--dry-run deletes nothing; tmp_sweep false does nothing', () => {
  const dir = fresh();
  const old = mk(dir, 'sf-old', 5);
  const out = sweepTmp(cfg, { dir, dryRun: true });
  assert.ok(fs.existsSync(old));
  assert.match(out.join('\n'), /would remove .*sf-old/);
  const off = structuredClone(cfg);
  off.retention.tmp_sweep = false;
  assert.deepEqual(sweepTmp(off, { dir }), []);
  assert.ok(fs.existsSync(old));
});
