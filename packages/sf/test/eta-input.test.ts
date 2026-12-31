import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

const control = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-eta-input-'));
process.env.FACTORY_CONTROL = control;
const STATE = path.join(control, '.dispatcher');
fs.mkdirSync(STATE, { recursive: true });
const proj = (dir: string, id: string, extra = '') => {
  fs.mkdirSync(path.join(control, 'projects', dir, 'tasks'), { recursive: true });
  fs.writeFileSync(
    path.join(control, 'projects', dir, 'project.md'),
    `---\nid: ${id}\nstatus: ${extra || 'active'}\n---\n\n# ${dir}\n`,
  );
};
const task = (dir: string, name: string, fm: string) =>
  fs.writeFileSync(path.join(control, 'projects', dir, 'tasks', `${name}.md`), `---\n${fm}\n---\n\n# ${name}\n`);
proj('a', 'A');
proj('b', 'B', 'paused');
task('a', 'A-0001-one', 'status: done');
task('a', 'A-0002-two', 'status: todo\ndepends_on: [A-0001]\ntouches: [src/x.ts]');
task('a', 'A-0003-human', 'status: todo\nassignee: human');
task('a', 'A-0004-stuck', 'status: blocked\nblocked_reason: ci');
task('b', 'B-0001-x', 'status: todo');

const ev = (type: string, task: string, more: object = {}) => JSON.stringify({ t: 1000, at: 'x', type, task, ...more });
const archive = [
  ev('worker_finished', 'A-0001-one', { wall_ms: 5, usage: { cost_usd: 1 } }),
  ev('done', 'A-0001-one'),
].join('\n');
fs.writeFileSync(path.join(STATE, 'events-2026-01-01.jsonl.gz'), zlib.gzipSync(archive));

const { gatherEstimateInput } = await import('../src/eta-input.ts');
const { loadConfig } = await import('../src/lib.ts');

test('no event history: no finished tasks, no error', () => {
  const i = gatherEstimateInput(loadConfig(), 5000);
  assert.deepEqual(i.finished.length, 1); // archive only
  fs.rmSync(path.join(STATE, 'events-2026-01-01.jsonl.gz'));
  assert.deepEqual(gatherEstimateInput(loadConfig(), 5000).finished, []);
  fs.writeFileSync(path.join(STATE, 'events.jsonl'), '');
  assert.deepEqual(gatherEstimateInput(loadConfig(), 5000).finished, []);
  fs.writeFileSync(path.join(STATE, 'events-2026-01-01.jsonl.gz'), zlib.gzipSync(archive));
  fs.rmSync(path.join(STATE, 'events.jsonl'));
});

test('pending tasks list dependencies and footprint; waits are marked', () => {
  const i = gatherEstimateInput(loadConfig(), 5000);
  const by = Object.fromEntries(i.tasks.map((t) => [t.name, t]));
  assert.equal(by['A-0001-one'], undefined);
  assert.deepEqual(by['A-0002-two']?.dependsOn, ['A-0001-one']);
  assert.deepEqual(by['A-0002-two']?.touches, ['src/x.ts']);
  assert.equal(by['A-0003-human']?.human, true);
  assert.match(by['A-0004-stuck']?.hold ?? '', /blocked: ci/);
  assert.equal(i.projects.find((p) => p.id === 'B')?.paused, true);
  assert.equal(i.projects.find((p) => p.id === 'A')?.paused, false);
});

test('finished tasks come from archives and events.jsonl with run times, rounds and cost', () => {
  fs.writeFileSync(
    path.join(STATE, 'events.jsonl'),
    [
      ev('builder_finished', 'A-0001-one', { wall_ms: 7, usage: { cost_usd: 0.5 } }),
      ev('reviewer_finished', 'A-0001-one', { wall_ms: 3 }),
      ev('sent_back', 'A-0001-one', { reason: 'review' }),
      ev('sent_back', 'A-0001-one', { reason: 'conflict' }),
      'not json',
    ].join('\n'),
  );
  const f = gatherEstimateInput(loadConfig(), 5000).finished;
  assert.equal(f.length, 1);
  assert.deepEqual(f[0]?.builderRunsMs, [5, 7]);
  assert.deepEqual(f[0]?.reviewRunsMs, [3]);
  assert.equal(f[0]?.rounds, 1);
  assert.equal(f[0]?.usd, 1.5);
  assert.equal(f[0]?.project, 'A');
  assert.equal(f[0]?.finishedAt, 1000);
});

test('manual merge mode and usage-limit hold are marked', () => {
  const cfg = loadConfig();
  const i = gatherEstimateInput({ ...cfg, merge: { ...cfg.merge, mode: 'manual' } }, 5000);
  assert.equal(i.tasks.find((t) => t.name === 'A-0002-two')?.manualMerge, true);
  fs.writeFileSync(path.join(STATE, 'limit'), JSON.stringify({ until: Date.now() + 3600e3, message: 'limit' }));
  const j = gatherEstimateInput(cfg, 5000);
  assert.equal(j.usageLimitWaits?.length, 1);
});
