// The async twins of the builder and reviewer stages run the same git commands in the same order as the blocking
// functions, and a slow setup command while a builder starts does not stop timers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DEFAULTS } from '@software-factory/core';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-twins-stages-'));
const control = path.join(root, 'control');
const ws = path.join(root, 'ws');
const bin = path.join(root, 'bin');
const seqLog = path.join(root, 'seq.log');
fs.mkdirSync(path.join(control, '.dispatcher'), { recursive: true });
fs.mkdirSync(path.join(control, 'projects'), { recursive: true });
fs.mkdirSync(path.join(control, 'tasks'), { recursive: true });
fs.mkdirSync(ws);
fs.mkdirSync(bin);
process.env.FACTORY_CONTROL = control;
process.env.FACTORY_WORKSPACE = ws;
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
  `#!/bin/sh\n[ -n "$SEQ_LOG" ] && echo "git $(pwd) $*" >> "$SEQ_LOG"\nexec ${realGit} "$@"\n`,
  { mode: 0o755 },
);
fs.writeFileSync(path.join(bin, 'claude'), '#!/bin/sh\nsleep 30\n', { mode: 0o755 });
process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;

const builder = await import('../src/agents/builder.ts');
const reviewer = await import('../src/agents/reviewer.ts');
const lib = await import('../src/lib.ts');
type Task = import('../src/lib.ts').Task;

const g = (cwd: string, ...a: string[]) => execFileSync(realGit, ['-C', cwd, ...a], { encoding: 'utf8' }).trim();
const record = async <T>(f: () => Promise<T> | T): Promise<string[]> => {
  fs.rmSync(seqLog, { force: true });
  process.env.SEQ_LOG = seqLog;
  try {
    await f();
  } finally {
    delete process.env.SEQ_LOG;
  }
  return fs.existsSync(seqLog) ? fs.readFileSync(seqLog, 'utf8').split('\n').filter(Boolean) : [];
};
const norm = (l: string, ...pairs: [string, string][]) => {
  let r = l;
  for (const [from, to] of pairs) r = r.split(from).join(to);
  return r.replace(/\b[0-9a-f]{40}\b/g, '<SHA>');
};

let n = 0;
function mk(setup?: string) {
  const i = ++n;
  const name = `T-${String(i).padStart(4, '0')}-x`;
  const repo = path.join(root, `r${i}`);
  fs.mkdirSync(repo);
  g(repo, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(repo, 'a'), 'base\n');
  g(repo, '-c', 'user.name=t', '-c', 'user.email=t@t', 'add', '.');
  g(repo, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'base');
  const file = path.join(control, 'tasks', `${name}.md`);
  fs.writeFileSync(file, `---\nstatus: todo\nrepo: ${repo}\n---\n\n# t\n\n## Goal\ng\n\n## Log\n`);
  const cfg = structuredClone(DEFAULTS) as any;
  cfg.workers.claude_command = path.join(bin, 'claude');
  if (setup) cfg.setup = { [`r${i}`]: setup };
  const t = { name, file, fm: { status: 'todo', repo } } as unknown as Task;
  return { t, repo, name, cfg };
}

test('startBuilderAsync runs the same git commands in the same order as startBuilder', async () => {
  const a = mk('true');
  const b = mk('true');
  const sa = await record(() => builder.startBuilder(a.t as any, a.cfg));
  const sb = await record(() => builder.startBuilderAsync(b.t as any, b.cfg));
  assert.ok(sa.length > 3);
  const f = (s: string[], x: typeof a) => s.map((l) => norm(l, [x.repo, '<R>'], [x.name, '<N>'], [ws, '<W>']));
  assert.deepEqual(f(sb, b), f(sa, a));
  assert.equal(b.t.fm.branch, `task/${b.name}`.replace(b.name, b.name));
  assert.ok(fs.existsSync(path.join(ws, DEFAULTS.git.worktree_dir, b.name)));
  assert.equal(g(b.repo, 'rev-parse', b.t.fm.branch as string), String(b.t.fm.base_sha));
});

test('a slow setup command while a builder starts does not stop a timer', async () => {
  const c = mk('sleep 2');
  let ticks = 0;
  const iv = setInterval(() => ticks++, 50);
  await builder.startBuilderAsync(c.t as any, c.cfg);
  clearInterval(iv);
  assert.ok(ticks >= 15, `timer fired ${ticks} times`);
});

test('a failing setup undoes the worktree and the branch, like the blocking version', async () => {
  const c = mk('exit 1');
  await assert.rejects(() => builder.startBuilderAsync(c.t as any, c.cfg), /setup failed/);
  assert.equal(fs.existsSync(path.join(ws, DEFAULTS.git.worktree_dir, c.name)), false);
  assert.equal(g(c.repo, 'branch', '--list', `task/${c.name}`), '');
});

test('startReviewsAsync starts a reviewer for an unreviewed tip with the same git commands', async () => {
  const mkReview = () => {
    const x = mk();
    g(x.repo, 'branch', `task/${x.name}`);
    const wt = path.join(ws, DEFAULTS.git.worktree_dir, x.name);
    fs.mkdirSync(path.dirname(wt), { recursive: true });
    g(x.repo, 'worktree', 'add', '-q', wt, `task/${x.name}`);
    fs.writeFileSync(
      x.t.file,
      `---\nstatus: review\nrepo: ${x.repo}\nbranch: task/${x.name}\n---\n\n# t\n\n## Goal\ng\n\n## Log\n`,
    );
    return x;
  };
  const a = mkReview();
  const b = mkReview();
  const act: any = (fn: () => void) => fn();
  const say = () => {};
  const sa = await record(() => reviewer.startReviews(a.cfg, say, act, false, { left: 1 }));
  const sb = await record(() => reviewer.startReviewsAsync(b.cfg, say, act, false, { left: 1 }));
  assert.ok(sa.length > 0);
  const f = (s: string[], x: typeof a) =>
    s.filter((l) => l.includes(x.repo)).map((l) => norm(l, [x.repo, '<R>'], [x.name, '<N>'], [ws, '<W>']));
  assert.deepEqual(f(sb, b), f(sa, a));
  assert.ok(lib.readRecord('reviewers', b.name));
  assert.match(fs.readFileSync(b.t.file, 'utf8'), /dispatcher started reviewer for/);
});
