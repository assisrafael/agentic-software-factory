// `dispatch.mjs task add` (human CLI) and `project new --goal`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { taskAdd } from '../src/task-add.ts';
import { findTask } from '@software-factory/core';

const control = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-tadd-'));
fs.mkdirSync(path.join(control, 'projects', 'alpha', 'tasks'), {
  recursive: true,
});
fs.writeFileSync(
  path.join(control, 'projects', 'alpha', 'project.md'),
  '---\nid: ALP\nstatus: active\n---\n\n# alpha\n',
);
const add = (args: string[], stdin = '') => taskAdd(args, control, () => stdin);
const draft = (fm = '') =>
  `---\nstatus: todo\n${fm}---\n\n# Do it\n\n## Goal\nG\n\n## Details\nD\n\n## Acceptance criteria\nA\n`;
const tasks = () => fs.readdirSync(path.join(control, 'projects', 'alpha', 'tasks')).sort();

test('writes a valid todo file with the next number', () => {
  assert.match(add(['--project', 'alpha', '--file', '-'], draft('repo: .\n')), /added ALP-0001-do-it/);
  assert.match(add(['--project', 'ALP', '--file', '-', '--title', 'Second'], draft()), /ALP-0002-second/);
  assert.deepEqual(tasks(), ['ALP-0001-do-it.md', 'ALP-0002-second.md']);
  const t = fs.readFileSync(path.join(control, 'projects', 'alpha', 'tasks', 'ALP-0001-do-it.md'), 'utf8');
  assert.match(t, /^---\nstatus: todo\nrepo: \.\ndepends_on: \[\]\n---/);
});

test('refuses unknown depends_on, a cycle and a path repo', () => {
  assert.throws(() => add(['--project', 'alpha', '--file', '-', '--depends-on', 'NOPE-0001-x'], draft()), /depends_on/);
  assert.throws(() => add(['--project', 'alpha', '--file', '-', '--repo', '/root/workspace'], draft()), /never a path/);
  const before = tasks().length;
  // a task that already depends on the name the new one will get (ALP-0003-loop) closes a cycle
  fs.writeFileSync(
    path.join(control, 'projects', 'alpha', 'tasks', 'ALP-0002-b.md'),
    '---\nstatus: todo\ndepends_on: [ALP-0003-loop]\n---\n\n# b\n',
  );
  assert.throws(
    () => add(['--project', 'alpha', '--file', '-', '--title', 'Loop', '--depends-on', 'ALP-0002-b'], draft()),
    /cycle/,
  );
  assert.equal(tasks().length, before + 1);
});

test('ad hoc task goes to tasks/ with priority', () => {
  assert.match(add(['--adhoc', '--priority', 'high', '--file', '-'], draft()), /added T00001-do-it/);
  const t = fs.readFileSync(path.join(control, 'tasks', 'T00001-do-it.md'), 'utf8');
  assert.match(t, /^---\nstatus: todo\npriority: high\ndepends_on: \[\]/);
  assert.match(add(['--adhoc', '--file', '-'], draft()), /added T00002-do-it/);
  // an old-format name still loads; the bare id resolves in depends_on
  fs.writeFileSync(path.join(control, 'tasks', 'old-name.md'), '---\nstatus: todo\n---\n\n# old\n');
  assert.match(add(['--adhoc', '--file', '-', '--depends-on', 'T00001'], draft()), /added T00003-do-it/);
  assert.match(
    fs.readFileSync(path.join(control, 'tasks', 'T00003-do-it.md'), 'utf8'),
    /depends_on: \[T00001-do-it\]|depends_on: \[T00001\]/,
  );
  assert.ok(findTask({ control }, 'T00001'));
  assert.ok(findTask({ control }, 'old-name'));
  assert.throws(() => add(['--file', '-'], draft()), /exactly one/);
});

test('a draft keeps overlap and merge; unknown keys and project priority are refused', () => {
  const out = add(['--project', 'alpha', '--file', '-', '--title', 'Keeps'], draft('overlap: off\nmerge: manual\n'));
  const t = fs.readFileSync(/: (.+)$/.exec(out)?.[1] as string, 'utf8');
  assert.match(t, /\noverlap: off\nmerge: manual\n/);
  assert.throws(() => add(['--project', 'alpha', '--file', '-'], draft('foo: 1\n')), /"foo"/);
  assert.throws(() => add(['--project', 'alpha', '--file', '-'], draft('priority: high\n')), /priority/);
  assert.throws(() => add(['--project', 'alpha', '--file', '-'], draft('overlap: maybe\n')), /overlap/);
  assert.throws(() => add(['--project', 'alpha', '--file', '-'], draft('merge: x\n')), /merge/);
  assert.throws(() => add(['--project', 'alpha', '--file', '-', '--overlap', 'bad'], draft()), /overlap/);
});

test('accepts an Implementation notes section, still refuses a Log section', () => {
  const withNotes = `${draft()}\n## Implementation notes\nSee src/x.ts.\n`;
  const out = add(['--project', 'alpha', '--file', '-', '--title', 'Notes task'], withNotes);
  const name = /added (\S+):/.exec(out)?.[1] as string;
  const t = fs.readFileSync(path.join(control, 'projects', 'alpha', 'tasks', `${name}.md`), 'utf8');
  assert.match(t, /## Acceptance criteria\nA\n\n## Implementation notes\nSee src\/x\.ts\.\n$/);
  const before = tasks().length;
  assert.throws(
    () => add(['--project', 'alpha', '--file', '-', '--title', 'Logged'], `${draft()}\n## Log\n- x\n`),
    /## Log/,
  );
  assert.equal(tasks().length, before);
});

test('audit task: accepted with a repo, refused without one, as a human task or with a bad lens', () => {
  const n = tasks().length;
  assert.match(
    add(['--project', 'alpha', '--file', '-', '--title', 'Audit sec'], draft('repo: .\naudit: security\n')),
    /added ALP-\d{4}-audit-sec/,
  );
  const f = tasks().find((x) => x.endsWith('audit-sec.md')) as string;
  assert.match(
    fs.readFileSync(path.join(control, 'projects', 'alpha', 'tasks', f), 'utf8'),
    /\nrepo: \.\ndepends_on: \[\]\naudit: security\n/,
  );
  assert.throws(
    () => add(['--project', 'alpha', '--file', '-', '--audit', 'security'], draft()),
    /audit task needs a repo/,
  );
  assert.throws(
    () => add(['--project', 'alpha', '--file', '-', '--audit', 'security', '--assignee', 'human'], draft()),
    /audit task cannot be a human task/,
  );
  for (const lens of ['Security', 'two words', 'sec-urity', '', '1sec'])
    assert.throws(
      () => add(['--project', 'alpha', '--file', '-', '--repo', '.', '--audit', lens], draft()),
      /simple lowercase word/,
    );
  assert.equal(tasks().length, n + 1);
});
