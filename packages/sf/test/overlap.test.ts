import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS } from '@software-factory/core';
import type { Task } from '../src/lib.ts';
import {
  entriesOverlap,
  firstOverlap,
  footprintSync,
  blockedBySync,
  blockedBy,
  inflightFootprintsSync,
  overlapMode,
} from '../src/overlap.ts';

const cfg = () => structuredClone(DEFAULTS);
const task = (name: string, fm: Task['fm']): Task => ({
  name,
  file: `/x/${name}.md`,
  fm,
  title: name,
  project: null,
  source: 'adhoc',
});

test('entriesOverlap: files and directories', async () => {
  assert.equal(entriesOverlap('src/a.ts', 'src/a.ts'), true);
  assert.equal(entriesOverlap('src/a.ts', 'src/b.ts'), false);
  assert.equal(entriesOverlap('src/', 'src/a/b.ts'), true);
  assert.equal(entriesOverlap('src/a/b.ts', 'src'), true);
  assert.equal(entriesOverlap('src/', 'srcs/a.ts'), false);
});

test('entriesOverlap: globs compare fixed prefixes', async () => {
  assert.equal(entriesOverlap('src/**/*.tsx', 'src/ui/a.tsx'), true);
  assert.equal(entriesOverlap('src/**', 'lib/a.ts'), false);
  assert.equal(entriesOverlap('src/ui/*.ts', 'src/**'), true);
  assert.equal(entriesOverlap('**/*.md', 'docs/a.md'), true); // empty prefix matches anything
});

test('firstOverlap reports the shared file or the pair', async () => {
  assert.equal(firstOverlap(['a.ts', 'b.ts'], ['c.ts']), null);
  assert.equal(firstOverlap(['a.ts', 'b.ts'], ['c.ts', 'b.ts']), 'b.ts');
  assert.equal(firstOverlap(['src/'], ['src/x.ts']), 'src/ ~ src/x.ts');
  assert.equal(firstOverlap([], ['a']), null);
});

test('footprint: touches only, normalised and de-duplicated', async () => {
  const t = task('T-1', { touches: ['./src/a.ts', 'src/a.ts', ' lib/ '] });
  assert.deepEqual(footprintSync(t, cfg()), ['src/a.ts', 'lib/']);
  assert.deepEqual(footprintSync(task('T-2', { touches: 'one.ts' }), cfg()), ['one.ts']);
});

test('footprint without touches or repo is empty', async () => {
  assert.deepEqual(footprintSync(task('T-3', {}), cfg()), []);
  assert.deepEqual(footprintSync(task('T-4', { repo: '/nonexistent', branch: 'b' }), cfg()), []);
});

test('blockedBy holds a fresh task that overlaps an in-flight one in the same repo', async () => {
  const c = cfg();
  const running = task('T-1', { status: 'doing', repo: '/r', touches: ['src/'] });
  const inflight = inflightFootprintsSync([running, task('T-9', { status: 'todo', repo: '/r', touches: ['x'] })], c);
  assert.deepEqual(inflight, [{ name: 'T-1', repo: '/r', files: ['src/'], status: 'doing' }]);
  assert.deepEqual(blockedBySync(task('T-2', { repo: '/r', touches: ['src/a.ts'] }), inflight, c), {
    by: 'T-1',
    on: 'src/a.ts ~ src/',
  });
  assert.equal(blockedBySync(task('T-2', { repo: '/other', touches: ['src/a.ts'] }), inflight, c), null);
  assert.equal(blockedBySync(task('T-2', { repo: '/r', touches: ['lib/a.ts'] }), inflight, c), null);
  assert.equal(blockedBySync(task('T-2', { repo: '/r' }), inflight, c), null); // no footprint
  assert.equal(blockedBySync(task('T-2', { repo: '/r', branch: 'b', touches: ['src/a.ts'] }), inflight, c), null); // rework is not gated
  assert.equal(blockedBySync(task('T-1', { repo: '/r', touches: ['src/'] }), inflight, c), null); // itself
  const off = cfg();
  off.scheduler.overlap = 'off';
  assert.equal(blockedBySync(task('T-2', { repo: '/r', touches: ['src/a.ts'] }), inflight, off), null);
});

test('a critical task is not held by a task in review, still by one in doing', async () => {
  const c = cfg();
  const inflight = inflightFootprintsSync(
    [
      task('T-R', { status: 'review', repo: '/r', touches: ['src/a.ts'] }),
      task('T-D', { status: 'doing', repo: '/r', touches: ['lib/b.ts'] }),
    ],
    c,
  );
  const mk = (priority: string, touches: string[]) => task('T-N', { repo: '/r', priority, touches });
  // critical against review: eligible
  const crit = blockedBySync(mk('critical', ['src/a.ts']), inflight, c);
  assert.equal(crit, null);
  // critical against doing: held
  assert.deepEqual(blockedBySync(mk('critical', ['lib/b.ts']), inflight, c), { by: 'T-D', on: 'lib/b.ts' });
  // non-critical against review: held
  for (const p of ['high', 'medium', 'low'])
    assert.deepEqual(blockedBySync(mk(p, ['src/a.ts']), inflight, c), { by: 'T-R', on: 'src/a.ts' });
  // overlap: off
  assert.equal(
    blockedBySync(
      task('T-N', { repo: '/r', priority: 'critical', overlap: 'off', touches: ['lib/b.ts'] }),
      inflight,
      c,
    ),
    null,
  );
  const off = cfg();
  off.scheduler.overlap = 'off';
  assert.equal(blockedBySync(mk('medium', ['src/a.ts']), inflight, off), null);
});

test('blockedBy reports the review task a critical task starts alongside', async () => {
  const c = cfg();
  const inflight = [{ name: 'T-R', repo: '/r', files: ['src/a.ts'], status: 'review' }];
  const along: { by: string; on: string }[] = [];
  const t = task('T-N', { repo: '/r', priority: 'critical', touches: ['src/a.ts'] });
  assert.equal(await blockedBy(t, inflight, c, along), null);
  assert.deepEqual(along, [{ by: 'T-R', on: 'src/a.ts' }]);
});

const proj = (fm: Record<string, string>) =>
  ({ name: 'p', id: 'P', status: 'active', fm }) as unknown as Task['project'];

test('overlapMode: task beats project beats global; unknown value serializes', async () => {
  const c = cfg();
  assert.equal(overlapMode(task('T-1', {}), c), 'serialize');
  assert.equal(overlapMode(task('T-1', { overlap: 'off' }), c), 'off');
  const t = { ...task('T-1', {}), project: proj({ overlap: 'off' }) };
  assert.equal(overlapMode(t, c), 'off'); // project value applies
  assert.equal(overlapMode({ ...t, fm: { overlap: 'serialize' } }, c), 'serialize'); // task overrides project
  const g = cfg();
  g.scheduler.overlap = 'off';
  assert.equal(overlapMode(task('T-1', {}), g), 'off'); // global off
  assert.equal(overlapMode(task('T-1', { overlap: 'serialize' }), g), 'serialize');
  assert.equal(overlapMode(task('T-1', { overlap: 'bogus' }), g), 'serialize'); // unknown: like the global setting
  assert.equal(overlapMode(task('T-1', { overlap: 'bogus' }), c), 'serialize');
});

test('an off task is not held, does not hold others, and is not listed in flight', async () => {
  const c = cfg();
  const running = task('T-1', { status: 'doing', repo: '/r', touches: ['src/'] });
  const offRunning = task('T-2', { status: 'doing', repo: '/r', touches: ['src/'], overlap: 'off' });
  // off task starts while an overlapping task is in flight
  const inflight = inflightFootprintsSync([running], c);
  assert.equal(blockedBySync(task('T-3', { repo: '/r', touches: ['src/a.ts'], overlap: 'off' }), inflight, c), null);
  // a serialize task is not held by an off task
  const withOff = inflightFootprintsSync([offRunning], c);
  assert.deepEqual(withOff, []);
  assert.equal(blockedBySync(task('T-4', { repo: '/r', touches: ['src/a.ts'] }), withOff, c), null);
  // project value applies to its tasks
  const pt = { ...task('T-5', { repo: '/r', touches: ['src/a.ts'] }), project: proj({ overlap: 'off' }) };
  assert.equal(blockedBySync(pt, inflight, c), null);
  assert.deepEqual(inflightFootprintsSync([{ ...running, project: proj({ overlap: 'off' }) }], c), []);
  // a task value overrides its project's off
  assert.notEqual(blockedBySync({ ...pt, fm: { ...pt.fm, overlap: 'serialize' } }, inflight, c), null);
  // global off still works
  const g = cfg();
  g.scheduler.overlap = 'off';
  assert.equal(blockedBySync(task('T-6', { repo: '/r', touches: ['src/a.ts'] }), inflight, g), null);
  // unknown value behaves as serialize
  assert.notEqual(
    blockedBySync(task('T-7', { repo: '/r', touches: ['src/a.ts'], overlap: 'bogus' }), inflight, c),
    null,
  );
});

// --- generated files are ignored ---
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const g = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8' });

// A repo with branches that each changed the given files; returns the tasks.
function repoWith(attrs: string | null, branches: Record<string, string[]>) {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'ovl-'));
  g(repo, 'init', '-q', '-b', 'main');
  g(repo, 'config', 'user.email', 't@t');
  g(repo, 'config', 'user.name', 'T');
  if (attrs !== null) fs.writeFileSync(path.join(repo, '.gitattributes'), attrs);
  fs.writeFileSync(path.join(repo, 'README'), 'x\n');
  g(repo, 'add', '-A');
  g(repo, 'commit', '-q', '-m', 'init');
  const tasks: Task[] = [];
  for (const [name, files] of Object.entries(branches)) {
    g(repo, 'checkout', '-q', '-b', `task/${name}`, 'main');
    for (const f of files) {
      fs.mkdirSync(path.dirname(path.join(repo, f)), { recursive: true });
      fs.writeFileSync(path.join(repo, f), `${name}\n`);
    }
    g(repo, 'add', '-A');
    g(repo, 'commit', '-q', '-m', name);
    tasks.push(task(name, { status: 'doing', repo, branch: `task/${name}` }));
  }
  g(repo, 'checkout', '-q', 'main');
  return tasks;
}
const held = (tasks: Task[], c = cfg()) => {
  const [a, b] = tasks as [Task, Task];
  return blockedBySync(
    { ...b, fm: { repo: b.fm.repo, touches: footprintSync(b, c) } },
    inflightFootprintsSync([a], c),
    c,
  );
};

test('ignore: two tasks that only changed dist/ are not held; the same source file still holds', async () => {
  const c = cfg();
  const t = repoWith(null, { A: ['packages/sf/dist/x.mjs'], B: ['packages/sf/dist/x.mjs'] });
  assert.deepEqual(footprintSync(t[0] as Task, c), []);
  assert.equal(held(t), null);
  const s = repoWith(null, { A: ['src/a.ts', 'dist/x.mjs'], B: ['src/a.ts', 'dist/x.mjs'] });
  assert.deepEqual(footprintSync(s[0] as Task, c), ['src/a.ts']);
  assert.deepEqual(held(s)?.on, 'src/a.ts');
});

test('ignore: declared touches naming only an ignored path has no effect; custom globs are honored', async () => {
  const c = cfg();
  assert.deepEqual(footprintSync(task('T', { touches: ['packages/sf/dist/', 'dist/a.mjs', 'src/a.ts'] }), c), [
    'src/a.ts',
  ]);
  const custom = cfg();
  custom.scheduler.ignore = ['**/*.gen.ts'];
  const t = repoWith(null, { A: ['a.gen.ts', 'dist/x.mjs'], B: ['a.gen.ts', 'dist/x.mjs'] });
  assert.deepEqual(footprintSync(t[0] as Task, custom), ['dist/x.mjs']);
  assert.equal(entriesOverlap('dist/x.mjs', 'dist/x.mjs'), true);
});

test('ignore: .gitattributes linguist-generated applies with an empty list; a negation un-ignores', async () => {
  const none = cfg();
  none.scheduler.ignore = [];
  const t = repoWith('out/** linguist-generated=true\n', { A: ['out/x.js'], B: ['out/x.js'] });
  assert.deepEqual(footprintSync(t[0] as Task, none), []);
  assert.equal(held(t, none), null);
  const neg = repoWith('out/** linguist-generated=true\nout/keep.js -linguist-generated\n', {
    A: ['out/keep.js', 'out/x.js'],
    B: ['out/keep.js', 'out/x.js'],
  });
  assert.deepEqual(footprintSync(neg[0] as Task, none), ['out/keep.js']);
});

test('ignore: an empty list without attributes restores today behavior', async () => {
  const none = cfg();
  none.scheduler.ignore = [];
  const t = repoWith(null, { A: ['dist/x.mjs'], B: ['dist/x.mjs'] });
  assert.deepEqual(footprintSync(t[0] as Task, none), ['dist/x.mjs']);
  assert.deepEqual(held(t, none)?.on, 'dist/x.mjs');
});

test('soft paths never hold a task', async () => {
  const c = cfg();
  const inflight = [{ name: 'T-1', repo: '/r', files: ['packages/sf/README.md', 'a/test/x.ts'] }];
  assert.deepEqual(footprintSync(task('T-2', { touches: ['packages/sf/README.md', 'a/test/', 'src/a.ts'] }), c), [
    'src/a.ts',
  ]);
  assert.equal(
    blockedBySync(task('T-2', { repo: '/r', touches: ['packages/sf/README.md', 'a/test/x.ts'] }), inflight, c),
    null,
  );
  c.scheduler.soft_paths = [];
  assert.ok(blockedBySync(task('T-2', { repo: '/r', touches: ['packages/sf/README.md'] }), inflight, c));
});

test('a directory entry overlaps only existing files of the other side', async () => {
  const c = cfg();
  const inflight = [{ name: 'T-1', repo: '/r', files: ['src/new.ts'], added: ['src/new.ts'] }];
  assert.equal(blockedBySync(task('T-2', { repo: '/r', touches: ['src/'] }), inflight, c), null);
  assert.ok(blockedBySync(task('T-2', { repo: '/r', touches: ['src/new.ts'] }), inflight, c));
  const old = [{ name: 'T-1', repo: '/r', files: ['src/old.ts'], added: [] }];
  assert.ok(blockedBySync(task('T-2', { repo: '/r', touches: ['src/'] }), old, c));
});
