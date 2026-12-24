// A forge without thread replies, healing or code scanning: the shared CI and feedback steps cope with it.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEFAULTS } from '@software-factory/core';
import type { Forge } from '../src/forge/index.ts';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-forge-'));
const control = path.join(root, 'control');
const repo = path.join(root, 'repo');
fs.mkdirSync(path.join(control, 'projects/p/tasks'), { recursive: true });
fs.writeFileSync(
  path.join(control, 'projects/p/project.md'),
  '---\nid: P\nstatus: active\npriority: medium\n---\n# p\n',
);
process.env.FACTORY_CONTROL = control;
const git = (...a: string[]) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8' }).trim();
execFileSync('git', ['init', '-q', '-b', 'task/t', repo]);
git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-q', '--allow-empty', '-m', 'x');
const tip = git('rev-parse', 'HEAD');

const { useForge } = await import('../src/forge/index.ts');
const { sendBackRed } = await import('../src/merge-ci.ts');
const { collectFeedback } = await import('../src/feedback.ts');
const { listTasks } = await import('../src/lib.ts');

const comments: string[] = [];
const fake = {
  threads: null,
  healing: false,
  codeScanningAlerts: null,
  rerunFailed: async () => 0,
  failureLog: async () => ({ step: 'Test', log: 'boom' }),
  removeLabel: async () => {},
  comment: async (_pr: string, body: string) => void comments.push(body),
  inlineComments: async () => [{ id: 5, path: 'a.ts', line: 3 }],
  readFeedback: async () => ({
    createdAt: '2026-12-01T10:00:00Z',
    reviews: [{ id: 1, author: { login: 'alice' }, state: 'COMMENTED', submittedAt: '2026-12-02T10:00:00Z' }],
    inline: [{ id: 5, pull_request_review_id: 1, user: { login: 'alice' }, path: 'a.ts', line: 3, body: 'rename' }],
  }),
} as Partial<Forge> as Forge;
useForge(() => fake);
after(() => useForge());

const cfg = () => {
  const c = structuredClone(DEFAULTS) as any;
  c.feedback.authors = 'any';
  c.recovery.ci_heal.enabled = true;
  return c;
};
const file = path.join(control, 'projects/p/tasks/P-0001-t.md');
const reset = (fm = '') =>
  fs.writeFileSync(
    file,
    `---\nstatus: review\nrepo: ${repo}\nbranch: task/t\npr: 7\n${fm}---\n\n# t\n\n## Log\n\n## Result\n\n## Review\n`,
  );
const task = () => listTasks().find((t) => t.name === 'P-0001-t')!;
const text = () => fs.readFileSync(file, 'utf8');
const red = { state: 'red' as const, failed: [{ name: 'CodeQL', workflow: 'CI', url: '', runId: '1' }] };

test('no healing: a red PR goes back with no verdict, fix task or alerts', async () => {
  reset();
  await sendBackRed(task(), cfg(), red, tip, () => {});
  assert.equal(task().fm.status, 'todo');
  assert.equal(task().fm.ci_round, 1);
  assert.match(text(), /step: Test\n {2}log:\n {2}> boom/);
  assert.doesNotMatch(text(), /CI verdict|alert:/);
  assert.equal(listTasks().length, 1);
});

test('no healing: at the CI limit the task is blocked with no verdict', async () => {
  reset(`ci_round: ${DEFAULTS.ci.max_rounds}\n`);
  await sendBackRed(task(), cfg(), red, tip, () => {});
  assert.equal(task().fm.blocked_reason, 'ci_limit');
  assert.doesNotMatch(text(), /CI verdict/);
});

test('no thread replies: one comment takes the feedback in, one more sums up the approved rework', async () => {
  const act = Object.assign((f: () => void) => f(), { dry: false });
  reset();
  await collectFeedback(cfg(), () => {}, act);
  assert.equal(task().fm.status, 'todo');
  assert.equal(comments.length, 1);
  assert.deepEqual(task().fm.feedback_threads, [5]);

  reset(`review_verdict: approved\nreviewed_sha: ${tip}\nfeedback_at: 2026-12-03T10:00:00Z\nfeedback_threads: ['5']\n`);
  await collectFeedback(cfg(), () => {}, act);
  assert.equal(comments.length, 2);
  assert.match(comments[1]!, /`a\.ts:3` not changed: the builder left no note/);
  assert.deepEqual(task().fm.feedback_threads, []);
  assert.match(text(), /posted the rework summary on PR 7/);
});
