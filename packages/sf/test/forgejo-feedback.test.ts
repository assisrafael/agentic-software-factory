// A review on a fake Forgejo becomes rework through the dispatcher's PR pass, as on GitHub.
import { test, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { DEFAULTS } from '@software-factory/core';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-forgejo-fb-'));
const control = path.join(root, 'control');
const repo = path.join(root, 'repo');
const WEB = 'http://forgejo.invalid:3000';
const PR = `${WEB}/acme/demo/pulls/1`;

let tip = '';
let reviews: any[] = [];
let comments: Record<number, any[]> = {};
let permissions: Record<string, string> = {};
let posted: string[] = [];
let refusePosts = false;

const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? '', 'http://x');
  const route = url.pathname.replace('/api/v1/repos/acme/demo', '');
  const send = (data: unknown, code = 200) => {
    if (Array.isArray(data)) res.setHeader('x-total-count', String(data.length));
    res.writeHead(code).end(JSON.stringify(data));
  };
  if (route === '/issues/1/comments' && req.method === 'POST') {
    let body = '';
    req.on('data', (d) => (body += d));
    req.on('end', () => {
      if (refusePosts) return send({ message: 'no' }, 500);
      posted.push(String(JSON.parse(body).body));
      send({ id: posted.length }, 201);
    });
    return;
  }
  if (route === '/pulls/1')
    return send({
      number: 1,
      state: 'open',
      mergeable: true,
      labels: [],
      created_at: '2026-12-01T10:00:00-03:00',
      head: { sha: tip, ref: 'task/t', repo: { full_name: 'acme/demo' } },
      base: { ref: 'main', repo: { full_name: 'acme/demo' } },
    });
  if (route === `/commits/${tip}/statuses`) return send([{ id: 1, context: 'ci', status: 'success' }]);
  if (route === '/labels') return send(req.method === 'POST' ? { id: 5 } : []);
  if (route === '/issues/1/labels') return send([]);
  if (route === '/pulls/1/reviews') return send(reviews);
  const own = /^\/pulls\/1\/reviews\/(\d+)\/comments$/.exec(route);
  // no total header, as the real endpoint has no pages
  if (own) return res.end(JSON.stringify(comments[Number(own[1])] ?? []));
  const who = /^\/collaborators\/([^/]+)\/permission$/.exec(route)?.[1];
  if (who && permissions[who]) return send({ permission: permissions[who] });
  send({ message: 'forbidden' }, 403);
});
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
const address = `127.0.0.1:${(server.address() as { port: number }).port}`;

const home = path.join(root, 'home');
fs.mkdirSync(path.join(home, 'data/forgejo-cli'), { recursive: true });
fs.writeFileSync(
  path.join(home, 'data/forgejo-cli/keys.json'),
  JSON.stringify({ hosts: { [address]: { token: 'made-up-token' } } }),
);
Object.assign(process.env, {
  FACTORY_CONTROL: control,
  FACTORY_WORKSPACE: root,
  HOME: home,
  XDG_DATA_HOME: path.join(home, 'data'),
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
});
for (const k of ['GIT_CONFIG_COUNT', 'NO_PROXY', 'HTTP_PROXY', 'http_proxy', 'ALL_PROXY', 'all_proxy'])
  delete process.env[k];

const tasks = path.join(control, 'projects/p/tasks');
fs.mkdirSync(tasks, { recursive: true });
fs.writeFileSync(path.join(control, 'config.yml'), `forge:\n  forgejo:\n    "http://${address}": "${WEB}"\n`);
fs.writeFileSync(path.join(control, 'projects/p/project.md'), '---\nid: P\nstatus: active\npriority: medium\n---\n');
execFileSync('git', ['init', '-q', '-b', 'task/t', repo]);
const git = (...a: string[]) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' }).trim();
git('remote', 'add', 'origin', `http://${address}/acme/demo.git`);
git('commit', '-q', '--allow-empty', '-m', 'x');
tip = git('rev-parse', 'HEAD');

const { prSignals } = await import('../src/merge-signals.ts');
const { resetAuthorCache } = await import('../src/feedback.ts');
const { listTasks } = await import('../src/lib.ts');
const { loadConfig } = await import('../src/lib-config.ts');

after(() => {
  server.closeAllConnections();
  server.close();
  fs.rmSync(root, { recursive: true, force: true });
});

const file = path.join(tasks, 'P-0001-t.md');
const reset = (fm = 'rework_round: 0\n') =>
  fs.writeFileSync(
    file,
    `---\nstatus: review\nrepo: ${repo}\nbranch: task/t\npr: ${PR}\n${fm}---\n\n# t\n\n## Log\n\n## Result\n\n## Review\n`,
  );
const task = () => listTasks().find((t) => t.name === 'P-0001-t')!;
const text = () => fs.readFileSync(file, 'utf8');
const pass = () => {
  const c = structuredClone(DEFAULTS) as any;
  c.forge = loadConfig().forge;
  c.git.base_branch = 'main';
  const act = Object.assign((f: () => void) => f(), { dry: false });
  return prSignals(c, () => {}, act as any, { heavy: 1 } as any);
};
/** Puts the task back in review, as after a finished rework round, keeping what it has taken in. */
const reworked = () =>
  fs.writeFileSync(
    file,
    text()
      .replace('status: todo', 'status: review')
      .replace(/^review_verdict: .*\n/m, ''),
  );
/** The rework is done and its tip approved; `result` is what the builder reported. */
const approved = (result: string) => {
  reworked();
  fs.writeFileSync(
    file,
    text()
      .replace('status: review', `status: review\nreview_verdict: approved\nreviewed_sha: ${tip}`)
      .replace('## Result\n', () => `## Result\n\n${result}\n`),
  );
};
const review = (id: number, login: string, state: string, over: Record<string, unknown> = {}) => ({
  id,
  user: { login },
  state,
  body: '',
  submitted_at: '2026-12-02T10:00:00-03:00',
  updated_at: '2026-12-02T10:00:00-03:00',
  stale: false,
  dismissed: false,
  ...over,
});
const note = (id: number, login: string, body: string, over: Record<string, unknown> = {}) => ({
  id,
  user: { login },
  body,
  path: 'src/a.ts',
  position: 12,
  original_position: 0,
  created_at: '2026-12-02T09:59:00-03:00',
  ...over,
});

beforeEach(() => {
  resetAuthorCache();
  reset();
  posted = [];
  refusePosts = false;
  permissions = { alice: 'write', olive: 'owner', rita: 'read' };
  reviews = [review(1, 'alice', 'REQUEST_CHANGES', { body: 'please fix' })];
  comments = {
    1: [note(11, 'alice', 'use a Map'), note(12, 'alice', 'old side', { position: 0, original_position: 4 })],
  };
});

test('a change request with inline comments is one rework round, with file and line, taken in once', async () => {
  await pass();
  assert.equal(task().fm.status, 'todo');
  assert.equal(task().fm.rework_round, 1);
  assert.equal(task().fm.rework_reason, 'human');
  assert.match(text(), /alice \(CHANGES_REQUESTED\)/);
  assert.match(text(), /> please fix/);
  assert.match(text(), /alice, src\/a\.ts:12:\n.*> use a Map/);
  assert.match(text(), /alice, src\/a\.ts:4:\n.*> old side/);

  // the rework is pushed: Forgejo marks the review stale without changing its time
  reviews[0].stale = true;
  reworked();
  await pass();
  assert.equal(task().fm.status, 'review');
  assert.equal(task().fm.rework_round, 1);
  assert.equal(text().match(/### Round/g)?.length, 1);
});

test('a reply added later to a thread is taken in, without the rest of its review', async () => {
  await pass();
  reworked();
  comments[1]!.push(note(13, 'olive', 'still a plain object', { created_at: '2026-12-03T10:00:00-03:00' }));
  await pass();
  assert.equal(task().fm.rework_round, 2);
  const second = text().slice(text().indexOf('### Round 2'));
  assert.match(second, /olive \(COMMENTED\):\n\s+- olive, src\/a\.ts:12:\n.*> still a plain object/);
  assert.doesNotMatch(second, /use a Map|please fix/);
});

test('a draft submitted after the last feedback counts from when it was submitted', async () => {
  reset("rework_round: 0\nfeedback_at: '2026-12-03T00:00:00Z'\n");
  reviews = [review(1, 'alice', 'COMMENT', { updated_at: '2026-12-04T10:00:00-03:00' })];
  await pass();
  assert.equal(task().fm.rework_round, 1);
});

test('drafts, approvals, dismissed reviews and review requests do not count', async () => {
  reviews = [
    review(1, 'alice', 'PENDING'),
    review(2, 'alice', 'APPROVED', { body: 'fine' }),
    review(3, 'alice', 'REQUEST_CHANGES', { body: 'no', dismissed: true }),
    review(4, 'rita', 'REQUEST_REVIEW'),
  ];
  comments = { 1: [note(11, 'alice', 'draft')] };
  await pass();
  assert.equal(task().fm.status, 'review');
  assert.doesNotMatch(text(), /feedback/);
});

test('a reviewer without write access, or whose permission cannot be read, is ignored and logged once', async () => {
  // no permission for `nobody`: the fake answers 403
  reviews = [
    review(1, 'rita', 'REQUEST_CHANGES', { body: 'do this' }),
    review(2, 'nobody', 'COMMENT', { body: 'and that' }),
  ];
  comments = {};
  await pass();
  await pass();
  assert.equal(task().fm.status, 'review');
  assert.equal(task().fm.rework_round, 0);
  assert.equal(text().match(/ignored feedback from nobody, rita/g)?.length, 1);
  assert.doesNotMatch(text(), /do this|and that/);
});

test('at the rework limit the task is blocked', async () => {
  reset(`rework_round: ${DEFAULTS.reviewer.max_rework_rounds}\n`);
  await pass();
  assert.equal(task().fm.status, 'blocked');
  assert.equal(task().fm.blocked_reason, 'rework_limit');
});

test('taking feedback in posts one comment, and approval of the rework one more listing every inline comment', async () => {
  comments[1]!.push(note(13, 'alice', 'and this', { path: 'src/b.ts', position: 3 }));
  await pass();
  assert.equal(posted.length, 1);
  assert.match(posted[0]!, /rework round 1 is queued[\s\S]*<!-- sf-factory -->/);

  approved('- src/a.ts:12 fixed: uses a Map now\n- `src/a.ts:4` not done: the old side is gone');
  await pass();
  await pass();
  assert.equal(posted.length, 2);
  const summary = posted[1]!;
  assert.ok(summary.includes(`Reworked in ${tip.slice(0, 7)}`));
  assert.ok(summary.includes('- `src/a.ts:12` fixed: uses a Map now\n'));
  assert.ok(summary.includes('- `src/a.ts:4` not changed: the old side is gone\n'));
  assert.ok(summary.includes('- `src/b.ts:3` not changed: the builder left no note for this comment\n'));
  assert.ok(summary.includes('<!-- sf-factory -->'));
  assert.deepEqual(task().fm.feedback_threads, []);
  assert.equal(task().fm.feedback_summary, false);
});

test('review text without inline comments still gets both comments', async () => {
  comments = {};
  await pass();
  approved('done');
  await pass();
  await pass();
  assert.equal(posted.length, 2);
  assert.match(posted[1]!, /the new version is approved/);
});

test("the factory's own comments are never read as feedback", async () => {
  await pass();
  reworked();
  // the factory may act as the person's own account: its words come back as a review and as a thread reply
  reviews.push(review(2, 'alice', 'COMMENT', { body: posted[0], updated_at: '2026-12-05T10:00:00-03:00' }));
  comments[1]!.push(note(14, 'alice', posted[0]!, { created_at: '2026-12-05T10:00:00-03:00' }));
  await pass();
  assert.equal(task().fm.status, 'review');
  assert.equal(task().fm.rework_round, 1);
});

test('a comment that cannot be posted is logged and the task goes on', async () => {
  refusePosts = true;
  await pass();
  assert.equal(task().fm.status, 'todo');
  assert.match(text(), /could not reply on PR .*HTTP 500/);
  approved('done');
  await pass();
  assert.equal(task().fm.status, 'review');
  assert.equal(task().fm.review_verdict, 'approved');
  assert.equal(task().fm.feedback_summary, false);
  assert.equal(posted.length, 0);
});
