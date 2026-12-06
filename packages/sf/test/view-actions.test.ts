import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const control = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-va-'));
process.env.FACTORY_CONTROL = control;
const w = (rel: string, text: string) => {
  const f = path.join(control, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, text);
};
w('config.yml', '');
w('.factory-version', '1\n');
w('projects/p/project.md', '---\nid: P\nstatus: active\n---\n# P\n');
w(
  'projects/p/tasks/P-0001-blocked.md',
  '---\nstatus: blocked\nblocked_reason: ci_failed\nblocked_detail: red\x1b[31m CI\nrework_round: 2\nci_round: 1\nretries: 3\npr: https://example.test/pr/1\n---\n\n# Blocked\n',
);
w(
  'projects/p/tasks/P-0002-review.md',
  '---\nstatus: review\nreview_verdict: failed\nbranch: task/x\nrepo: .\n---\n\n# Review\n',
);
w('projects/p/tasks/P-0003-todo.md', '---\nstatus: todo\n---\n\n# Todo\n');
w('projects/p/tasks/P-0004-done.md', '---\nstatus: done\n---\n\n# Done\n');
w('projects/p/tasks/P-0005-human.md', '---\nstatus: blocked\nassignee: human\n---\n\n# Human\n');
w(
  '.dispatcher/events.jsonl',
  `${JSON.stringify({ t: 1, type: 'worker_finished', task: 'P-0001-blocked', usage: { in: 100, out: 50, cost_usd: 0.5, result: 'did it' } })}\n`,
);

const { taskDetail, taskAction } = await import('../src/view.ts');

test('facts row: reason, rounds, retries, tokens, cost, last run', async () => {
  const d: any = taskDetail('P-0001');
  assert.equal(d.facts.reason, 'ci_failed');
  assert.equal(d.facts.detail, 'red[31m CI'); // control characters stripped
  assert.deepEqual(d.facts.rounds, { rework: 2, ci: 1, conflict: 0 });
  assert.equal(d.facts.retries, 3);
  assert.equal(d.facts.tokens, 150);
  assert.equal(d.facts.cost, 0.5);
  assert.match(d.facts.lastRun, /builder: did it/);
  assert.equal(/[\x00-\x1f]/.test(JSON.stringify(d.facts.detail)), false);
});

test('actions appear only where they apply', async () => {
  assert.deepEqual((taskDetail('P-0001') as any).actions, ['retry', 'cancel', 'pr', 'lastrun']);
  assert.deepEqual((taskDetail('P-0002') as any).actions, ['review', 'resolve', 'cancel', 'lastrun']);
  assert.deepEqual((taskDetail('P-0003') as any).actions, ['cancel']);
  assert.deepEqual((taskDetail('P-0004') as any).actions, ['lastrun']);
  assert.ok(!(taskDetail('P-0005') as any).actions.includes('retry'));
});

test('pr prints the URL, lastrun the last output', async () => {
  assert.equal(await taskAction('pr', 'P-0001-blocked'), 'https://example.test/pr/1');
  assert.match(await taskAction('pr', 'P-0003-todo'), /no PR/);
  assert.ok(typeof (await taskAction('lastrun', 'P-0001-blocked')) === 'string');
});

test('refusals', async () => {
  assert.match(await taskAction('retry', 'P-0003-todo'), /not blocked/);
  assert.match(await taskAction('retry', 'P-0005-human'), /human task/);
  assert.match(await taskAction('review', 'P-0001-blocked'), /not review/);
  assert.match(await taskAction('cancel', 'P-0004-done'), /already done/);
  assert.match(await taskAction('resolve', 'P-0003-todo'), /only a task in review/);
  assert.match(await taskAction('retry', 'NOPE'), /no task/);
  assert.match(await taskAction('bogus', 'P-0001-blocked'), /unknown task action/);
});

test('a live agent is refused', async () => {
  w(
    '.dispatcher/builders/P-0001-blocked.json',
    JSON.stringify({ pid: process.pid, task: 'P-0001-blocked', started: Date.now() }),
  );
  const msg = await taskAction('retry', 'P-0001-blocked');
  fs.rmSync(path.join(control, '.dispatcher/builders/P-0001-blocked.json'));
  assert.match(msg, /live agent \(builder\)/);
});

test('retry and cancel work when idle', async () => {
  assert.match(await taskAction('retry', 'P-0001-blocked'), /back to todo/);
  assert.match(await taskAction('cancel', 'P-0003-todo'), /P-0003-todo/);
  assert.match(fs.readFileSync(path.join(control, 'projects/p/tasks/P-0003-todo.md'), 'utf8'), /status: cancelled/);
});

test('project actions: offered per status, run like the commands, refused when they refuse', async () => {
  const { projectDetail, projectAction } = await import('../src/view.ts');
  const mk = (n: string, id: string, status: string, extra = '', body = '# X\n') =>
    w(`projects/${n}/project.md`, `---\nid: ${id}\nstatus: ${status}\n${extra}---\n${body}`);
  mk('dr', 'DR', 'draft', '', '# DR\n\n## Goal\nReal goal.\n');
  mk('dq', 'DQ', 'draft', '', '# DQ\n\n## Goal\nReal goal.\n\n## Open questions\n- [ ] what?\n');
  mk('pl', 'PL', 'planning');
  mk('pa', 'PA', 'paused');
  mk('dn', 'DN', 'done');
  const acts = (q: string) => (projectDetail(q) as any).projectActions;
  assert.deepEqual(acts('DR'), ['approve']);
  assert.deepEqual(acts('PL'), ['approve']);
  assert.deepEqual(acts('P'), ['pause', 'close']);
  assert.deepEqual(acts('PA'), ['resume', 'close']);
  assert.deepEqual(acts('DN'), []);
  assert.match(projectAction('approve', 'DQ'), /open questions/);
  assert.match(fs.readFileSync(path.join(control, 'projects/dq/project.md'), 'utf8'), /status: draft/);
  assert.match(projectAction('approve', 'DR'), /approved/);
  assert.match(fs.readFileSync(path.join(control, 'projects/dr/project.md'), 'utf8'), /status: planning/);
  assert.match(projectAction('resume', 'PA'), /resumed/);
  assert.match(projectAction('close', 'PA'), /done/);
  assert.match(projectAction('pause', 'DN'), /only an active/);
  assert.match(projectAction('nope', 'PA'), /unknown project action/);
  assert.match(projectAction('pause', 'ZZ'), /no project/);
});

test('project action refused while an agent works on the project', async () => {
  const { projectAction } = await import('../src/view.ts');
  w('projects/lv/project.md', '---\nid: LV\nstatus: active\n---\n# LV\n');
  w('.dispatcher/planners/lv.json', JSON.stringify({ pid: process.pid, started: Date.now() }));
  const msg = projectAction('pause', 'LV');
  assert.match(msg, /live agent/);
  assert.match(fs.readFileSync(path.join(control, 'projects/lv/project.md'), 'utf8'), /status: active/);
});

const { addTask, addTaskArgs } = await import('../src/view.ts');

test('addTask: a minimal and a full call build the task add arguments', async () => {
  assert.deepEqual(addTaskArgs({ title: 'T', goal: 'G', details: 'D', acceptance: 'A', project: 'p' }), [
    '--project=p',
    '--title=T',
    '--goal=G',
    '--details=D',
    '--acceptance=A',
  ]);
  assert.deepEqual(
    addTaskArgs({
      title: 'T',
      description: 'G',
      details: 'D',
      acceptance: 'A',
      overlap: 'off',
      merge: 'manual',
      priority: 'high',
    }),
    [
      '--adhoc',
      '--title=T',
      '--goal=G',
      '--details=D',
      '--acceptance=A',
      '--overlap=off',
      '--merge=manual',
      '--priority=high',
    ],
  );
});

test('addTask: adds a task, and refuses an unknown project or an empty title with the command message', async () => {
  const ok = { goal: 'G', details: 'D', acceptance: 'A' };
  assert.match(addTask({ ...ok, title: 'Fresh one', project: 'p', merge: 'manual' }), /^added P-\d+-fresh-one/);
  assert.match(addTask({ ...ok, title: 'Adhoc one', priority: 'high' }), /^added T\d+-adhoc-one/);
  assert.equal(addTask({ ...ok, title: 'X', project: 'nope' }), 'no project "nope"');
  assert.match(addTask({ ...ok, title: '', project: 'p' }), /title is empty/);
});

test('addTask: values starting with -- are values, not flags', async () => {
  const m = addTask({ title: '--adhoc', goal: '--project=zzz', details: '--merge', acceptance: '--x', project: 'p' });
  assert.match(m, /^added P-\d+-adhoc/);
  const f = fs.readdirSync(path.join(control, 'projects/p/tasks')).find((x) => /adhoc/.test(x)) as string;
  assert.match(fs.readFileSync(path.join(control, 'projects/p/tasks', f), 'utf8'), /--project=zzz/);
});
