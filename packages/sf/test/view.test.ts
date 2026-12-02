import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const control = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-view-'));
process.env.FACTORY_CONTROL = control;
fs.writeFileSync(path.join(control, 'config.yml'), 'dispatcher:\n  paused: false\n');
const { buildView } = await import('../src/view.mjs');

const project = (name: string, id: string, status: string, tasks: string[]) => {
  fs.mkdirSync(path.join(control, 'projects', name, 'tasks'), { recursive: true });
  fs.writeFileSync(path.join(control, 'projects', name, 'project.md'), `---\nid: ${id}\nstatus: ${status}\npriority: medium\n---\n\n# ${name}\n`);
  tasks.forEach((s, i) => fs.writeFileSync(path.join(control, 'projects', name, 'tasks', `${id}-000${i + 1}-t.md`), `---\nstatus: ${s}\n---\n\n# t\n`));
};

test('only an active project with every task done is flagged as complete', () => {
  project('fin', 'FIN', 'active', ['done', 'done', 'cancelled']);
  project('todo-one', 'TOD', 'active', ['done', 'todo']);
  project('doing-one', 'DOI', 'active', ['done', 'doing']);
  project('review-one', 'REV', 'active', ['done', 'review']);
  project('blocked-one', 'BLK', 'active', ['done', 'blocked']);
  project('paused-one', 'PAU', 'paused', ['done']);
  project('draft-one', 'DRA', 'draft', ['done']);
  project('empty', 'EMP', 'active', []);
  const done = buildView().attention.filter((a: string) => a.includes('complete:'));
  assert.deepEqual(done, ['fin complete: close it with /sf:project:done FIN']);
});
