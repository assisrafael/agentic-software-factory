import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const control = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-eta-'));
process.env.FACTORY_CONTROL = control;
const STATE = path.join(control, '.dispatcher');
fs.mkdirSync(STATE, { recursive: true });
fs.mkdirSync(path.join(control, 'projects', 'a', 'tasks'), { recursive: true });
fs.writeFileSync(
  path.join(control, 'projects', 'a', 'project.md'),
  '---\nid: A\nstatus: active\nmax_usd: 1\n---\n\n# a\n',
);
const task = (name: string, fm: string) =>
  fs.writeFileSync(path.join(control, 'projects', 'a', 'tasks', `${name}.md`), `---\n${fm}\n---\n\n# ${name}\n`);
for (let i = 1; i <= 4; i++) task(`A-000${i}-done`, 'status: done');
task('A-0010-next', 'status: todo');
task('A-0011-then', 'status: todo\ndepends_on: [A-0010]');
task('A-0012-person', 'status: todo\nassignee: human');

const ev = (type: string, name: string, more: object = {}) =>
  JSON.stringify({ t: Date.now(), at: 'x', type, task: name, ...more });
const writeEvents = (n: number) => {
  const lines: string[] = [];
  for (let i = 1; i <= n; i++) {
    const name = `A-000${i}-done`;
    lines.push(
      ev('worker_finished', name, { wall_ms: 600_000, usage: { cost_usd: 0.5 } }),
      ev('reviewer_finished', name, { wall_ms: 120_000 }),
      ev('done', name),
    );
  }
  fs.writeFileSync(path.join(STATE, 'events.jsonl'), lines.join('\n') + '\n');
};

const { etaReport } = await import('../src/eta.ts');

test('no data below 3 finished tasks: no numbers', () => {
  writeEvents(2);
  const out = etaReport([]);
  assert.match(out, /No data yet/);
  assert.doesNotMatch(out, /\$\d/);
  assert.doesNotMatch(out, / min/);
  assert.equal(JSON.parse(etaReport(['--json'])).status, 'no-data');
});

test('markdown with enough history: ranges, budget, waits, critical path, assumptions', () => {
  writeEvents(4);
  const out = etaReport([]);
  assert.match(out, /- Time: .* to /);
  assert.match(out, /- Cost: \$/);
  assert.match(out, /Over budget/);
  assert.match(out, /## Waits on people\n\n- A-0012-person: waits for a person/);
  assert.match(out, /Critical path/);
  assert.match(out, /A-0010-next -> A-0011-then/);
  assert.match(out, /## Assumptions/);
  assert.match(etaReport(['--project', 'A']), /### A/);
});

test('--json is valid and has the same content', () => {
  const j = JSON.parse(etaReport(['--json']));
  assert.equal(j.status, 'estimate');
  assert.ok(j.timeMs && j.usd && j.criticalPath);
  assert.equal(j.projects[0].stoppedByBudget, true);
  assert.equal(j.waits[0].task, 'A-0012-person');
  assert.ok(j.assumptions.length > 0);
  assert.equal(JSON.parse(etaReport(['--json', '--project', 'A'])).projects.length, 1);
});

test('unknown project and bad arguments: usage error', () => {
  assert.throws(() => etaReport(['--project', 'NOPE']), /usage: dispatch\.mjs eta/);
  assert.throws(() => etaReport(['--project']), /usage: dispatch\.mjs eta/);
  assert.throws(() => etaReport(['extra']), /usage: dispatch\.mjs eta/);
});
