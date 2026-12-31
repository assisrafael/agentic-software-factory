import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  appendLog,
  appendLogOnce,
  configureTaskWriter,
  createTaskFile,
  fileTaskStore,
  findTask,
  listTasks,
  readTask,
  setFields,
  updateTask,
} from '../src/index.ts';
import type { FactoryContext } from '../src/index.ts';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-store-'));
configureTaskWriter({ lockFile: path.join(root, '.dispatcher', 'writer.lock') });
const ctx = { control: root } as unknown as FactoryContext;
const store = fileTaskStore(ctx);
const TASK = `---\nstatus: todo\nupdated: 2026-01-01 00:00\n---\n\n# T\n\n## Log\n\n- first\n`;
const tasks = path.join(root, 'tasks');
fs.mkdirSync(tasks, { recursive: true });
const pair = (n: string): [string, string] => {
  const a = path.join(tasks, `${n}-a.md`);
  const b = path.join(tasks, `${n}-b.md`);
  fs.writeFileSync(a, TASK);
  fs.writeFileSync(b, TASK);
  return [a, b];
};
const same = (a: string, b: string): void => {
  const strip = (s: string): string => s.replace(/\d{4}-\d\d-\d\d \d\d:\d\d/g, 'TS');
  assert.equal(strip(fs.readFileSync(a, 'utf8')), strip(fs.readFileSync(b, 'utf8')));
};

test('reads match listTasks, readTask and findTask', () => {
  pair('T-1');
  assert.deepEqual(store.list(), listTasks(ctx));
  assert.deepEqual(store.list({ withText: true }), listTasks(ctx, { withText: true }));
  const f = path.join(tasks, 'T-1-a.md');
  assert.deepEqual(store.read(f), readTask(f));
  assert.deepEqual(store.find('T-1-a'), findTask(ctx, 'T-1-a'));
  assert.equal(store.find('nope'), null);
});

test('setFields, appendLog, appendLogOnce and update give the helpers file result', () => {
  const [a, b] = pair('T-2');
  store.setFields(a, { status: 'doing', n: 3 });
  setFields(b, { status: 'doing', n: 3 });
  same(a, b);
  store.appendLog(a, 'hello');
  appendLog(b, 'hello');
  same(a, b);
  store.appendLogOnce(a, 'hello');
  appendLogOnce(b, 'hello');
  store.appendLogOnce(a, 'again');
  appendLogOnce(b, 'again');
  store.appendLogOnce(a, 'again');
  appendLogOnce(b, 'again');
  same(a, b);
  store.update(a, [{ set: { status: 'review' } }, { log: 'x' }]);
  updateTask(b, [{ set: { status: 'review' } }, { log: 'x' }]);
  same(a, b);
  store.update(a, (t) => t + '\nmore\n');
  updateTask(b, (t) => t + '\nmore\n');
  same(a, b);
});

test('create writes the content and refuses an existing file', () => {
  const a = path.join(tasks, 'T-3-a.md');
  const b = path.join(tasks, 'T-3-b.md');
  store.create(a, TASK);
  createTaskFile(b, TASK);
  same(a, b);
  assert.throws(() => store.create(a, TASK), /EEXIST/);
  assert.throws(() => createTaskFile(b, TASK), /EEXIST/);
});
