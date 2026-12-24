import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DEFAULTS, loadConfig } from '@software-factory/core';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-human-'));
fs.mkdirSync(path.join(root, '.git'));
const control = path.join(root, 'control');
const tasksDir = path.join(control, 'projects/p/tasks');
fs.mkdirSync(tasksDir, { recursive: true });
fs.mkdirSync(path.join(control, '.dispatcher'), { recursive: true });
fs.writeFileSync(
  path.join(control, 'projects/p/project.md'),
  '---\nid: P\nstatus: active\npriority: medium\n---\n# p\n',
);
process.env.FACTORY_CONTROL = control;
const bin = path.join(root, 'bin');
fs.mkdirSync(bin);
const started = path.join(root, 'claude.started');
fs.writeFileSync(path.join(bin, 'claude'), `#!/bin/sh\necho "$@" >> ${started}\nsleep 5\n`, { mode: 0o755 });

const { pass } = await import('../src/pass.ts');
const { collectHumanChecks, doneHumanTask, checkRefusal, runCheck } = await import('../src/human.ts');
const { listTasks, readTask } = await import('../src/lib.ts');
const { compute, render } = await import('../src/metrics.ts');
const { markDone, taskDetail, buildView } = await import('../src/view.ts');
const { doneProject } = await import('../src/projects.ts');

const cfg = () => {
  const c = structuredClone(DEFAULTS) as any;
  c.workers.claude_command = path.join(bin, 'claude');
  c.scheduler.scout = true;
  c.human.check_allow.push('echo', 'sleep', 'touch'); // test-only probes
  return c;
};
const write = (name: string, fm: string) =>
  fs.writeFileSync(path.join(tasksDir, `${name}.md`), `---\n${fm}\n---\n\n# ${name}\n\n## Log\n`);
const status = (name: string) => String(listTasks().find((t) => t.name === name)!.fm.status);
const act = Object.assign((f: () => void) => f(), { dry: false });
const checks = path.join(control, '.dispatcher/human-checks.json');

test('a human task starts no agent, takes no slot and its dependents wait', async () => {
  write('P-0001-token', 'status: todo\nassignee: human\ntouches: [src/]');
  write('P-0002-after', 'status: todo\ndepends_on: [P-0001]');
  write('P-0003-free', `status: todo\nrepo: ${root}\ntouches: [src/]\noverlap: off`);
  const c = cfg();
  c.dispatcher.max_parallel_workers = 1;
  const out = await pass(c, true);
  assert.ok(!out.some((l) => l.startsWith('P-0001-token') && /scout|builder/.test(l)), out.join('\n'));
  assert.ok(!out.some((l) => l.startsWith('P-0002-after') && /starting|would start/.test(l)));
  assert.ok(
    out.some((l) => l.startsWith('P-0003-free') && l.includes('would start builder')),
    `the only slot is free for another task:\n${out.join('\n')}`,
  );
  assert.equal(fs.existsSync(started), false);
  assert.equal(status('P-0001-token'), 'todo');
  for (const n of ['P-0001-token', 'P-0002-after', 'P-0003-free']) fs.rmSync(path.join(tasksDir, `${n}.md`));
});

test('a passing check completes the task, failing or timed-out ones do not', async () => {
  const c = cfg();
  c.human.check_timeout_seconds = 1;
  write('P-0010-ok', 'status: todo\nassignee: human\ncheck: echo all good');
  write('P-0011-fail', 'status: todo\nassignee: human\ncheck: test -n ""');
  write('P-0012-slow', 'status: todo\nassignee: human\ncheck: sleep 5');
  write('P-0013-blocked-dep', 'status: todo\nassignee: human\ndepends_on: [P-0011]\ncheck: test -z ""');
  const said: string[] = [];
  await collectHumanChecks(c, (m) => said.push(m), act);
  assert.equal(status('P-0010-ok'), 'done');
  assert.match(fs.readFileSync(path.join(tasksDir, 'P-0010-ok.md'), 'utf8'), /check passed, done: all good/);
  assert.equal(status('P-0011-fail'), 'todo');
  assert.equal(status('P-0012-slow'), 'todo');
  assert.equal(status('P-0013-blocked-dep'), 'todo'); // dependency not met: not even checked
  assert.equal(said.filter((l) => l.startsWith('human check not yet passing')).length, 1);
  assert.match(said.join('\n'), /timed out/);
  // rate limit: a second run within a minute does not run the checks again
  fs.writeFileSync(
    path.join(tasksDir, 'P-0011-fail.md'),
    fs.readFileSync(path.join(tasksDir, 'P-0011-fail.md'), 'utf8').replace('check: test -n ""', 'check: test -z ""'),
  );
  await collectHumanChecks(c, () => {}, act);
  assert.equal(status('P-0011-fail'), 'todo');
  const last = JSON.parse(fs.readFileSync(checks, 'utf8'));
  last['P-0011-fail'] = 0;
  fs.writeFileSync(checks, JSON.stringify(last));
  await collectHumanChecks(c, () => {}, act);
  assert.equal(status('P-0011-fail'), 'done');
});

test('a check runs in the factory folder without inherited secrets', async () => {
  process.env.SF_TEST_SECRET = 'hunter2';
  write('P-0021-cwd', 'status: todo\nassignee: human\ncheck: test -f projects/p/project.md');
  await collectHumanChecks(cfg(), () => {}, act);
  // printenv exits 1 when the variable is not in the check's environment
  assert.equal((await runCheck('printenv SF_TEST_SECRET', 5, [...DEFAULTS.human.check_allow, 'printenv'])).ok, false);
  assert.equal(status('P-0021-cwd'), 'done');
  delete process.env.SF_TEST_SECRET;
});

test('task done closes a human task and refuses an agent task or a finished one', async () => {
  write('P-0030-human', 'status: todo\nassignee: human');
  write('P-0031-agent', 'status: todo');
  assert.match(doneHumanTask('P-0030-human'), /done/);
  assert.equal(status('P-0030-human'), 'done');
  assert.match(fs.readFileSync(path.join(tasksDir, 'P-0030-human.md'), 'utf8'), /done by the human/);
  assert.throws(() => doneHumanTask('P-0030-human'), /already done/);
  assert.throws(() => doneHumanTask('P-0031-agent'), /not a human task/);
  assert.equal(status('P-0031-agent'), 'todo');
  const cli = path.join(import.meta.dirname, '../src/dispatch.ts');
  write('P-0032-cli', 'status: todo\nassignee: human');
  execFileSync('node', [cli, 'task', 'done', 'P-0032-cli'], { env: { ...process.env, FACTORY_CONTROL: control } });
  assert.equal(status('P-0032-cli'), 'done');
});

test('project done refuses while a human task is open', async () => {
  write('P-0040-open', 'status: todo\nassignee: human');
  assert.throws(() => doneProject('p'), /P-0040-open/);
});

test('metrics list human tasks but leave them out of agent figures', async () => {
  for (const f of fs.readdirSync(tasksDir)) fs.rmSync(path.join(tasksDir, f));
  write('P-0050-agent', 'status: done');
  write('P-0051-human', 'status: done\nassignee: human');
  const T = Date.parse('2026-01-01T00:00:00Z');
  const ev = (min: number, type: string, task: string, d: object = {}) => ({
    t: T + min * 6e4,
    at: new Date(T + min * 6e4).toISOString(),
    type,
    task,
    ...d,
  });
  fs.writeFileSync(
    path.join(control, '.dispatcher/events.jsonl'),
    [
      ev(0, 'eligible', 'P-0050-agent'),
      ev(1, 'builder_started', 'P-0050-agent'),
      ev(5, 'done', 'P-0050-agent'),
      ev(0, 'eligible', 'P-0051-human'),
      ev(90, 'sent_back', 'P-0051-human', { reason: 'review' }),
      ev(120, 'done', 'P-0051-human'),
    ]
      .map((e) => JSON.stringify(e))
      .join('\n') + '\n',
  );
  const m = compute();
  const h = m.rows.find((r) => r.task === 'P-0051-human')!;
  assert.equal(h.human, true);
  assert.equal(h.lead_ms, 120 * 6e4); // its wait is listed
  assert.equal(m.summary.done, 2);
  assert.equal(m.summary.rework_rounds, 0);
  assert.equal(m.summary.first_pass_rate, 1);
  assert.equal(m.summary.avg_lead_ms, 5 * 6e4);
  assert.match(render(m), /P-0051-human \| P \| done \(human\)/);
});

test('a todo task whose repo is missing becomes blocked with the fix in the Log', async () => {
  write('P-0009-missing', 'status: todo\nrepo: nonexistent');
  const out = await pass(cfg(), false);
  assert.ok(
    out.some((l) => l.startsWith('P-0009-missing') && l.includes('-> blocked') && l.includes('nonexistent')),
    out.join('\n'),
  );
  assert.equal(status('P-0009-missing'), 'blocked');
  assert.match(fs.readFileSync(path.join(tasksDir, 'P-0009-missing.md'), 'utf8'), /\.repos\/nonexistent.*clone/);
  fs.rmSync(path.join(tasksDir, 'P-0009-missing.md'));
});

test('a check does not run while its project is paused, and runs once it is active', async () => {
  const pm = path.join(control, 'projects/p/project.md');
  const active = fs.readFileSync(pm, 'utf8');
  fs.writeFileSync(pm, active.replace('status: active', 'status: paused'));
  const marker = path.join(root, 'check.ran');
  write('P-0040-paused', `status: todo\nassignee: human\ncheck: touch ${marker}`);
  const said: string[] = [];
  await collectHumanChecks(cfg(), (m) => said.push(m), act);
  assert.equal(fs.existsSync(marker), false);
  assert.equal(status('P-0040-paused'), 'todo');
  assert.match(said.join('\n'), /P-0040-paused.*active|waits for its project/);
  fs.writeFileSync(pm, active);
  await collectHumanChecks(cfg(), () => {}, act);
  assert.equal(fs.existsSync(marker), true);
  assert.equal(status('P-0040-paused'), 'done');
});

test('sidebar DONE: view action and the data behind the button', async () => {
  const file = (n: string) => path.join(tasksDir, `${n}.md`);
  write('P-0060-dep', 'status: todo');
  write('P-0061-human', 'status: todo\nassignee: human\ndepends_on: [P-0060]\ncheck: test -n ""');
  write('P-0062-agent', 'status: todo');
  write('P-0063-fin', 'status: done\nassignee: human');
  fs.writeFileSync(
    path.join(control, '.dispatcher/human-check-results.json'),
    JSON.stringify({ 'P-0061-human': 'no token yet' }),
  );
  const d = (n: string) => taskDetail(n) as any;
  // dependencies not done: no button, refused, file untouched
  const before = fs.readFileSync(file('P-0061-human'), 'utf8');
  assert.equal(d('P-0061-human').canDone, false);
  assert.match(markDone('P-0061-human'), /not your turn/);
  assert.equal(fs.readFileSync(file('P-0061-human'), 'utf8'), before);
  // agent and finished tasks: no button, refused, untouched
  for (const [n, re] of [
    ['P-0062-agent', /not a human task/],
    ['P-0063-fin', /already done/],
  ] as const) {
    const b = fs.readFileSync(file(n), 'utf8');
    assert.equal(d(n).canDone, false);
    assert.match(markDone(n), re);
    assert.equal(fs.readFileSync(file(n), 'utf8'), b);
  }
  // dependencies done: button with the failing check's output
  write('P-0060-dep', 'status: done');
  assert.equal(d('P-0061-human').canDone, true);
  assert.equal(d('P-0061-human').checkFailing, 'no token yet');
  assert.match(markDone('P-0061-human'), /done/);
  assert.equal(status('P-0061-human'), 'done');
  assert.match(fs.readFileSync(file('P-0061-human'), 'utf8'), /done by the human/);
  assert.equal(d('P-0061-human').canDone, false);
});

test('checkRefusal: allowed probes pass, writes, chains and substitutions are refused', async () => {
  const allow = DEFAULTS.human.check_allow;
  for (const ok of [
    'gh api repos/o/r/pages',
    "gh api repos/o/r/pages --jq '.a | .b'",
    'gh api repos/o/r/pages -H "Accept: x"',
    './probe.sh a b',
    'gh repo view o/r',
    'gh run list --limit 1',
    'git ls-remote origin',
    'test -f x',
    '[ -f x ]',
    'curl -fsS https://example.com',
    'dig example.com',
    'nslookup example.com',
  ])
    assert.equal(checkRefusal(ok, allow), null, ok);
  for (const bad of [
    'rm -rf /',
    'test -f x; rm y',
    'test -f x && rm y',
    'test -f x || rm y',
    'test "$(rm y)" = a',
    'test `rm y`',
    'test -f x > out',
    'gh api x | sh',
    'gh api x | jq .a',
    'curl -fsS https://x {-o,/tmp/pwn}',
    'git ls-remote {--upload-pack=touch,/tmp/p} .',
    'gh api x {-X,DELETE}',
    'curl -fsS https://x *',
    'curl -fsS https://x?a=b',
    'test -f ~/x',
    'test -f x #c',
    'test ! -f x',
    'curl -fsS --header=@/etc/passwd https://x',
    'curl -fsS "-o" f https://x',
    'curl -fsS https://x "unterminated',
    './../probe.sh',
    '/bin/sh -c id',
    'gh api -X DELETE repos/o/r',
    'gh api -XDELETE repos/o/r',
    'gh api graphql -fquery=x',
    'gh api "-X" DELETE repos/o/r',
    "gh api '-X' DELETE repos/o/r",
    'gh api --input=f repos/o/r',
    'curl -fsS -ofile https://x',
    'curl -fsS -D f https://x',
    'curl -fsS -XPOST https://x',
    'curl -fsS -c jar https://x',
    'curl -fsS -F a=@f https://x',
    'curl -fsS --json {} https://x',
    'curl -fsS -K cfg https://x',
    'curl -fsS file:///etc/passwd',
    'git ls-remote --upload-pack=touch /tmp/pwn .',
    'git ls-remote --exec=x .',
    'git ls-remote ext::sh',
    'dig -f file',
    'curl -fsS https://x \\-o /tmp/pwn',
    'gh api x \\-XDELETE',
    'git ls-remote \\--upload-pack=touch .',
    'curl -fsS https://x ${E}-o f',
    "curl -fsS -H '@/etc/passwd' https://x",
    'curl -fsS -H @f https://x',
    'curl -fsS https://x -o f',
    'test -f x &',
    'test -f x\nrm y',
    'digx example.com',
    '',
  ])
    assert.notEqual(checkRefusal(bad, allow), null, bad);
});

test('a refused check never runs, is logged once and shows in NEEDS YOU', async () => {
  for (const f of fs.readdirSync(tasksDir)) fs.rmSync(path.join(tasksDir, f));
  const marker = path.join(root, 'refused.ran');
  write('P-0070-rm', `status: todo\nassignee: human\ncheck: touch ${marker}; rm -f ${marker}`);
  write('P-0071-sub', `status: todo\nassignee: human\ncheck: test "$(touch ${marker})" = ""`);
  fs.rmSync(path.join(control, '.dispatcher/human-checks.json'), { force: true });
  const said: string[] = [];
  await collectHumanChecks(cfg(), (m) => said.push(m), act);
  await collectHumanChecks(cfg(), (m) => said.push(m), act);
  assert.equal(fs.existsSync(marker), false);
  for (const n of ['P-0070-rm', 'P-0071-sub']) {
    assert.equal(status(n), 'todo');
    const log = fs.readFileSync(path.join(tasksDir, `${n}.md`), 'utf8');
    assert.equal(log.match(/check not run/g)?.length, 1, log);
  }
  assert.equal(said.filter((l) => l.includes('check not run')).length, 2);
  const line = buildView(Date.now()).attention.find((a: string) => a.startsWith('P-0070'));
  assert.match(String(line), /check not allowed: close it with \/sf:task:done/);
});

test('loadConfig: a block list or scalar for human.check_allow falls back to the defaults with a warning', async () => {
  const f = path.join(root, 'bad-config.yml');
  for (const body of ['human:\n  check_allow:\n    - gh api\n', 'human:\n  check_allow: gh api\n']) {
    fs.writeFileSync(f, body);
    const c = loadConfig(f);
    assert.deepEqual(c.human.check_allow, DEFAULTS.human.check_allow);
    assert.ok(c.warnings.some((w: string) => w.includes('check_allow')));
  }
  fs.writeFileSync(f, 'human:\n  check_allow: [gh api, "test "]\n');
  assert.deepEqual(loadConfig(f).human.check_allow, ['gh api', 'test ']);
});
