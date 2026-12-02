import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS } from '@software-factory/core';
import type { Task } from '../src/lib.ts';
import { entriesOverlap, firstOverlap, footprint, blockedBy, inflightFootprints, overlapMode } from '../src/overlap.ts';

const cfg = () => structuredClone(DEFAULTS);
const task = (name: string, fm: Task['fm']): Task => ({ name, file: `/x/${name}.md`, fm, title: name, project: null });

test('entriesOverlap: files and directories', () => {
  assert.equal(entriesOverlap('src/a.ts', 'src/a.ts'), true);
  assert.equal(entriesOverlap('src/a.ts', 'src/b.ts'), false);
  assert.equal(entriesOverlap('src/', 'src/a/b.ts'), true);
  assert.equal(entriesOverlap('src/a/b.ts', 'src'), true);
  assert.equal(entriesOverlap('src/', 'srcs/a.ts'), false);
});

test('entriesOverlap: globs compare fixed prefixes', () => {
  assert.equal(entriesOverlap('src/**/*.tsx', 'src/ui/a.tsx'), true);
  assert.equal(entriesOverlap('src/**', 'lib/a.ts'), false);
  assert.equal(entriesOverlap('src/ui/*.ts', 'src/**'), true);
  assert.equal(entriesOverlap('**/*.md', 'docs/a.md'), true);   // empty prefix matches anything
});

test('firstOverlap reports the shared file or the pair', () => {
  assert.equal(firstOverlap(['a.ts', 'b.ts'], ['c.ts']), null);
  assert.equal(firstOverlap(['a.ts', 'b.ts'], ['c.ts', 'b.ts']), 'b.ts');
  assert.equal(firstOverlap(['src/'], ['src/x.ts']), 'src/ ~ src/x.ts');
  assert.equal(firstOverlap([], ['a']), null);
});

test('footprint: touches only, normalised and de-duplicated', () => {
  const t = task('T-1', { touches: ['./src/a.ts', 'src/a.ts', ' lib/ '] });
  assert.deepEqual(footprint(t, cfg()), ['src/a.ts', 'lib/']);
  assert.deepEqual(footprint(task('T-2', { touches: 'one.ts' }), cfg()), ['one.ts']);
});

test('footprint without touches or repo is empty', () => {
  assert.deepEqual(footprint(task('T-3', {}), cfg()), []);
  assert.deepEqual(footprint(task('T-4', { repo: '/nonexistent', branch: 'b' }), cfg()), []);
});

test('blockedBy holds a fresh task that overlaps an in-flight one in the same repo', () => {
  const c = cfg();
  const running = task('T-1', { status: 'doing', repo: '/r', touches: ['src/'] });
  const inflight = inflightFootprints([running, task('T-9', { status: 'todo', repo: '/r', touches: ['x'] })], c);
  assert.deepEqual(inflight, [{ name: 'T-1', repo: '/r', files: ['src/'] }]);
  assert.deepEqual(blockedBy(task('T-2', { repo: '/r', touches: ['src/a.ts'] }), inflight, c), { by: 'T-1', on: 'src/a.ts ~ src/' });
  assert.equal(blockedBy(task('T-2', { repo: '/other', touches: ['src/a.ts'] }), inflight, c), null);
  assert.equal(blockedBy(task('T-2', { repo: '/r', touches: ['lib/a.ts'] }), inflight, c), null);
  assert.equal(blockedBy(task('T-2', { repo: '/r' }), inflight, c), null);               // no footprint
  assert.equal(blockedBy(task('T-2', { repo: '/r', branch: 'b', touches: ['src/a.ts'] }), inflight, c), null); // rework is not gated
  assert.equal(blockedBy(task('T-1', { repo: '/r', touches: ['src/'] }), inflight, c), null);                    // itself
  const off = cfg(); off.scheduler.overlap = 'off';
  assert.equal(blockedBy(task('T-2', { repo: '/r', touches: ['src/a.ts'] }), inflight, off), null);
});

const proj = (fm: Record<string, string>) => ({ name: 'p', id: 'P', status: 'active', fm } as unknown as Task['project']);

test('overlapMode: task beats project beats global; unknown value serializes', () => {
  const c = cfg();
  assert.equal(overlapMode(task('T-1', {}), c), 'serialize');
  assert.equal(overlapMode(task('T-1', { overlap: 'off' }), c), 'off');
  const t = { ...task('T-1', {}), project: proj({ overlap: 'off' }) };
  assert.equal(overlapMode(t, c), 'off');                                              // project value applies
  assert.equal(overlapMode({ ...t, fm: { overlap: 'serialize' } }, c), 'serialize');   // task overrides project
  const g = cfg(); g.scheduler.overlap = 'off';
  assert.equal(overlapMode(task('T-1', {}), g), 'off');                                // global off
  assert.equal(overlapMode(task('T-1', { overlap: 'serialize' }), g), 'serialize');
  assert.equal(overlapMode(task('T-1', { overlap: 'bogus' }), g), 'serialize');        // unknown: like the global setting
  assert.equal(overlapMode(task('T-1', { overlap: 'bogus' }), c), 'serialize');
});

test('an off task is not held, does not hold others, and is not listed in flight', () => {
  const c = cfg();
  const running = task('T-1', { status: 'doing', repo: '/r', touches: ['src/'] });
  const offRunning = task('T-2', { status: 'doing', repo: '/r', touches: ['src/'], overlap: 'off' });
  // off task starts while an overlapping task is in flight
  const inflight = inflightFootprints([running], c);
  assert.equal(blockedBy(task('T-3', { repo: '/r', touches: ['src/a.ts'], overlap: 'off' }), inflight, c), null);
  // a serialize task is not held by an off task
  const withOff = inflightFootprints([offRunning], c);
  assert.deepEqual(withOff, []);
  assert.equal(blockedBy(task('T-4', { repo: '/r', touches: ['src/a.ts'] }), withOff, c), null);
  // project value applies to its tasks
  const pt = { ...task('T-5', { repo: '/r', touches: ['src/a.ts'] }), project: proj({ overlap: 'off' }) };
  assert.equal(blockedBy(pt, inflight, c), null);
  assert.deepEqual(inflightFootprints([{ ...running, project: proj({ overlap: 'off' }) }], c), []);
  // a task value overrides its project's off
  assert.notEqual(blockedBy({ ...pt, fm: { ...pt.fm, overlap: 'serialize' } }, inflight, c), null);
  // global off still works
  const g = cfg(); g.scheduler.overlap = 'off';
  assert.equal(blockedBy(task('T-6', { repo: '/r', touches: ['src/a.ts'] }), inflight, g), null);
  // unknown value behaves as serialize
  assert.notEqual(blockedBy(task('T-7', { repo: '/r', touches: ['src/a.ts'], overlap: 'bogus' }), inflight, c), null);
});
