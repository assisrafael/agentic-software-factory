import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const control = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-view-open-'));
process.env.FACTORY_CONTROL = control;
const write = (rel: string, text: string) => {
  const f = path.join(control, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, text);
};

write('config.yml', 'dispatcher:\n  paused: false\n');
write('projects/old/project.md', '---\nid: OLD\nstatus: done\npriority: low\n---\n\n# Old\n');
write('projects/old/tasks/OLD-0001-a.md', '---\nstatus: done\n---\n\n# A\n');
write('projects/old/tasks/OLD-0002-b.md', '---\nstatus: done\n---\n\n# B\n');
write('projects/live/project.md', '---\nid: LIVE\nstatus: active\npriority: high\n---\n\n# Live\n');
write('projects/live/tasks/LIVE-0001-a.md', '---\nstatus: done\n---\n\n# A\n');
write('projects/live/tasks/LIVE-0002-b.md', '---\nstatus: todo\n---\n\n# B\n');
write('tasks/T00001-x.md', '---\nstatus: done\n---\n\n# X\n');

const { buildView } = await import('../src/view.ts');

test('overall counts include only open projects and ad hoc tasks', () => {
  const v = buildView(Date.now());
  assert.deepEqual(v.counts, { total: 3, cancelled: 0, doing: 0, review: 0, blocked: 0, todo: 1, done: 2 });
  const old = v.projects.find((p) => p.id === 'OLD');
  assert.equal(old?.counts.total, 2);
});

test('with only closed projects the counts are empty', () => {
  fs.rmSync(path.join(control, 'projects/live'), { recursive: true });
  fs.rmSync(path.join(control, 'tasks'), { recursive: true });
  const v = buildView(Date.now());
  assert.deepEqual(v.counts, { total: 0, cancelled: 0, doing: 0, review: 0, blocked: 0, todo: 0, done: 0 });
});
