// The gardener's step of the dispatcher pass, on the real pass with a fake tool (`git grep FIXME`), a fake agent and
// a fake pull request step: when it starts, when it does not, and that a started run keeps going.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DEFAULTS } from '@software-factory/core';

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'sf-gpass-')));
const control = path.join(root, 'control');
fs.mkdirSync(path.join(control, '.dispatcher'), { recursive: true });
process.env.FACTORY_CONTROL = control;
process.env.FACTORY_WORKSPACE = root;
Object.assign(process.env, {
  GIT_AUTHOR_NAME: 't',
  GIT_AUTHOR_EMAIL: 't@example.invalid',
  GIT_COMMITTER_NAME: 't',
  GIT_COMMITTER_EMAIL: 't@example.invalid',
});

const { pass } = await import('../src/pass.ts');
const { STATE, liveAgents, taskStore, WITH_GARDENER } = await import('../src/lib.ts');
const { setGardenerSeams, settleGardener, resetGardener } = await import('../src/gardener-pass.ts');
const { gardenerStatus } = await import('../src/gardener-status.ts');

const sh = (cwd: string, ...a: string[]) => execFileSync('git', ['-C', cwd, ...a], { encoding: 'utf8' }).trim();
const repo = path.join(root, '.repos', 'repo');
fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
fs.writeFileSync(path.join(repo, 'src', 'a.txt'), 'FIXME rename this\n');
sh(root, 'init', '-q', '-b', 'main', repo);
sh(repo, 'add', '.');
sh(repo, 'commit', '-q', '-m', 'init');

const cfg = (over: (c: any) => void = () => {}) => {
  const c = structuredClone(DEFAULTS) as any;
  c.scheduler.scout = false;
  c.git.open_pr = false;
  c.gardener.tools = { repo: ['git grep -n FIXME'] };
  over(c);
  return c;
};
const has = (out: string[], re: RegExp) => out.some((l) => re.test(l));

let agentCalls = 0;
let release: () => void = () => {};
let prState: 'open' | 'merged' | 'closed' = 'open';
const fixing = async ({ cwd }: { cwd: string }) => {
  agentCalls++;
  await new Promise<void>((r) => (release = r));
  fs.writeFileSync(path.join(cwd, 'src', 'a.txt'), 'fixed\n');
  sh(cwd, 'add', '.');
  sh(cwd, 'commit', '-q', '-m', 'fix: FIXME in src/a.txt (src/a.txt:1)');
  return 'fixed 1 finding';
};

beforeEach(async () => {
  await settleGardener();
  resetGardener();
  fs.rmSync(path.join(control, 'projects'), { recursive: true, force: true });
  fs.rmSync(STATE, { recursive: true, force: true });
  fs.rmSync(path.join(root, '.worktrees'), { recursive: true, force: true });
  sh(repo, 'worktree', 'prune');
  for (const b of sh(repo, 'branch', '--list', 'task/*').split('\n').filter(Boolean))
    sh(repo, 'branch', '-D', b.trim().replace(/^[+*] /, ''));
  sh(repo, 'checkout', '-q', 'main');
  sh(repo, 'reset', '-q', '--hard', 'HEAD');
  fs.mkdirSync(STATE, { recursive: true });
  agentCalls = 0;
  prState = 'open';
  setGardenerSeams({
    agent: fixing,
    prState: async () => prState,
    publish: async (t, _c, store) => {
      store.setFields(t.file, { pr: 'https://example.test/pull/1' });
      return true;
    },
  });
});

const todoTask = () => {
  fs.mkdirSync(path.join(control, 'projects', 'p', 'tasks'), { recursive: true });
  fs.writeFileSync(
    path.join(control, 'projects', 'p', 'project.md'),
    '---\nid: P\nstatus: active\npriority: medium\n---\n# p\n',
  );
  fs.writeFileSync(
    path.join(control, 'projects', 'p', 'tasks', 'P-0001-a.md'),
    `---\nstatus: todo\nrepo: ${repo}\n---\n\n# a\n\n## Log\n`,
  );
};

test('an idle pass starts a run; it counts as a running agent, shows as running and survives ready work', async () => {
  const out = await pass(cfg(), false);
  assert.ok(has(out, /starting gardener on repo\/src/), out.join('\n'));
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(agentCalls, 1);
  assert.equal(liveAgents(), 1, 'the run takes an agent slot');
  const gs = gardenerStatus({
    cfg: cfg(),
    tasks: taskStore.list(WITH_GARDENER),
    gardenerDir: path.join(STATE, 'gardener'),
  });
  assert.equal(gs?.state, 'running');
  // a task becomes ready while the run is going: the run is not stopped and no second run starts
  todoTask();
  const out2 = await pass(
    cfg((c) => (c.workers.max_parallel_builders = 0)),
    false,
  );
  assert.ok(!has(out2, /starting gardener/));
  assert.equal(liveAgents(), 1);
  release();
  await settleGardener();
  assert.equal(liveAgents(), 0);
  const log = fs.readFileSync(path.join(STATE, 'events.jsonl'), 'utf8');
  assert.match(log, /gardener_started/);
  assert.match(log, /"outcome":"committed"/);
  const rec = taskStore.list(WITH_GARDENER).find((t: any) => t.source === 'gardener');
  assert.equal(rec?.fm.status, 'review');
  assert.equal(rec?.fm.pr, 'https://example.test/pull/1');
  // the pull request is open: no new run
  const out3 = await pass(cfg(), false);
  assert.ok(!has(out3, /starting gardener/));
  assert.equal(agentCalls, 1);
});

test('a ready todo task blocks a start', async () => {
  todoTask();
  const out = await pass(
    cfg((c) => (c.workers.max_parallel_builders = 0)),
    false,
  );
  assert.ok(!has(out, /starting gardener/), out.join('\n'));
  assert.equal(agentCalls, 0);
});

test('no free slot blocks a start', async () => {
  const out = await pass(
    cfg((c) => (c.dispatcher.max_parallel_workers = 0)),
    false,
  );
  assert.ok(!has(out, /starting gardener/), out.join('\n'));
  assert.equal(agentCalls, 0);
});

test('a running gardener blocks a second start', async () => {
  fs.mkdirSync(path.join(STATE, 'gardener-runs'), { recursive: true });
  fs.writeFileSync(path.join(STATE, 'gardener-runs', 'x.json'), JSON.stringify({ pid: process.pid }));
  const out = await pass(cfg(), false);
  assert.ok(!has(out, /starting gardener/), out.join('\n'));
  assert.equal(agentCalls, 0);
});

test('without a gardener section, or for a repo not listed, no run starts', async () => {
  let out = await pass(
    cfg((c) => (c.gardener.tools = {})),
    false,
  );
  assert.ok(!has(out, /gardener/), out.join('\n'));
  out = await pass(
    cfg((c) => (c.gardener.tools = { other: ['git grep -n FIXME'] })),
    false,
  );
  assert.ok(!has(out, /starting gardener/), out.join('\n'));
  assert.equal(agentCalls, 0);
});

test('a dry pass starts nothing', async () => {
  const out = await pass(cfg(), true);
  assert.ok(!has(out, /starting gardener/));
  assert.equal(agentCalls, 0);
});
