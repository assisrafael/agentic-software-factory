import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  addGardenerTask,
  appendLog,
  depRefs,
  findTask,
  listProjects,
  listTasks,
  parseFrontmatter,
  priorityOf,
  resolveDep,
  nextGardenerNumber,
  runnable,
  setFields,
  updateTask,
} from '../src/index.ts';

const factory = (): { control: string } => ({ control: fs.mkdtempSync(path.join(os.tmpdir(), 'core-tasks-')) });
const put = (file: string, text: string): string => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return file;
};
const TASK = `---
status: todo            # a comment
repo: /r
depends_on: [A-0001, B-0002-x]
touches: []
custom_field: keep me
---

# Title here

## Goal
x

## Log

- 2026-01-01 10:00 first

## Result
`;

test('frontmatter: parse types, comments and missing block', () => {
  assert.deepEqual(parseFrontmatter(TASK), {
    status: 'todo',
    repo: '/r',
    depends_on: ['A-0001', 'B-0002-x'],
    touches: [],
    custom_field: 'keep me',
  });
  assert.deepEqual(parseFrontmatter('# no frontmatter'), {});
});

test('setFields: updates, appends, keeps unknown fields and comments, round trips', () => {
  const f = put(path.join(factory().control, 't.md'), TASK);
  setFields(f, { status: 'doing', touches: ['a/', 'b.ts'], pr: 'https://x/1', skipped: null, also: undefined });
  const text = fs.readFileSync(f, 'utf8');
  assert.match(text, /^status: doing$/m);
  assert.match(text, /^touches: \[a\/, b\.ts\]$/m);
  assert.match(text, /^custom_field: keep me$/m);
  assert.match(text, /^pr: https:\/\/x\/1$/m);
  assert.doesNotMatch(text, /skipped|also/);
  assert.equal(text.slice(text.indexOf('\n---\n')), TASK.slice(TASK.indexOf('\n---\n')));
  const fm = parseFrontmatter(text);
  assert.deepEqual(fm.touches, ['a/', 'b.ts']);
  assert.equal(fm.custom_field, 'keep me');
  assert.throws(() => setFields(put(path.join(factory().control, 'n.md'), '# x'), { a: 1 }), /no frontmatter/);
});

test('appendLog: appends inside Log, creates it when missing', () => {
  const f = put(path.join(factory().control, 't.md'), TASK);
  appendLog(f, 'second');
  const text = fs.readFileSync(f, 'utf8');
  assert.match(text, /- 2026-01-01 10:00 first\n- \d{4}-\d\d-\d\d \d\d:\d\d second\n\n## Result/);
  const g = put(path.join(factory().control, 'u.md'), '---\nstatus: todo\n---\n\n# T\n');
  appendLog(g, 'hello');
  assert.match(fs.readFileSync(g, 'utf8'), /# T\n\n## Log\n\n- \d{4}-\d\d-\d\d \d\d:\d\d hello\n$/);
});

test('projects and tasks: with and without tasks, ad hoc, ordering', () => {
  const ctx = factory();
  assert.deepEqual(listProjects(ctx), []);
  assert.deepEqual(listTasks(ctx), []);
  put(
    path.join(ctx.control, 'projects/alpha/project.md'),
    '---\nid: AAA\nstatus: paused\npriority: high\n---\n# Alpha project\n',
  );
  put(path.join(ctx.control, 'projects/beta/project.md'), '---\nid: BBB\npriority: bogus\n---\n');
  put(path.join(ctx.control, 'projects/alpha/tasks/AAA-0002-b.md'), TASK);
  put(path.join(ctx.control, 'projects/alpha/tasks/AAA-0001-a.md'), '---\nstatus: done\n---\n# One\n');
  put(path.join(ctx.control, 'projects/alpha/tasks/notes.txt'), 'ignored');
  put(path.join(ctx.control, 'projects/nofile/readme.md'), 'not a project');
  put(path.join(ctx.control, 'tasks/adhoc.md'), '---\nstatus: todo\npriority: critical\n---\n# Adhoc\n');

  const projects = listProjects(ctx);
  assert.deepEqual(
    projects.map((p) => [p.name, p.id, p.status, p.priority, p.title]),
    [
      ['alpha', 'AAA', 'paused', 'high', 'Alpha project'],
      ['beta', 'BBB', 'active', 'medium', 'beta'],
    ],
  );
  const tasks = listTasks(ctx);
  assert.deepEqual(
    tasks.map((t) => t.name),
    ['AAA-0001-a', 'AAA-0002-b', 'adhoc'],
  );
  assert.equal(tasks[1]?.title, 'Title here');
  assert.equal(tasks[0]?.project?.id, 'AAA');
  assert.equal(tasks[2]?.project, null);
  assert.deepEqual(tasks.map(runnable), [false, false, true]);
  assert.deepEqual(tasks.map(priorityOf), [2, 2, 3]);
});

test('dependencies: refs, resolution by full name and by id alone', () => {
  const ctx = factory();
  put(path.join(ctx.control, 'projects/p/project.md'), '---\nid: AAA\n---\n');
  put(
    path.join(ctx.control, 'projects/p/tasks/AAA-0001-one.md'),
    '---\nstatus: todo\ndepends_on: AAA-0002\n---\n# One\n',
  );
  put(path.join(ctx.control, 'projects/p/tasks/AAA-0002-two.md'), '---\nstatus: todo\n---\n# Two\n');
  const tasks = listTasks(ctx);
  assert.deepEqual(depRefs(tasks[0] as never), ['AAA-0002']);
  assert.deepEqual(depRefs(tasks[1] as never), []);
  assert.equal(resolveDep(tasks, 'AAA-0002-two')?.name, 'AAA-0002-two');
  assert.equal(resolveDep(tasks, 'AAA-0002')?.name, 'AAA-0002-two');
  assert.equal(resolveDep(tasks, 'AAA-0003'), null);
  assert.equal(findTask(ctx, 'AAA-0001.md')?.name, 'AAA-0001-one');
  assert.equal(findTask(ctx, 'nope'), null);
});

test('every task carries a source; no source named gives project and ad hoc only', () => {
  const ctx = factory();
  put(path.join(ctx.control, 'projects/p/project.md'), '---\nid: P\nstatus: active\n---\n# P\n');
  put(path.join(ctx.control, 'projects/p/tasks/P-0001-a.md'), TASK);
  put(path.join(ctx.control, 'tasks/ADHOC-0001-b.md'), TASK);
  put(path.join(ctx.control, '.dispatcher/gardener/G00001-c.md'), TASK);
  const def = listTasks(ctx);
  assert.deepEqual(
    def.map((t) => [t.name, t.source]),
    [
      ['P-0001-a', 'project'],
      ['ADHOC-0001-b', 'adhoc'],
    ],
  );
  assert.equal(findTask(ctx, 'G00001'), null);
});

test('callers opt in to gardener tasks or to any named sources', () => {
  const ctx = factory();
  put(path.join(ctx.control, 'projects/p/project.md'), '---\nid: P\nstatus: active\n---\n# P\n');
  put(path.join(ctx.control, 'projects/p/tasks/P-0001-a.md'), TASK);
  put(path.join(ctx.control, 'tasks/ADHOC-0001-b.md'), TASK);
  put(path.join(ctx.control, '.dispatcher/gardener/G00001-c.md'), TASK);
  const names = (sources: ('project' | 'adhoc' | 'gardener')[]): string[] =>
    listTasks(ctx, { sources }).map((t) => t.name);
  assert.deepEqual(names(['gardener']), ['G00001-c']);
  assert.deepEqual(names(['project']), ['P-0001-a']);
  assert.deepEqual(names(['adhoc']), ['ADHOC-0001-b']);
  assert.deepEqual(names(['project', 'adhoc', 'gardener']), ['P-0001-a', 'ADHOC-0001-b', 'G00001-c']);
  assert.equal(findTask(ctx, 'G00001', { sources: ['gardener'] })?.source, 'gardener');
  assert.equal(findTask(ctx, 'P-0001', { sources: ['gardener'] }), null);
});

const GIN = { title: 'Tidy the docs', goal: 'g', details: 'd', acceptance: 'a', category: 'docs', dir_hash: 'abc123' };

test('gardener records get the next G number, in the dispatcher folder', () => {
  const ctx = factory();
  const a = addGardenerTask(ctx, GIN);
  assert.ok(a.ok);
  assert.equal(a.name, 'G00001-tidy-the-docs');
  assert.equal(a.file, path.join(ctx.control, '.dispatcher/gardener/G00001-tidy-the-docs.md'));
  const b = addGardenerTask(ctx, { ...GIN, title: 'Other' });
  assert.ok(b.ok);
  assert.equal(b.name, 'G00002-other');
  assert.equal(nextGardenerNumber(path.dirname(a.file)), 3);
  assert.equal(addGardenerTask(ctx, { ...GIN, category: '' }).ok, false);
});

test('a gardener record is read, updated and logged like any task, and a default listing hides it', () => {
  const ctx = factory();
  const r = addGardenerTask(ctx, GIN);
  assert.ok(r.ok);
  assert.deepEqual(listTasks(ctx), []);
  const t = findTask(ctx, 'G00001', { sources: ['gardener'] });
  assert.equal(t?.source, 'gardener');
  assert.equal(t?.fm.category, 'docs');
  assert.equal(t?.fm.dir_hash, 'abc123');
  assert.equal(t?.fm.status, 'todo');
  updateTask(r.file, [{ set: { status: 'doing' } }, { log: 'started' }]);
  appendLog(r.file, 'more');
  const u = findTask(ctx, 'G00001', { sources: ['gardener'] });
  assert.equal(u?.fm.status, 'doing');
  assert.equal(u?.fm.category, 'docs');
  assert.match(fs.readFileSync(r.file, 'utf8'), /started\n.*more/);
});
