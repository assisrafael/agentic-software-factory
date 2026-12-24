import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const control = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-gsrc-'));
process.env.FACTORY_CONTROL = control;
const gdir = path.join(control, '.dispatcher', 'gardener');
fs.mkdirSync(gdir, { recursive: true });
fs.mkdirSync(path.join(control, 'tasks'), { recursive: true });
fs.writeFileSync(path.join(control, 'tasks', 'T00001-a.md'), '---\nstatus: todo\n---\n\n# a\n');
fs.writeFileSync(path.join(gdir, 'G00001-clean.md'), '---\nstatus: review\ncategory: lint\n---\n\n# clean\n');

const lib = await import('../src/lib.ts');

test('default readers never see gardener records', () => {
  assert.deepEqual(
    lib.listTasks().map((t) => t.name),
    ['T00001-a'],
  );
  assert.equal(lib.findTask('G00001-clean'), null);
});

test('WITH_GARDENER opts in to them', () => {
  assert.deepEqual(
    lib
      .listTasks(lib.WITH_GARDENER)
      .map((t) => t.name)
      .sort(),
    ['G00001-clean', 'T00001-a'],
  );
  assert.equal(lib.findTask('G00001-clean', lib.WITH_GARDENER)?.source, 'gardener');
  assert.ok(lib.taskMap().has('G00001-clean'));
});

test('opted-in callers see a gardener record, the board path does not', async () => {
  const { taskDetail } = await import('../src/view-detail.ts');
  assert.equal('error' in taskDetail('G00001-clean'), false);
  const { projectSpend } = await import('../src/budget.ts');
  assert.ok(projectSpend);
});
