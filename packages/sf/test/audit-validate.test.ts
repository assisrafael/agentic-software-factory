// Findings validation: an audit task with findings goes to a reviewer, which validates each one, with a fake `claude`.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DEFAULTS } from '@software-factory/core';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-audval-'));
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
const { findingsReviewPrompt } = await import('../src/agents/reviewer.ts');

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
    env: { FACTORY_TASK: name, FACTORY_ROLE: 'auditor', FACTORY_RUN: rec.run, FACTORY_JOURNAL: journalFile(name) },
    stdin: () => '',
  });
  assert.equal(res.code, 0);
  // the run has ended: its process is gone
  fs.writeFileSync(path.join(STATE, 'auditors', `${name}.json`), JSON.stringify({ ...rec, pid: 2 ** 22 - 1 }));
};

const FINDING = ['--severity', 'high', '--file', 'f.txt', '--line', '1', '--evidence', 'bad', '--fix', 'good'];

const asRun = (kind: string, role: string, name: string, verb: string, ...args: string[]) => {
  const rec = readRecord(kind, name) as { run: string };
  const res = runAgentCli([role, verb, ...args], {
    env: { FACTORY_TASK: name, FACTORY_ROLE: role, FACTORY_RUN: rec.run, FACTORY_JOURNAL: journalFile(name) },
    stdin: () => '',
  });
  return { rec, res };
};
const end = (kind: string, name: string, rec: object) =>
  fs.writeFileSync(path.join(STATE, kind, `${name}.json`), JSON.stringify({ ...rec, pid: 2 ** 22 - 1 }));

const audited = async (name: string, findings: number) => {
  write(name, `status: todo\nrepo: ${repo}\naudit: security`);
  await pass(cfg(), false);
  for (let i = 0; i < findings; i++)
    assert.equal(asRun('auditors', 'auditor', name, 'finding', ...FINDING).res.code, 0);
  const { rec } = asRun('auditors', 'auditor', name, 'result', '--summary', 'done');
  end('auditors', name, rec);
  await pass(cfg(), false);
};

test('an audit task with findings goes to a reviewer, not to done', async () => {
  await audited('P-0001-a', 2);
  const t = find('P-0001-a');
  assert.equal(t.fm.status, 'review');
  const rec = readRecord('reviewers', 'P-0001-a') as { mode?: string };
  assert.equal(rec.mode, 'findings');
  // the fake agent writes its prompt asynchronously: wait for it
  const readPrompt = () =>
    fs
      .readdirSync(root)
      .filter((f) => f.startsWith('prompt-'))
      .map((f) => fs.readFileSync(path.join(root, f), 'utf8'))
      .find((x) => /validate the findings/.test(x));
  for (let i = 0; i < 100 && !readPrompt(); i++) await new Promise((r) => setTimeout(r, 50));
  const p = readPrompt() as string;
  assert.match(p, /1\. high `f.txt:1`/);
  assert.match(p, /2\. high/);
  assert.match(p, /sf-reviewer validate --finding/);
});

test('an audit task with no findings is done and not reviewed', async () => {
  await audited('P-0001-a', 0);
  assert.equal(find('P-0001-a').fm.status, 'done');
  assert.equal(readRecord('reviewers', 'P-0001-a'), null);
});

test('validating every finding ends the task done and records each state', async () => {
  await audited('P-0001-a', 2);
  const v1 = asRun(
    'reviewers',
    'reviewer',
    'P-0001-a',
    'validate',
    '--finding',
    '1',
    '--state',
    'confirmed',
    '--reason',
    'seen',
  );
  assert.equal(v1.res.code, 0);
  asRun(
    'reviewers',
    'reviewer',
    'P-0001-a',
    'validate',
    '--finding',
    '2',
    '--state',
    'unverified',
    '--reason',
    'no such line',
  );
  end('reviewers', 'P-0001-a', v1.rec);
  await pass(cfg(), false);
  const t = find('P-0001-a');
  assert.equal(t.fm.status, 'done');
  const text = fs.readFileSync(t.file, 'utf8');
  assert.match(text, /validation: confirmed - seen/);
  assert.match(text, /validation: unverified - no such line/);
  assert.equal(readRecord('reviewers', 'P-0001-a'), null);
  assert.ok(!fs.existsSync(wtOf('P-0001-a')));
});

test('a reviewer that leaves a finding pending fails the review; the task stays in review', async () => {
  await audited('P-0001-a', 2);
  const v1 = asRun(
    'reviewers',
    'reviewer',
    'P-0001-a',
    'validate',
    '--finding',
    '1',
    '--state',
    'confirmed',
    '--reason',
    'seen',
  );
  end('reviewers', 'P-0001-a', v1.rec);
  await pass(
    cfg((c) => (c.recovery.enabled = false)),
    false,
  );
  const t = find('P-0001-a');
  assert.equal(t.fm.status, 'review');
  assert.equal(t.fm.review_verdict, 'failed');
  const text = fs.readFileSync(t.file, 'utf8');
  assert.match(text, /validation: confirmed - seen/);
  assert.match(text, /validation: pending/);
  assert.match(text, /left findings pending/);
  await pass(
    cfg((c) => (c.recovery.enabled = false)),
    false,
  );
  assert.equal(readRecord('reviewers', 'P-0001-a'), null); // not started again
});

test('validate is refused for other roles and for a bad state; the prompt lists only pending findings', () => {
  const env = { FACTORY_TASK: 't', FACTORY_RUN: 'r', FACTORY_JOURNAL: path.join(root, 'j.jsonl') };
  const args = ['validate', '--finding', '1', '--state', 'confirmed', '--reason', 'x'];
  assert.equal(
    runAgentCli(['builder', ...args], { env: { ...env, FACTORY_ROLE: 'builder' }, stdin: () => '' }).code,
    2,
  );
  const bad = runAgentCli(['reviewer', 'validate', '--finding', '1', '--state', 'maybe', '--reason', 'x'], {
    env: { ...env, FACTORY_ROLE: 'reviewer' },
    stdin: () => '',
  });
  assert.equal(bad.code, 2);
  assert.match(bad.out, /state must be/);
  const text =
    '## Findings\n\n### Run 1 (d)\n- high `a.ts:2`\n  - evidence: e\n  - fix: f\n  - validation: confirmed - ok\n- low `b.ts`\n  - evidence: e2\n  - fix: f2\n  - validation: pending\n';
  const p = findingsReviewPrompt({ file: 'x.md', fm: {} } as never, cfg(), '/wt', text);
  assert.doesNotMatch(p, /a\.ts/);
  assert.match(p, /2\. low `b.ts`/);
});

test('an audit finding location may be a file, a folder or the whole repo; a line only fits a file', async () => {
  const { validateEntry } = await import('../src/journal.ts');
  const base = { type: 'audit_finding', ts: 't', run: 'r', role: 'auditor', severity: 'high', evidence: 'e', fix: 'f' };
  assert.equal(validateEntry({ ...base, file: 'src/a.ts', line: 3 }), null);
  assert.equal(validateEntry({ ...base, file: 'src/lib/' }), null);
  assert.equal(validateEntry({ ...base, file: '.' }), null);
  assert.match(String(validateEntry({ ...base, file: 'src/lib/', line: 3 })), /line is only allowed/);
  assert.match(String(validateEntry({ ...base, file: '.', line: 1 })), /line is only allowed/);
  assert.match(String(validateEntry({ ...base, file: '.', evidence: undefined })), /evidence/);
});

test('findings at a file with a line, a folder, the whole repo and without a line go through the auditor command into the task file and the reviewer prompt', async () => {
  const name = 'P-0001-a';
  write(name, `status: todo\nrepo: ${repo}\naudit: architecture`);
  await pass(cfg(), false);
  const rest = ['--severity', 'low', '--evidence', 'e', '--fix', 'f'];
  const send = (...a: string[]) => asRun('auditors', 'auditor', name, 'finding', ...rest, ...a).res;
  assert.equal(send('--file', 'f.txt', '--line', '1').code, 0);
  assert.equal(send('--file', 'f.txt').code, 0);
  assert.equal(send('--file', 'src/lib/').code, 0);
  assert.equal(send('--file', '.').code, 0);
  // a line does not fit a folder or the whole repo
  assert.notEqual(send('--file', 'src/lib/', '--line', '2').code, 0);
  assert.notEqual(send('--file', '.', '--line', '2').code, 0);
  const { rec } = asRun('auditors', 'auditor', name, 'result', '--summary', 'done');
  end('auditors', name, rec);
  await pass(cfg(), false);
  const text = fs.readFileSync(find(name).file, 'utf8');
  assert.match(text, /- low `f\.txt:1`/);
  assert.match(text, /- low `f\.txt`\n/);
  assert.match(text, /- low `src\/lib\/`/);
  assert.match(text, /- low `\.`/);
  assert.doesNotMatch(text, /src\/lib\/:2|`\.:/);
  const p = findingsReviewPrompt(find(name), cfg(), '/wt', text);
  assert.match(p, /1\. low `f\.txt:1`/);
  assert.match(p, /2\. low `f\.txt`/);
  assert.match(p, /3\. low `src\/lib\/ \(folder\)`/);
  assert.match(p, /4\. low `whole repo`/);
  assert.match(p, /A location that ends in a slash is a folder and `\.` is the whole repo/);
});
