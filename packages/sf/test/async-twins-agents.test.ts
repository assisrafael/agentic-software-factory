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

test('fixBranchProvenanceAsync rewrites the same commits as the sync version', async () => {
  const a = mkRepo('pa');
  const b = mkRepo('pb');
  const base = g(a, 'rev-parse', 'main');
  const ra = prov.fixBranchProvenance(a, 'task/T-1', base, 'T-1', 'main');
  const rb = await prov.fixBranchProvenanceAsync(b, 'task/T-1', g(b, 'rev-parse', 'main'), 'T-1', 'main');
  assert.equal(rb.rewritten.length, ra.rewritten.length);
  assert.deepEqual(rb.pushedBad, ra.pushedBad);
  assert.equal(g(b, 'log', '-1', '--format=%B', 'task/T-1'), g(a, 'log', '-1', '--format=%B', 'task/T-1'));
  assert.equal(g(b, 'rev-parse', 'task/T-1^{tree}'), g(a, 'rev-parse', 'task/T-1^{tree}'));
  const none = await prov.fixBranchProvenanceAsync(b, 'nope', 'main', 'T-1');
  assert.deepEqual(none, { rewritten: [], pushedBad: [] });
});

test('installTrailerHookAsync writes the same hooks as installTrailerHook', async () => {
  const a = mkRepo('ha');
  const b = mkRepo('hb');
  hook.installTrailerHook(a, ['Factory-Task: T-1']);
  await hook.installTrailerHookAsync(b, ['Factory-Task: T-1']);
  const read = (d: string) => fs.readFileSync(path.join(d, '.git', 'sf-hooks', 'prepare-commit-msg'), 'utf8');
  assert.equal(read(b), read(a));
  assert.match(g(b, 'config', '--worktree', 'core.hooksPath'), /sf-hooks$/);
});

test('runCommandAsync keeps the timer firing during a slow command', async () => {
  let ticks = 0;
  const iv = setInterval(() => ticks++, 50);
  const t0 = Date.now();
  await rc.runCommandAsync('sleep 2', root);
  clearInterval(iv);
  assert.ok(Date.now() - t0 >= 1900);
  assert.ok(ticks >= 15, `timer fired ${ticks} times`);
});

test('runCommandAsync failure and timeout messages match runCommand', async () => {
  const msg = async (f: () => unknown) => {
    try {
      await f();
      return 'ok';
    } catch (e: any) {
      return e.message;
    }
  };
  for (const cmd of ['echo boom >&2; exit 3', 'true', 'exit 1']) {
    assert.equal(await msg(() => rc.runCommandAsync(cmd, root)), await msg(() => rc.runCommand(cmd, root)));
  }
  // the limit is 1s x 10 for declared commands
  const slow = 'sleep 30';
  const sync = await msg(() => rc.runCommand(slow, root));
  const async_ = await msg(() => rc.runCommandAsync(slow, root));
  assert.match(sync, /failed/);
  assert.equal(async_, sync);
});
