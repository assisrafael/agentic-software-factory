// workers.max_parallel_builders: the separate builder cap, with a fake `claude`.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DEFAULTS } from '@software-factory/core';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-bcap-'));
const control = path.join(root, 'control');
const bin = path.join(root, 'bin');
fs.mkdirSync(path.join(control, '.dispatcher'), { recursive: true });
fs.mkdirSync(bin);
process.env.FACTORY_CONTROL = control;
// the fake agent records its arguments and working directory, then stays alive briefly
fs.writeFileSync(
  path.join(bin, 'claude'),
  `#!/bin/sh\necho "$PWD|$*" >> ${root}/calls.txt\ncat > ${root}/prompt-$$.txt\nsleep 5\n`,
  { mode: 0o755 },
);
process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;

const { pass } = await import('../src/pass.ts');
const { listTasks, STATE, readRecord } = await import('../src/lib.ts');

const sh = (cwd: string, ...a: string[]) => execFileSync('git', ['-C', cwd, ...a], { encoding: 'utf8' }).trim();
const repo = path.join(root, 'repo');
fs.mkdirSync(repo);
sh(repo, 'init', '-q', '-b', 'main');
sh(repo, 'config', 'user.email', 'a@b.c');
sh(repo, 'config', 'user.name', 'a');
fs.writeFileSync(path.join(repo, 'f.txt'), 'one\n');
sh(repo, 'add', '.');
sh(repo, 'commit', '-qm', 'init');

const cfg = (over: (c: any) => void = () => {}) => {
  const c = structuredClone(DEFAULTS) as any;
  c.workers.claude_command = path.join(bin, 'claude');
  c.scheduler.scout = false;
  over(c);
  return c;
};
const tasksDir = path.join(control, 'projects', 'p', 'tasks');
const write = (name: string, fm: string) =>
  fs.writeFileSync(path.join(tasksDir, `${name}.md`), `---\n${fm}\n---\n\n# ${name}\n\n## Log\n`);
const find = (name: string) => listTasks().find((t) => t.name === name)!;

beforeEach(() => {
  fs.rmSync(path.join(control, 'projects'), { recursive: true, force: true });
  fs.rmSync(STATE, { recursive: true, force: true });
  fs.rmSync(path.join(root, 'calls.txt'), { force: true });
  fs.mkdirSync(STATE, { recursive: true });
  fs.mkdirSync(tasksDir, { recursive: true });
  fs.writeFileSync(path.join(control, 'projects', 'p', 'project.md'), '---\nid: P\nstatus: active\n---\n# p\n');
});

const five = () => {
  for (let i = 1; i <= 5; i++) write(`P-000${i}-t`, `status: todo\nrepo: ${repo}\ntouches: [f${i}.txt]`);
};
const started = (out: string[]) => out.filter((l) => /: starting builder/.test(l)).length;

test('with max_parallel_builders 2 and 7 workers, two of five tasks start', async () => {
  five();
  const out = await pass(
    cfg((c) => {
      c.dispatcher.max_parallel_workers = 7;
      c.workers.max_parallel_builders = 2;
    }),
    false,
  );
  assert.equal(started(out), 2, out.join('\n'));
  assert.ok(out.some((l) => /eligible, waiting for a builder slot/.test(l)));
  // the cap counts live builders: the next pass starts none
  const again = await pass(
    cfg((c) => {
      c.dispatcher.max_parallel_workers = 7;
      c.workers.max_parallel_builders = 2;
    }),
    false,
  );
  assert.equal(started(again), 0, again.join('\n'));
});

test('with the cap unset, builders start as before (the shared limit applies)', async () => {
  five();
  const out = await pass(
    cfg((c) => (c.dispatcher.max_parallel_workers = 7)),
    false,
  );
  assert.equal(started(out), 5, out.join('\n'));
});

test('a cap above max_parallel_workers leaves the shared budget as the limit', async () => {
  five();
  const out = await pass(
    cfg((c) => {
      c.dispatcher.max_parallel_workers = 3;
      c.workers.max_parallel_builders = 10;
    }),
    false,
  );
  assert.equal(started(out), 3, out.join('\n'));
});
