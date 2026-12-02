import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DEFAULTS } from '@software-factory/core';

const control = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-lib-'));
process.env.FACTORY_CONTROL = control;
const lib = await import('../src/lib.ts');
const {
  STATE,
  EVENTS,
  event,
  recordFile,
  readRecord,
  removeRecord,
  listRecords,
  agentBudget,
  baseBranch,
  setFields,
  appendLog,
  parseFrontmatter,
} = lib;

const cfg = () => structuredClone(DEFAULTS);
const sh = (cwd: string, ...a: string[]) => execFileSync('git', ['-C', cwd, ...a], { encoding: 'utf8' }).trim();
const tmp = (p: string) => fs.mkdtempSync(path.join(os.tmpdir(), p));

test('event appends one JSON line per call', () => {
  event('status', 'T-1', { to: 'doing' });
  event('done', 'T-1');
  const lines = fs
    .readFileSync(EVENTS, 'utf8')
    .trim()
    .split('\n')
    .map((l) => JSON.parse(l));
  assert.equal(lines.length, 2);
  assert.deepEqual([lines[0].type, lines[0].task, lines[0].to], ['status', 'T-1', 'doing']);
  assert.equal(lines[1].type, 'done');
  assert.equal(new Date(lines[1].at).getTime(), lines[1].t);
});

test('records round-trip and list', () => {
  fs.mkdirSync(path.join(STATE, 'builders'), { recursive: true });
  assert.equal(readRecord('builders', 'a'), null);
  fs.writeFileSync(recordFile('builders', 'a'), JSON.stringify({ pid: 1 }));
  assert.deepEqual(readRecord('builders', 'a'), { pid: 1 });
  assert.deepEqual(listRecords('builders'), ['a']);
  removeRecord('builders', 'a');
  assert.deepEqual(listRecords('builders'), []);
  assert.deepEqual(listRecords('nope'), []);
});

test('liveAgentCounts counts live agent processes per kind and ignores dead ones', () => {
  fs.mkdirSync(path.join(STATE, 'builders'), { recursive: true });
  fs.mkdirSync(path.join(STATE, 'resolvers'), { recursive: true });
  fs.writeFileSync(recordFile('builders', 'LIVE-1'), JSON.stringify({ pid: process.pid }));
  fs.writeFileSync(recordFile('builders', 'DEAD-1'), JSON.stringify({ pid: 2 ** 22 + 12345 }));
  fs.writeFileSync(recordFile('resolvers', 'LIVE-2'), JSON.stringify({ pid: process.pid }));
  try {
    const c = lib.liveAgentCounts();
    assert.equal(c.builders, 1);
    assert.equal(c.resolvers, 1);
    assert.equal(c.reviewers, 0);
    assert.equal(lib.liveAgents(), 2);
  } finally {
    for (const [k, n] of [
      ['builders', 'LIVE-1'],
      ['builders', 'DEAD-1'],
      ['resolvers', 'LIVE-2'],
    ])
      removeRecord(k, n);
  }
});

test('agentBudget subtracts live agents and never goes below 0', () => {
  const c = cfg();
  c.dispatcher.max_parallel_workers = 3;
  assert.equal(agentBudget(c).left, 3);
  fs.mkdirSync(path.join(STATE, 'reviewers'), { recursive: true });
  fs.writeFileSync(recordFile('reviewers', 'live'), JSON.stringify({ pid: process.pid }));
  fs.writeFileSync(recordFile('reviewers', 'dead'), JSON.stringify({ pid: 2 ** 22 + 12345 }));
  assert.equal(agentBudget(c).left, 2);
  c.dispatcher.max_parallel_workers = 0;
  assert.equal(agentBudget(c).left, 0);
  removeRecord('reviewers', 'live');
  removeRecord('reviewers', 'dead');
});

test('setFields updates and adds frontmatter fields; appendLog adds to ## Log', () => {
  const file = path.join(tmp('sf-task-'), 'T-0001-x.md');
  fs.writeFileSync(file, '---\nstatus: todo\ndepends_on: []\n---\n\n# Title\n\n## Log\n\n- a\n\n## Result\n');
  setFields(file, { status: 'doing', pr: 'https://x/1', touches: ['a', 'b'], skip: null });
  const fm = parseFrontmatter(fs.readFileSync(file, 'utf8'));
  assert.equal(fm.status, 'doing');
  assert.equal(fm.pr, 'https://x/1');
  assert.deepEqual(fm.touches, ['a', 'b']);
  assert.ok(!('skip' in fm));
  appendLog(file, 'hello');
  const text = fs.readFileSync(file, 'utf8');
  assert.match(text, /- a\n- \d{4}-\d\d-\d\d \d\d:\d\d hello\n\n## Result/);
  const events = fs.readFileSync(EVENTS, 'utf8');
  assert.match(events, /"task":"T-0001-x".*"to":"doing"/);
});

test('baseBranch: config override, main/master, current branch fallback', () => {
  const repo = tmp('sf-repo-');
  sh(repo, 'init', '-q', '-b', 'trunk');
  sh(repo, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'init');
  assert.equal(baseBranch(repo, cfg()), 'trunk'); // fallback: current branch
  sh(repo, 'branch', 'master');
  assert.equal(baseBranch(repo, cfg()), 'master');
  sh(repo, 'branch', 'main');
  assert.equal(baseBranch(repo, cfg()), 'main');
  const c = cfg();
  c.git.base_branch = 'develop';
  assert.equal(baseBranch(repo, c), 'develop');
});

test('baseBranch follows origin/HEAD', () => {
  const origin = tmp('sf-origin-');
  sh(origin, 'init', '-q', '-b', 'release');
  sh(origin, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'init');
  const clone = path.join(tmp('sf-clone-'), 'c');
  execFileSync('git', ['clone', '-q', origin, clone]);
  assert.equal(baseBranch(clone, cfg()), 'release');
});

test('repoOf resolves a name under .repos/, keeps an absolute path, and repoProblem names the fix', () => {
  const ws = tmp('sf-ws-');
  fs.mkdirSync(path.join(ws, '.repos', 'app', '.git'), { recursive: true });
  const task = (repo?: string) => ({ name: 'T-1', file: '/x', fm: repo ? { repo } : {} }) as never;
  assert.equal(lib.repoOf(task('app'), ws), path.join(ws, '.repos', 'app'));
  assert.equal(lib.repoOf(task('/abs/repo'), ws), '/abs/repo');
  assert.equal(lib.repoOf(task(), ws), undefined);
  assert.equal(lib.repoProblem(task('app'), ws), null);
  assert.equal(lib.repoProblem(task(), ws), null);
  const msg = lib.repoProblem(task('nonexistent'), ws) as string;
  assert.match(msg, /repo nonexistent/);
  assert.ok(msg.includes(path.join(ws, '.repos', 'nonexistent')));
  assert.match(msg, /clone/);
});
