import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DEFAULTS } from '@software-factory/core';

const tmp = (p: string) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const root = tmp('sf-prc-');
const control = path.join(root, 'control');
const bin = path.join(root, 'bin');
fs.mkdirSync(path.join(control, 'projects/p/tasks'), { recursive: true });
fs.mkdirSync(bin);
fs.writeFileSync(
  path.join(control, 'projects/p/project.md'),
  '---\nid: P\nstatus: active\npriority: medium\n---\n# p\n',
);
process.env.FACTORY_CONTROL = control;
// fake gh: `pr view` answers with $FAKE_MERGEABLE (or fails), everything else is logged and succeeds
const ghLog = path.join(root, 'gh.log');
fs.writeFileSync(
  path.join(bin, 'gh'),
  `#!/bin/sh\necho "$@" >> ${ghLog}\nif [ "$1 $2" = "pr view" ]; then [ "$FAKE_MERGEABLE" = fail ] && { echo boom >&2; exit 1; }; echo "$FAKE_MERGEABLE"; fi\nexit 0\n`,
  { mode: 0o755 },
);
// fake claude: stays alive briefly so the resolver record is live
fs.writeFileSync(path.join(bin, 'claude'), '#!/bin/sh\nsleep 30\n', { mode: 0o755 });
process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;

const { mergeApproved } = await import('../src/merge.mjs');
const { listTasks, readRecord, removeRecord } = await import('../src/lib.ts');

const sh = (cwd: string, ...a: string[]) => execFileSync('git', ['-C', cwd, ...a], { encoding: 'utf8' }).trim();
const cfg = (over: Record<string, unknown> = {}) => {
  const c = structuredClone(DEFAULTS) as any;
  c.merge.mode = 'manual';
  c.workers.claude_command = path.join(bin, 'claude');
  Object.assign(c.merge, over);
  return c;
};

let seq = 0;
// a repo with an origin, and a task branch in a worktree whose change to f.txt conflicts when `conflict` is set
function world(opts: { conflict: boolean; verdict?: string; staleSha?: boolean; round?: number }) {
  const n = ++seq;
  const name = `P-000${n}-t`;
  const origin = path.join(root, `origin${n}`),
    repo = path.join(root, `repo${n}`),
    wt = path.join(root, `wt${n}`);
  execFileSync('git', ['init', '-q', '-b', 'main', '--bare', origin]);
  execFileSync('git', ['clone', '-q', origin, repo]);
  sh(repo, 'config', 'user.email', 'a@b.c');
  sh(repo, 'config', 'user.name', 'a');
  fs.writeFileSync(path.join(repo, 'f.txt'), 'one\n');
  fs.writeFileSync(path.join(repo, 'g.txt'), 'g\n');
  sh(repo, 'add', '.');
  sh(repo, 'commit', '-qm', 'init');
  sh(repo, 'push', '-q', 'origin', 'main');
  const branch = `task/${name}`;
  sh(repo, 'worktree', 'add', '-q', '-b', branch, wt);
  fs.writeFileSync(path.join(wt, opts.conflict ? 'f.txt' : 'h.txt'), 'task\n');
  sh(wt, 'add', '.');
  sh(wt, 'commit', '-qm', 'task');
  fs.writeFileSync(path.join(repo, opts.conflict ? 'f.txt' : 'g.txt'), 'base\n');
  sh(repo, 'commit', '-qam', 'base moves');
  sh(repo, 'push', '-q', 'origin', 'main');
  const tip = sh(repo, 'rev-parse', branch);
  const file = path.join(control, 'projects/p/tasks', `${name}.md`);
  fs.writeFileSync(
    file,
    `---\nstatus: review\nrepo: ${repo}\nbranch: ${branch}\nworktree: ${wt}\npr: https://example/pr/${n}\nreview_verdict: ${opts.verdict ?? 'approved'}\nreviewed_sha: ${opts.staleSha ? 'deadbeef' : tip}\nconflict_round: ${opts.round ?? 0}\n---\n\n# t\n\n## Log\n`,
  );
  return { name, repo, wt, file, branch, tip };
}
const run = (c = cfg(), budget = { left: 3 }) => {
  const said: string[] = [];
  mergeApproved(
    c,
    (m: string) => said.push(m),
    Object.assign((f: () => void) => f(), { dry: false }),
    budget,
  );
  return said;
};
const task = (name: string) => listTasks().find((t) => t.name === name)!;
const ghCalls = () => (fs.existsSync(ghLog) ? fs.readFileSync(ghLog, 'utf8') : '');
const reset = () => {
  fs.rmSync(ghLog, { force: true });
  const dir = path.join(control, 'projects/p/tasks');
  for (const f of fs.readdirSync(dir)) fs.rmSync(path.join(dir, f));
};

test('CONFLICTING PR of an approved task starts a resolver (manual mode)', () => {
  reset();
  process.env.FAKE_MERGEABLE = 'CONFLICTING';
  const w = world({ conflict: true });
  run();
  const rec = readRecord('resolvers', w.name) as { pid: number } | null;
  assert.ok(rec, 'resolver record');
  try {
    process.kill(-rec.pid, 'SIGTERM');
  } catch {
    /* gone */
  }
  assert.equal(task(w.name).fm.conflict_round, 1);
  assert.match(fs.readFileSync(w.file, 'utf8'), /GitHub says CONFLICTING[\s\S]*started a resolver \(round 1/);
  assert.ok(sh(w.wt, 'rev-parse', '-q', '--verify', 'MERGE_HEAD'));
  removeRecord('resolvers', w.name);
});

test('MERGEABLE and UNKNOWN do nothing', () => {
  for (const v of ['MERGEABLE', 'UNKNOWN']) {
    reset();
    process.env.FAKE_MERGEABLE = v;
    const w = world({ conflict: true });
    const before = sh(w.repo, 'rev-parse', w.branch);
    run();
    assert.equal(readRecord('resolvers', w.name), null);
    assert.equal(sh(w.repo, 'rev-parse', w.branch), before);
    assert.ok(ghCalls().includes('pr view'), 'asked gh');
  }
});

test('not approved, or reviewed_sha differing from the tip, is skipped without asking gh', () => {
  reset();
  process.env.FAKE_MERGEABLE = 'CONFLICTING';
  const a = world({ conflict: true, verdict: 'pending' });
  const b = world({ conflict: true, staleSha: true });
  run();
  assert.equal(readRecord('resolvers', a.name), null);
  assert.equal(readRecord('resolvers', b.name), null);
  assert.equal(ghCalls(), '');
});

test('a gh failure skips the task', () => {
  reset();
  process.env.FAKE_MERGEABLE = 'fail';
  const w = world({ conflict: true });
  const said = run();
  assert.equal(readRecord('resolvers', w.name), null);
  assert.ok(said.some((m) => m.includes('could not ask GitHub')));
});

test('clean merge is pushed; no overlap carries the approval over', () => {
  reset();
  process.env.FAKE_MERGEABLE = 'CONFLICTING';
  const w = world({ conflict: false });
  run();
  const tip = sh(w.repo, 'rev-parse', w.branch);
  assert.notEqual(tip, w.tip);
  assert.equal(sh(w.repo, 'rev-parse', `origin/${w.branch}`), tip);
  assert.equal(task(w.name).fm.reviewed_sha, tip);
  assert.ok(!ghCalls().includes('--remove-label'));
  assert.match(fs.readFileSync(w.file, 'utf8'), /approval carries over/);
});

test('clean merge with rereview: always is pushed, drops the label and needs a new review', () => {
  reset();
  process.env.FAKE_MERGEABLE = 'CONFLICTING';
  const w = world({ conflict: false });
  run(cfg({ rereview: 'always' }));
  const tip = sh(w.repo, 'rev-parse', w.branch);
  assert.equal(sh(w.repo, 'rev-parse', `origin/${w.branch}`), tip);
  assert.equal(task(w.name).fm.reviewed_sha, w.tip);
  assert.match(ghCalls(), /pr edit https:\/\/example\/pr\/\d+ --remove-label approved/);
  assert.match(fs.readFileSync(w.file, 'utf8'), /gets a new review/);
});

test('the conflict round limit blocks the task', () => {
  reset();
  process.env.FAKE_MERGEABLE = 'CONFLICTING';
  const w = world({ conflict: true, round: 5 });
  run();
  assert.equal(task(w.name).fm.status, 'blocked');
  assert.equal(readRecord('resolvers', w.name), null);
  assert.ok(!fs.existsSync(path.join(w.wt, '.git')) || !gitOk(w.wt));
});

function gitOk(wt: string) {
  try {
    sh(wt, 'rev-parse', '-q', '--verify', 'MERGE_HEAD');
    return true;
  } catch {
    return false;
  }
}
