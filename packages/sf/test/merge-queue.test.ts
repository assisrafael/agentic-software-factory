// The landing queue (README, "Landing queue"): per repo only the head is synced, resolved and merged.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DEFAULTS } from '@software-factory/core';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-mq-'));
const control = path.join(root, 'control');
const bin = path.join(root, 'bin');
fs.mkdirSync(path.join(control, 'projects/p/tasks'), { recursive: true });
fs.mkdirSync(bin);
fs.writeFileSync(
  path.join(control, 'projects/p/project.md'),
  '---\nid: P\nstatus: active\npriority: medium\n---\n# p\n',
);
fs.mkdirSync(path.join(control, 'projects/h/tasks'), { recursive: true });
fs.writeFileSync(path.join(control, 'projects/h/project.md'), '---\nid: H\nstatus: active\npriority: high\n---\n# h\n');
process.env.FACTORY_CONTROL = control;
fs.writeFileSync(
  path.join(bin, 'gh'),
  `#!/bin/sh
if [ "$1 $2" = "pr view" ]; then
  echo "{\\"mergeable\\":\\"CONFLICTING\\",\\"mergeStateStatus\\":\\"\\",\\"headRefOid\\":\\"$FAKE_HEAD\\",\\"reviews\\":[],\\"comments\\":[],\\"statusCheckRollup\\":[]}"
fi
exit 0
`,
  { mode: 0o755 },
);
fs.writeFileSync(path.join(bin, 'claude'), '#!/bin/sh\nsleep 30\n', { mode: 0o755 });
process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;

const { mergeApproved } = await import('../src/merge.ts');
const { computeQueues } = await import('../src/queue.ts');
const { readRecord, removeRecord, listTasks } = await import('../src/lib.ts');

const sh = (cwd: string, ...a: string[]) => execFileSync('git', ['-C', cwd, ...a], { encoding: 'utf8' }).trim();
const cfg = () => {
  const c = structuredClone(DEFAULTS) as any;
  c.merge.mode = 'auto';
  c.workers.claude_command = path.join(bin, 'claude');
  return c;
};
let n = 0;
function repo(): string {
  const i = ++n;
  const origin = path.join(root, `o${i}`);
  const r = path.join(root, `r${i}`);
  execFileSync('git', ['init', '-q', '-b', 'main', '--bare', origin]);
  execFileSync('git', ['clone', '-q', origin, r]);
  sh(r, 'config', 'user.email', 'a@b.c');
  sh(r, 'config', 'user.name', 'a');
  fs.writeFileSync(path.join(r, 'f.txt'), 'one\n');
  sh(r, 'add', '.');
  sh(r, 'commit', '-qm', 'init');
  sh(r, 'push', '-q', 'origin', 'main');
  return r;
}
let seq = 0;
function task(r: string, o: { priority?: string; worktree?: boolean; ci?: string; extra?: string } = {}) {
  const name = `P-${String(++seq).padStart(4, '0')}-t`;
  const branch = `task/${name}`;
  const wt = path.join(root, '.worktrees', name);
  sh(r, 'branch', branch);
  if (o.worktree) {
    sh(r, 'worktree', 'add', '-q', wt, branch);
    fs.writeFileSync(path.join(wt, 'f.txt'), `task ${name}\n`);
    sh(wt, 'commit', '-qam', 't');
  }
  const tip = sh(r, 'rev-parse', branch);
  const file = path.join(control, o.priority === 'high' ? 'projects/h/tasks' : 'projects/p/tasks', `${name}.md`);
  fs.writeFileSync(
    file,
    `---\nstatus: review\nrepo: ${r}\nbranch: ${branch}\npr: https://example/pr/${seq}\nreview_verdict: approved\nreviewed_sha: ${tip}\n${o.ci ? `ci_state: ${o.ci}\n` : ''}${o.extra ?? ''}---\n\n# t\n\n## Log\n`,
  );
  return { name, file, tip };
}
const reset = () => {
  fs.rmSync(path.join(control, '.dispatcher/merge-queue.json'), { force: true });
  for (const p of ['p', 'h']) {
    const d = path.join(control, `projects/${p}/tasks`);
    for (const f of fs.readdirSync(d)) fs.rmSync(path.join(d, f));
  }
};
const order = async (r: string) => (await computeQueues(cfg(), true)).byRepo.get(r);
const sleep = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

test('order: priority first, then the oldest approval; a later higher-priority PR goes ahead', async () => {
  reset();
  const r = repo();
  const a = task(r);
  sleep(5);
  const b = task(r);
  assert.deepEqual(await order(r), [a.name, b.name]);
  sleep(5);
  const c = task(r, { priority: 'high' });
  assert.deepEqual(await order(r), [c.name, a.name, b.name]);
});

test('held-for-human, red CI, not approved and other repos do not take part', async () => {
  reset();
  const r = repo();
  const other = repo();
  const a = task(r);
  task(r, { ci: 'red' });
  task(r, { extra: '' });
  const o = task(other);
  const qs = await computeQueues(cfg(), true);
  assert.equal(qs.byRepo.get(r)?.[0], a.name);
  assert.equal(qs.byRepo.get(r)?.length, 2);
  assert.deepEqual(qs.byRepo.get(other), [o.name]);
  // protected path: a person merges it, so it is not queued
  const p = task(r);
  const wt = path.join(root, '.worktrees', p.name);
  sh(r, 'worktree', 'add', '-q', wt, `task/${p.name}`);
  fs.mkdirSync(path.join(wt, '.github'));
  fs.writeFileSync(path.join(wt, '.github/x.yml'), 'x\n');
  sh(wt, 'add', '.');
  sh(wt, 'commit', '-qm', 'gh');
  const raw = fs.readFileSync(p.file, 'utf8').replace(p.tip, sh(r, 'rev-parse', `task/${p.name}`));
  fs.writeFileSync(p.file, raw);
  assert.ok(!(await order(r))!.includes(p.name));
});

test('only the head is synced; a conflict starts a resolver for the head only', async () => {
  reset();
  const r = repo();
  const head = task(r, { worktree: true });
  sleep(5);
  const second = task(r, { worktree: true });
  // the base moves so both conflict on f.txt
  fs.writeFileSync(path.join(r, 'f.txt'), 'base\n');
  sh(r, 'commit', '-qam', 'base moves');
  sh(r, 'push', '-q', 'origin', 'main');
  process.env.FAKE_HEAD = head.tip;
  const said: string[] = [];
  await mergeApproved(
    cfg(),
    (m: string) => said.push(m),
    Object.assign((f: () => void) => f(), { dry: false }),
    { left: 3 },
  );
  const rec = readRecord('resolvers', head.name) as { pid: number } | null;
  assert.ok(rec, 'resolver for the head');
  try {
    process.kill(-rec.pid, 'SIGTERM');
  } catch {
    /* gone */
  }
  removeRecord('resolvers', head.name);
  assert.equal(readRecord('resolvers', second.name), null);
  const t2 = fs.readFileSync(second.file, 'utf8');
  assert.match(t2, new RegExp(`queued behind ${head.name}`));
  assert.doesNotMatch(t2, /merging|resolver/);
  assert.ok(!sh(path.join(root, '.worktrees', second.name), 'status', '--porcelain').includes('UU'));
  assert.ok(listTasks().length >= 2);
});

test('PRs outside the queue (manual mode) sync one at a time per repo', async () => {
  reset();
  const r = repo();
  const a = task(r, { worktree: true, extra: 'merge: manual\n' });
  const b = task(r, { worktree: true, extra: 'merge: manual\n' });
  fs.writeFileSync(path.join(r, 'f.txt'), 'base\n');
  sh(r, 'commit', '-qam', 'base moves');
  sh(r, 'push', '-q', 'origin', 'main');
  process.env.FAKE_HEAD = a.tip;
  const said: string[] = [];
  await mergeApproved(
    cfg(),
    (m: string) => said.push(m),
    Object.assign((f: () => void) => f(), { dry: false }),
    { left: 3 },
  );
  const first = readRecord('resolvers', a.name) as { pid: number } | null;
  assert.ok(first, 'resolver for the first');
  try {
    process.kill(-first.pid, 'SIGTERM');
  } catch {
    /* gone */
  }
  removeRecord('resolvers', a.name);
  assert.equal(readRecord('resolvers', b.name), null);
  assert.ok(said.some((m) => m.includes(`${b.name}:`) && m.includes(`${a.name} is syncing`)));
});
