// The async pass: timers, stop requests and the heartbeat are served while a command runs; a stop ends the pass
// between units of work, never inside one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DEFAULTS } from '@software-factory/core';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-asyncpass-'));
const control = path.join(root, 'control');
const bin = path.join(root, 'bin');
const calls = path.join(root, 'calls.log');
fs.mkdirSync(path.join(control, '.dispatcher'), { recursive: true });
fs.mkdirSync(path.join(control, 'projects/p/tasks'), { recursive: true });
fs.mkdirSync(bin);
fs.writeFileSync(
  path.join(control, 'projects/p/project.md'),
  '---\nid: P\nstatus: active\npriority: medium\n---\n# p\n',
);
process.env.FACTORY_CONTROL = control;
// `gh pr view` answers MERGED after $FAKE_SLEEP seconds and logs the call
fs.writeFileSync(
  path.join(bin, 'gh'),
  `#!/bin/sh\necho "gh $*" >> ${calls}\nsleep \${FAKE_SLEEP:-1}\necho '{"state":"MERGED","mergeable":"MERGEABLE","reviews":[],"comments":[]}'\n`,
  { mode: 0o755 },
);
process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;

const { pass } = await import('../src/pass.ts');
const { listTasks, enableHeartbeat, BEAT } = await import('../src/lib.ts');

const repo = path.join(root, 'repo');
fs.mkdirSync(repo);
execFileSync('git', ['-C', repo, 'init', '-q', '-b', 'main']);
const cfg = (networkCap = 1) => {
  const c = structuredClone(DEFAULTS) as any;
  c.dispatcher.max_network_calls = networkCap;
  c.scheduler.scout = false;
  return c;
};
const reviewTask = (n: number) =>
  fs.writeFileSync(
    path.join(control, 'projects/p/tasks', `P-000${n}-t.md`),
    `---\nstatus: review\nrepo: ${repo}\nbranch: task/P-000${n}-t\npr: https://example/pr/${n}\n---\n\n# t\n\n## Log\n`,
  );
const reset = () => {
  for (const f of fs.readdirSync(path.join(control, 'projects/p/tasks')))
    fs.rmSync(path.join(control, 'projects/p/tasks', f));
  fs.writeFileSync(calls, '');
};
const find = (name: string) => listTasks().find((t) => t.name === name)!;

test('a stop request during a slow command ends the pass after the unit; the unit is complete', async () => {
  reset();
  reviewTask(1);
  reviewTask(2);
  process.env.FAKE_SLEEP = '3';
  let stop = false;
  let ticks = 0;
  const timer = setInterval(() => ticks++, 100);
  setTimeout(() => (stop = true), 1000); // lands while the first task's command runs
  const t0 = Date.now();
  const out = await pass(cfg(), false, { shouldStop: () => stop });
  clearInterval(timer);
  const ms = Date.now() - t0;
  assert.ok(ticks >= 20, `timers were served during the command (${ticks} ticks)`);
  assert.ok(ms < 5500, `the second task's command did not run (${ms} ms)`);
  assert.equal(fs.readFileSync(calls, 'utf8').trim().split('\n').length, 1, 'one gh call only');
  // the unit in progress was finished whole: field update and log line
  const t1 = find('P-0001-t');
  assert.equal(t1.fm.status, 'done');
  assert.match(fs.readFileSync(t1.file, 'utf8'), /PR merged/);
  assert.equal(find('P-0002-t').fm.status, 'review');
  assert.ok(out.some((l) => /stop requested/.test(l)));
});

test('with parallel reads a stop request still ends the pass at the unit; the second task is left untouched', async () => {
  reset();
  reviewTask(1);
  reviewTask(2);
  process.env.FAKE_SLEEP = '2';
  let stop = false;
  setTimeout(() => (stop = true), 500); // lands while both reads run
  const out = await pass(cfg(4), false, { shouldStop: () => stop });
  assert.equal(fs.readFileSync(calls, 'utf8').trim().split('\n').length, 2, 'both reads ran together');
  assert.equal(find('P-0001-t').fm.status, 'done');
  assert.equal(find('P-0002-t').fm.status, 'review');
  assert.ok(out.some((l) => /stop requested/.test(l)));
});

test('a dry run ignores a stop request', async () => {
  reset();
  reviewTask(1);
  reviewTask(2);
  process.env.FAKE_SLEEP = '0';
  const out = await pass(cfg(), true, { shouldStop: () => true });
  assert.ok(out.some((l) => /P-0002-t: PR merged/.test(l)));
});

test('the heartbeat timer keeps the file fresh while a command runs', async () => {
  reset();
  reviewTask(1);
  process.env.FAKE_SLEEP = '11';
  enableHeartbeat();
  fs.writeFileSync(BEAT, '1');
  const p = pass(cfg(), false);
  await new Promise((r) => setTimeout(r, 10500));
  assert.ok(Number(fs.readFileSync(BEAT, 'utf8')) > 1, 'beat rewritten mid-command');
  await p;
});
