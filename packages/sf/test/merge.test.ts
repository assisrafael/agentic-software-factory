// mergeApproved without pull requests (README, "Merging"): clean sync, conflict handoff, ff-only landing, re-review modes.
// The PR paths are covered in pr-conflicts.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DEFAULTS } from '@software-factory/core';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-merge-'));
const control = path.join(root, 'control');
const bin = path.join(root, 'bin');
fs.mkdirSync(path.join(control, 'projects/p/tasks'), { recursive: true });
fs.mkdirSync(bin);
fs.writeFileSync(
  path.join(control, 'projects/p/project.md'),
  '---\nid: P\nstatus: active\npriority: medium\n---\n# p\n',
);
fs.mkdirSync(path.join(control, 'projects/zz/tasks'), { recursive: true });
fs.writeFileSync(
  path.join(control, 'projects/zz/project.md'),
  '---\nid: ZZ\nstatus: active\npriority: high\n---\n# zz\n',
);
process.env.FACTORY_CONTROL = control;
// fake claude: stays alive briefly so the resolver record is live
fs.writeFileSync(path.join(bin, 'claude'), '#!/bin/sh\nsleep 30\n', { mode: 0o755 });

const { mergeApproved } = await import('../src/merge.ts');
const { listTasks, readRecord, removeRecord } = await import('../src/lib.ts');

const sh = (cwd: string, ...a: string[]) => execFileSync('git', ['-C', cwd, ...a], { encoding: 'utf8' }).trim();
const cfg = (over: Record<string, unknown> = {}) => {
  const c = structuredClone(DEFAULTS) as any;
  c.merge.mode = 'auto';
  c.workers.claude_command = path.join(bin, 'claude');
  Object.assign(c.merge, over);
  return c;
};
const run = async (c = cfg(), budget = { left: 3 }, dry = false) => {
  const said: string[] = [];
  await mergeApproved(
    c,
    (m: string) => said.push(m),
    Object.assign((f: () => void) => f(), { dry }),
    budget,
  );
  return said;
};
const task = (name: string) => listTasks().find((t) => t.name === name)!;
const text = (name: string) => fs.readFileSync(task(name).file, 'utf8');

// Base file has three lines; the task edits `taskLine`, the base moves `baseLine` (both 0-based, -1 = a new file instead).
let seq = 0;
function world(o: {
  taskEdit?: 'f' | 'g' | 'f-conflict';
  baseEdit?: 'none' | 'f-other' | 'f-conflict' | 'g';
  fm?: string;
  project?: string; // the project folder: 'p' (medium, the default) or 'zz' (high, listed after 'p')
}) {
  const n = ++seq;
  const name = `P-000${n}-t`;
  const repo = path.join(root, `repo${n}`);
  const wt = path.join(root, '.worktrees', name);
  fs.mkdirSync(repo);
  sh(repo, 'init', '-q', '-b', 'main');
  sh(repo, 'config', 'user.email', 'a@b.c');
  sh(repo, 'config', 'user.name', 'a');
  fs.writeFileSync(path.join(repo, 'f.txt'), '1\n2\n3\n4\n5\n6\n7\n8\n9\n');
  fs.writeFileSync(path.join(repo, 'g.txt'), 'g\n');
  sh(repo, 'add', '.');
  sh(repo, 'commit', '-qm', 'init');
  const branch = `task/${name}`;
  sh(repo, 'worktree', 'add', '-q', '-b', branch, wt);
  const edit = o.taskEdit ?? 'g';
  if (edit === 'g') fs.writeFileSync(path.join(wt, 'h.txt'), 'task\n');
  else if (edit === 'f') fs.writeFileSync(path.join(wt, 'f.txt'), 'T\n2\n3\n4\n5\n6\n7\n8\n9\n');
  else fs.writeFileSync(path.join(wt, 'f.txt'), '1\n2\n3\n4\nTASK\n6\n7\n8\n9\n');
  sh(wt, 'add', '.');
  sh(wt, 'commit', '-qm', 'task');
  const be = o.baseEdit ?? 'none';
  if (be === 'g') fs.writeFileSync(path.join(repo, 'g.txt'), 'base\n');
  if (be === 'f-other') fs.writeFileSync(path.join(repo, 'f.txt'), '1\n2\n3\n4\n5\n6\n7\n8\nB\n');
  if (be === 'f-conflict') fs.writeFileSync(path.join(repo, 'f.txt'), '1\n2\n3\n4\nBASE\n6\n7\n8\n9\n');
  if (be !== 'none') sh(repo, 'commit', '-qam', 'base moves');
  const tip = sh(repo, 'rev-parse', branch);
  const file = path.join(control, 'projects', o.project ?? 'p', 'tasks', `${name}.md`);
  fs.writeFileSync(
    file,
    `---\nstatus: review\nrepo: ${repo}\nbranch: ${branch}\nreview_verdict: approved\nreviewed_sha: ${tip}\n${o.fm ?? ''}\n---\n\n# t\n\n## Log\n`,
  );
  return { name, repo, wt, file, branch, tip };
}
const reset = () => {
  for (const d of ['p', 'zz']) {
    const dir = path.join(control, 'projects', d, 'tasks');
    for (const f of fs.readdirSync(dir)) fs.rmSync(path.join(dir, f));
  }
};

test('ff-only: a branch ahead of the base lands without a merge commit', async () => {
  reset();
  const w = world({});
  const out = await run();
  assert.ok(
    out.some((m) => m.includes('merged into main -> done')),
    out.join('\n'),
  );
  assert.equal(sh(w.repo, 'rev-parse', 'main'), w.tip);
  assert.equal(task(w.name).fm.status, 'done');
  assert.ok(!fs.existsSync(w.wt), 'worktree removed');
  assert.equal(sh(w.repo, 'rev-list', '--merges', '--count', 'main'), '0');
});

test('clean sync, no file on both sides: approval carries over and the task lands in the same pass', async () => {
  reset();
  const w = world({ baseEdit: 'g' });
  await run();
  const t = task(w.name);
  assert.equal(t.fm.status, 'done');
  assert.notEqual(sh(w.repo, 'rev-parse', 'main'), w.tip, 'a merge commit landed');
  assert.match(text(w.name), /no file changed on both sides, so the approval carries over/);
});

test('clean sync with a file changed on both sides (rereview: overlap) goes back to review', async () => {
  reset();
  const w = world({ taskEdit: 'f', baseEdit: 'f-other' });
  const mainBefore = sh(w.repo, 'rev-parse', 'main');
  const out = await run();
  const t = task(w.name);
  assert.equal(t.fm.status, 'review');
  assert.equal(t.fm.reviewed_sha, w.tip, 'old approval stays on the old tip, so a reviewer will look again');
  assert.notEqual(sh(w.repo, 'rev-parse', w.branch), w.tip, 'the base was merged into the branch');
  assert.equal(sh(w.repo, 'rev-parse', 'main'), mainBefore, 'base untouched');
  assert.ok(
    out.some((m) => m.includes('needs a new review (f.txt changed on both sides)')),
    out.join('\n'),
  );
});

test('a file changed on both sides that is generated (scheduler.ignore) does not force a review', async () => {
  reset();
  const w = world({ taskEdit: 'f', baseEdit: 'f-other' });
  const c = cfg();
  c.scheduler.ignore = ['f.txt'];
  await run(c);
  assert.equal(task(w.name).fm.status, 'done');
  assert.match(text(w.name), /approval carries over/);
});

test('rereview_paths: a base change under a matching path forces a review without an overlap', async () => {
  reset();
  const w = world({ baseEdit: 'g' });
  await run(cfg({ rereview_paths: ['g.*'] }));
  assert.equal(task(w.name).fm.status, 'review');
  assert.equal(task(w.name).fm.reviewed_sha, w.tip);
  assert.match(text(w.name), /g\.txt changed on the base side \(merge\.rereview_paths\)/);
});

test('rereview_paths: a base change outside the paths carries the approval over', async () => {
  reset();
  const w = world({ baseEdit: 'g' });
  await run(cfg({ rereview_paths: ['packages/*/src/**'] }));
  assert.equal(task(w.name).fm.status, 'done');
  assert.match(text(w.name), /approval carries over/);
});

test('rereview_paths: an empty list restores the overlap-only behavior', async () => {
  reset();
  const w = world({ baseEdit: 'g' });
  await run(cfg({ rereview_paths: [] }));
  assert.equal(task(w.name).fm.status, 'done');
});

test('rereview: always sends even a no-overlap sync back for review', async () => {
  reset();
  const w = world({ baseEdit: 'g' });
  await run(cfg({ rereview: 'always' }));
  assert.equal(task(w.name).fm.status, 'review');
  assert.equal(task(w.name).fm.reviewed_sha, w.tip);
  assert.match(text(w.name), /re-review is required by merge\.rereview/);
});

test('rereview: never carries the approval over even with an overlap, and lands', async () => {
  reset();
  const w = world({ taskEdit: 'f', baseEdit: 'f-other' });
  await run(cfg({ rereview: 'never' }));
  assert.equal(task(w.name).fm.status, 'done');
  assert.match(text(w.name), /approval carries over/);
});

test('conflict: the merge stays in progress and a resolver starts; the round is counted', async () => {
  reset();
  const w = world({ taskEdit: 'f-conflict', baseEdit: 'f-conflict' });
  const budget = { left: 3 };
  const out = await run(cfg(), budget);
  const rec = readRecord('resolvers', w.name);
  assert.ok(rec, 'resolver record');
  try {
    process.kill(-rec.pid, 'SIGTERM');
  } catch {
    /* gone */
  }
  removeRecord('resolvers', w.name);
  assert.ok(
    out.some((m) => m.includes('merge conflict in f.txt -> resolver (round 1)')),
    out.join('\n'),
  );
  assert.equal(task(w.name).fm.conflict_round, 1);
  assert.equal(budget.left, 2, 'the resolver took a slot');
  assert.ok(sh(w.wt, 'rev-parse', '-q', '--verify', 'MERGE_HEAD'));
  assert.equal(task(w.name).fm.status, 'review');
});

test('with one free agent slot a conflict starts the resolver of the higher-priority task first', async () => {
  reset();
  const low = world({ taskEdit: 'f-conflict', baseEdit: 'f-conflict' });
  const high = world({ taskEdit: 'f-conflict', baseEdit: 'f-conflict', project: 'zz' });
  const out = await run(cfg(), { left: 1 });
  for (const w of [low, high]) {
    const rec = readRecord('resolvers', w.name);
    if (rec) {
      try {
        process.kill(-rec.pid, 'SIGTERM');
      } catch {
        /* gone */
      }
      removeRecord('resolvers', w.name);
    }
  }
  assert.ok(
    out.some((m) => m.startsWith(`${high.name}: merge conflict in f.txt -> resolver`)),
    out.join('\n'),
  );
  assert.ok(
    out.some((m) => m.startsWith(`${low.name}:`) && m.includes('waiting for a free agent slot')),
    out.join('\n'),
  );
});

test('conflict with no free agent slot aborts the merge and waits', async () => {
  reset();
  const w = world({ taskEdit: 'f-conflict', baseEdit: 'f-conflict' });
  const out = await run(cfg(), { left: 0 });
  assert.ok(
    out.some((m) => m.includes('waiting for a free agent slot')),
    out.join('\n'),
  );
  assert.equal(readRecord('resolvers', w.name), null);
  assert.throws(() => sh(w.wt, 'rev-parse', '-q', '--verify', 'MERGE_HEAD'));
  assert.equal(task(w.name).fm.conflict_round, undefined);
});

test('conflict past merge.max_conflict_rounds blocks the task and aborts the merge', async () => {
  reset();
  const w = world({ taskEdit: 'f-conflict', baseEdit: 'f-conflict', fm: 'conflict_round: 5' });
  await run();
  assert.equal(task(w.name).fm.status, 'blocked');
  assert.equal(task(w.name).fm.blocked_reason, 'conflict_limit');
  assert.equal(readRecord('resolvers', w.name), null);
  assert.throws(() => sh(w.wt, 'rev-parse', '-q', '--verify', 'MERGE_HEAD'));
});

test('merge_attempts at merge.max_attempts blocks the task', async () => {
  reset();
  const w = world({ fm: 'merge_attempts: 3' });
  await run();
  assert.equal(task(w.name).fm.status, 'blocked');
  assert.equal(task(w.name).fm.blocked_reason, 'merge_attempts');
  assert.match(text(w.name), /could not fast-forward main after 3 attempts/);
});

test('not approved, stale reviewed_sha, manual mode and a task-level merge: manual are skipped', async () => {
  reset();
  const a = world({ fm: 'review_verdict: changes_requested' });
  const b = world({ fm: 'reviewed_sha: deadbeef' });
  const c = world({ fm: 'merge: manual' });
  const out = await run();
  for (const w of [a, b, c]) assert.equal(task(w.name).fm.status, 'review', w.name);
  assert.deepEqual(out, []);
  const d = world({});
  await run(cfg({ mode: 'manual' }));
  assert.equal(task(d.name).fm.status, 'review');
});

test('a base checkout on another branch or with uncommitted changes waits', async () => {
  reset();
  const a = world({});
  sh(a.repo, 'checkout', '-q', '-b', 'other');
  assert.ok((await run()).some((m) => m.includes('is on other, not main')));
  assert.equal(task(a.name).fm.status, 'review');
  reset();
  const b = world({});
  fs.writeFileSync(path.join(b.repo, 'g.txt'), 'dirty\n');
  // a dry pass does not retry/sleep for a dirty checkout
  const out = await run(cfg(), { left: 3 }, true);
  assert.ok(
    out.some((m) => m.includes('has uncommitted changes (M g.txt)')),
    out.join('\n'),
  );
  assert.equal(task(b.name).fm.status, 'review');
});

test('a dry run says what it would do and changes nothing', async () => {
  reset();
  const w = world({ baseEdit: 'g' });
  const out = await run(cfg(), { left: 3 }, true);
  assert.ok(
    out.some((m) => m.includes('approved -> syncing with main and merging into main')),
    out.join('\n'),
  );
  assert.equal(sh(w.repo, 'rev-parse', w.branch), w.tip);
  assert.equal(task(w.name).fm.status, 'review');
});

// Automatic resolution of generated-file conflicts (no resolver run, approval kept).
function genWorld(extraConflict: boolean) {
  const n = ++seq;
  const name = `P-000${n}-t`;
  const repo = path.join(root, `repo${n}`);
  const wt = path.join(root, '.worktrees', name);
  fs.mkdirSync(repo);
  sh(repo, 'init', '-q', '-b', 'main');
  sh(repo, 'config', 'user.email', 'a@b.c');
  sh(repo, 'config', 'user.name', 'a');
  fs.mkdirSync(path.join(repo, 'dist'));
  fs.writeFileSync(path.join(repo, 'dist/a.mjs'), 'v0\n');
  fs.writeFileSync(path.join(repo, 'f.txt'), 'x\n');
  sh(repo, 'add', '.');
  sh(repo, 'commit', '-qm', 'init');
  const branch = `task/${name}`;
  sh(repo, 'worktree', 'add', '-q', '-b', branch, wt);
  fs.writeFileSync(path.join(wt, 'dist/a.mjs'), 'task\n');
  fs.writeFileSync(path.join(wt, 'h.txt'), 'task\n');
  if (extraConflict) fs.writeFileSync(path.join(wt, 'f.txt'), 'task\n');
  sh(wt, 'add', '.');
  sh(wt, 'commit', '-qm', 'task');
  fs.writeFileSync(path.join(repo, 'dist/a.mjs'), 'base\n');
  if (extraConflict) fs.writeFileSync(path.join(repo, 'f.txt'), 'base\n');
  sh(repo, 'commit', '-qam', 'base moves');
  const tip = sh(repo, 'rev-parse', branch);
  fs.writeFileSync(
    path.join(control, 'projects/p/tasks', `${name}.md`),
    `---\nstatus: review\nrepo: ${repo}\nbranch: ${branch}\nreview_verdict: approved\nreviewed_sha: ${tip}\n---\n\n# t\n\n## Log\n`,
  );
  return { name, repo, wt, tip };
}

test('a conflict only in dist/ is resolved without a resolver and the approval is kept', async () => {
  reset();
  const { rebuild } = await import('../src/merge.ts');
  rebuild.command = 'true';
  const w = genWorld(false);
  await run();
  assert.equal(task(w.name).fm.status, 'done');
  assert.ok(!readRecord('resolvers', w.name), 'no resolver started');
  assert.equal(sh(w.repo, 'show', 'main:dist/a.mjs'), 'base');
  assert.equal(Number(task(w.name).fm.conflict_round) || 0, 0);
  assert.match(text(w.name), /generated files only\) was resolved by taking the base version and rebuilding/);
});

test('a failing rebuild falls back to the resolver and logs why', async () => {
  reset();
  const { rebuild } = await import('../src/merge.ts');
  rebuild.command = 'echo boom >&2; exit 1';
  const w = genWorld(false);
  await run();
  rebuild.command = 'true';
  assert.ok(readRecord('resolvers', w.name), 'resolver started');
  assert.equal(task(w.name).fm.conflict_round, 1);
  assert.match(text(w.name), /could not be resolved automatically: .*boom/);
  removeRecord('resolvers', w.name);
});

test('a hand-written conflict as well still goes to the resolver', async () => {
  reset();
  const { rebuild } = await import('../src/merge.ts');
  rebuild.command = 'true';
  const w = genWorld(true);
  await run();
  assert.ok(readRecord('resolvers', w.name), 'resolver started');
  assert.equal(task(w.name).fm.conflict_round, 1);
  removeRecord('resolvers', w.name);
});

// task merge: release of a held, approved task. A fake gh records its calls; `pr merge` merges the branch in the origin.
{
  const { releaseTask, isReleased } = await import('../src/merge.ts');
  const ghBin = path.join(root, 'ghbin');
  fs.mkdirSync(ghBin);
  const ghLog = path.join(root, 'gh.log');
  const headFile = path.join(root, 'gh.head');
  fs.writeFileSync(
    path.join(ghBin, 'gh'),
    `#!/bin/sh
echo "$@" >> ${ghLog}
if [ "$1 $2" = "pr view" ]; then
  echo "{\\"mergeable\\":\\"MERGEABLE\\",\\"mergeStateStatus\\":\\"CLEAN\\",\\"headRefOid\\":\\"$(cat ${headFile})\\",\\"reviews\\":[],\\"comments\\":[],\\"statusCheckRollup\\":[],\\"isDraft\\":false,\\"labels\\":[],\\"state\\":\\"OPEN\\"}"
fi
exit 0
`,
    { mode: 0o755 },
  );
  process.env.PATH = `${ghBin}${path.delimiter}${process.env.PATH}`;
  const ghCalls = () => (fs.existsSync(ghLog) ? fs.readFileSync(ghLog, 'utf8') : '');
  const withPr = (o: Parameters<typeof world>[0]) => {
    const w = world({ ...o, fm: `pr: 7\n${o.fm ?? ''}` });
    const origin = `${w.repo}-origin.git`;
    execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin]);
    sh(w.repo, 'remote', 'add', 'origin', origin);
    sh(w.repo, 'push', '-q', 'origin', 'main');
    fs.writeFileSync(headFile, w.tip);
    return w;
  };

  test('task merge: a manual-mode approved task is released and consumed by the next merge pass', async () => {
    reset();
    fs.rmSync(ghLog, { force: true });
    const w = withPr({ fm: 'merge: manual' });
    const c = cfg();
    await run(c);
    assert.equal(task(w.name).fm.status, 'review', 'held before the release');
    assert.match(await releaseTask(w.name, c), /released/);
    assert.ok(isReleased(w.name));
    assert.match(text(w.name), /merge released by a person/);
    assert.equal(ghCalls().includes('pr merge'), false, 'the command itself never merges');
    await run(c);
    assert.match(ghCalls(), /pr merge 7/, 'the dispatcher merge stage lands it');
    assert.equal(task(w.name).fm.status, 'done');
    assert.equal(isReleased(w.name), false, 'consumed');
  });

  test('task merge: a protected-path task is released', async () => {
    reset();
    const w = withPr({ taskEdit: 'f' });
    const c = cfg({ protected_paths: ['f.txt'] });
    await run(c);
    assert.equal(task(w.name).fm.status, 'review', 'held');
    await releaseTask(w.name, c);
    await run(c);
    assert.equal(task(w.name).fm.status, 'done');
  });

  test('task merge: a release is dropped when the verdict is reset, and the task is not merged', async () => {
    reset();
    fs.rmSync(ghLog, { force: true });
    const w = withPr({ fm: 'merge: manual' });
    const c = cfg();
    await releaseTask(w.name, c);
    const f = task(w.name).file;
    fs.writeFileSync(
      f,
      fs.readFileSync(f, 'utf8').replace('review_verdict: approved', 'review_verdict: changes_requested'),
    );
    await run(c);
    assert.equal(isReleased(w.name), false, 'pruned');
    fs.writeFileSync(
      f,
      fs.readFileSync(f, 'utf8').replace('review_verdict: changes_requested', 'review_verdict: approved'),
    );
    await run(c);
    assert.equal(ghCalls().includes('pr merge'), false, 'the new approval is not a release');
    assert.equal(task(w.name).fm.status, 'review');
  });

  test('task merge: refused for each ineligible state, and no gh pr merge is made', async () => {
    fs.rmSync(ghLog, { force: true });
    const c = cfg();
    const refused = async (fm: string, re: RegExp, o: Parameters<typeof world>[0] = {}) => {
      reset();
      const w = world({ ...o, fm });
      await assert.rejects(() => releaseTask(w.name, c), re);
      assert.equal(isReleased(w.name), false);
    };
    await refused('merge: manual', /no PR/);
    await refused('merge: manual\npr: 7\nreview_verdict: failed', /not approved/);
    await refused('pr: 7', /not held/);
    await refused('merge: manual\npr: 7\nreviewed_sha: deadbeef', /current tip/);
    await refused('merge: manual\npr: 7\nstatus: todo', /not review/);
    await assert.rejects(() => releaseTask('P-9999-none', c), /no task/);
    // a live agent
    reset();
    const w = world({ fm: 'merge: manual\npr: 7' });
    fs.mkdirSync(path.join(control, '.dispatcher/reviewers'), { recursive: true });
    fs.writeFileSync(
      path.join(control, '.dispatcher/reviewers', `${w.name}.json`),
      JSON.stringify({ pid: process.pid, task: w.name }),
    );
    await assert.rejects(() => releaseTask(w.name, c), /live agent/);
    assert.equal(ghCalls().includes('pr merge'), false);
  });
}
