import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const control = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-view-goal-'));
process.env.FACTORY_CONTROL = control;
const write = (rel: string, text: string) => {
  const f = path.join(control, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, text);
};

write('config.yml', 'dispatcher:\n  paused: false\n');
write(
  'projects/full/project.md',
  '---\nid: FUL\nstatus: active\npriority: high\n---\n\n# Full\n\n## Goal\n\nShip **it**.\n\n## Non-goals\n\nNothing.\n\n## Milestones\n\n- M1: one\n- M2: two\n\n## History\n\nx\n',
);
write(
  'projects/bare/project.md',
  '---\nid: BAR\nstatus: active\npriority: low\n---\n\n# Bare\n\n## Goal\n\nOnly a goal.\n',
);
write('tasks/T00001-x.md', '---\nstatus: todo\n---\n\n# X\n');

const { buildView } = await import('../src/view.ts');

test('a project with a plan carries its goal and milestones text', () => {
  const p = buildView(Date.now()).projects.find((x) => x.id === 'FUL');
  assert.equal(p?.goal, 'Ship **it**.');
  assert.equal(p?.milestones, '- M1: one\n- M2: two');
});

test('missing sections or plans give empty text', () => {
  const v = buildView(Date.now());
  const bare = v.projects.find((x) => x.id === 'BAR');
  assert.equal(bare?.goal, 'Only a goal.');
  assert.equal(bare?.milestones, '');
  const adhoc = v.projects.find((x) => x.id === '');
  assert.equal(adhoc?.goal, '');
  assert.equal(adhoc?.milestones, '');
  fs.rmSync(path.join(control, 'projects/bare/project.md'));
  assert.doesNotThrow(() => buildView(Date.now()));
});
