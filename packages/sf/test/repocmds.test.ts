// `setup:` runs once at worktree creation (failure = start_failed); `fixups:` commit with trailers before the push.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DEFAULTS, loadConfig } from '@software-factory/core';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-repocmds-'));
const control = path.join(root, 'control');
fs.mkdirSync(path.join(control, '.dispatcher'), { recursive: true });
fs.mkdirSync(path.join(root, '.git'));
process.env.FACTORY_CONTROL = control;
const bin = path.join(root, 'bin');
fs.mkdirSync(bin);
fs.writeFileSync(path.join(bin, 'gh'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
fs.writeFileSync(path.join(bin, 'fake-claude'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;

const { startBuilder } = await import('../src/agents/builder.ts');
const { runFixups } = await import('../src/agents/repocmds.ts');
const { readTask } = await import('../src/lib.ts');

const sh = (cwd: string, ...a: string[]) =>
  execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' }).trim();
const repo = path.join(root, '.repos', 'app');
fs.mkdirSync(repo, { recursive: true });
sh(repo, 'init', '-q', '-b', 'main');
sh(repo, 'commit', '-q', '--allow-empty', '-m', 'base');

const cfg = (over: (c: any) => void = () => {}) => {
  const c = structuredClone(DEFAULTS) as any;
  c.workers.claude_command = path.join(bin, 'fake-claude');
  c.git.open_pr = false;
  over(c);
  return c;
};
let n = 0;
const mk = () => {
  const name = `T-${++n}`;
  const dir = path.join(control, 'projects', 'p', 'tasks');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${name}.md`);
  fs.writeFileSync(file, `---\nstatus: todo\nrepo: app\n---\n\n# T\n\n## Goal\nx\n\n## Log\n\n`);
  return readTask(file) as any;
};
const wtOf = (name: string) => path.join(root, '.worktrees', name);

test('setup runs once, in the new worktree, not on a later start', async () => {
  const t = mk();
  const c = cfg((c) => (c.setup = { app: 'echo run >> setup.log' }));
  await startBuilder(t, c);
  const log = path.join(wtOf(t.name), 'setup.log');
  assert.equal(fs.readFileSync(log, 'utf8'), 'run\n');
  const t2 = readTask(t.file) as any;
  await startBuilder(t2, c); // the worktree exists: no second run
  assert.equal(fs.readFileSync(log, 'utf8'), 'run\n');
});

test('a failing setup throws, removes the worktree and branch so a retry runs setup again', async () => {
  const t = mk();
  await assert.rejects(
    () =>
      startBuilder(
        t,
        cfg((c) => (c.setup = { app: 'echo boom >&2; exit 3' })),
      ),
    /setup failed.*boom/,
  );
  assert.equal(fs.existsSync(wtOf(t.name)), false);
  assert.equal(sh(repo, 'branch', '--list', `task/${t.name}`), '');
});

test('no setup configured changes nothing', async () => {
  const t = mk();
  await startBuilder(t, cfg());
  assert.equal(fs.existsSync(path.join(wtOf(t.name), 'setup.log')), false);
});

test('fixups commit their changes with the factory trailers; a failing one is reported, not fatal', async () => {
  const t = mk();
  const c = cfg((c) => (c.fixups = { app: ['echo formatted > f.txt', 'exit 1'] }));
  await startBuilder(t, c);
  const wt = wtOf(t.name);
  const before = sh(wt, 'rev-parse', 'HEAD');
  const r = await runFixups(readTask(t.file) as any, c, wt);
  assert.equal(r.committed, true);
  assert.equal(r.failures.length, 1);
  assert.notEqual(sh(wt, 'rev-parse', 'HEAD'), before);
  const msg = sh(wt, 'log', '-1', '--format=%B');
  assert.match(msg, /^chore: fixups/);
  assert.match(msg, new RegExp(`Factory-Task: ${t.name}\\nFactory-Agent: builder; model=`));
  assert.equal(sh(wt, 'status', '--porcelain'), '');
});

test('fixups that change nothing, or none configured, make no commit', async () => {
  const t = mk();
  await startBuilder(t, cfg());
  const wt = wtOf(t.name);
  const head = sh(wt, 'rev-parse', 'HEAD');
  assert.deepEqual(await runFixups(readTask(t.file) as any, cfg(), wt), { failures: [], committed: false });
  assert.deepEqual(
    await runFixups(
      readTask(t.file) as any,
      cfg((c) => (c.fixups = { app: ['true'] })),
      wt,
    ),
    {
      failures: [],
      committed: false,
    },
  );
  assert.equal(sh(wt, 'rev-parse', 'HEAD'), head);
});

test('config.yml: quoted repo keys, setup string and fixups list', async () => {
  const f = path.join(root, 'c.yml');
  fs.writeFileSync(
    f,
    'setup:\n  ".": pnpm install --frozen-lockfile\n  my-app: make deps\nfixups:\n  ".": [pnpm format, pnpm build]\n  bad: nope\n',
  );
  const c = loadConfig(f);
  assert.deepEqual(c.setup, { '.': 'pnpm install --frozen-lockfile', 'my-app': 'make deps' });
  assert.deepEqual(c.fixups, { '.': ['pnpm format', 'pnpm build'] });
  assert.ok(c.warnings?.some((w) => w.includes('fixups.bad')));
  assert.deepEqual(loadConfig(path.join(root, 'none.yml')).setup, {});
});

test('publishTask runs the fixups before the push: the remote tip is the fixups commit', async () => {
  const { publishTask } = await import('../src/agents/publish.ts');
  const remote = path.join(root, 'remote.git');
  sh(root, 'init', '-q', '--bare', '-b', 'main', remote);
  sh(repo, 'remote', 'add', 'origin', remote);
  sh(repo, 'push', '-q', 'origin', 'main');
  const t = mk();
  const c = cfg((c) => {
    c.git.open_pr = true;
    c.fixups = { app: ['echo x > built.txt'] };
  });
  await startBuilder(t, c);
  const task = readTask(t.file) as any;
  assert.equal(await publishTask(task, c), true);
  const tip = sh(remote, 'rev-parse', `task/${t.name}`);
  assert.equal(tip, sh(wtOf(t.name), 'rev-parse', 'HEAD'));
  assert.match(sh(remote, 'log', '-1', '--format=%B', tip), /^chore: fixups[\s\S]*Factory-Task: /);
});
