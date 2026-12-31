import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-gc-'));
const control = path.join(tmp, 'control');
const repo = path.join(tmp, 'repo');
process.env.FACTORY_CONTROL = control;
const sh = (...a: string[]) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8' }).trim();
fs.mkdirSync(repo);
sh('init', '-q', '-b', 'main');
sh('config', 'user.email', 't@t');
sh('config', 'user.name', 't');
sh('commit', '-q', '--allow-empty', '-m', 'init');
for (const b of ['task/P-0004-squashed', 'task/P-0001-done', 'task/P-0002-doing', 'task/P-0003-unmerged'])
  sh('branch', b);
sh('checkout', '-q', 'task/P-0003-unmerged');
sh('commit', '-q', '--allow-empty', '-m', 'work');
sh('checkout', '-q', 'task/P-0004-squashed');
sh('commit', '-q', '--allow-empty', '-m', 'squashed work');
sh('checkout', '-q', 'main');
sh('commit', '-q', '--allow-empty', '-m', 'squash of P-0004');
const wtDir = path.join(tmp, '.worktrees');
fs.mkdirSync(wtDir);
sh('worktree', 'add', '-q', path.join(wtDir, 'P-0001-done'), 'task/P-0001-done');

const state = path.join(control, '.dispatcher');
const tdir = path.join(control, 'projects', 'p', 'tasks');
fs.mkdirSync(tdir, { recursive: true });
fs.mkdirSync(path.join(state, 'journal'), { recursive: true });
fs.mkdirSync(path.join(state, 'snapshots'), { recursive: true });
fs.writeFileSync(path.join(control, 'projects', 'p', 'project.md'), '---\nid: P\nstatus: active\n---\n\n# p\n');
for (const [n, st] of [
  ['P-0001-done', 'done'],
  ['P-0002-doing', 'doing'],
  ['P-0003-unmerged', 'cancelled'],
  ['P-0004-squashed', 'done'],
])
  fs.writeFileSync(
    path.join(tdir, `${n}.md`),
    `---\nstatus: ${st}\n${st === 'done' ? 'done_via: merged_by_person\n' : ''}repo: ${repo}\n---\n\n# ${n}\n`,
  );
for (const f of [
  'journal/P-0001-done.jsonl',
  'journal/P-0001-done.offset',
  'journal/P-0002-doing.jsonl',
  'snapshots/P-0001-done.md',
])
  fs.writeFileSync(path.join(state, f), 'x');
fs.writeFileSync(
  path.join(state, 'human-check-results.json'),
  JSON.stringify({ 'P-0001-done': 'bad', 'P-0002-doing': 'bad' }),
);
fs.writeFileSync(path.join(state, 'dispatcher.log'), 'x'.repeat(300));

const { loadConfig } = await import('../src/lib.ts');
const { gc } = await import('../src/prune.ts');

const cfg = () => {
  const c = loadConfig();
  c.git.worktree_dir = wtDir;
  c.retention.events_max_mb = 0.0001; // ~100 bytes
  return c;
};
const snapshot = () =>
  [
    sh('branch', '--format=%(refname:short)'),
    sh('worktree', 'list'),
    fs.readdirSync(path.join(state, 'journal')).join(),
    fs.readFileSync(path.join(state, 'human-check-results.json'), 'utf8'),
    fs.statSync(path.join(state, 'dispatcher.log')).size,
  ].join('|');

test('--dry-run lists the actions and changes nothing', () => {
  const before = snapshot();
  const out = gc(cfg(), { dryRun: true });
  assert.ok(out.some((l) => l.includes('would remove worktree')));
  assert.ok(out.some((l) => l.includes('would delete merged branch task/P-0001-done')));
  assert.ok(out.some((l) => l.includes('would rotate dispatcher.log')));
  assert.equal(snapshot(), before);
});

test('removes finished leftovers, keeps live and unmerged', () => {
  gc(cfg());
  const branches = sh('branch', '--format=%(refname:short)').split('\n');
  assert.ok(!branches.includes('task/P-0001-done'));
  assert.ok(!branches.includes('task/P-0004-squashed'), 'squash-merged done task branch goes');
  assert.ok(branches.includes('task/P-0003-unmerged'), 'unmerged commits stay');
  assert.ok(branches.includes('task/P-0002-doing'), 'live task stays');
  assert.ok(!fs.existsSync(path.join(wtDir, 'P-0001-done')));
  assert.deepEqual(fs.readdirSync(path.join(state, 'journal')), ['P-0002-doing.jsonl']);
  assert.deepEqual(fs.readdirSync(path.join(state, 'snapshots')), []);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(state, 'human-check-results.json'), 'utf8')), {
    'P-0002-doing': 'bad',
  });
  assert.equal(fs.statSync(path.join(state, 'dispatcher.log')).size, 0);
  const gz = fs.readdirSync(state).find((f) => /^dispatcher-.*\.log\.gz$/.test(f));
  assert.equal(zlib.gunzipSync(fs.readFileSync(path.join(state, gz as string))).length, 300);
});

test('a second run has nothing to do', () => {
  assert.deepEqual(gc(cfg()), []);
});

test('a dirty worktree of a finished task is kept, in dry-run too', () => {
  sh('branch', 'task/P-0005-dirty');
  const wt = path.join(wtDir, 'P-0005-dirty');
  sh('worktree', 'add', '-q', wt, 'task/P-0005-dirty');
  fs.writeFileSync(path.join(wt, 'x.txt'), 'x');
  fs.writeFileSync(path.join(tdir, 'P-0005-dirty.md'), `---\nstatus: cancelled\nrepo: ${repo}\n---\n\n# d\n`);
  for (const dry of [true, false]) {
    const out = gc(cfg(), { dryRun: dry });
    assert.ok(out.some((l) => l.includes('kept worktree') && l.includes('P-0005-dirty')));
    assert.ok(fs.existsSync(wt));
  }
});
