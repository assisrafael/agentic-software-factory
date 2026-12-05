// The async twins of the resolver's git steps give the same results and run the same git commands as the blocking
// steps, for a clean merge, a conflict and an aborted merge; a slow command does not stop timers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DEFAULTS } from '@software-factory/core';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-twins-res-'));
const control = path.join(root, 'control');
const ws = path.join(root, 'ws');
const bin = path.join(root, 'bin');
const seqLog = path.join(root, 'seq.log');
fs.mkdirSync(path.join(control, '.dispatcher'), { recursive: true });
fs.mkdirSync(ws);
fs.mkdirSync(bin);
process.env.FACTORY_CONTROL = control;
process.env.FACTORY_WORKSPACE = ws;
// Pin identity and dates so commits are byte-identical whenever they are built (SHAs include the timestamp).
Object.assign(process.env, {
  GIT_AUTHOR_NAME: 't',
  GIT_AUTHOR_EMAIL: 't@t',
  GIT_AUTHOR_DATE: '2020-01-01T00:00:00Z',
  GIT_COMMITTER_NAME: 't',
  GIT_COMMITTER_EMAIL: 't@t',
  GIT_COMMITTER_DATE: '2020-01-01T00:00:00Z',
});
const realGit = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
fs.writeFileSync(
  path.join(bin, 'git'),
  `#!/bin/sh\n[ -n "$SEQ_LOG" ] && echo "git $(pwd) $*" >> "$SEQ_LOG"\n[ -n "$SLOW" ] && sleep "$SLOW"\nexec ${realGit} "$@"\n`,
  { mode: 0o755 },
);
process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;

const res = await import('../src/agents/resolver.ts');
const { git } = await import('../src/lib.ts');
type Task = import('../src/lib.ts').Task;

const g = (cwd: string, ...a: string[]) =>
  execFileSync(realGit, ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], {
    encoding: 'utf8',
    // fixed dates: two repos built in different seconds must still get identical commit ids
    env: { ...process.env, GIT_AUTHOR_DATE: '2020-01-01T00:00:00Z', GIT_COMMITTER_DATE: '2020-01-01T00:00:00Z' },
  }).trim();

const record = async <T>(f: () => Promise<T> | T): Promise<{ value: T; seq: string[] }> => {
  fs.rmSync(seqLog, { force: true });
  process.env.SEQ_LOG = seqLog;
  let value: T;
  try {
    value = await f();
  } finally {
    delete process.env.SEQ_LOG;
  }
  const raw = fs.existsSync(seqLog) ? fs.readFileSync(seqLog, 'utf8') : '';
  return { value, seq: raw.split('\n').filter(Boolean) };
};

// A repo on main with a task branch; `mode`: 'clean' (base changed another file) or 'conflict' (same file).
const mkRepo = (name: string, mode: 'clean' | 'conflict') => {
  const d = path.join(root, name);
  fs.mkdirSync(d);
  g(d, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(d, 'a'), 'base\n');
  g(d, 'add', '.');
  g(d, 'commit', '-q', '-m', 'base');
  g(d, 'checkout', '-q', '-b', 'task/x');
  fs.writeFileSync(path.join(d, 'a'), 'task\n');
  g(d, 'commit', '-q', '-am', 'task');
  g(d, 'checkout', '-q', 'main');
  fs.writeFileSync(path.join(d, mode === 'clean' ? 'b' : 'a'), 'main\n');
  g(d, 'add', '.');
  g(d, 'commit', '-q', '-m', 'main change');
  g(d, 'checkout', '-q', 'task/x');
  return d;
};
const sameSeq = (a: string[], b: string[], da: string, db: string) =>
  assert.deepEqual(
    a.map((l) =>
      l
        .split(da)
        .join('<V>')
        .replace(/\b[0-9a-f]{40}\b/g, '<SHA>'),
    ),
    b.map((l) =>
      l
        .split(db)
        .join('<V>')
        .replace(/\b[0-9a-f]{40}\b/g, '<SHA>'),
    ),
  );

for (const mode of ['clean', 'conflict'] as const) {
  test(`incomingAsync matches incoming (${mode})`, async () => {
    const a = mkRepo(`ia-${mode}`, mode);
    const b = mkRepo(`ib-${mode}`, mode);
    const ra = await record(() => res.incoming(a, 'main', 'task/x'));
    const rb = await record(() => res.incomingAsync(b, 'main', 'task/x'));
    assert.equal(rb.value.log.replace(/^\w+/, ''), ra.value.log.replace(/^\w+/, ''));
    assert.match(rb.value.log, /main change/);
    sameSeq(ra.seq, rb.seq, a, b);
    assert.deepEqual(await res.incomingAsync(b, 'nope', 'task/x'), res.incoming(b, 'nope', 'task/x'));
  });

  test(`abortMergeAsync matches the blocking abort (${mode})`, async () => {
    const a = mkRepo(`aa-${mode}`, mode);
    const b = mkRepo(`ab-${mode}`, mode);
    for (const d of [a, b]) {
      try {
        g(d, 'merge', 'main');
      } catch {
        /* conflict leaves the merge in progress */
      }
    }
    const inProgress = (d: string) => fs.existsSync(path.join(d, '.git', 'MERGE_HEAD'));
    assert.equal(inProgress(a), mode === 'conflict');
    const ra = await record(() => {
      try {
        git(a, 'merge', '--abort');
      } catch {
        /* nothing to abort */
      }
    });
    const rb = await record(() => res.abortMergeAsync(b));
    assert.equal(inProgress(b), false);
    assert.equal(g(b, 'rev-parse', 'HEAD'), g(a, 'rev-parse', 'HEAD'));
    assert.equal(g(b, 'status', '--porcelain'), g(a, 'status', '--porcelain'));
    sameSeq(ra.seq, rb.seq, a, b);
    // aborting again: still no throw
    await res.abortMergeAsync(b);
  });
}

test('resolverOutcomeAsync: resolved, still in progress, unchanged tip, timed out', async () => {
  const cfg = structuredClone(DEFAULTS);
  const repo = mkRepo('out', 'conflict');
  const task = { name: 'T-9', file: path.join(root, 'T-9.md'), fm: { repo, branch: 'task/x' } } as unknown as Task;
  const wt = path.resolve(ws, cfg.git.worktree_dir, 'T-9');
  const tip = g(repo, 'rev-parse', 'task/x');
  g(repo, 'checkout', '-q', 'main');
  fs.mkdirSync(path.dirname(wt), { recursive: true });
  g(repo, 'worktree', 'add', '-q', wt, 'task/x');
  try {
    g(wt, 'merge', 'main');
  } catch {
    /* conflict */
  }
  const stuck = await res.resolverOutcomeAsync(task, cfg, tip, false);
  assert.deepEqual(stuck, { inProgress: true, newTip: tip, resolved: false });
  fs.writeFileSync(path.join(wt, 'a'), 'both\n');
  g(wt, 'add', 'a');
  g(wt, 'commit', '-q', '--no-edit');
  const done = await res.resolverOutcomeAsync(task, cfg, tip, false);
  assert.equal(done.inProgress, false);
  assert.equal(done.newTip, g(repo, 'rev-parse', 'task/x'));
  assert.equal(done.resolved, true);
  assert.equal((await res.resolverOutcomeAsync(task, cfg, tip, true)).resolved, false);
  assert.equal((await res.resolverOutcomeAsync(task, cfg, done.newTip, false)).resolved, false);
});

test('a slow git inside the async steps keeps the timer firing', async () => {
  const d = mkRepo('slow', 'clean');
  let ticks = 0;
  const iv = setInterval(() => ticks++, 50);
  process.env.SLOW = '0.5';
  try {
    await res.incomingAsync(d, 'main', 'task/x');
    await res.abortMergeAsync(d);
  } finally {
    delete process.env.SLOW;
    clearInterval(iv);
  }
  assert.ok(ticks >= 10, `timer fired ${ticks} times`);
});
