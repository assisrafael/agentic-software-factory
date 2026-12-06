// The role CLIs end to end on the dispatcher side: a builder and a reviewer that only call their CLI, the
// refusals between roles, and the backstop that reverts a direct edit of the task file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const control = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-rc-'));
process.env.FACTORY_CONTROL = control;
const lib = await import('../src/lib.ts');
const { runAgentCli } = await import('../src/agent-cli.ts');
const { roleBin } = await import('../src/agents/run.ts');

const SHA = 'b'.repeat(40);
const tasks = path.join(control, 'projects', 'p', 'tasks');
fs.mkdirSync(tasks, { recursive: true });
fs.writeFileSync(
  path.join(control, 'projects', 'p', 'project.md'),
  '---\nstatus: active\nname: P\nid: P\n---\n\n# P\n',
);
let n = 0;
const mkTask = (extra = '') => {
  const name = `P-010${++n}-t`;
  const file = path.join(tasks, `${name}.md`);
  fs.writeFileSync(file, `---\nstatus: doing\n${extra}updated: x\n---\n\n# T\n\n## Log\n\n- 2026-01-01 00:00 start\n`);
  return { name, file };
};
const cli = (name: string, role: string, run: string, argv: string[]) =>
  runAgentCli([role, ...argv], {
    env: { FACTORY_TASK: name, FACTORY_ROLE: role, FACTORY_RUN: run, FACTORY_JOURNAL: lib.journalFile(name) },
    stdin: () => '',
  });
const record = (kind: string, name: string, rec: Record<string, unknown>) => {
  fs.mkdirSync(path.join(lib.STATE, kind), { recursive: true });
  fs.writeFileSync(lib.recordFile(kind, name), JSON.stringify(rec));
};

test('a builder that only calls sf-builder moves its task to review with the Result (an old --pr is ignored)', () => {
  const { name, file } = mkTask('repo: .\n');
  record('builders', name, { run: 'b1', pid: 1 });
  lib.snapshotTask(name);
  assert.equal(cli(name, 'builder', 'b1', ['log', 'working']).code, 0);
  const r = cli(name, 'builder', 'b1', ['result', '--summary', 'did it', '--pr', 'https://x/pr/1']);
  assert.equal(r.code, 0);
  lib.restoreAgentEdits(() => {});
  lib.consolidateJournals(() => {});
  const t = fs.readFileSync(file, 'utf8');
  assert.match(t, /^status: review$/m);
  assert.doesNotMatch(t, /^pr:/m);
  assert.match(t, /## Result\n\ndid it\n/);
  assert.doesNotMatch(t, /PR: /);
});

test('a task without a repo ends done', () => {
  const { name, file } = mkTask();
  record('builders', name, { run: 'b2', pid: 1 });
  cli(name, 'builder', 'b2', ['result', '--summary', 'out']);
  lib.consolidateJournals(() => {});
  assert.match(fs.readFileSync(file, 'utf8'), /^status: done$/m);
});

test("a reviewer's verdict sets review_verdict and its findings land in ## Review", () => {
  const { name, file } = mkTask('status_note: x\n');
  record('reviewers', name, { run: 'r1', sha: SHA, round: 2, pid: 1 });
  assert.equal(
    cli(name, 'reviewer', 'r1', ['finding', '--severity', 'must-fix', '--file', 'a.ts', '--line', '3', '--text', 'bug'])
      .code,
    0,
  );
  assert.equal(cli(name, 'reviewer', 'r1', ['verdict', '--verdict', 'changes_requested', '--sha', SHA]).code, 0);
  lib.consolidateJournals(() => {});
  const t = fs.readFileSync(file, 'utf8');
  assert.match(t, /^review_verdict: changes_requested$/m);
  assert.match(
    t,
    /## Review\n\n### Round 2 .*\n\n- \*\*must-fix\*\* `a.ts:3` bug\n\n\*\*Verdict: changes_requested\*\*/,
  );
  assert.equal(t.match(/### Round/g)?.length, 1);
});

test('each role CLI refuses the verbs of another role', () => {
  const { name } = mkTask();
  assert.equal(cli(name, 'reviewer', 'x', ['result', '--summary', 's']).code, 2);
  assert.equal(cli(name, 'builder', 'x', ['verdict', '--verdict', 'approved', '--sha', SHA]).code, 2);
  assert.equal(cli(name, 'resolver', 'x', ['result', '--summary', 's']).code, 2);
});

test('a direct edit of the task file by an agent is reverted and logged', () => {
  const { name, file } = mkTask();
  record('builders', name, { run: 'b3', pid: 1 });
  lib.snapshotTask(name);
  lib.appendLog(file, 'dispatcher wrote this'); // a factory write keeps the snapshot current
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('status: doing', 'status: done\npr: evil'));
  lib.restoreAgentEdits(() => {});
  const t = fs.readFileSync(file, 'utf8');
  assert.match(t, /^status: doing$/m);
  assert.doesNotMatch(t, /evil/);
  assert.match(t, /dispatcher wrote this/);
  assert.match(t, /reverted a direct edit .*status, pr/);
});

test('an in-flight agent from before the journal (no run in its record) still completes the old way', () => {
  const { name, file } = mkTask();
  record('builders', name, { pid: 1 });
  lib.snapshotTask(name);
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('status: doing', 'status: review'));
  lib.restoreAgentEdits(() => {});
  assert.match(fs.readFileSync(file, 'utf8'), /^status: review$/m);
});

test('the role launchers exist on a PATH folder in the state dir', () => {
  const dir = roleBin();
  for (const r of ['builder', 'reviewer', 'resolver']) {
    assert.ok(fs.statSync(path.join(dir, `sf-${r}`)).mode & 0o100);
    assert.match(fs.readFileSync(path.join(dir, `sf-${r}`), 'utf8'), new RegExp(`sf-${r}\\.mjs`));
  }
});

// ---- the auditor: finding, log, assumption, decision, result, blocked
const FIND = [
  'finding',
  '--severity',
  'high',
  '--file',
  'src/a.ts',
  '--line',
  '12',
  '--evidence',
  'input reaches exec',
  '--fix',
  'use execFile',
];

test('an auditor reports every verb and the dispatcher records them as Log, Findings and Result (to review with findings)', () => {
  const { name, file } = mkTask('repo: .\n');
  record('auditors', name, { run: 'a1', pid: 1, lens: 'security' });
  lib.snapshotTask(name);
  for (const argv of [
    ['log', 'reading'],
    ['assumption', 'a thing'],
    ['decision', 'chose x'],
    FIND,
    ['finding', '--severity', 'low', '--file', 'README.md', '--evidence', 'stale', '--fix', 'drop it'],
  ])
    assert.equal(cli(name, 'auditor', 'a1', argv).code, 0, argv.join(' '));
  assert.equal(cli(name, 'auditor', 'a1', ['result', '--summary', 'two findings']).code, 0);
  lib.restoreAgentEdits(() => {});
  lib.consolidateJournals(() => {});
  const t = fs.readFileSync(file, 'utf8');
  assert.match(t, /^status: review$/m); // findings go to a reviewer for validation before the task is done
  assert.match(t, /assumption: a thing/);
  assert.match(t, /decision: chose x/);
  assert.match(t, /## Result\n\nAudit \(security\): 2 findings[^\n]*\n(?:- [^\n]*\n)+\ntwo findings\n/);
  assert.match(
    t,
    /## Findings\n\n### Run 1 \(.*\) - security\n- high `src\/a\.ts:12`\n {2}- evidence: input reaches exec\n {2}- fix: use execFile\n {2}- validation: pending\n- low `README\.md`/,
  );
});

test('an auditor can block its task', () => {
  const { name, file } = mkTask('repo: .\n');
  record('auditors', name, { run: 'a2', pid: 1 });
  assert.equal(cli(name, 'auditor', 'a2', ['blocked', '--reason', 'no access']).code, 0);
  lib.consolidateJournals(() => {});
  assert.match(fs.readFileSync(file, 'utf8'), /^status: blocked$/m);
});

test('an auditor finding with no evidence, no fix, no file or an unknown severity is refused', () => {
  const { name } = mkTask('repo: .\n');
  const without = (flag: string) => {
    const a = [...FIND];
    const i = a.indexOf(flag);
    a.splice(i, 2);
    return a;
  };
  for (const flag of ['--evidence', '--fix', '--file', '--severity']) {
    const r = cli(name, 'auditor', 'a3', without(flag));
    assert.equal(r.code, 2, flag);
    assert.match(r.out, new RegExp(`finding needs ${flag.slice(2)}`));
  }
  const bad = cli(name, 'auditor', 'a3', [
    'finding',
    '--severity',
    'must-fix',
    '--file',
    'a',
    '--evidence',
    'e',
    '--fix',
    'f',
  ]);
  assert.equal(bad.code, 2);
  assert.match(bad.out, /severity must be critical\|high\|medium\|low\|info/);
  assert.equal(
    cli(name, 'auditor', 'a3', ['finding', '--severity', 'low', '--file', 'a`b', '--evidence', 'e', '--fix', 'f']).code,
    2,
  );
  assert.equal(cli(name, 'auditor', 'a3', ['verdict', '--verdict', 'approved', '--sha', SHA]).code, 2);
});

test('a secret-shaped value in a finding is scrubbed before it is journaled', () => {
  const { name, file } = mkTask('repo: .\n');
  record('auditors', name, { run: 'a4', pid: 1 });
  const secret = 'ghp_' + 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8';
  const r = cli(name, 'auditor', 'a4', [
    'finding',
    '--severity',
    'high',
    '--file',
    'src/a.ts',
    '--evidence',
    `token ${secret} in source`,
    '--fix',
    'rotate it',
  ]);
  assert.equal(r.code, 0);
  assert.ok(!fs.readFileSync(lib.journalFile(name), 'utf8').includes(secret));
  lib.consolidateJournals(() => {});
  const t = fs.readFileSync(file, 'utf8');
  assert.ok(!t.includes(secret));
  assert.match(t, /## Findings/);
});

test('other roles cannot use the auditor verbs and an auditor cannot write a reviewer finding', () => {
  const { name } = mkTask('repo: .\n');
  assert.equal(cli(name, 'builder', 'b9', FIND).code, 2);
  assert.equal(cli(name, 'reviewer', 'r9', FIND).code, 2);
  assert.equal(cli(name, 'auditor', 'a5', ['verdict', '--verdict', 'approved', '--sha', SHA]).code, 2);
});
