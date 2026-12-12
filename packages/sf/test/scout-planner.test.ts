import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEFAULTS } from '@software-factory/core';
import type { Project, Task } from '../src/lib.ts';

process.env.FACTORY_CONTROL = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-sp-'));
const { ROOT, CONTROL } = await import('../src/lib.ts');
const { parseTouches, needsScout, answerOf } = await import('../src/agents/scout.ts');
const { isPlanning, plannerRepos, plannerAddDirs, badTaskFiles } = await import('../src/agents/planner.ts');

const cfg = () => structuredClone(DEFAULTS);
const task = (fm: Record<string, unknown>) => ({ fm }) as unknown as Task;
const proj = (fm: Record<string, unknown>, status = 'active', id = 'SF') => ({ fm, status, id }) as unknown as Project;

test('parseTouches: clean JSON array', () => {
  assert.deepEqual(parseTouches('["src/app.tsx","public/","test/a.test.ts"]'), [
    'src/app.tsx',
    'public/',
    'test/a.test.ts',
  ]);
});

test('parseTouches: tolerates prose and fences, strips ./, dedupes', () => {
  assert.deepEqual(parseTouches('Here:\n```json\n["./a.ts","a.ts"," b.ts "]\n```'), ['a.ts', 'b.ts']);
});

test('parseTouches: drops unsafe or non-string entries', () => {
  assert.deepEqual(parseTouches('["/etc/passwd","../x","a,b",3,null,"ok.ts","","#c"]'), ['ok.ts']);
});

test('parseTouches: garbage gives empty', () => {
  for (const v of [null, undefined, '', 'no array', '[not json]', '{"a":1}'])
    assert.deepEqual(parseTouches(v), [], String(v));
});

test('parseTouches: caps at 30', () => {
  const big = JSON.stringify(Array.from({ length: 50 }, (_, i) => `f${i}.ts`));
  assert.equal(parseTouches(big).length, 30);
});

test('answerOf: reads the result of a json output, object or array', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-sp-out-'));
  const a = path.join(d, 'a.json');
  fs.writeFileSync(a, JSON.stringify({ result: '["x"]' }));
  const b = path.join(d, 'b.json');
  fs.writeFileSync(b, JSON.stringify([{ result: 'first' }, { result: 'last' }]));
  assert.equal(answerOf(a), '["x"]');
  assert.equal(answerOf(b), 'last');
  assert.equal(answerOf(path.join(d, 'missing.json')), null);
  assert.equal(answerOf(undefined), null);
});

test('needsScout: only an unscouted todo task with a repo and no footprint', () => {
  const base = { status: 'todo', repo: '/r' };
  assert.equal(needsScout(task(base), cfg()), true);
  assert.equal(needsScout(task({ ...base, status: 'doing' }), cfg()), false);
  assert.equal(needsScout(task({ status: 'todo' }), cfg()), false);
  assert.equal(needsScout(task({ ...base, branch: 'task/x' }), cfg()), false);
  assert.equal(needsScout(task({ ...base, touches: ['a.ts'] }), cfg()), false);
  assert.equal(needsScout(task({ ...base, touches: 'a.ts' }), cfg()), false);
  assert.equal(needsScout(task({ ...base, touches: [] }), cfg()), true);
  assert.equal(needsScout(task({ ...base, scouted: true }), cfg()), false);
  const off = cfg();
  off.scheduler.scout = false;
  assert.equal(needsScout(task(base), off), false);
  const noOverlap = cfg();
  noOverlap.scheduler.overlap = 'off';
  assert.equal(needsScout(task(base), noOverlap), false);
});

test('isPlanning: status planning or change: planning', () => {
  assert.equal(isPlanning(proj({}, 'planning')), true);
  assert.equal(isPlanning(proj({ change: 'planning' })), true);
  assert.equal(isPlanning(proj({ change: 'draft' })), false);
  assert.equal(isPlanning(proj({})), false);
});

test('plannerRepos / plannerAddDirs: absolute, existing repos after ROOT and CONTROL', () => {
  const exists = (f: string) => f !== '/gone';
  const p = proj({ repos: ['/a', 'relative', '/gone', '/b'] });
  assert.deepEqual(plannerRepos(p, exists, '/ws'), ['/a', '/ws/.repos/relative', '/b']);
  const q = proj({ repos: ['/a', '/gone', '/b'] });
  assert.deepEqual(plannerAddDirs(q, exists), [ROOT, CONTROL, '/a', '/b']);
  assert.deepEqual(plannerAddDirs(proj({ repos: '/single' }), exists), [ROOT, CONTROL, '/single']);
  assert.deepEqual(plannerAddDirs(proj({}), exists), [ROOT, CONTROL]);
});

test('badTaskFiles: wrong name or non-todo status', () => {
  const p = proj({}, 'active', 'SF');
  const status = (f: string) => (f.includes('done') ? 'done' : 'todo');
  assert.deepEqual(
    badTaskFiles(p, ['SF-0001-ok.md', 'SF-0002-done-one.md', 'XX-0001-a.md', 'SF-1-a.md', 'SF-0003-Bad.md'], status),
    ['SF-0002-done-one.md', 'XX-0001-a.md', 'SF-1-a.md', 'SF-0003-Bad.md'],
  );
});
