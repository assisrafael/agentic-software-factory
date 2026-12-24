import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const control = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-cost-'));
process.env.FACTORY_CONTROL = control;
const STATE = path.join(control, '.dispatcher');
fs.mkdirSync(STATE, { recursive: true });
fs.mkdirSync(path.join(control, 'projects', 'p', 'tasks'), { recursive: true });
fs.writeFileSync(
  path.join(control, 'projects', 'p', 'project.md'),
  '---\nid: P\nstatus: active\nmax_usd: 2\n---\n\n# p\n',
);
for (const id of ['P-0001-a', 'P-0002-b'])
  fs.writeFileSync(path.join(control, 'projects', 'p', 'tasks', `${id}.md`), `---\nstatus: done\n---\n\n# ${id}\n`);

const ev = (type: string, task: string, usage: object) => JSON.stringify({ t: 1, at: 'x', type, task, usage });
const use = (i: number, o: number, cost: number | null) => ({
  in: i,
  out: o,
  cache_read: 1000,
  cache_create: 100,
  turns: 1,
  cost_usd: cost,
});
fs.writeFileSync(
  path.join(STATE, 'events.jsonl'),
  [
    ev('builder_finished', 'P-0001-a', use(10, 5, 0.5)),
    ev('reviewer_finished', 'P-0001-a', use(20, 5, 0.25)),
    ev('builder_finished', 'P-0002-b', use(1, 1, null)), // a run without a recorded cost adds no dollars
    ev('builder_finished', 'ADHOC-0001-x', use(2, 2, 1)),
  ].join('\n') + '\n',
);

const { costReport } = await import('../src/cost.ts');
const { projectSpend, projectUsdLimit } = await import('../src/budget.ts');

test('cost: per project, per task, ad hoc and total, in tokens (cache in input) and dollars', () => {
  const all = costReport([]);
  assert.match(all, /^P\s+3 runs\s+3.3k in \/\s+11 out\s+\$0\.75$/m);
  assert.match(all, /ADHOC-0001-x \(ad hoc\)\s+1 runs.*\$1\.00$/m);
  assert.match(all, /^total\s+4 runs.*\$1\.75$/m);
  assert.match(costReport(['P-0001-a']), /2 runs\s+2.2k in \/\s+10 out\s+\$0\.75$/);
  const proj = costReport(['--project', 'P']);
  assert.match(proj, /P-0002-b\s+1 runs.*\$0\.00/);
  assert.match(proj, /total P\s+3 runs.*\$0\.75$/m);
  assert.throws(() => costReport(['P-9999-none']), /no agent runs/);
});

test('budget: dollars per project and the max_usd limit (project.md wins over the default)', () => {
  assert.equal(projectSpend().get('P')?.usd, 0.75);
  assert.equal(projectUsdLimit({ fm: { max_usd: 2 } }, 9), 2);
  assert.equal(projectUsdLimit({ fm: {} }, 9), 9);
  assert.equal(projectUsdLimit({ fm: {} }, null), null);
});
