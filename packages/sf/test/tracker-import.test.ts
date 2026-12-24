import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-imp-'));
const control = path.join(root, 'factory');
process.env.FACTORY_CONTROL = control;
fs.mkdirSync(path.join(control, 'projects', 'alpha', 'tasks'), { recursive: true });
fs.writeFileSync(
  path.join(control, 'projects', 'alpha', 'project.md'),
  '---\nid: P1\nstatus: active\npriority: high\n---\n\n# Alpha\n',
);
const { loadConfig } = await import('@software-factory/core');
const { importIssues } = await import('../src/tracker/import.ts');
const { taskStore } = await import('../src/lib-tasks.ts');

const cfg = loadConfig(control);
cfg.tracker.enabled = true;
const issue = (title: string, body: string) => ({
  key: '123',
  title,
  body,
  labels: ['factory', 'priority:high'],
  open: true,
  url: 'https://github.com/o/r/issues/123',
  author: 'alice',
});
let current = issue('First', 'Do it\n\n```factory\nproject: alpha\ndepends_on: [124]\ntouches: [src/a.ts]\n```');
const say: string[] = [];
const run = (dry = false) =>
  importIssues(cfg, {
    control,
    cwd: control,
    store: taskStore,
    say: (l) => say.push(l),
    dry,
    fetch: async () => ({ items: [current], ok: true, cached: false }),
  });

test('a dry run writes nothing', async () => {
  assert.deepEqual(await run(true), []);
  assert.equal(fs.readdirSync(path.join(control, 'projects', 'alpha', 'tasks')).length, 0);
});

test('an issue becomes a task with id, depends_on, touches and project', async () => {
  assert.deepEqual(await run(), ['GH-123']);
  const f = path.join(control, 'projects', 'alpha', 'tasks', 'GH-123.md');
  const t = taskStore.read(f);
  assert.equal(t.fm.status, 'todo');
  assert.deepEqual(t.fm.depends_on, ['GH-124']);
  assert.deepEqual(t.fm.touches, ['src/a.ts']);
  assert.equal(t.fm.issue, current.url);
  assert.equal(t.title, 'First');
});

test('edits to the issue and a second pass leave the task alone', async () => {
  const f = path.join(control, 'projects', 'alpha', 'tasks', 'GH-123.md');
  const before = fs.readFileSync(f, 'utf8');
  current = issue('Renamed', 'Totally different');
  assert.deepEqual(await run(), []);
  assert.equal(fs.readFileSync(f, 'utf8'), before);
});

test('without a project the task is ad hoc and carries the priority', async () => {
  current = { ...issue('Loose', 'x'), key: '5', url: 'https://github.com/o/r/issues/5' };
  assert.deepEqual(await run(), ['GH-5']);
  const t = taskStore.read(path.join(control, 'tasks', 'GH-5.md'));
  assert.equal(t.fm.priority, 'high');
});

test('a failing fetch is logged and nothing throws', async () => {
  const r = await importIssues(cfg, {
    control,
    cwd: control,
    store: taskStore,
    say: (l) => say.push(l),
    fetch: async () => {
      throw new Error('boom');
    },
  });
  assert.deepEqual(r, []);
  assert.ok(say.some((l) => /import failed: boom/.test(l)));
});
