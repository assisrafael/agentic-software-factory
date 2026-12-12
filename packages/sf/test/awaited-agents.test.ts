import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-twins-agents-'));
const control = path.join(root, 'control');
fs.mkdirSync(path.join(control, 'projects'), { recursive: true });
fs.writeFileSync(path.join(control, 'config.yml'), 'dispatcher:\n  command_timeout_seconds: 1\n');
process.env.FACTORY_CONTROL = control;
const rc = await import('../src/agents/repocmds.ts');
const prov = await import('../src/agents/provenance.ts');
// Pin identity and dates so commits are byte-identical whenever they are built (SHAs include the timestamp).
Object.assign(process.env, {
  GIT_AUTHOR_NAME: 't',
  GIT_AUTHOR_EMAIL: 't@t',
  GIT_AUTHOR_DATE: '2020-01-01T00:00:00Z',
  GIT_COMMITTER_NAME: 't',
  GIT_COMMITTER_EMAIL: 't@t',
  GIT_COMMITTER_DATE: '2020-01-01T00:00:00Z',
});
const hook = await import('../src/agents/trailerhook.ts');
const lib = await import('../src/lib.ts');

const g = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8' }).trim();
const mkRepo = (name: string) => {
  const d = path.join(root, name);
  fs.mkdirSync(d);
  g(d, 'init', '-q', '-b', 'main');
  g(d, 'config', 'user.name', 't');
  g(d, 'config', 'user.email', 't@t');
  fs.writeFileSync(path.join(d, 'a'), '1');
  g(d, 'add', '.');
  g(d, 'commit', '-q', '-m', 'base');
  g(d, 'checkout', '-q', '-b', 'task/T-1');
  for (const n of ['b', 'c']) {
    fs.writeFileSync(path.join(d, n), n);
    g(d, 'add', '.');
    g(d, 'commit', '-q', '-m', `add ${n}\n\nFactory-Task: T-1\n\nbody\n\nFactory-Agent: x`);
  }
  return d;
};

test('fixBranchProvenance rewrites the unpushed commits whose trailers are wrong', async () => {
  const b = mkRepo('pb');
  const before = g(b, 'rev-parse', 'task/T-1');
  const rb = await prov.fixBranchProvenance(b, 'task/T-1', g(b, 'rev-parse', 'main'), 'T-1', 'main');
  assert.equal(rb.rewritten.length, 2);
  assert.deepEqual(rb.pushedBad, []);
  assert.notEqual(g(b, 'rev-parse', 'task/T-1'), before);
  assert.match(g(b, 'log', '-1', '--format=%B', 'task/T-1'), /Factory-Task: T-1/);
  assert.equal(g(b, 'rev-parse', 'task/T-1^{tree}'), g(b, 'rev-parse', `${before}^{tree}`));
  const none = await prov.fixBranchProvenance(b, 'nope', 'main', 'T-1');
  assert.deepEqual(none, { rewritten: [], pushedBad: [] });
});

test('installTrailerHook writes the hook and points the worktree at it', async () => {
  const b = mkRepo('hb');
  await hook.installTrailerHook(b, ['Factory-Task: T-1']);
  const read = (d: string) => fs.readFileSync(path.join(d, '.git', 'sf-hooks', 'prepare-commit-msg'), 'utf8');
  assert.match(read(b), /Factory-Task: T-1/);
  assert.match(g(b, 'config', '--worktree', 'core.hooksPath'), /sf-hooks$/);
});

test('runCommand keeps the timer firing during a slow command', async () => {
  let ticks = 0;
  const iv = setInterval(() => ticks++, 50);
  const t0 = Date.now();
  await rc.runCommand('sleep 2', root);
  clearInterval(iv);
  assert.ok(Date.now() - t0 >= 1900);
  assert.ok(ticks >= 15, `timer fired ${ticks} times`);
});

test('runCommand failure and timeout messages', async () => {
  const msg = async (f: () => unknown) => {
    try {
      await f();
      return 'ok';
    } catch (e: any) {
      return e.message;
    }
  };
  assert.match(await msg(() => rc.runCommand('echo boom >&2; exit 3', root)), /failed: boom/);
  assert.equal(await msg(() => rc.runCommand('true', root)), 'ok');
  assert.match(await msg(() => rc.runCommand('exit 1', root)), /failed/);
  // the limit is 1s x 10 for declared commands
  assert.match(await msg(() => rc.runCommand('sleep 30', root)), /failed: spawnSync sh ETIMEDOUT/);
});
