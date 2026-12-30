// Tasks a planner is still writing are not started, and a failed plan leaves none that could start.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEFAULTS, runnable } from '@software-factory/core';

const control = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-hold-'));
process.env.FACTORY_CONTROL = control;
const lib = await import('../src/lib.ts');
const { collectPlanners } = await import('../src/agents/planner.ts');

const OLD = 'HLD-0001-old.md';
const NEW = 'HLD-0002-new.md';
const dirOf = (name: string) => path.join(control, 'projects', name);
const task = (status: string) => `---\nstatus: ${status}\n---\n\n# T\n`;
// An active project with a change being planned: one old task, one the planner has written.
const setup = (name: string, pid: number, newStatus = 'todo') => {
  fs.rmSync(path.join(control, 'projects'), { recursive: true, force: true });
  fs.mkdirSync(path.join(dirOf(name), 'tasks'), { recursive: true });
  fs.writeFileSync(path.join(dirOf(name), 'project.md'), `---\nid: HLD\nstatus: active\nchange: planning\n---\n`);
  fs.writeFileSync(path.join(dirOf(name), 'tasks', OLD), task('todo'));
  fs.writeFileSync(path.join(dirOf(name), 'tasks', NEW), task(newStatus));
  fs.mkdirSync(path.join(control, '.dispatcher', 'planners'), { recursive: true });
  fs.writeFileSync(
    path.join(control, '.dispatcher', 'planners', `${name}.json`),
    JSON.stringify({ pid, started: Date.now(), before: [OLD] }),
  );
};
const startable = () =>
  lib
    .listTasks()
    .filter((t) => t.fm.status === 'todo' && runnable(t))
    .map((t) => `${t.name}.md`);
const collect = () =>
  collectPlanners(
    structuredClone(DEFAULTS),
    () => {},
    (fn) => fn(),
  );
const DEAD = 2 ** 30;

test('while the planner runs only the tasks that existed before are startable', () => {
  setup('live', process.pid);
  assert.deepEqual(startable(), [OLD]);
  collect(); // still running: nothing changes
  assert.deepEqual(startable(), [OLD]);
});

test('after successful planning the project is paused, change is empty and nothing new starts', () => {
  setup('ok', DEAD);
  assert.deepEqual(startable(), [OLD]);
  collect();
  const p = lib.listProjects()[0]!;
  assert.equal(p.status, 'paused');
  assert.equal(String(p.fm.change ?? ''), '');
  assert.deepEqual(startable(), []);
});

test('a failed plan moves its new task files out of tasks/', () => {
  setup('bad', DEAD, 'doing');
  fs.writeFileSync(path.join(dirOf('bad'), 'tasks', 'HLD-0003-more.md'), task('todo'));
  collect();
  const p = lib.listProjects()[0]!;
  assert.equal(p.status, 'active');
  assert.equal(p.fm.change, 'draft');
  assert.deepEqual(startable(), [OLD]);
  assert.deepEqual(fs.readdirSync(path.join(dirOf('bad'), 'tasks')), [OLD]);
  assert.deepEqual(fs.readdirSync(path.join(dirOf('bad'), 'rejected')).sort(), [NEW, 'HLD-0003-more.md']);
});
