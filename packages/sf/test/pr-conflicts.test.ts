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
// fake gh: `pr view` answers with JSON built from $FAKE_MERGEABLE (or fails), $FAKE_MSS, $FAKE_HEAD and $FAKE_ROLLUP;
// `run view` answers a failed step and a log; everything else is logged and succeeds
const ghLog = path.join(root, 'gh.log');
fs.writeFileSync(
  path.join(bin, 'gh'),
  `#!/bin/sh
echo "$@" >> ${ghLog}
if [ "$1 $2" = "pr view" ]; then
  [ -n "$FAKE_HEAD_REMOTE" ] && FAKE_HEAD=$(git -C "$FAKE_HEAD_REMOTE" rev-parse "$FAKE_HEAD_BRANCH" 2>/dev/null || echo "$FAKE_HEAD")
  [ "$FAKE_MERGEABLE" = fail ] && { echo boom >&2; exit 1; }
  echo "{\\"mergeable\\":\\"$FAKE_MERGEABLE\\",\\"mergeStateStatus\\":\\"$FAKE_MSS\\",\\"headRefOid\\":\\"$FAKE_HEAD\\",\\"reviews\\":[],\\"comments\\":[],\\"statusCheckRollup\\":\${FAKE_ROLLUP:-[]}}"
fi
if [ "$1 $2 $4 $5" = "run view --json attempt" ] && [ -n "$FAKE_FLAKY" ]; then echo '{"attempt":2}'; exit 0; fi
if [ "$1" = "api" ] && [ -n "$FAKE_FLAKY" ]; then echo '{"jobs":[{"name":"test","conclusion":"success"}]}'; exit 0; fi
if [ "$1 $2 $4" = "run view --json" ]; then echo '{"jobs":[{"name":"test","conclusion":"failure","steps":[{"name":"Run tests","conclusion":"failure"}]}]}'; fi
if [ "$1 $2 $4" = "run view --log-failed" ] && [ -n "$FAKE_LOG" ]; then printf '%s\\n' "$FAKE_LOG"; exit 0; fi
if [ "$1 $2 $4" = "run view --log-failed" ]; then printf 'line1\\nAssertionError: boom\\n'; fi
exit 0
`,
  { mode: 0o755 },
);
// fake claude: stays alive briefly so the resolver record is live
fs.writeFileSync(path.join(bin, 'claude'), '#!/bin/sh\nsleep 30\n', { mode: 0o755 });
process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;

const { mergeApproved } = await import('../src/merge.ts');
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
    wt = path.join(root, '.worktrees', name);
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
  process.env.FAKE_HEAD = tip;
  process.env.FAKE_MSS = '';
  delete process.env.FAKE_ROLLUP;
  const file = path.join(control, 'projects/p/tasks', `${name}.md`);
  fs.writeFileSync(
    file,
    `---\nstatus: review\nrepo: ${repo}\nbranch: ${branch}\npr: https://example/pr/${n}\nreview_verdict: ${opts.verdict ?? 'approved'}\nreviewed_sha: ${opts.staleSha ? 'deadbeef' : tip}\nconflict_round: ${opts.round ?? 0}\n---\n\n# t\n\n## Log\n`,
  );
  return { name, repo, wt, file, branch, tip };
}
const run = async (c = cfg(), budget = { left: 3 }) => {
  const said: string[] = [];
  await mergeApproved(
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

test('CONFLICTING PR of an approved task starts a resolver (manual mode)', async () => {
  reset();
  process.env.FAKE_MERGEABLE = 'CONFLICTING';
  const w = world({ conflict: true });
  await run();
  const rec = readRecord('resolvers', w.name) as { pid: number } | null;
  assert.ok(rec, 'resolver record');
  try {
    process.kill(-rec.pid, 'SIGTERM');
  } catch {
    /* gone */
  }
  assert.equal(task(w.name).fm.conflict_round, 1);
  assert.match(fs.readFileSync(w.file, 'utf8'), /is conflicting \(GitHub says so\)[\s\S]*started a resolver \(round 1/);
  assert.ok(sh(w.wt, 'rev-parse', '-q', '--verify', 'MERGE_HEAD'));
  removeRecord('resolvers', w.name);
});

test('MERGEABLE and UNKNOWN do nothing', async () => {
  for (const v of ['MERGEABLE', 'UNKNOWN']) {
    reset();
    process.env.FAKE_MERGEABLE = v;
    const w = world({ conflict: true });
    const before = sh(w.repo, 'rev-parse', w.branch);
    await run();
    assert.equal(readRecord('resolvers', w.name), null);
    assert.equal(sh(w.repo, 'rev-parse', w.branch), before);
    assert.ok(ghCalls().includes('pr view'), 'asked gh');
  }
});

test('not approved, or reviewed_sha differing from the tip, is not synced', async () => {
  reset();
  process.env.FAKE_MERGEABLE = 'CONFLICTING';
  const a = world({ conflict: true, verdict: 'pending' });
  const b = world({ conflict: true, staleSha: true });
  await run();
  assert.equal(readRecord('resolvers', a.name), null);
  assert.equal(readRecord('resolvers', b.name), null);
});

test('a gh failure skips the task', async () => {
  reset();
  process.env.FAKE_MERGEABLE = 'fail';
  const w = world({ conflict: true });
  const said = await run();
  assert.equal(readRecord('resolvers', w.name), null);
  assert.ok(said.some((m) => m.includes('could not ask GitHub')));
});

test('clean merge is pushed; no overlap carries the approval over', async () => {
  reset();
  process.env.FAKE_MERGEABLE = 'CONFLICTING';
  const w = world({ conflict: false });
  await run();
  const tip = sh(w.repo, 'rev-parse', w.branch);
  assert.notEqual(tip, w.tip);
  assert.equal(sh(w.repo, 'rev-parse', `origin/${w.branch}`), tip);
  assert.equal(task(w.name).fm.reviewed_sha, tip);
  assert.ok(!ghCalls().includes('--remove-label'));
  assert.match(fs.readFileSync(w.file, 'utf8'), /approval carries over/);
});

test('clean merge with rereview: always is pushed, drops the label and needs a new review', async () => {
  reset();
  process.env.FAKE_MERGEABLE = 'CONFLICTING';
  const w = world({ conflict: false });
  await run(cfg({ rereview: 'always' }));
  const tip = sh(w.repo, 'rev-parse', w.branch);
  assert.equal(sh(w.repo, 'rev-parse', `origin/${w.branch}`), tip);
  assert.equal(task(w.name).fm.reviewed_sha, w.tip);
  assert.match(ghCalls(), /pr edit https:\/\/example\/pr\/\d+ --remove-label approved/);
  assert.match(fs.readFileSync(w.file, 'utf8'), /gets a new review/);
});

test('the conflict round limit blocks the task', async () => {
  reset();
  process.env.FAKE_MERGEABLE = 'CONFLICTING';
  const w = world({ conflict: true, round: 5 });
  await run();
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

// ---- CI signals ----
const check = (conclusion: string | null, status = 'COMPLETED') => ({
  __typename: 'CheckRun',
  name: 'test',
  workflowName: 'ci',
  status,
  conclusion,
  detailsUrl: 'https://github.com/o/r/actions/runs/123/job/9',
});
const rollup = (...c: object[]) => {
  process.env.FAKE_ROLLUP = JSON.stringify(c);
};
const ciCfg = (n = 3) => {
  const c = cfg();
  c.ci.max_rounds = n;
  return c;
};

test('CI red goes back to the builder with a source: ci entry, no approval, no label, no reviewer', async () => {
  reset();
  process.env.FAKE_MERGEABLE = 'MERGEABLE';
  const w = world({ conflict: false });
  rollup(check('FAILURE'));
  await run(ciCfg()); // first red at this tip: failed jobs are rerun
  assert.match(ghCalls(), /run rerun 123 --failed/);
  assert.equal(task(w.name).fm.status, 'review');
  fs.writeFileSync(w.file, fs.readFileSync(w.file, 'utf8').replace(/ci_rerun_at: \d+/, 'ci_rerun_at: 1'));
  await run(ciCfg());
  const t = task(w.name);
  assert.equal(t.fm.status, 'todo');
  assert.equal(t.fm.rework_reason, 'ci');
  assert.equal(t.fm.review_verdict, 'sent_back');
  assert.equal(t.fm.ci_round, 1);
  assert.match(ghCalls(), /pr edit https:\/\/example\/pr\/\d+ --remove-label approved/);
  const text = fs.readFileSync(w.file, 'utf8');
  assert.match(text, /source: ci[\s\S]*step: Run tests[\s\S]*> AssertionError: boom/);
});

test('a failed check next to a running one waits: no rerun, no CI round, rerun budget kept', async () => {
  reset();
  process.env.FAKE_MERGEABLE = 'MERGEABLE';
  const w = world({ conflict: false });
  rollup(check('FAILURE'), check(null, 'IN_PROGRESS'));
  await run(ciCfg());
  const t = task(w.name);
  assert.equal(t.fm.status, 'review');
  assert.equal(t.fm.ci_state, 'pending');
  assert.equal(t.fm.ci_rerun_sha, undefined);
  assert.equal(t.fm.ci_round, undefined);
  assert.ok(!ghCalls().includes('run rerun'));
});

test('a pending CI waits: no merge, no review gate opened, nothing sent back', async () => {
  reset();
  process.env.FAKE_MERGEABLE = 'MERGEABLE';
  const w = world({ conflict: false });
  rollup(check(null, 'IN_PROGRESS'));
  const said = await run(cfg({ mode: 'auto' }));
  assert.equal(task(w.name).fm.status, 'review');
  assert.equal(task(w.name).fm.ci_state, 'pending');
  assert.ok(said.some((m) => m.includes('pending')));
  assert.ok(!ghCalls().includes('pr merge'));
});

test('green CI and an approved tip merge', async () => {
  reset();
  process.env.FAKE_MERGEABLE = 'MERGEABLE';
  const w = world({ conflict: false });
  rollup(check('SUCCESS'));
  sh(w.repo, 'merge', '-q', 'origin/main');
  await run(cfg({ mode: 'auto' }));
  // the base was behind: the synced tip is pushed and the merge waits for CI on it
  assert.ok(!ghCalls().includes('pr merge'));
  process.env.FAKE_HEAD = sh(w.repo, 'rev-parse', w.branch);
  await run(cfg({ mode: 'auto' }));
  assert.equal(task(w.name).fm.ci_state, 'green');
  assert.match(ghCalls(), /pr merge/);
});

test('an approved PR lands while the main checkout is dirty and on another branch; the local base stays best-effort', async () => {
  reset();
  process.env.FAKE_MERGEABLE = 'MERGEABLE';
  const w = world({ conflict: false });
  rollup(check('SUCCESS'));
  sh(w.repo, 'merge', '-q', 'origin/main');
  sh(w.repo, 'checkout', '-q', '-b', 'other');
  fs.writeFileSync(path.join(w.repo, 'g.txt'), 'dirty\n');
  await run(cfg({ mode: 'auto' }));
  process.env.FAKE_HEAD = sh(w.repo, 'rev-parse', w.branch);
  const said = await run(cfg({ mode: 'auto' }));
  assert.match(ghCalls(), /pr merge/);
  assert.equal(task(w.name).fm.status, 'done');
  assert.ok(!said.some((m) => m.includes('waiting to merge')), said.join('\n'));
  assert.match(fs.readFileSync(w.file, 'utf8'), /merged into main on GitHub; the local main could not be updated/);
});

test('a CI result for another commit is ignored', async () => {
  reset();
  process.env.FAKE_MERGEABLE = 'MERGEABLE';
  const w = world({ conflict: false });
  rollup(check('FAILURE'));
  process.env.FAKE_HEAD = 'deadbeef';
  await run(ciCfg());
  assert.equal(task(w.name).fm.status, 'review');
  assert.ok(!ghCalls().includes('run rerun'));
  assert.equal(task(w.name).fm.ci_state, 'pending');
});

test('a flaky run that passes on rerun is not a rework round', async () => {
  reset();
  process.env.FAKE_MERGEABLE = 'MERGEABLE';
  const w = world({ conflict: false });
  rollup(check('FAILURE'));
  await run(ciCfg());
  rollup(check('SUCCESS'));
  await run(ciCfg());
  const t = task(w.name);
  assert.equal(t.fm.status, 'review');
  assert.ok(!t.fm.ci_round);
  assert.equal(t.fm.ci_state, 'green');
});

test('behind the base: the base is merged cleanly and pushed, no agent', async () => {
  reset();
  process.env.FAKE_MERGEABLE = 'MERGEABLE';
  const w = world({ conflict: false });
  process.env.FAKE_MSS = 'BEHIND';
  await run();
  const tip = sh(w.repo, 'rev-parse', w.branch);
  assert.notEqual(tip, w.tip);
  assert.equal(sh(w.repo, 'rev-parse', `origin/${w.branch}`), tip);
  assert.equal(readRecord('resolvers', w.name), null);
});

test('the CI round limit blocks the task', async () => {
  reset();
  process.env.FAKE_MERGEABLE = 'MERGEABLE';
  const w = world({ conflict: false });
  rollup(check('FAILURE'));
  fs.writeFileSync(
    w.file,
    fs
      .readFileSync(w.file, 'utf8')
      .replace('conflict_round: 0', `conflict_round: 0\nci_round: 3\nci_rerun_sha: ${w.tip}\nci_rerun_at: 1`),
  );
  await run(ciCfg(3));
  const t = task(w.name);
  assert.equal(t.fm.status, 'blocked');
  assert.equal(t.fm.blocked_reason, 'ci_limit');
  assert.match(fs.readFileSync(w.file, 'utf8'), /ci\.max_rounds = 3/);
});

// RVW-0019: a synced tip must reach GitHub before it is re-reviewed
const green = () => rollup(check('SUCCESS'));
const tipOnOrigin = (w: { repo: string; branch: string }) => sh(w.repo, 'rev-parse', `origin/${w.branch}`);

test('overlap sync: the new tip is pushed, re-reviewed, then merges once CI on that tip is green', async () => {
  reset();
  process.env.FAKE_MERGEABLE = 'MERGEABLE';
  // task and base both change f.txt (different lines, so the merge is clean but the file overlaps)
  const w = world({ conflict: false });
  fs.writeFileSync(path.join(w.wt, 'f.txt'), 'one\ntask\n');
  sh(w.wt, 'commit', '-qam', 'task edits f');
  sh(w.wt, 'push', '-q', 'origin', w.branch);
  const oldTip = sh(w.repo, 'rev-parse', w.branch);
  fs.writeFileSync(path.join(w.repo, 'f.txt'), 'base\none\n');
  sh(w.repo, 'commit', '-qam', 'base edits f');
  sh(w.repo, 'push', '-q', 'origin', 'main');
  process.env.FAKE_HEAD = oldTip;
  fs.writeFileSync(w.file, fs.readFileSync(w.file, 'utf8').replace(/reviewed_sha: \w+/, `reviewed_sha: ${oldTip}`));
  green();
  await run(cfg({ mode: 'auto' }));
  const synced = sh(w.repo, 'rev-parse', w.branch);
  assert.notEqual(synced, oldTip);
  assert.equal(tipOnOrigin(w), synced, 'the synced tip is on the remote');
  assert.equal(task(w.name).fm.reviewed_sha, oldTip, 'needs a new review');
  // the reviewer approves the new tip; GitHub now reports it as the head
  fs.writeFileSync(w.file, fs.readFileSync(w.file, 'utf8').replace(/reviewed_sha: \w+/, `reviewed_sha: ${synced}`));
  process.env.FAKE_HEAD = synced;
  await run(cfg({ mode: 'auto' }));
  assert.equal(task(w.name).fm.status, 'done');
  assert.match(ghCalls(), /pr merge/);
});

test('a stuck task (local tip ahead of the PR head, approved) is pushed by the pass', async () => {
  reset();
  process.env.FAKE_MERGEABLE = 'MERGEABLE';
  const w = world({ conflict: false });
  sh(w.repo, 'merge', '-q', 'origin/main'); // base is merged in already
  sh(w.wt, 'merge', '-q', '--no-edit', 'main');
  sh(w.wt, 'push', '-q', 'origin', w.branch); // remote has w.tip's descendant? start from the old tip instead
  sh(w.repo, 'push', '-q', '-f', 'origin', `${w.tip}:refs/heads/${w.branch}`);
  const tip = sh(w.repo, 'rev-parse', w.branch);
  fs.writeFileSync(w.file, fs.readFileSync(w.file, 'utf8').replace(/reviewed_sha: \w+/, `reviewed_sha: ${tip}`));
  process.env.FAKE_HEAD = w.tip; // GitHub still has the old tip
  rollup(check(null, 'IN_PROGRESS'));
  const said = await run(cfg({ mode: 'auto' }));
  assert.equal(tipOnOrigin(w), tip);
  assert.ok(said.some((m) => m.includes('not for the current tip yet')));
  assert.ok(!ghCalls().includes('pr merge'));
  assert.match(fs.readFileSync(w.file, 'utf8'), /pushed task\/.*: GitHub had/);
});

test('a failing push is logged once and is not a merge attempt', async () => {
  reset();
  process.env.FAKE_MERGEABLE = 'MERGEABLE';
  const w = world({ conflict: false });
  green();
  sh(w.repo, 'remote', 'set-url', 'origin', path.join(root, 'nowhere'));
  for (let i = 0; i < 3; i++) await run(cfg({ mode: 'auto' }));
  const text = fs.readFileSync(w.file, 'utf8');
  // once before and once after the clean-merge line of the first pass; later passes add nothing
  assert.equal(text.match(/could not push/g)?.length, 2, text);
  assert.equal(task(w.name).fm.status, 'review');
  assert.ok(!task(w.name).fm.merge_attempts);
  assert.ok(!ghCalls().includes('pr merge'));
});

test('a failing push whose stderr shows the remote URL stores no credential in the task file', async () => {
  reset();
  process.env.FAKE_MERGEABLE = 'MERGEABLE';
  const w = world({ conflict: false });
  green();
  sh(w.repo, 'remote', 'set-url', 'origin', 'https://user:secret@127.0.0.1:1/x.git');
  await run(cfg({ mode: 'auto' }));
  const text = fs.readFileSync(w.file, 'utf8');
  assert.match(text, /could not push/, text);
  assert.ok(!text.includes('secret'), text);
});

// RVW-0020: any local tip GitHub lacks is pushed before the pass waits for CI, approved or not
const unseen = (verdict: string) => {
  reset();
  process.env.FAKE_MERGEABLE = 'MERGEABLE';
  const w = world({ conflict: false, verdict });
  sh(w.repo, 'push', '-q', 'origin', `${w.tip}:refs/heads/${w.branch}`); // GitHub has the old tip
  fs.writeFileSync(path.join(w.wt, 'more.txt'), 'x\n');
  sh(w.wt, 'add', '.');
  sh(w.wt, 'commit', '-qm', 'local only');
  const tip = sh(w.repo, 'rev-parse', w.branch);
  process.env.FAKE_HEAD = w.tip;
  process.env.FAKE_HEAD_REMOTE = path.join(root, `origin${seq}`);
  process.env.FAKE_HEAD_BRANCH = w.branch;
  return { ...w, tip };
};
const done = () => {
  delete process.env.FAKE_HEAD_REMOTE;
  delete process.env.FAKE_HEAD_BRANCH;
};

test('an unapproved local tip ahead of the PR head is pushed, CI read for the new head, reviewer started', async () => {
  const w = unseen('');
  green();
  const c = cfg({ mode: 'auto' });
  c.reviewer.enabled = true;
  await run(c);
  done();
  assert.equal(tipOnOrigin(w), w.tip);
  assert.equal(task(w.name).fm.ci_state, 'green');
  assert.match(fs.readFileSync(w.file, 'utf8'), /pushed task\/.*: GitHub had/);
});

test('SFM-0006 case: empty verdict, tip ahead: exactly one push and one Log line', async () => {
  const w = unseen('');
  rollup(check(null, 'IN_PROGRESS'));
  await run(cfg({ mode: 'auto' }));
  await run(cfg({ mode: 'auto' }));
  done();
  assert.equal(tipOnOrigin(w), w.tip);
  assert.equal(fs.readFileSync(w.file, 'utf8').match(/pushed task\//g)?.length, 1);
});

test('a diverged branch (PR head not an ancestor) written by someone else is not pushed, is logged once and named for a person', async () => {
  const w = unseen('');
  // GitHub's head is a commit the local tip does not contain
  const other = path.join(root, `other${seq}`);
  execFileSync('git', ['clone', '-q', '-b', 'main', path.join(root, `origin${seq}`), other]);
  sh(other, 'config', 'user.email', 'a@b.c');
  sh(other, 'config', 'user.name', 'a');
  fs.writeFileSync(path.join(other, 'z.txt'), 'z\n');
  sh(other, 'add', '.');
  sh(other, 'commit', '-qm', 'rewritten');
  sh(other, 'push', '-q', '-f', 'origin', `HEAD:refs/heads/${w.branch}`);
  const head = sh(other, 'rev-parse', 'HEAD');
  sh(w.repo, 'fetch', '-q', 'origin');
  for (let i = 0; i < 3; i++) await run(cfg({ mode: 'auto' }));
  done();
  assert.equal(tipOnOrigin(w), head, 'nothing pushed');
  assert.equal(fs.readFileSync(w.file, 'utf8').match(/is not an ancestor/g)?.length, 1);
  assert.match(fs.readFileSync(w.file, 'utf8'), /task push P-\d+-t --lease/);
});

test('a diverged branch whose head the factory wrote is pushed with the lease', async () => {
  const w = unseen('');
  const other = path.join(root, `other${seq}`);
  execFileSync('git', ['clone', '-q', '-b', 'main', path.join(root, `origin${seq}`), other]);
  sh(other, 'config', 'user.email', 'a@b.c');
  sh(other, 'config', 'user.name', 'a');
  fs.writeFileSync(path.join(other, 'z.txt'), 'z\n');
  sh(other, 'add', '.');
  sh(other, 'commit', '-qm', 'amended', '--trailer', `Factory-Task: ${w.name}`);
  sh(other, 'push', '-q', '-f', 'origin', `HEAD:refs/heads/${w.branch}`);
  await run(cfg({ mode: 'auto' }));
  done();
  assert.equal(tipOnOrigin(w), w.tip, 'pushed over the factory-written head');
  assert.doesNotMatch(fs.readFileSync(w.file, 'utf8'), /needs a person/);
});

test('a failing push logs one line, is not a merge attempt and is retried next pass', async () => {
  const w = unseen('');
  green();
  const real = sh(w.repo, 'remote', 'get-url', 'origin');
  sh(w.repo, 'remote', 'set-url', 'origin', path.join(root, 'nowhere'));
  for (let i = 0; i < 3; i++) await run(cfg({ mode: 'auto' }));
  const text = fs.readFileSync(w.file, 'utf8');
  assert.equal(text.match(/could not push/g)?.length, 1, text);
  assert.ok(!task(w.name).fm.merge_attempts);
  assert.ok(!ghCalls().includes('pr merge'));
  sh(w.repo, 'remote', 'set-url', 'origin', real);
  await run(cfg({ mode: 'auto' }));
  done();
  assert.equal(tipOnOrigin(w), w.tip, 'retried');
});

// ---- free re-runs for infra and flaky verdicts (recovery.ci_heal) ----
const INFRA_LOG = 'test\tRun tests\tError: connect ECONNRESET 1.2.3.4:443';
const FLAKY_LOG = 'test\tRun tests\tnot ok 1 - widget works\ntest\tRun tests\t  at src/widget.ts:3:1';
const waited = (w: { file: string }) =>
  fs.writeFileSync(w.file, fs.readFileSync(w.file, 'utf8').replace(/ci_rerun_at: \d+/, 'ci_rerun_at: 1'));
const reruns = () => (ghCalls().match(/run rerun 123 --failed/g) ?? []).length;

function healWorld(log: string, flaky = false) {
  reset();
  process.env.FAKE_MERGEABLE = 'MERGEABLE';
  process.env.FAKE_LOG = log;
  if (flaky) process.env.FAKE_FLAKY = '1';
  else delete process.env.FAKE_FLAKY;
  const w = world({ conflict: false });
  rollup(check('FAILURE'));
  return w;
}

for (const [verdict, log, flaky] of [
  ['infra', INFRA_LOG, false],
  ['flaky', FLAKY_LOG, true],
] as const) {
  test(`a ${verdict} verdict re-runs for free, stops at max_reruns, then counts`, async () => {
    const w = healWorld(log, flaky);
    const c = ciCfg();
    c.recovery.ci_heal.max_reruns = 2;
    await run(c); // the first red at the tip: the usual single rerun
    assert.equal(reruns(), 1);
    for (let i = 1; i <= 2; i++) {
      waited(w);
      await run(c);
      assert.equal(reruns(), 1 + i, `free rerun ${i}`);
      const t = task(w.name);
      assert.equal(t.fm.status, 'review');
      assert.equal(t.fm.ci_round ?? 0, 0, 'no CI round counted');
      assert.equal(t.fm.ci_heal_reruns, i);
    }
    assert.match(
      fs.readFileSync(w.file, 'utf8'),
      new RegExp(`verdict ${verdict}[^\\n]*reran the failed jobs for free \\(2 of 2\\)`),
    );
    waited(w);
    await run(c); // cap reached: counts as before
    const t = task(w.name);
    assert.equal(t.fm.status, 'todo');
    assert.equal(t.fm.ci_round, 1);
    assert.equal(reruns(), 3);
  });
}

test('a real verdict is not healed, and ci_heal.enabled: false keeps the old behavior', async () => {
  const w = healWorld('test\tRun tests\tnot ok 1 - widget works');
  const c = ciCfg();
  await run(c);
  waited(w);
  await run(c);
  assert.equal(task(w.name).fm.status, 'todo');
  assert.equal(task(w.name).fm.ci_round, 1);
  assert.equal(reruns(), 1);
  const w2 = healWorld(INFRA_LOG);
  const off = ciCfg();
  off.recovery.ci_heal.enabled = false;
  await run(off);
  waited(w2);
  await run(off);
  assert.equal(task(w2.name).fm.status, 'todo');
  assert.equal(task(w2.name).fm.ci_round, 1);
  assert.equal(reruns(), 1);
});

const FMT_LINES = ['Diff in /w/src/main.rs:3:', ' fn main() {', '-    let x=1;', '+    let x = 1;', ' }'];
const FMT_LOG = [...FMT_LINES, '##[error]Process completed with exit code 1.']
  .map((l) => `test\tFormat\t${l}`)
  .join('\n');

test('the first format-only failure is a free round with the diff; the second counts', async () => {
  const w = healWorld(FMT_LOG);
  const c = ciCfg();
  await run(c);
  waited(w);
  await run(c);
  const t = task(w.name);
  assert.equal(t.fm.status, 'todo');
  assert.equal(t.fm.ci_round ?? 0, 0, 'the free round leaves the counter');
  assert.equal(t.fm.ci_format_free, 1);
  assert.ok(fs.readFileSync(w.file, 'utf8').includes(FMT_LINES.join('\n')), 'the diff is handed over unchanged');
  const w2 = healWorld(FMT_LOG);
  fs.writeFileSync(w2.file, fs.readFileSync(w2.file, 'utf8').replace(/^status:/m, 'ci_format_free: 1\nstatus:'));
  await run(c);
  waited(w2);
  await run(c);
  assert.equal(task(w2.name).fm.status, 'todo');
  assert.equal(task(w2.name).fm.ci_round, 1, 'the second format-only failure counts');
});

test('the config accepts recovery.ci_heal and rejects a bad mode', async () => {
  const { loadConfig } = await import('@software-factory/core');
  const f = path.join(root, 'cfg.yml');
  fs.writeFileSync(
    f,
    'recovery:\n  max_retries: 5\n  ci_heal:\n    mode: auto\n    max_reruns: 4\n  breaker_minutes: 9\n',
  );
  let c = loadConfig(f);
  assert.deepEqual(c.recovery.ci_heal, { enabled: true, mode: 'auto', daily_limit: 3, max_reruns: 4 });
  assert.equal(c.recovery.max_retries, 5);
  assert.equal(c.recovery.breaker_minutes, 9);
  assert.deepEqual(c.warnings, []);
  fs.writeFileSync(f, 'recovery:\n  ci_heal:\n    mode: yolo\n');
  c = loadConfig(f);
  assert.equal(c.recovery.ci_heal.mode, 'propose');
  assert.match(c.warnings.join(), /ci_heal\.mode/);
});
