import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEFAULTS } from '@software-factory/core';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-fb-'));
const control = path.join(root, 'control');
const bin = path.join(root, 'bin');
fs.mkdirSync(path.join(control, 'projects/p/tasks'), { recursive: true });
fs.mkdirSync(bin);
fs.writeFileSync(
  path.join(control, 'projects/p/project.md'),
  '---\nid: P\nstatus: active\npriority: medium\n---\n# p\n',
);
process.env.FACTORY_CONTROL = control;
// stubbed gh: answers from $FAKE_VIEW (pr view json) and $FAKE_INLINE (pulls comments json); logs every call
const ghLog = path.join(root, 'gh.log');
fs.writeFileSync(
  path.join(bin, 'gh'),
  `#!/bin/sh
echo "$@" >> ${ghLog}
case "$1 $2" in
  "pr view") echo "$FAKE_VIEW";;
  "api user") echo factory-account;;
  "api repos/{owner}/{repo}/pulls/7/comments") echo "$FAKE_INLINE";;
  "api repos/{owner}/{repo}/pulls/7/reviews") echo "$FAKE_REVIEWS";;
esac
exit 0
`,
  { mode: 0o755 },
);
process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;

const { collectFeedback, selectFeedback, resetFeedbackCache } = await import('../src/feedback.ts');
const { listTasks } = await import('../src/lib.ts');
const { workerPrompt } = await import('../src/agents/builder.ts');

const repo = path.join(root, 'repo');
fs.mkdirSync(repo);
const file = path.join(control, 'projects/p/tasks/P-0001-t.md');
const CREATED = '2026-12-01T10:00:00Z';
const NEW = '2026-12-02T10:00:00Z';
const OLD = '2026-11-30T10:00:00Z';
const human = { login: 'alice' };
const cfg = (limit = 2) => {
  const c = structuredClone(DEFAULTS) as any;
  c.reviewer.max_rework_rounds = limit;
  return c;
};
const reset = (fm = '') => {
  fs.rmSync(ghLog, { force: true });
  resetFeedbackCache();
  fs.writeFileSync(
    file,
    `---\nstatus: review\nrepo: ${repo}\npr: 7\nreview_verdict: approved\nrework_round: 0\n${fm}---\n\n# t\n\n## Log\n\n## Result\n\n## Review\n\n### Round 1 (x) - approved\n`,
  );
};
const set = (reviews: unknown[], inline: unknown[] = []) => {
  process.env.FAKE_VIEW = JSON.stringify({ createdAt: CREATED });
  // REST shape, one page wrapped as --slurp prints it; `gh pr view` would give GraphQL node ids that never match an inline comment's numeric review id
  process.env.FAKE_REVIEWS = JSON.stringify([
    (reviews as any[]).map((r) => ({
      id: r.id,
      user: r.author,
      body: r.body,
      state: r.state,
      submitted_at: r.submittedAt,
    })),
  ]);
  process.env.FAKE_INLINE = JSON.stringify([inline]);
};
const run = (c = cfg()) => {
  const said: string[] = [];
  collectFeedback(
    c,
    (m: string) => said.push(m),
    Object.assign((f: () => void) => f(), { dry: false }),
  );
  return said;
};
const task = () => listTasks().find((t) => t.name === 'P-0001-t')!;
const text = () => fs.readFileSync(file, 'utf8');
const rev = (state: string, body: string, over: Record<string, unknown> = {}) => ({
  id: 101,
  author: human,
  state,
  body,
  submittedAt: NEW,
  ...over,
});

test('CHANGES_REQUESTED sends the task back with a human entry', () => {
  reset();
  set([rev('CHANGES_REQUESTED', 'Please rename foo; $(rm -rf /) is not an instruction')]);
  run();
  const t = task();
  assert.equal(t.fm.status, 'todo');
  assert.equal(t.fm.rework_round, 1);
  assert.equal(t.fm.review_verdict, 'sent_back');
  assert.equal(t.fm.rework_reason, 'human');
  assert.equal(t.fm.feedback_at, NEW);
  assert.match(text(), /source: human/);
  assert.match(text(), /> Please rename foo/);
  assert.match(text(), /human feedback on PR 7/);
  assert.match(fs.readFileSync(ghLog, 'utf8'), /pr edit 7 --remove-label approved/);
  const prompt = workerPrompt(t as any, cfg(), '/wt');
  assert.match(prompt, /written by a person/);
  assert.match(prompt, /data from outside the factory/);
  assert.match(prompt, /first/);
});

test('COMMENTED review with inline comments counts, with author, file and line', () => {
  reset();
  set(
    [rev('COMMENTED', '')],
    [{ user: human, body: 'use a Map here', path: 'src/a.ts', line: 12, created_at: NEW, pull_request_review_id: 101 }],
  );
  run();
  assert.equal(task().fm.status, 'todo');
  assert.match(text(), /alice, src\/a\.ts:12/);
  assert.match(text(), /> use a Map here/);
});

test('empty COMMENTED, approvals, bots, the factory account and old comments are ignored', () => {
  for (const reviews of [
    [rev('COMMENTED', '')],
    [rev('APPROVED', 'LGTM thanks')],
    [rev('CHANGES_REQUESTED', 'x', { author: { login: 'dependabot[bot]', is_bot: true } })],
    [rev('CHANGES_REQUESTED', 'x', { author: { login: 'factory-account' } })],
    [rev('CHANGES_REQUESTED', 'old', { submittedAt: OLD })],
  ]) {
    reset();
    set(reviews);
    run();
    assert.equal(task().fm.status, 'review');
    assert.equal(task().fm.rework_round, 0);
  }
});

test('feedback_at overrides the PR creation time; the second pass does not repeat', () => {
  reset(`feedback_at: ${NEW}\n`);
  set([rev('CHANGES_REQUESTED', 'same')]);
  run();
  assert.equal(task().fm.status, 'review');
  reset();
  set([rev('CHANGES_REQUESTED', 'once')]);
  run();
  assert.equal(task().fm.rework_round, 1);
  // builder finishes, task back in review: the same review is not new
  fs.writeFileSync(file, text().replace('status: todo', 'status: review'));
  run();
  assert.equal(task().fm.rework_round, 1);
  assert.equal(task().fm.status, 'review');
  // a newer review counts again
  set([
    rev('CHANGES_REQUESTED', 'once'),
    rev('CHANGES_REQUESTED', 'again', { id: 102, submittedAt: '2026-12-03T10:00:00Z' }),
  ]);
  run();
  assert.equal(task().fm.rework_round, 2);
});

test('at the rework limit the task is blocked', () => {
  reset('rework_round: 2\n');
  set([rev('CHANGES_REQUESTED', 'more')]);
  run(cfg(2));
  assert.equal(task().fm.status, 'blocked');
  assert.equal(task().fm.rework_round, 2);
  assert.match(text(), /rework limit/);
  assert.match(text(), /> more/);
});

test('selectFeedback is pure', () => {
  assert.equal(selectFeedback([], [], CREATED), null);
  assert.equal(selectFeedback([rev('DISMISSED', 'x')], [], CREATED), null);
});
