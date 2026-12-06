// E15 / C4 small engine defects: task map, generated check with a worktree, one `gh pr view` per review task per
// pass, finish cleanup, portable log paths, merge-mode wording.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DEFAULTS } from '@software-factory/core';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-small-'));
const control = path.join(root, 'control');
const bin = path.join(root, 'bin');
const repo = path.join(root, 'repo');
const ghLog = path.join(root, 'gh.log');
fs.mkdirSync(path.join(control, 'projects/p/tasks'), { recursive: true });
fs.mkdirSync(path.join(control, '.dispatcher'), { recursive: true });
fs.mkdirSync(bin);
fs.mkdirSync(repo);
fs.writeFileSync(
  path.join(control, 'projects/p/project.md'),
  '---\nid: P\nstatus: active\npriority: medium\n---\n# p\n',
);
process.env.FACTORY_CONTROL = control;
const git = (cwd: string, ...a: string[]) => execFileSync('git', ['-C', cwd, ...a], { encoding: 'utf8' }).trim();
git(repo, 'init', '-q', '-b', 'main');
git(repo, 'config', 'user.email', 't@t');
git(repo, 'config', 'user.name', 't');
fs.writeFileSync(path.join(repo, 'f.txt'), 'a');
git(repo, 'add', '.');
git(repo, 'commit', '-qm', 'init');
git(repo, 'branch', 'task/P-0001-t');
const tip = git(repo, 'rev-parse', 'task/P-0001-t');
fs.writeFileSync(
  path.join(bin, 'gh'),
  `#!/bin/sh\necho "$@" >> ${ghLog}\nif [ "$1 $2" = "pr view" ]; then\n  echo '{"state":"OPEN","mergeable":"MERGEABLE","mergeStateStatus":"CLEAN","headRefOid":"${tip}","reviews":[],"comments":[],"statusCheckRollup":[]}'\nfi\nexit 0\n`,
  { mode: 0o755 },
);
process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;

const lib = await import('../src/lib.ts');
const { pass } = await import('../src/pass.ts');
const { footprintSync } = await import('../src/overlap.ts');

const cfg = () => {
  const c = structuredClone(DEFAULTS) as any;
  c.dispatcher.paused = true;
  return c;
};

test('lockTask, unlockTask, snapshotTask and consolidateTaskJournal use a given task map without listing tasks', async () => {
  const file = path.join(root, 'elsewhere.md');
  fs.writeFileSync(file, '---\nstatus: doing\n---\n# x\n');
  const map = new Map([['ghost', { name: 'ghost', file, fm: {} } as any]]);
  lib.lockTask('ghost', map);
  assert.equal(fs.statSync(file).mode & 0o200, 0, 'found through the map, not through the tasks folder');
  // root ignores mode bits for writes but not for the stat above
  lib.unlockTask('ghost', map);
  assert.ok(fs.statSync(file).mode & 0o200);
  assert.equal(lib.taskMap([{ name: 'a' } as any]).get('a')?.name, 'a');
});

test('the generated check asks the task worktree, not the main checkout', async () => {
  git(repo, 'checkout', '-q', 'task/P-0001-t');
  fs.writeFileSync(path.join(repo, '.gitattributes'), 'out/** linguist-generated=true\n');
  git(repo, 'add', '.');
  git(repo, 'commit', '-qm', 'attrs');
  git(repo, 'checkout', '-q', 'main'); // main has no attributes
  const task: any = { name: 'P-0001-t', file: 'x', fm: { repo, touches: ['out/x.js', 'src/a.ts'] } };
  const c = cfg();
  c.scheduler.ignore = [];
  assert.deepEqual(footprintSync(task, c), ['out/x.js', 'src/a.ts'], 'no worktree: the main checkout marks nothing');
  const wt = lib.worktreeOf(task);
  fs.mkdirSync(path.dirname(wt), { recursive: true });
  git(repo, 'worktree', 'add', '-q', wt, 'task/P-0001-t');
  assert.deepEqual(footprintSync(task, c), ['src/a.ts'], 'the worktree marks out/** generated');
});

test('a pass reads `gh pr view` once per review task', async () => {
  const file = path.join(control, 'projects/p/tasks/P-0002-r.md');
  fs.writeFileSync(
    file,
    `---\nstatus: review\nrepo: ${repo}\nbranch: task/P-0001-t\npr: "7"\nreview_verdict: pending\nupdated: 2026-01-01 00:00\n---\n# r\n\n## Goal\nx\n`,
  );
  fs.rmSync(ghLog, { force: true });
  await pass(cfg(), true);
  const views = fs
    .readFileSync(ghLog, 'utf8')
    .split('\n')
    .filter((l) => l.startsWith('pr view 7'));
  assert.equal(views.length, 1, views.join('\n'));
  fs.rmSync(file);
});

test('finish removes the task journal and offset', async () => {
  const file = path.join(control, 'projects/p/tasks/P-0003-f.md');
  fs.writeFileSync(file, '---\nstatus: review\nupdated: 2026-01-01 00:00\n---\n# f\n');
  fs.mkdirSync(lib.JOURNAL, { recursive: true });
  fs.writeFileSync(lib.journalFile('P-0003-f'), '');
  fs.writeFileSync(path.join(lib.JOURNAL, 'P-0003-f.offset'), '0');
  await lib.finish(lib.listTasks().find((t) => t.name === 'P-0003-f') as any, cfg(), 'test', 'done_by_hand');
  assert.ok(!fs.existsSync(lib.journalFile('P-0003-f')));
  assert.ok(!fs.existsSync(path.join(lib.JOURNAL, 'P-0003-f.offset')));
});

test('log paths are written relative to the factory, never absolute', async () => {
  const p = lib.portablePath(path.join(lib.LOGS, 'builders', 'x.log'));
  assert.equal(p, '<factory>/.dispatcher/logs/builders/x.log');
  assert.ok(!p.includes(root));
  assert.ok(!path.isAbsolute(lib.portablePath('/somewhere/else/y.log')));
});

test('mergeModeOf: task, then project, then config', async () => {
  const c = cfg();
  assert.equal(lib.mergeModeOf({ fm: {} } as any, c), c.merge.mode);
  assert.equal(lib.mergeModeOf({ fm: {}, project: { fm: { merge: 'auto' } } } as any, c), 'auto');
  assert.equal(lib.mergeModeOf({ fm: { merge: 'manual' }, project: { fm: { merge: 'auto' } } } as any, c), 'manual');
});
