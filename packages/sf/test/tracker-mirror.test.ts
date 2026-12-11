import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-mir-'));
process.env.FACTORY_CONTROL = path.join(root, 'factory');
fs.mkdirSync(process.env.FACTORY_CONTROL, { recursive: true });
const { loadConfig } = await import('@software-factory/core');
const { mirrorStatuses } = await import('../src/tracker/mirror.ts');

const cfg = loadConfig(process.env.FACTORY_CONTROL);
cfg.tracker.enabled = true;
const stateFile = path.join(root, 'mirror.json');
const url = 'https://github.com/o/r/issues/7';
const task = (name: string, status: string, issue?: string): any => ({
  name,
  file: name,
  fm: { status, ...(issue ? { issue } : {}) },
});
const calls: string[][] = [];
const say: string[] = [];
let fail = false;
const gh = async (args: string[]) => {
  calls.push(args);
  if (fail) throw new Error('rate limited');
  return '';
};
const go = (tasks: any[]) => mirrorStatuses(cfg, { cwd: root, tasks, say: (l) => say.push(l), stateFile, gh });

test('a task with no source issue causes no call', async () => {
  assert.deepEqual(await go([task('A', 'doing')]), []);
  assert.equal(calls.length, 0);
});

test('a status change swaps the label; an unchanged status makes no call', async () => {
  assert.deepEqual(await go([task('GH-7', 'todo', url)]), ['GH-7']);
  calls.length = 0;
  assert.deepEqual(await go([task('GH-7', 'todo', url)]), []);
  assert.equal(calls.length, 0);
  assert.deepEqual(await go([task('GH-7', 'doing', url)]), ['GH-7']);
  const flat = calls.map((c) => c.join(' '));
  assert.ok(flat.some((c) => c.includes('-X POST repos/o/r/labels') && c.includes('name=factory:doing')));
  assert.ok(flat.some((c) => c.includes('-X DELETE repos/o/r/issues/7/labels/factory%3Atodo')));
  assert.ok(flat.some((c) => c.includes('-X POST repos/o/r/issues/7/labels') && c.includes('labels[]=factory:doing')));
  assert.ok(!flat.some((c) => c.includes('DELETE') && c.includes('factory%3Adoing')));
});

test('a failing update is logged, changes nothing and is retried', async () => {
  const t = task('GH-7', 'review', url);
  fail = true;
  assert.deepEqual(await go([t]), []);
  assert.equal(t.fm.status, 'review');
  assert.ok(say.some((l) => /will retry/.test(l)));
  fail = false;
  assert.deepEqual(await go([t]), ['GH-7']);
});
