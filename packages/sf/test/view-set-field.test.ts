import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const control = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-sf-'));
process.env.FACTORY_CONTROL = control;
const w = (rel: string, text: string) => {
  const f = path.join(control, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, text);
};
const r = (rel: string) => fs.readFileSync(path.join(control, rel), 'utf8');
w('config.yml', '');
w('.factory-version', '1\n');
w('projects/p/project.md', '---\nid: P\nstatus: active\npriority: low\n---\n# P\n');
w('projects/p/tasks/P-0001-a.md', '---\nstatus: todo\n---\n\n# A\n');

const { setField } = await import('../src/view.ts');

test('task merge: valid value is written as `task set` would', () => {
  assert.equal(setField('task', 'P-0001-a', 'merge', 'auto'), 'P-0001-a: set merge');
  assert.match(r('projects/p/tasks/P-0001-a.md'), /^merge: auto$/m);
  assert.match(r('projects/p/tasks/P-0001-a.md'), /set by a person: merge/);
});

test('task: invalid value and CLI refusals pass through', () => {
  assert.match(setField('task', 'P-0001-a', 'merge', 'bogus'), /merge is one of/);
  assert.match(setField('task', 'P-0001-a', 'priority', 'high'), /unknown task field "priority"/);
  assert.match(setField('task', 'NOPE', 'merge', 'auto'), /no task/);
});

test('only priority and merge, no free text', () => {
  assert.match(setField('task', 'P-0001-a', 'status', 'done'), /only priority and merge/);
  assert.match(setField('task', 'P-0001-a', 'goal', 'x'), /only priority and merge/);
  assert.match(setField('task', 'P-0001-a', 'merge', 5), /merge is one of/);
});

test('project priority and merge', () => {
  assert.equal(setField('project', 'P', 'priority', 'high'), 'p: set priority');
  assert.match(r('projects/p/project.md'), /^priority: high$/m);
  assert.equal(setField('project', 'p', 'merge', 'auto'), 'p: set merge');
  assert.match(setField('project', 'P', 'priority', 'urgent'), /priority is one of/);
  assert.match(setField('project', 'NOPE', 'priority', 'low'), /no project/);
  assert.match(setField('bogus', 'P', 'priority', 'low'), /unknown kind/);
});

test('a live agent is refused', () => {
  w('.dispatcher/builders/P-0001-a.json', JSON.stringify({ pid: process.pid, task: 'P-0001-a', started: Date.now() }));
  const msg = setField('task', 'P-0001-a', 'merge', 'manual');
  fs.rmSync(path.join(control, '.dispatcher/builders/P-0001-a.json'));
  assert.match(msg, /live agent \(builder\)/);
  assert.doesNotMatch(r('projects/p/tasks/P-0001-a.md'), /merge: manual/);
});
