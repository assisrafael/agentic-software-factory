// The async twins of the merge stage's landing, syncing and conflict path run the same commands in the same order as the
// blocking functions, keep timers and the heartbeat alive during a slow command, and never leave a half-done merge.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DEFAULTS } from '@software-factory/core';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-twins-merge-'));
const control = path.join(root, 'control');
const ws = path.join(root, 'ws');
const bin = path.join(root, 'bin');
const seqLog = path.join(root, 'seq.log');
fs.mkdirSync(path.join(control, '.dispatcher'), { recursive: true });
fs.mkdirSync(ws);
fs.mkdirSync(bin);
// CI runners have no git identity: the engine's own commits and merges need one.
for (const k of ['AUTHOR', 'COMMITTER']) {
  process.env[`GIT_${k}_NAME`] = 't';
  process.env[`GIT_${k}_EMAIL`] = 't@t';
}
process.env.FACTORY_CONTROL = control;
process.env.FACTORY_WORKSPACE = ws;
const realGit = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
fs.writeFileSync(
  path.join(bin, 'git'),
  `#!/bin/sh\n[ -n "$SEQ_LOG" ] && echo "git $(pwd) $*" >> "$SEQ_LOG"\n[ -n "$SLOW" ] && sleep "$SLOW"\nexec ${realGit} "$@"\n`,
  { mode: 0o755 },
);
fs.writeFileSync(
  path.join(bin, 'gh'),
  `#!/bin/sh\n[ -n "$SLOW_GH" ] && sleep "$SLOW_GH"\n[ "$1 $2" = "pr view" ] && echo "$FAKE_VIEW"\nexit 0\n`,
  { mode: 0o755 },
);
fs.writeFileSync(path.join(bin, 'claude'), '#!/bin/sh\nsleep 30\n', { mode: 0o755 });
process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;

const merge = await import('../src/merge.ts');
type Task = import('../src/lib.ts').Task;

const g = (cwd: string, ...a: string[]) =>
  execFileSync(realGit, ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' }).trim();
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
const norm = (l: string, dir: string, name: string) =>
  l
    .split(name)
    .join('<N>')
    .split(dir)
    .join('<V>')
    .replace(/\b[0-9a-f]{40}\b/g, '<SHA>');

const cfgFor = () => {
  const c = structuredClone(DEFAULTS) as any;
  c.workers.claude_command = path.join(bin, 'claude');
  c.scheduler.ignore = ['gen.txt'];
  return c;
};

let n = 0;
// A task in its own repo and worktree: the base changed `mode` ('clean' another file, 'conflict' the same file,
// 'generated' a file listed in scheduler.ignore on both sides).
function mk(mode: 'clean' | 'conflict' | 'generated') {
  const i = ++n;
  const name = `T-${String(i).padStart(4, '0')}-x`;
  const repo = path.join(root, `r${i}`);
  fs.mkdirSync(repo);
  g(repo, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(repo, 'a'), 'base\n');
  fs.writeFileSync(path.join(repo, 'gen.txt'), 'base\n');
  g(repo, 'add', '.');
  g(repo, 'commit', '-q', '-m', 'base');
  const branch = `task/${name}`;
  g(repo, 'branch', branch);
  const wt = path.resolve(ws, DEFAULTS.git.worktree_dir, name);
  fs.mkdirSync(path.dirname(wt), { recursive: true });
  g(repo, 'worktree', 'add', '-q', wt, branch);
  fs.writeFileSync(path.join(wt, mode === 'generated' ? 'gen.txt' : 'a'), 'task\n');
  g(wt, 'commit', '-q', '-am', 'task');
  fs.writeFileSync(path.join(repo, mode === 'clean' ? 'b' : mode === 'generated' ? 'gen.txt' : 'a'), 'main\n');
  g(repo, 'add', '.');
  g(repo, 'commit', '-q', '-m', 'main change');
  const file = path.join(root, `${name}.md`);
  fs.writeFileSync(file, `---\nstatus: review\nrepo: ${repo}\nbranch: ${branch}\n---\n\n# t\n\n## Log\n`);
  const t = { name, file, fm: { status: 'review', repo, branch } } as unknown as Task;
  return { t, repo, wt, name };
}
const budget = () => ({ left: 1 });
const sayTo = (out: string[]) => (m: string) => void out.push(m);
const inProgress = (wt: string) => {
  try {
    g(wt, 'rev-parse', '-q', '--verify', 'MERGE_HEAD');
    return true;
  } catch {
    return false;
  }
};

test('syncBranchAsync matches syncBranch: same commands, same result (clean merge)', async () => {
  const cfg = cfgFor();
  const a = mk('clean');
  const b = mk('clean');
  const ra = await record(() => merge.syncBranch(a.t, cfg, 'main', 'why', () => {}, budget()));
  const rb = await record(() => merge.syncBranchAsync(b.t, cfg, 'main', 'why', () => {}, budget()));
  assert.deepEqual(rb.value, ra.value);
  assert.equal(rb.value.result, 'carried');
  assert.ok(rb.seq.length > 4);
  assert.deepEqual(
    rb.seq.map((l) => norm(l, b.repo, b.name)),
    ra.seq.map((l) => norm(l, a.repo, a.name)),
  );
  assert.equal(inProgress(b.wt), false);
  assert.equal(g(b.repo, 'rev-parse', b.t.fm.branch as string), g(b.wt, 'rev-parse', 'HEAD'));
});

test('syncBranchAsync hands a conflict to a resolver and keeps the merge in progress', async () => {
  const cfg = cfgFor();
  const b = mk('conflict');
  const out: string[] = [];
  const r = await merge.syncBranchAsync(b.t, cfg, 'main', 'why', sayTo(out), budget());
  assert.equal(r.result, 'conflict');
  assert.equal(inProgress(b.wt), true);
  assert.match(out.join('\n'), /-> resolver \(round 1\)/);
  assert.match(fs.readFileSync(b.t.file, 'utf8'), /started a resolver \(round 1 of/);
  const { removeRecord } = await import('../src/lib.ts');
  removeRecord('resolvers', b.name);
});

test('resolveConflictAsync with no free slot aborts the merge', async () => {
  const cfg = cfgFor();
  const b = mk('conflict');
  try {
    g(b.wt, 'merge', 'main');
  } catch {
    /* conflict */
  }
  const out: string[] = [];
  await merge.resolveConflictAsync(b.t, cfg, ['a'], sayTo(out), { left: 0 });
  assert.equal(inProgress(b.wt), false);
  assert.match(out.join('\n'), /waiting for a free agent slot/);
});

test('autoResolveGeneratedAsync: takes the base version, rebuilds and commits', async () => {
  const cfg = cfgFor();
  const b = mk('generated');
  merge.rebuild.command = 'true';
  try {
    g(b.wt, 'merge', 'main');
  } catch {
    /* conflict */
  }
  const failed = await merge.autoResolveGeneratedAsync(b.t, cfg, 'main', ['gen.txt']);
  assert.equal(failed, '');
  assert.equal(inProgress(b.wt), false);
  assert.equal(fs.readFileSync(path.join(b.wt, 'gen.txt'), 'utf8'), 'main\n');
  merge.rebuild.command = 'pnpm build';
});

test('a rebuild cut short leaves the merge in its conflicted state, nothing half-written', async () => {
  const cfg = cfgFor();
  const b = mk('generated');
  const head = g(b.wt, 'rev-parse', 'HEAD');
  const saved = { ...merge.rebuild };
  merge.rebuild.command = 'sleep 5';
  merge.rebuild.timeoutMs = 200;
  try {
    try {
      g(b.wt, 'merge', 'main');
    } catch {
      /* conflict */
    }
    const failed = await merge.autoResolveGeneratedAsync(b.t, cfg, 'main', ['gen.txt']);
    assert.match(failed, /failed/);
    // put back as before: the merge is in progress again, with the conflict, and HEAD is unchanged
    assert.equal(inProgress(b.wt), true);
    assert.equal(g(b.wt, 'rev-parse', 'HEAD'), head);
    assert.match(g(b.wt, 'diff', '--name-only', '--diff-filter=U'), /gen\.txt/);
  } finally {
    Object.assign(merge.rebuild, saved);
  }
});

test('a slow git during a sync keeps the timer firing and the heartbeat fresh', async () => {
  const cfg = cfgFor();
  const b = mk('clean');
  const { BEAT, enableHeartbeat } = await import('../src/lib.ts');
  enableHeartbeat();
  fs.rmSync(BEAT, { force: true });
  const start = Date.now();
  let ticks = 0;
  const iv = setInterval(() => ticks++, 50);
  process.env.SLOW = '0.3';
  try {
    await merge.syncBranchAsync(b.t, cfg, 'main', 'why', () => {}, budget());
  } finally {
    delete process.env.SLOW;
    clearInterval(iv);
  }
  assert.ok(ticks >= 10, `timer fired ${ticks} times`);
  assert.ok(fs.statSync(BEAT).mtimeMs >= start - 1000, 'heartbeat file refreshed');
});

test('protectedHitsAsync matches protectedHits', async () => {
  const cfg = cfgFor();
  cfg.merge.protected_paths = ['a'];
  const a = mk('clean');
  const b = mk('clean');
  const ra = await record(() => merge.protectedHits(a.t, cfg, a.repo, a.t.fm.branch as string, 'main'));
  const rb = await record(() => merge.protectedHitsAsync(b.t, cfg, b.repo, b.t.fm.branch as string, 'main'));
  assert.deepEqual(rb.value, ra.value);
  assert.deepEqual(ra.value, ['a']);
  assert.deepEqual(
    rb.seq.map((l) => norm(l, b.repo, b.name)),
    ra.seq.map((l) => norm(l, a.repo, a.name)),
  );
});

test('a slow gh while reading the PR state does not stop a timer', async () => {
  const cfg = cfgFor();
  const proj = path.join(control, 'projects/p');
  fs.mkdirSync(path.join(proj, 'tasks'), { recursive: true });
  fs.writeFileSync(path.join(proj, 'project.md'), '---\nid: P\nstatus: active\npriority: medium\n---\n# p\n');
  const b = mk('clean');
  const file = path.join(proj, 'tasks', `${b.name}.md`);
  fs.writeFileSync(
    file,
    `---\nstatus: review\nrepo: ${b.repo}\nbranch: ${b.t.fm.branch}\npr: 7\nreview_verdict: sent_back\n---\n\n# t\n\n## Log\n`,
  );
  const tip = g(b.repo, 'rev-parse', b.t.fm.branch as string);
  process.env.FAKE_VIEW = JSON.stringify({
    mergeable: 'MERGEABLE',
    mergeStateStatus: 'CLEAN',
    headRefOid: tip,
    isDraft: true,
    state: 'OPEN',
    labels: [{ name: cfg.merge.pr_label_hold }],
    reviews: [],
    comments: [],
    statusCheckRollup: [{ __typename: 'CheckRun', name: 'x', status: 'IN_PROGRESS', conclusion: '' }],
  });
  process.env.SLOW_GH = '0.4';
  let ticks = 0;
  const iv = setInterval(() => ticks++, 50);
  try {
    const act: any = (fn: () => void) => fn();
    act.dry = false;
    const out: string[] = [];
    const handled = await merge.prSignalsAsync(cfg, sayTo(out), act, budget());
    assert.ok(handled.has(b.name), out.join('\n'));
  } finally {
    delete process.env.SLOW_GH;
    delete process.env.FAKE_VIEW;
    clearInterval(iv);
    fs.rmSync(file, { force: true });
  }
  assert.ok(ticks >= 5, `timer fired ${ticks} times`);
});
