// Audit tasks: selection, the prompt, the parallelism limit and the outcomes, with a fake `claude`.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DEFAULTS } from '@software-factory/core';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-aud-'));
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
const { listTasks, STATE, readRecord, journalFile } = await import('../src/lib.ts');
const { runAgentCli } = await import('../src/agent-cli.ts');
const { auditorPrompt, isAuditTask } = await import('../src/agents/auditor.ts');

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
  c.auditor.model = 'opus';
  c.auditor.effort = 'high';
  over(c);
  return c;
};
const tasksDir = path.join(control, 'projects', 'p', 'tasks');
const write = (name: string, fm: string) =>
  fs.writeFileSync(path.join(tasksDir, `${name}.md`), `---\n${fm}\n---\n\n# ${name}\n\n## Log\n`);
const find = (name: string) => listTasks().find((t) => t.name === name)!;
const calls = () =>
  fs.existsSync(path.join(root, 'calls.txt')) ? fs.readFileSync(path.join(root, 'calls.txt'), 'utf8') : '';
const wtOf = (name: string) => path.join(root, '.worktrees', name);

beforeEach(() => {
  fs.rmSync(path.join(control, 'projects'), { recursive: true, force: true });
  fs.rmSync(STATE, { recursive: true, force: true });
  fs.rmSync(path.join(root, 'calls.txt'), { force: true });
  fs.mkdirSync(STATE, { recursive: true });
  fs.mkdirSync(tasksDir, { recursive: true });
  fs.writeFileSync(path.join(control, 'projects', 'p', 'project.md'), '---\nid: P\nstatus: active\n---\n# p\n');
});

const finish = (name: string, verb: string, ...args: string[]) => {
  const rec = readRecord('auditors', name) as { run: string };
  const res = runAgentCli(['auditor', verb, ...args], {
    env: {
      FACTORY_TASK: name,
      FACTORY_ROLE: 'auditor',
      FACTORY_RUN: rec.run,
      FACTORY_JOURNAL: journalFile(name),
    },
    stdin: () => '',
  });
  assert.equal(res.code, 0);
  // the run has ended: its process is gone
  fs.writeFileSync(path.join(STATE, 'auditors', `${name}.json`), JSON.stringify({ ...rec, pid: 2 ** 22 - 1 }));
};

test('an audit task starts an auditor in a detached worktree; a normal task starts a builder', async () => {
  write('P-0001-aud', `status: todo\nrepo: ${repo}\naudit: security`);
  write('P-0002-bld', `status: todo\nrepo: ${repo}`);
  const out = await pass(cfg(), false);
  assert.ok(
    out.some((l) => /P-0001-aud: starting auditor/.test(l)),
    out.join('\n'),
  );
  assert.ok(
    out.some((l) => /P-0002-bld: starting builder/.test(l)),
    out.join('\n'),
  );
  assert.ok(readRecord('auditors', 'P-0001-aud'));
  assert.equal(readRecord('builders', 'P-0001-aud'), null);
  assert.ok(readRecord('builders', 'P-0002-bld'));
  const a = find('P-0001-aud');
  assert.equal(a.fm.status, 'doing');
  assert.equal(a.fm.branch, undefined);
  assert.equal(sh(repo, 'branch', '--list', 'task/P-0001-aud'), '');
  const line = calls()
    .split('\n')
    .find((l) => l.startsWith(wtOf('P-0001-aud')));
  assert.ok(line, calls());
  assert.match(line as string, /--model opus/);
  assert.match(line as string, /--effort high/);
  assert.equal(sh(wtOf('P-0001-aud'), 'rev-parse', '--abbrev-ref', 'HEAD'), 'HEAD'); // detached
  assert.equal(sh(repo, 'status', '--porcelain'), '');
});

test('a ready audit task is never picked by a builder, even with the auditor slot full', async () => {
  write('P-0001-a', `status: todo\nrepo: ${repo}\naudit: security`);
  write('P-0002-b', `status: todo\nrepo: ${repo}\naudit: security`);
  const out = await pass(cfg(), false); // max_parallel_auditors defaults to 1
  assert.ok(
    out.some((l) => /P-0001-a: starting auditor/.test(l)),
    out.join('\n'),
  );
  assert.ok(
    out.some((l) => /P-0002-b: eligible, waiting for an auditor slot/.test(l)),
    out.join('\n'),
  );
  assert.equal(find('P-0002-b').fm.status, 'todo');
  assert.equal(readRecord('builders', 'P-0002-b'), null);
  const again = await pass(cfg(), false);
  assert.ok(again.some((l) => /P-0002-b: eligible, waiting for an auditor slot/.test(l)));
  const more = await pass(
    cfg((c) => (c.auditor.max_parallel_auditors = 2)),
    false,
  );
  assert.ok(
    more.some((l) => /P-0002-b: starting auditor/.test(l)),
    more.join('\n'),
  );
});

test('the overall agent limit holds an auditor too', async () => {
  write('P-0001-a', `status: todo\nrepo: ${repo}\naudit: security`);
  const out = await pass(
    cfg((c) => (c.dispatcher.max_parallel_workers = 0)),
    false,
  );
  assert.ok(
    out.some((l) => /P-0001-a: eligible, waiting for a free agent slot/.test(l)),
    out.join('\n'),
  );
});

test('the prompt names the task, the lens rules and the reporting command, and forbids changes', () => {
  const t =
    find('P-0001-a') ??
    ({
      name: 'P-0001-a',
      file: '/x/P-0001-a.md',
      fm: { audit: 'security' },
    } as never);
  const p = auditorPrompt({ ...t, fm: { audit: 'security' } } as never, cfg(), '/wt/x');
  assert.match(p, /\/x\/P-0001-a\.md|Your task file is/);
  assert.match(p, /lenses\/security\.md/);
  assert.match(p, /sf-auditor result/);
  assert.match(p, /sf-auditor blocked/);
  assert.match(p, /do not commit/);
  assert.match(p, /do not push/);
  assert.match(p, /No branch or pull request/);
  assert.ok(isAuditTask({ fm: { audit: 'security', repo: 'r' } } as never));
  assert.ok(!isAuditTask({ fm: { repo: 'r' } } as never));
});

test('an auditor that reports a result ends the task done, with no PR, and the worktree is removed', async () => {
  write('P-0001-a', `status: todo\nrepo: ${repo}\naudit: security`);
  await pass(cfg(), false);
  finish('P-0001-a', 'result', '--summary', 'covered everything, nothing found');
  await pass(cfg(), false);
  const t = find('P-0001-a');
  assert.equal(t.fm.status, 'done');
  assert.equal(t.fm.pr, undefined);
  assert.equal(readRecord('auditors', 'P-0001-a'), null);
  assert.ok(!fs.existsSync(wtOf('P-0001-a')));
  assert.ok(!sh(repo, 'worktree', 'list').includes('/P-0001-a '), sh(repo, 'worktree', 'list'));
  assert.equal(sh(repo, 'status', '--porcelain'), '');
});

test('an auditor that reports blocked ends the task blocked with the reason', async () => {
  write('P-0001-a', `status: todo\nrepo: ${repo}\naudit: security`);
  await pass(cfg(), false);
  finish('P-0001-a', 'blocked', '--reason', 'cannot read the repo');
  await pass(cfg(), false);
  const t = find('P-0001-a');
  assert.equal(t.fm.status, 'blocked');
  assert.match(String(t.fm.blocked_detail), /cannot read the repo/);
});

const kill = (name: string, patch: object = {}) => {
  const rec = readRecord('auditors', name) as object;
  fs.writeFileSync(
    path.join(STATE, 'auditors', `${name}.json`),
    JSON.stringify({ ...rec, pid: 2 ** 22 - 1, ...patch }),
  );
};
const eventsOf = (type: string) =>
  (fs.existsSync(path.join(STATE, 'events.jsonl')) ? fs.readFileSync(path.join(STATE, 'events.jsonl'), 'utf8') : '')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l))
    .filter((e) => e.type === type);

test('an auditor that ends without reporting blocks the task once retries are used up', async () => {
  write('P-0001-a', `status: todo\nrepo: ${repo}\naudit: security`);
  const noRetry = cfg((c) => (c.recovery.max_retries = 0));
  await pass(noRetry, false);
  kill('P-0001-a');
  await pass(noRetry, false);
  const t = find('P-0001-a');
  assert.equal(t.fm.status, 'blocked');
  assert.equal(t.fm.blocked_reason, 'auditor_failed');
  assert.equal(readRecord('auditors', 'P-0001-a'), null);
  assert.equal(eventsOf('auditor_finished').length, 1);
});

test('a crashed auditor is retried with a backoff, a limited number of times', async () => {
  write('P-0001-a', `status: todo\nrepo: ${repo}\naudit: security`);
  const c1 = cfg((c) => (c.recovery.max_retries = 1));
  await pass(c1, false);
  kill('P-0001-a');
  await pass(c1, false);
  let t = find('P-0001-a');
  assert.equal(t.fm.status, 'todo');
  assert.equal(t.fm.retries, 1);
  assert.ok(Number(t.fm.retry_after) > Date.now());
  assert.equal(eventsOf('auditor_retry').length, 1);
  // after the backoff it runs again, and a second crash blocks
  fs.writeFileSync(t.file, fs.readFileSync(t.file, 'utf8').replace(/retry_after: \d+/, 'retry_after: 1'));
  await pass(c1, false);
  assert.equal(find('P-0001-a').fm.status, 'doing');
  kill('P-0001-a');
  await pass(c1, false);
  t = find('P-0001-a');
  assert.equal(t.fm.status, 'blocked');
  assert.match(String(t.fm.blocked_detail), /1 of 1 retries used/);
});

test('an auditor past its time limit is stopped and the task blocked as a timeout', async () => {
  write('P-0001-a', `status: todo\nrepo: ${repo}\naudit: security`);
  await pass(cfg(), false);
  const rec = readRecord('auditors', 'P-0001-a') as { started: number };
  const live = cfg((c) => (c.auditor.max_minutes = 1));
  // within the limit: left alone
  await pass(live, false);
  assert.equal(find('P-0001-a').fm.status, 'doing');
  fs.writeFileSync(
    path.join(STATE, 'auditors', 'P-0001-a.json'),
    JSON.stringify({ ...rec, started: Date.now() - 2 * 60e3 }),
  );
  await pass(live, false);
  const t = find('P-0001-a');
  assert.equal(t.fm.status, 'blocked');
  assert.equal(t.fm.blocked_reason, 'auditor_timeout');
  assert.match(String(t.fm.blocked_detail), /max_minutes/);
  assert.equal(readRecord('auditors', 'P-0001-a'), null);
  assert.equal(eventsOf('auditor_timeout').length, 1);
  assert.equal(eventsOf('auditor_finished')[0].timed_out, true);
  assert.equal(eventsOf('auditor_started').length, 1);
});

test('a restart recovers a running audit; findings reported before it are kept once, not duplicated', async () => {
  write('P-0001-a', `status: todo\nrepo: ${repo}\naudit: security`);
  await pass(cfg(), false);
  const rec = readRecord('auditors', 'P-0001-a') as { run: string };
  const say = (verb: string, ...args: string[]) =>
    runAgentCli(['auditor', verb, ...args], {
      env: {
        FACTORY_TASK: 'P-0001-a',
        FACTORY_ROLE: 'auditor',
        FACTORY_RUN: rec.run,
        FACTORY_JOURNAL: journalFile('P-0001-a'),
      },
      stdin: () => '',
    });
  assert.equal(say('finding', '--severity', 'high', '--file', 'f.txt', '--evidence', 'one', '--fix', 'two').code, 0);
  // a pass after the "restart" finds the record, the auditor still alive: nothing changes
  await pass(cfg(), false);
  assert.equal(find('P-0001-a').fm.status, 'doing');
  // the process dies; the next passes collect it, apply the journal once and retry
  kill('P-0001-a');
  await pass(cfg(), false);
  await pass(cfg(), false);
  const body = fs.readFileSync(find('P-0001-a').file, 'utf8');
  assert.equal((body.match(/### Run /g) ?? []).length, 1, body);
  assert.equal((body.match(/f\.txt/g) ?? []).length, 1, body);
});

test('auditor spend counts towards the project budget and stops new audits', async () => {
  fs.writeFileSync(
    path.join(control, 'projects', 'p', 'project.md'),
    '---\nid: P\nstatus: active\nmax_usd: 1\n---\n# p\n',
  );
  write('P-0001-a', `status: todo\nrepo: ${repo}\naudit: security`);
  fs.appendFileSync(
    path.join(STATE, 'events.jsonl'),
    JSON.stringify({
      t: Date.now(),
      type: 'auditor_finished',
      task: 'P-0000-old',
      usage: { in: 10, out: 10, cache_read: 0, cache_create: 0, cost_usd: 5 },
    }) + '\n',
  );
  write('P-0000-old', 'status: done');
  const out = await pass(cfg(), false);
  assert.ok(
    out.some((l) => /dollar budget reached/.test(l)),
    out.join('\n'),
  );
  assert.equal(readRecord('auditors', 'P-0001-a'), null);
  assert.equal(find('P-0001-a').fm.status, 'todo');
});

test('an unknown lens blocks the task and starts nothing', async () => {
  write('P-0001-a', `status: todo\nrepo: ${repo}\naudit: nonsense`);
  await pass(cfg(), false);
  assert.equal(find('P-0001-a').fm.status, 'blocked');
  assert.equal(readRecord('auditors', 'P-0001-a'), null);
  assert.equal(calls(), '');
});
