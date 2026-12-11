// The scheduling pass (README, "The dispatcher pass", steps 1-5), against a temp factory and temp git repos.
// Most tests use a dry pass (nothing is started); the ones that need effects run a real pass with a fake `claude`.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DEFAULTS } from '@software-factory/core';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-pass-'));
const control = path.join(root, 'control');
const bin = path.join(root, 'bin');
fs.mkdirSync(path.join(control, '.dispatcher'), { recursive: true });
fs.mkdirSync(bin);
process.env.FACTORY_CONTROL = control;
// fake claude and gh: claude stays alive briefly; gh reports $FAKE_PR_STATE for `pr view` and succeeds otherwise
fs.writeFileSync(path.join(bin, 'claude'), '#!/bin/sh\nsleep 5\n', { mode: 0o755 });
fs.writeFileSync(
  path.join(bin, 'gh'),
  '#!/bin/sh\n[ "$FAKE_PR_STATE" = none ] && exit 1\nif [ "$1 $2" = "pr view" ]; then echo "{\\"state\\":\\"$FAKE_PR_STATE\\"}"; fi\nexit 0\n',
  { mode: 0o755 },
);
process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;

const { pass } = await import('../src/pass.ts');
const { listTasks, readTask, STATE, readRecord, removeRecord } = await import('../src/lib.ts');
const { holdForLimit, breakerFailure } = await import('../src/agents/run.ts');

const sh = (cwd: string, ...a: string[]) => execFileSync('git', ['-C', cwd, ...a], { encoding: 'utf8' }).trim();
const repo = path.join(root, 'repo');
fs.mkdirSync(repo);
sh(repo, 'init', '-q', '-b', 'main');
sh(repo, 'config', 'user.email', 'a@b.c');
sh(repo, 'config', 'user.name', 'a');
fs.writeFileSync(path.join(repo, 'f.txt'), 'one\n');
sh(repo, 'add', '.');
sh(repo, 'commit', '-qm', 'init');
const baseSha = sh(repo, 'rev-parse', 'HEAD');

const cfg = (over: (c: any) => void = () => {}) => {
  const c = structuredClone(DEFAULTS) as any;
  c.workers.claude_command = path.join(bin, 'claude');
  c.scheduler.scout = false;
  over(c);
  return c;
};
const project = (dir: string, priority: string, status = 'active') => {
  fs.mkdirSync(path.join(control, 'projects', dir, 'tasks'), { recursive: true });
  fs.writeFileSync(
    path.join(control, 'projects', dir, 'project.md'),
    `---\nid: ${dir.toUpperCase()}\nstatus: ${status}\npriority: ${priority}\n---\n# ${dir}\n`,
  );
};
const taskFile = (proj: string, name: string) => path.join(control, 'projects', proj, 'tasks', `${name}.md`);
const write = (proj: string, name: string, fm: string) =>
  fs.writeFileSync(taskFile(proj, name), `---\n${fm}\n---\n\n# ${name}\n\n## Log\n`);
const find = (name: string) => listTasks().find((t) => t.name === name)!;
const status = (name: string) => String(find(name).fm.status);
const dry = async (c = cfg()) => await pass(c, true);
const has = (out: string[], re: RegExp) => out.some((l) => re.test(l));
const todo = `status: todo\nrepo: ${repo}`;

beforeEach(() => {
  fs.rmSync(path.join(control, 'projects'), { recursive: true, force: true });
  fs.rmSync(STATE, { recursive: true, force: true });
  fs.mkdirSync(STATE, { recursive: true });
  process.env.FAKE_PR_STATE = 'none';
  project('p', 'medium');
});

// ---- step 1: finished builders ----
test('1. a doing task whose builder exited without a final status becomes blocked', async () => {
  write(
    'p',
    'P-0001-a',
    `status: doing\nrepo: ${repo}\nupdated: ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`,
  );
  fs.mkdirSync(path.join(STATE, 'builders'), { recursive: true });
  fs.writeFileSync(
    path.join(STATE, 'builders', 'P-0001-a.json'),
    JSON.stringify({ pid: 2 ** 22 - 1, started: Date.now(), log: 'x.log' }),
  );
  // a crash is transient: with recovery on it goes back to todo with a retry and a backoff
  const out = await pass(cfg(), false);
  assert.ok(has(out, /P-0001-a: builder ended on a crash failure -> todo, retry 1 of 3/), out.join('\n'));
  assert.equal(status('P-0001-a'), 'todo');
  assert.equal(find('P-0001-a').fm.retries, 1);
  assert.equal(readRecord('builders', 'P-0001-a'), null);
});

test('1. with recovery off, a builder that exited without a final status is blocked', async () => {
  write(
    'p',
    'P-0001-a',
    `status: doing\nrepo: ${repo}\nupdated: ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`,
  );
  fs.mkdirSync(path.join(STATE, 'builders'), { recursive: true });
  fs.writeFileSync(
    path.join(STATE, 'builders', 'P-0001-a.json'),
    JSON.stringify({ pid: 2 ** 22 - 1, started: Date.now(), log: 'x.log' }),
  );
  const out = await pass(
    cfg((c) => (c.recovery.enabled = false)),
    false,
  );
  assert.ok(has(out, /P-0001-a: builder exited without finishing -> blocked/), out.join('\n'));
  assert.equal(status('P-0001-a'), 'blocked');
  assert.equal(find('P-0001-a').fm.blocked_reason, 'builder_failed');
});

const okRun = (name: string, extra: Record<string, unknown> = {}) => {
  fs.mkdirSync(path.join(STATE, 'builders'), { recursive: true });
  const outFile = path.join(root, `${name}.out.json`);
  fs.writeFileSync(outFile, JSON.stringify({ is_error: false, result: 'done', session_id: 'sess-123' }));
  fs.writeFileSync(
    path.join(STATE, 'builders', `${name}.json`),
    JSON.stringify({ pid: 2 ** 22 - 1, started: Date.now(), log: 'x.log', out: outFile, cwd: repo, ...extra }),
  );
};
const stamp = () => new Date().toISOString().slice(0, 16).replace('T', ' ');

test('1. a builder that ended ok without a result is resumed once, then a second time it is blocked', async () => {
  write('p', 'P-0001-a', `status: doing\nrepo: ${repo}\nupdated: ${stamp()}`);
  okRun('P-0001-a');
  const out = await pass(cfg(), false);
  assert.ok(has(out, /P-0001-a: builder ended without reporting -> resumed once/), out.join('\n'));
  assert.equal(status('P-0001-a'), 'doing');
  assert.equal(find('P-0001-a').fm.nudged, true);
  const rec = readRecord('builders', 'P-0001-a')!;
  assert.ok(rec && rec.run, 'a new run is recorded');
  try {
    process.kill(-(rec.pid as number), 'SIGKILL');
  } catch {
    /* gone */
  }
  // the resumed run also ends without reporting
  okRun('P-0001-a');
  const out2 = await pass(cfg(), false);
  assert.ok(has(out2, /builder exited without finishing -> blocked/), out2.join('\n'));
  assert.equal(status('P-0001-a'), 'blocked');
});

test('1. the resume passes --resume <session_id> to claude', async () => {
  const argsFile = path.join(root, 'args.txt');
  fs.writeFileSync(
    path.join(bin, 'claude'),
    `#!/bin/sh\necho "$@" > ${argsFile}.tmp\nmv ${argsFile}.tmp ${argsFile}\nsleep 5\n`,
    { mode: 0o755 },
  );
  try {
    write('p', 'P-0001-a', `status: doing\nrepo: ${repo}\nupdated: ${stamp()}`);
    okRun('P-0001-a');
    await pass(cfg(), false);
    const rec = readRecord('builders', 'P-0001-a')!;
    for (let i = 0; i < 50 && !fs.existsSync(argsFile); i++) execFileSync('sleep', ['0.1']);
    assert.match(fs.readFileSync(argsFile, 'utf8'), /--resume sess-123/);
    try {
      process.kill(-(rec.pid as number), 'SIGKILL');
    } catch {
      /* gone */
    }
  } finally {
    fs.writeFileSync(path.join(bin, 'claude'), '#!/bin/sh\nsleep 5\n', { mode: 0o755 });
  }
});

test('1. a builder that reported (review) is not resumed', async () => {
  write('p', 'P-0001-a', `status: review\nrepo: ${repo}\nupdated: ${stamp()}`);
  okRun('P-0001-a');
  const out = await pass(cfg(), false);
  assert.ok(!has(out, /resumed once/), out.join('\n'));
  assert.notEqual(find('P-0001-a').fm.nudged, true);
});

test('1. a live builder past max_task_hours is stopped and the task blocked', async () => {
  write('p', 'P-0001-a', `status: doing\nrepo: ${repo}`);
  const child = execFileSync('sh', ['-c', 'sleep 30 >/dev/null 2>&1 & echo $!'], { encoding: 'utf8' }).trim();
  fs.mkdirSync(path.join(STATE, 'builders'), { recursive: true });
  fs.writeFileSync(
    path.join(STATE, 'builders', 'P-0001-a.json'),
    JSON.stringify({ pid: Number(child), started: Date.now() - 5 * 3600e3 }),
  );
  const out = await pass(cfg(), false);
  try {
    process.kill(Number(child), 'SIGKILL');
  } catch {
    /* already gone */
  }
  assert.ok(has(out, /exceeded 4h/), out.join('\n'));
  assert.equal(status('P-0001-a'), 'blocked');
  assert.equal(find('P-0001-a').fm.blocked_reason, 'builder_timeout');
});

// ---- step 2: reviews ----
function reviewTask(name: string, fm: string) {
  write('p', name, `status: review\nrepo: ${repo}\nbase_sha: ${baseSha}\n${fm}`);
}
test('2. review without a PR: branch merged into base -> done; no commits or branch gone -> blocked', async () => {
  sh(repo, 'branch', 'task/P-0001-merged');
  sh(repo, 'branch', 'task/P-0002-empty');
  reviewTask('P-0001-merged', 'branch: task/P-0001-merged');
  // advance the base so the first branch is an ancestor and the empty one differs from base_sha only by recording
  fs.writeFileSync(path.join(repo, 'f.txt'), 'two\n');
  sh(repo, 'commit', '-qam', 'two');
  const newBase = sh(repo, 'rev-parse', 'HEAD');
  sh(repo, 'branch', '-f', 'task/P-0001-merged', 'HEAD');
  reviewTask('P-0002-empty', 'branch: task/P-0002-empty');
  reviewTask('P-0003-gone', 'branch: task/P-0003-gone');
  const out = await pass(cfg(), false);
  assert.equal(status('P-0001-merged'), 'done', out.join('\n'));
  assert.equal(status('P-0002-empty'), 'blocked');
  assert.equal(status('P-0003-gone'), 'blocked');
  assert.equal(find('P-0002-empty').fm.blocked_reason, 'no_commits');
  assert.equal(find('P-0003-gone').fm.blocked_reason, 'branch_gone');
  assert.match(fs.readFileSync(taskFile('p', 'P-0002-empty'), 'utf8'), /no commits/);
  assert.match(fs.readFileSync(taskFile('p', 'P-0003-gone'), 'utf8'), /no longer exists/);
  sh(repo, 'reset', '-q', '--hard', baseSha);
  assert.notEqual(newBase, baseSha);
  for (const b of ['P-0001-merged', 'P-0002-empty']) sh(repo, 'branch', '-D', `task/${b}`);
});

test('2. review with a PR: MERGED -> done, CLOSED -> blocked, unknown stays', async () => {
  for (const [n, s] of [
    ['P-0001-m', 'MERGED'],
    ['P-0002-c', 'CLOSED'],
    ['P-0003-o', 'OPEN'],
  ] as const) {
    write('p', n, `status: review\nrepo: ${repo}\npr: https://example/pr/${n}\nreview_verdict: pending`);
    // the fake gh answers one state for all tasks, so run one pass per state and look at that task only
    process.env.FAKE_PR_STATE = s;
    await pass(cfg(), false);
  }
  assert.equal(status('P-0001-m'), 'done');
  assert.equal(status('P-0002-c'), 'blocked');
  assert.equal(find('P-0002-c').fm.blocked_reason, 'pr_closed');
  assert.equal(status('P-0003-o'), 'review');
});

// ---- step 3: stale doing ----
test('3. a doing task with no builder record and an old update goes back to todo; a fresh one stays', async () => {
  write('p', 'P-0001-old', `status: doing\nrepo: ${repo}\nupdated: 2020-01-01 00:00`);
  const fresh = new Date().toISOString().slice(0, 16).replace('T', ' ');
  write('p', 'P-0002-new', `status: doing\nrepo: ${repo}\nupdated: ${fresh}`);
  const out = await pass(
    cfg((c) => (c.dispatcher.paused = true)),
    false,
  );
  assert.ok(has(out, /P-0001-old: stale doing/), out.join('\n'));
  assert.equal(status('P-0001-old'), 'todo');
  assert.equal(status('P-0002-new'), 'doing');
});

// ---- step 4: eligibility ----
test('4. a todo task starts only when every dependency is done; waiting ones are counted', async () => {
  write('p', 'P-0001-a', 'status: review\nrepo: x');
  write('p', 'P-0002-b', `${todo}\ndepends_on: [P-0001]`);
  write('p', 'P-0003-c', `${todo}\ndepends_on: [P-0001, P-0004]`);
  write('p', 'P-0004-d', 'status: done');
  const out = await dry();
  assert.ok(!has(out, /P-0002-b: would start/), 'P-0001 is only in review');
  assert.ok(has(out, /task\(s\) waiting on dependencies/), out.join('\n'));
  fs.rmSync(taskFile('p', 'P-0001-a'));
  write('p', 'P-0001-a', 'status: done');
  const out2 = await dry();
  assert.ok(has(out2, /P-0002-b: would start builder/), out2.join('\n'));
  assert.ok(has(out2, /P-0003-c: would start builder/), 'both dependencies done');
});

test('4. a dependent of a cancelled task is blocked with blocked_dep, and resumes once depends_on changes', async () => {
  write('p', 'P-0001-a', 'status: cancelled');
  write('p', 'P-0002-b', `${todo}\ndepends_on: [P-0001]`);
  const out = await pass(cfg(), false);
  assert.ok(has(out, /P-0002-b: depends on P-0001-a, which was cancelled -> blocked/), out.join('\n'));
  assert.equal(status('P-0002-b'), 'blocked');
  assert.equal(find('P-0002-b').fm.blocked_dep, 'P-0001-a');
  assert.equal(find('P-0002-b').fm.blocked_reason, 'dep_cancelled');
  // still depends on it: stays blocked
  await pass(cfg(), false);
  assert.equal(status('P-0002-b'), 'blocked');
  // depends_on edited: back to todo (and then eligible in the same pass)
  const f = taskFile('p', 'P-0002-b');
  fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('depends_on: [P-0001]\n', ''));
  const out2 = await dry();
  assert.ok(has(out2, /no longer depends on P-0001-a -> todo/) || has(out2, /P-0002-b: would start/), out2.join('\n'));
  await pass(cfg(), false);
  assert.notEqual(status('P-0002-b'), 'blocked');
  assert.equal(find('P-0002-b').fm.blocked_dep || '', '');
  assert.equal(find('P-0002-b').fm.blocked_reason || '', ''); // leaving blocked clears the reason
});

test('4. higher project priority first, then filename order; slots limit how many start', async () => {
  project('low', 'low');
  project('crit', 'critical');
  write('low', 'A-0001-low', todo);
  write('p', 'B-0001-med', todo);
  write('crit', 'C-0001-crit', todo);
  write('crit', 'C-0002-crit', todo);
  const out = await dry(cfg((c) => (c.dispatcher.max_parallel_workers = 3)));
  const started = out.filter((l) => /would start builder/.test(l)).map((l) => l.split(':')[0]);
  assert.deepEqual(started, ['C-0001-crit', 'C-0002-crit', 'B-0001-med']);
  assert.ok(has(out, /A-0001-low: eligible, no free agent slot/), out.join('\n'));
});

test('4. running agents take slots: a live record leaves fewer for builders', async () => {
  write('p', 'P-0001-a', todo);
  write('p', 'P-0002-b', todo);
  fs.mkdirSync(path.join(STATE, 'scouts'), { recursive: true });
  fs.writeFileSync(path.join(STATE, 'scouts', 'other.json'), JSON.stringify({ pid: process.pid, started: Date.now() }));
  const out = await dry(cfg((c) => (c.dispatcher.max_parallel_workers = 2)));
  assert.equal(out.filter((l) => /would start builder/.test(l)).length, 1, out.join('\n'));
  assert.ok(has(out, /P-0002-b: eligible, no free agent slot/));
});

test('4. a task of a paused project is not started', async () => {
  project('stopped', 'high', 'paused');
  write('stopped', 'S-0001-a', todo);
  const out = await dry();
  assert.ok(has(out, /S-0001-a: ready, but project stopped is paused/), out.join('\n'));
});

test('4. a task with an unusable repo is blocked', async () => {
  write('p', 'P-0001-a', `status: todo\nrepo: ${path.join(root, 'nowhere')}`);
  const out = await pass(cfg(), false);
  assert.ok(
    out.some((l) => l.includes('P-0001-a: ') && l.includes(' -> blocked')),
    out.join('\n'),
  );
  assert.equal(status('P-0001-a'), 'blocked');
  assert.equal(find('P-0001-a').fm.blocked_reason, 'repo_unusable');
});

test('4. a repo_unusable task returns to todo once its repo is usable, and stays blocked (no new log) while not', async () => {
  const gone = path.join(root, 'later');
  write('p', 'P-0001-a', `status: todo\nrepo: ${gone}`);
  await pass(cfg(), false);
  assert.equal(status('P-0001-a'), 'blocked');
  await pass(cfg(), false);
  assert.equal(status('P-0001-a'), 'blocked');
  const logLines = (): number => (fs.readFileSync(find('P-0001-a').file, 'utf8').match(/\n- \d{4}-/g) ?? []).length;
  const before = logLines();
  await pass(cfg(), false);
  assert.equal(logLines(), before);
  fs.cpSync(repo, gone, { recursive: true });
  const out = await dry();
  assert.ok(has(out, /P-0001-a: its repo is usable again -> todo/), out.join('\n'));
  await pass(
    cfg((c) => (c.dispatcher.paused = true)),
    false,
  );
  const fm = find('P-0001-a').fm;
  assert.notEqual(fm.status, 'blocked');
  assert.ok(!fm.blocked_reason);
});

test('4. a task waiting out a retry backoff is not started', async () => {
  write('p', 'P-0001-a', `${todo}\nretries: 1\nretry_after: ${Date.now() + 3600e3}`);
  const out = await dry();
  assert.ok(has(out, /P-0001-a: retry 1 waits until/), out.join('\n'));
  assert.ok(!has(out, /would start/));
});

// ---- step 4: overlap ----
test('4. overlap: a task is held while an in-flight task touches the same file; off and other repos are not', async () => {
  write(
    'p',
    'P-0001-run',
    `status: doing\nrepo: ${repo}\ntouches: [src/]\nupdated: ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`,
  );
  write('p', 'P-0002-same', `${todo}\ntouches: [src/a.ts]`);
  write('p', 'P-0003-off', `${todo}\ntouches: [src/a.ts]\noverlap: off`);
  write('p', 'P-0004-other', `${todo}\ntouches: [docs/]`);
  const out = await dry(cfg((c) => (c.dispatcher.max_parallel_workers = 9)));
  assert.ok(has(out, /P-0002-same: held, overlaps P-0001-run \(src\/a\.ts ~ src\//), out.join('\n'));
  assert.ok(has(out, /P-0003-off: would start builder/));
  assert.ok(has(out, /P-0004-other: would start builder/));
});

test('4. overlap: two eligible tasks on the same file start one at a time; serialize off lifts it', async () => {
  write('p', 'P-0001-a', `${todo}\ntouches: [src/x.ts]`);
  write('p', 'P-0002-b', `${todo}\ntouches: [src/x.ts]`);
  const out = await dry(cfg((c) => (c.dispatcher.max_parallel_workers = 9)));
  assert.ok(has(out, /P-0001-a: would start builder/));
  assert.ok(has(out, /P-0002-b: held, overlaps P-0001-a/), out.join('\n'));
  const out2 = await dry(cfg((c) => ((c.dispatcher.max_parallel_workers = 9), (c.scheduler.overlap = 'off'))));
  assert.ok(has(out2, /P-0002-b: would start builder/), out2.join('\n'));
});

test('4. overlap: a held task is released once the in-flight one is done', async () => {
  write('p', 'P-0001-a', 'status: done\nrepo: x\ntouches: [src/x.ts]');
  write('p', 'P-0002-b', `${todo}\ntouches: [src/x.ts]`);
  assert.ok(has(await dry(), /P-0002-b: would start builder/));
});

test('4. scout: an eligible task with no declared touches gets a scout first (when enabled)', async () => {
  write('p', 'P-0001-a', todo);
  const out = await dry(cfg((c) => (c.scheduler.scout = true)));
  assert.ok(has(out, /P-0001-a: would start scout/), out.join('\n'));
  assert.ok(!has(out, /would start builder/));
});

// ---- pause, usage limit, circuit breaker ----
test('4. dispatcher.paused starts nothing but still marks tasks eligible', async () => {
  write('p', 'P-0001-a', todo);
  const out = await pass(
    cfg((c) => (c.dispatcher.paused = true)),
    false,
  );
  assert.ok(has(out, /1 task\(s\) eligible, but dispatcher is paused: P-0001-a/), out.join('\n'));
  assert.equal(status('P-0001-a'), 'todo');
});

test('4. a usage limit holds every new agent until the reset', async () => {
  write('p', 'P-0001-a', todo);
  holdForLimit("You've hit your limit · resets 11:59pm (UTC)");
  const out = await dry();
  assert.ok(has(out, /usage limit: no new agents until/), out.join('\n'));
  assert.ok(has(out, /1 task\(s\) eligible, but usage limit holds new agents: P-0001-a/));
  assert.ok(!has(out, /would start/));
});

test('4. an open circuit breaker holds new agents; a good run (success) lifts it', async () => {
  const { breakerSuccess } = await import('../src/agents/run.ts');
  write('p', 'P-0001-a', todo);
  const c = cfg();
  for (let i = 0; i < c.recovery.breaker_failures; i++) breakerFailure(c, 'boom');
  const out = await dry(c);
  assert.ok(has(out, /circuit breaker open after repeated failures: no new agents/), out.join('\n'));
  assert.ok(
    out.some((l) => /^1 task\(s\) eligible, but circuit breaker.* holds new agents: P-0001-a$/.test(l)),
    out.join('\n'),
  );
  breakerSuccess();
  assert.ok(has(await dry(c), /P-0001-a: would start builder/));
});

test('4. below the breaker threshold nothing is held', async () => {
  write('p', 'P-0001-a', todo);
  const c = cfg();
  breakerFailure(c, 'boom');
  assert.ok(has(await dry(c), /P-0001-a: would start builder/));
});

// ---- step 5: start ----
test('5. a real pass creates the worktree and branch, sets doing and starts the builder', async () => {
  write('p', 'P-0001-a', todo);
  const out = await pass(cfg(), false);
  assert.ok(has(out, /P-0001-a: starting builder/), out.join('\n'));
  const t = readTask(taskFile('p', 'P-0001-a'));
  assert.equal(t.fm.status, 'doing');
  assert.equal(t.fm.branch, 'task/P-0001-a');
  assert.equal(t.fm.worktree, undefined, 'the worktree is derived, not stored');
  const wt = path.join(root, '.worktrees', 'P-0001-a');
  assert.ok(fs.existsSync(wt));
  const rec = readRecord('builders', 'P-0001-a');
  assert.ok(rec, 'builder record');
  try {
    process.kill(-rec.pid, 'SIGTERM');
  } catch {
    /* gone */
  }
  removeRecord('builders', 'P-0001-a');
  sh(repo, 'worktree', 'remove', '--force', wt);
  sh(repo, 'branch', '-D', 'task/P-0001-a');
});

test('5. a started task carries no machine path: repo is a name, no worktree field, no path in the Log', async () => {
  fs.mkdirSync(path.join(root, '.repos'), { recursive: true });
  fs.symlinkSync(repo, path.join(root, '.repos', 'fake-repo'));
  try {
    write('p', 'P-0001-a', 'status: todo\nrepo: fake-repo');
    const out = await pass(cfg(), false);
    assert.ok(has(out, /P-0001-a: starting builder/), out.join('\n'));
    const text = fs.readFileSync(taskFile('p', 'P-0001-a'), 'utf8');
    assert.match(text, /^repo: fake-repo$/m);
    assert.doesNotMatch(text, /^worktree:/m);
    assert.match(text, /started builder in <worktree>/);
    assert.equal(text.includes(root), false, `a machine path leaked into the task file:\n${text}`);
    assert.ok(fs.existsSync(path.join(root, '.worktrees', 'P-0001-a')));
    const rec = readRecord('builders', 'P-0001-a');
    try {
      process.kill(-rec!.pid, 'SIGTERM');
    } catch {
      /* gone */
    }
    removeRecord('builders', 'P-0001-a');
    sh(repo, 'worktree', 'remove', '--force', path.join(root, '.worktrees', 'P-0001-a'));
    sh(repo, 'branch', '-D', 'task/P-0001-a');
  } finally {
    fs.rmSync(path.join(root, '.repos'), { recursive: true, force: true });
  }
});

test('5. a dry pass changes no task file', async () => {
  write('p', 'P-0001-a', todo);
  const before = fs.readFileSync(taskFile('p', 'P-0001-a'), 'utf8');
  await dry();
  assert.equal(fs.readFileSync(taskFile('p', 'P-0001-a'), 'utf8'), before);
});

// ---- token budget (GUARDRAILS gap 6) ----
const spend = (task: string, i: number, o: number) =>
  fs.appendFileSync(
    path.join(STATE, 'events.jsonl'),
    JSON.stringify({
      t: Date.now(),
      at: new Date().toISOString(),
      type: 'builder_finished',
      task,
      usage: { in: i, cache_read: 1e9, cache_create: 5, out: o, turns: 1 },
    }) + '\n',
  );
const projFile = () => path.join(control, 'projects', 'p', 'project.md');
const setLimit = (n: number) =>
  fs.writeFileSync(projFile(), `---\nid: P\nstatus: active\npriority: medium\nmax_tokens: ${n}\n---\n# p\n`);
const pstatus = () => String(readTask(projFile()).fm.status);

test('6. reaching max_tokens pauses the project once; cache reads do not count', async () => {
  setLimit(1000);
  write('p', 'P-0001-a', 'status: done');
  spend('P-0001-a', 400, 100); // 500 of 1000, cache excluded
  await pass(cfg(), false);
  assert.equal(pstatus(), 'active');
  spend('P-0001-a', 300, 200);
  const out = await pass(cfg(), false);
  assert.equal(pstatus(), 'paused');
  assert.ok(has(out, /token budget reached \(1000 of 1000\)/), out.join('\n'));
  await pass(cfg(), false);
  assert.equal(fs.readFileSync(projFile(), 'utf8').match(/token budget reached/g)?.length, 1);
});

test('6. a project over max_usd is paused once, with a dollar History line', async () => {
  fs.writeFileSync(projFile(), '---\nid: P\nstatus: active\npriority: medium\nmax_usd: 1.5\n---\n# p\n');
  write('p', 'P-0001-a', 'status: done');
  const ev = (cost: number) =>
    fs.appendFileSync(
      path.join(STATE, 'events.jsonl'),
      JSON.stringify({
        t: Date.now(),
        at: new Date().toISOString(),
        type: 'builder_finished',
        task: 'P-0001-a',
        usage: { in: 1, out: 1, turns: 1, cost_usd: cost },
      }) + '\n',
    );
  ev(1);
  await pass(cfg(), false);
  assert.equal(pstatus(), 'active');
  ev(0.6);
  const out = await pass(cfg(), false);
  assert.equal(pstatus(), 'paused');
  assert.ok(has(out, /dollar budget reached/), out.join('\n'));
  await pass(cfg(), false);
  assert.equal(fs.readFileSync(projFile(), 'utf8').match(/dollar budget reached/g)?.length, 1);
});

test('6. resuming with a higher limit continues; a dry pass pauses nothing', async () => {
  setLimit(100);
  write('p', 'P-0001-a', 'status: done');
  spend('P-0001-a', 80, 40);
  await dry();
  assert.equal(pstatus(), 'active');
  await pass(cfg(), false);
  assert.equal(pstatus(), 'paused');
  setLimit(500);
  fs.writeFileSync(projFile(), fs.readFileSync(projFile(), 'utf8').replace('status: active', 'status: paused'));
  fs.writeFileSync(projFile(), fs.readFileSync(projFile(), 'utf8').replace('status: paused', 'status: active'));
  await pass(cfg(), false);
  assert.equal(pstatus(), 'active');
});

test('6. no limit never pauses; budget.default_max_tokens applies when the project sets none', async () => {
  write('p', 'P-0001-a', 'status: done');
  spend('P-0001-a', 9e9, 9e9);
  await pass(cfg(), false);
  assert.equal(pstatus(), 'active');
  await pass(
    cfg((c) => (c.budget.default_max_tokens = 1000)),
    false,
  );
  assert.equal(pstatus(), 'paused');
});

test('5. start_failed: a builder that cannot be spawned blocks the task (onError path)', async () => {
  write('p', 'P-0001-a', todo);
  await pass(
    cfg((c) => (c.workers.claude_command = path.join(root, 'no-such-claude'))),
    false,
  );
  for (let i = 0; i < 50 && status('P-0001-a') !== 'blocked'; i++) await new Promise((r) => setTimeout(r, 100));
  assert.equal(status('P-0001-a'), 'blocked');
  assert.equal(find('P-0001-a').fm.blocked_reason, 'start_failed');
  removeRecord('builders', 'P-0001-a');
  sh(repo, 'worktree', 'remove', '--force', path.join(root, '.worktrees', 'P-0001-a'));
  sh(repo, 'branch', '-D', 'task/P-0001-a');
});

test('5. start_failed: startBuilder throwing blocks the task (pass path)', async () => {
  write('p', 'P-0001-a', `status: todo\nrepo: ${repo}\nbranch: task/P-0001-a`);
  // the worktree path exists as a plain file, so creating the worktree throws
  fs.mkdirSync(path.join(root, '.worktrees'), { recursive: true });
  fs.writeFileSync(path.join(root, '.worktrees', 'P-0001-a'), 'x');
  try {
    await pass(cfg(), false);
    assert.equal(status('P-0001-a'), 'blocked');
    assert.equal(find('P-0001-a').fm.blocked_reason, 'start_failed');
  } finally {
    fs.rmSync(path.join(root, '.worktrees', 'P-0001-a'), { force: true });
    try {
      sh(repo, 'branch', '-D', 'task/P-0001-a');
    } catch {
      /* none */
    }
  }
});

// ---- weekly usage guard (budget.weekly_usage_guard_pct) ----
const setUsage = (pct: number | null) => {
  const f = path.join(STATE, 'usage.json');
  if (pct == null) return fs.rmSync(f, { force: true });
  fs.writeFileSync(
    f,
    JSON.stringify({ at: Date.now(), limits: [{ kind: 'seven_day', percentUsed: pct, resetsAt: '' }] }),
  );
};
const guarded = (pct: number | null) =>
  cfg((c) => {
    c.budget.weekly_usage_guard_pct = pct;
    c.dispatcher.max_parallel_workers = 10;
  });

test('guard: off by default, high usage changes nothing', async () => {
  write('p', 'P-0001-a', todo);
  setUsage(99);
  const out = await dry(guarded(null));
  assert.ok(has(out, /P-0001-a: would start builder/), out.join('\n'));
  assert.ok(!has(out, /weekly usage guard/));
  setUsage(null);
});

test('guard: usage at or above the limit holds medium and low tasks, high and critical start', async () => {
  const { resetGuardState } = await import('../src/usage-guard.ts');
  resetGuardState();
  project('hi', 'high');
  project('crit', 'critical');
  project('lo', 'low');
  write('p', 'P-0001-a', todo);
  write('hi', 'H-0001-a', todo);
  write('crit', 'C-0001-a', todo);
  write('lo', 'L-0001-a', todo);
  setUsage(80);
  const out = await dry(guarded(80));
  assert.ok(has(out, /weekly usage guard: weekly usage 80% is at or above 80%/), out.join('\n'));
  assert.ok(has(out, /H-0001-a: would start builder/));
  assert.ok(has(out, /C-0001-a: would start builder/));
  assert.ok(!has(out, /P-0001-a: would start/));
  assert.ok(!has(out, /L-0001-a: would start/));
  // the log line is said once per change, not every pass
  assert.ok(!has(await dry(guarded(80)), /weekly usage guard/));
  // usage drops below the limit: one line, held tasks start again
  setUsage(79);
  const back = await dry(guarded(80));
  assert.ok(has(back, /weekly usage guard: usage is below the limit again/), back.join('\n'));
  assert.ok(has(back, /P-0001-a: would start builder/), back.join('\n'));
  assert.ok(has(back, /L-0001-a: would start builder/), back.join('\n'));
  setUsage(null);
});
