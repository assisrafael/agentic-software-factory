// New task worktrees start from the up-to-date remote base (startBuilder / startPoint).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DEFAULTS } from '@software-factory/core';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-fresh-'));
const control = path.join(root, 'control');
const bin = path.join(root, 'bin');
fs.mkdirSync(path.join(control, 'projects/p/tasks'), { recursive: true });
fs.mkdirSync(bin);
fs.writeFileSync(
  path.join(control, 'projects/p/project.md'),
  '---\nid: P\nstatus: active\npriority: medium\n---\n# p\n',
);
process.env.FACTORY_CONTROL = control;
fs.writeFileSync(path.join(bin, 'claude'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });

const { startBuilder } = await import('../src/agents/builder.ts');
const { listTasks, startPoint } = await import('../src/lib.ts');

const sh = (cwd: string, ...a: string[]) => execFileSync('git', ['-C', cwd, ...a], { encoding: 'utf8' }).trim();
const cfg = () => {
  const c = structuredClone(DEFAULTS) as any;
  c.workers.claude_command = path.join(bin, 'claude');
  return c;
};
const init = (dir: string) => {
  fs.mkdirSync(dir, { recursive: true });
  sh(dir, 'init', '-q', '-b', 'main');
  sh(dir, 'config', 'user.email', 'a@b.c');
  sh(dir, 'config', 'user.name', 'a');
  fs.writeFileSync(path.join(dir, 'f.txt'), '1\n');
  sh(dir, 'add', '.');
  sh(dir, 'commit', '-qm', 'init');
};

let seq = 0;
async function start(withRemote: boolean, remoteAhead: boolean, breakRemote = false) {
  const n = ++seq;
  const name = `P-000${n}-t`;
  const repo = path.join(root, `repo${n}`);
  init(repo);
  if (withRemote) {
    const origin = path.join(root, `origin${n}.git`);
    execFileSync('git', ['clone', '-q', '--bare', repo, origin]);
    sh(repo, 'remote', 'add', 'origin', origin);
    sh(repo, 'fetch', '-q', 'origin');
    if (remoteAhead) {
      const other = path.join(root, `other${n}`);
      execFileSync('git', ['clone', '-q', origin, other]);
      sh(other, 'config', 'user.email', 'a@b.c');
      sh(other, 'config', 'user.name', 'a');
      fs.writeFileSync(path.join(other, 'g.txt'), 'g\n');
      sh(other, 'add', '.');
      sh(other, 'commit', '-qm', 'remote');
      sh(other, 'push', '-q', 'origin', 'main');
    }
    if (breakRemote) sh(repo, 'remote', 'set-url', 'origin', path.join(root, 'missing.git'));
  }
  const file = path.join(control, `projects/p/tasks/${name}.md`);
  fs.writeFileSync(file, `---\nstatus: todo\nrepo: ${repo}\n---\n\n# t\n\n## Log\n\n`);
  await startBuilder(listTasks().find((t) => t.name === name)! as any, cfg());
  const text = fs.readFileSync(file, 'utf8');
  const baseSha = /base_sha: (\w+)/.exec(text)![1];
  return { repo, name, text, baseSha, wtHead: sh(path.join(root, '.worktrees', name), 'rev-parse', 'HEAD') };
}

test('a remote ahead of the local base: the worktree starts from the remote tip', async () => {
  const r = await start(true, true);
  const tip = sh(r.repo, 'rev-parse', 'origin/main');
  assert.notEqual(tip, sh(r.repo, 'rev-parse', 'main'));
  assert.equal(r.baseSha, tip);
  assert.equal(r.wtHead, tip);
});

test('without a remote the local base is used', async () => {
  const r = await start(false, false);
  assert.equal(r.baseSha, sh(r.repo, 'rev-parse', 'main'));
  assert.equal(r.wtHead, r.baseSha);
});

test('a remote not ahead: the local base is used', async () => {
  const r = await start(true, false);
  assert.equal(r.baseSha, sh(r.repo, 'rev-parse', 'main'));
});

test('a fetch failure is logged once and the local base is used', async () => {
  const r = await start(true, false, true);
  assert.equal(r.baseSha, sh(r.repo, 'rev-parse', 'main'));
  assert.equal(r.text.match(/could not fetch origin\/main/g)?.length, 1);
});

test('startPoint: a local base ahead of the remote stays local', async () => {
  const r = await start(true, false);
  fs.writeFileSync(path.join(r.repo, 'h.txt'), 'h\n');
  sh(r.repo, 'add', '.');
  sh(r.repo, 'commit', '-qm', 'local');
  assert.equal((await startPoint(r.repo, cfg(), 'main')).ref, 'main');
});
