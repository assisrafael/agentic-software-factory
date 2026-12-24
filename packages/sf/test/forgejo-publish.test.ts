// Publishing to a fake Forgejo (its API and git over HTTP on one local port) and reading the pull request back.
import { test, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { DEFAULTS } from '@software-factory/core';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-forgejo-publish-'));
const control = path.join(root, 'control');
const served = path.join(root, 'served');
const bare = path.join(served, 'acme', 'demo.git');
const repo = path.join(root, 'repo');
const tasks = path.join(control, 'projects/p/tasks');
const WEB = 'http://forgejo.invalid:3000';

const pulls: any[] = [];
let statuses: any[] = [];
let down = false;
const writes: string[] = [];
let labels: any[] = [];
let failWrites = false;
// answers to the next merge calls: a status refuses, nothing merges
let refusals: number[] = [];
const merges: any[] = [];
const comments: string[] = [];
const pull = (number: number, over: any = {}) => ({
  number,
  state: 'open',
  merged: false,
  mergeable: true,
  labels: [],
  base: { ref: 'main', repo: { full_name: 'acme/demo' } },
  head: { ref: 'task/T-1', repo: { full_name: 'acme/demo' } },
  ...over,
});
// like Forgejo, the head commit is the branch's and a "WIP:" title is a draft
const answer = (p: any) => ({
  ...p,
  draft: String(p.title).startsWith('WIP:'),
  head: { ...p.head, sha: p.sha ?? git(bare, 'rev-parse', p.head.ref) },
  html_url: 'http://elsewhere.invalid/not-to-be-used',
});

const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? '', 'http://x');
  if (!url.pathname.startsWith('/api/v1/')) {
    const cgi = spawn('git', ['http-backend'], {
      env: {
        ...process.env,
        GIT_PROJECT_ROOT: served,
        GIT_HTTP_EXPORT_ALL: '1',
        PATH_INFO: url.pathname,
        QUERY_STRING: url.search.slice(1),
        REQUEST_METHOD: req.method,
        REMOTE_USER: 't',
        CONTENT_TYPE: req.headers['content-type'] ?? '',
        HTTP_CONTENT_ENCODING: req.headers['content-encoding'] ?? '',
        GIT_PROTOCOL: String(req.headers['git-protocol'] ?? ''),
      },
    });
    req.pipe(cgi.stdin);
    const out: Buffer[] = [];
    cgi.stdout.on('data', (d) => out.push(d));
    cgi.on('close', () => {
      const all = Buffer.concat(out);
      const at = all.indexOf('\r\n\r\n');
      for (const line of all.subarray(0, at).toString().split('\r\n')) {
        const [k, v] = line.split(': ') as [string, string];
        if (k === 'Status') res.statusCode = parseInt(v, 10);
        else res.setHeader(k, v);
      }
      res.end(all.subarray(at + 4));
    });
    return;
  }
  let text = '';
  req.on('data', (d) => (text += d));
  req.on('end', () => {
    const send = (data: unknown, status = 200) => {
      if (Array.isArray(data)) res.setHeader('x-total-count', String(data.length));
      res.writeHead(status).end(JSON.stringify(data));
    };
    if (down) return send({ message: 'down' }, 500);
    const route = url.pathname.replace('/api/v1/repos/acme/demo', '');
    const n = Number(/^\/pulls\/(\d+)$/.exec(route)?.[1]);
    if (req.method !== 'GET') writes.push(`${req.method} ${route}`);
    if (req.method !== 'GET' && failWrites) return send({ message: 'refused' }, 403);
    if (route === '/labels' && req.method === 'GET') return send(labels);
    if (route === '/labels') {
      const l = { id: labels.length + 1, ...JSON.parse(text) };
      labels.push(l);
      return send(l, 201);
    }
    const issue = /^\/issues\/(\d+)\/labels(?:\/(\d+))?$/.exec(route);
    if (issue) {
      const target = pulls.find((x) => x.number === Number(issue[1]));
      if (req.method === 'DELETE') target.labels = target.labels.filter((l: any) => l.id !== Number(issue[2]));
      else target.labels = [...target.labels, ...labels.filter((l) => JSON.parse(text).labels.includes(l.id))];
      return send(target.labels);
    }
    if (route === '/pulls' && req.method === 'GET') return send(pulls.filter((p) => p.state === 'open').map(answer));
    if (route === '/pulls') {
      const b = JSON.parse(text);
      const p = pull(pulls.length + 1, { title: b.title, body: b.body });
      pulls.push(p);
      return send(answer(p), 201);
    }
    const merge = /^\/pulls\/(\d+)\/merge$/.exec(route);
    if (merge) {
      merges.push(JSON.parse(text));
      const refused = refusals.shift();
      if (refused) return send({ message: 'Please try again later' }, refused);
      const target = pulls.find((x) => x.number === Number(merge[1]));
      const head = git(bare, 'rev-parse', target.head.ref);
      git(bare, 'update-ref', 'refs/heads/main', head);
      Object.assign(target, { state: 'closed', merged: true, merge_commit_sha: head, merged_by: { login: 'sam' } });
      return send({});
    }
    if (/^\/issues\/\d+\/comments$/.test(route)) {
      comments.push(JSON.parse(text).body);
      return send({}, 201);
    }
    if (route.startsWith('/branches/') && req.method === 'DELETE') {
      git(bare, 'update-ref', '-d', `refs/heads/${route.slice('/branches/'.length)}`);
      return res.writeHead(204).end();
    }
    const p = pulls.find((x) => x.number === n);
    if (p) {
      if (req.method === 'PATCH') Object.assign(p, JSON.parse(text));
      return send(answer(p));
    }
    if (/^\/pulls\/\d+\/reviews$/.test(route)) return send([]);
    if (/^\/commits\/[^/]+\/statuses$/.test(route)) return send(statuses);
    send({ message: 'not found' }, 404);
  });
});
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
const address = `127.0.0.1:${(server.address() as { port: number }).port}`;
const API = `http://${address}`;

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
  GIT_TERMINAL_PROMPT: '0',
});
for (const k of ['GIT_CONFIG_COUNT', 'NO_PROXY', 'HTTP_PROXY', 'http_proxy', 'ALL_PROXY', 'all_proxy'])
  delete process.env[k];

// local only: nothing here talks to the server, which these blocking calls would starve
function git(dir: string, ...a: string[]): string {
  return execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], {
    encoding: 'utf8',
  }).trim();
}
fs.mkdirSync(bare, { recursive: true });
fs.mkdirSync(tasks, { recursive: true });
fs.writeFileSync(path.join(control, 'config.yml'), `forge:\n  forgejo:\n    "${API}": "${WEB}"\n`);
fs.writeFileSync(path.join(control, 'projects/p/project.md'), '---\nid: P\nstatus: active\npriority: medium\n---\n');
git(bare, 'init', '-q', '--bare', '-b', 'main');
git(bare, 'config', 'http.receivepack', 'true');
git(root, 'init', '-q', '-b', 'main', repo);
const commit = (file: string, content: string) => {
  fs.writeFileSync(path.join(repo, file), content);
  git(repo, 'add', '.');
  git(repo, 'commit', '-qm', file);
};
commit('a.txt', 'base\n');
git(repo, 'push', '-q', bare, 'main');
git(repo, 'remote', 'add', 'origin', `${API}/acme/demo.git`);
git(repo, 'checkout', '-q', '-b', 'task/T-1');
commit('a.txt', 'task\n');
git(repo, 'checkout', '-q', 'main');

const { publishTask } = await import('../src/agents/publish.ts');
const { prSignals } = await import('../src/merge-signals.ts');
const { mergeApproved } = await import('../src/merge-queue.ts');
const { setApprovedLabel } = await import('../src/lib-git.ts');
const { forgeFor } = await import('../src/forge/index.ts');
const { pass: dispatcherPass } = await import('../src/pass.ts');
const { cancelTask } = await import('../src/projects.ts');
const { traceOf, formatTrace } = await import('../src/trace.ts');
const { expireGardenerPrs } = await import('../src/agents/gardener-expire.ts');
const { readTask } = await import('../src/lib.ts');
const { loadConfig } = await import('../src/lib-config.ts');

after(() => {
  server.closeAllConnections();
  server.close();
  fs.rmSync(root, { recursive: true, force: true });
});

const cfg = (over: (c: any) => void = () => {}) => {
  const c = structuredClone(DEFAULTS) as any;
  c.forge = loadConfig().forge;
  c.git.base_branch = 'main';
  c.git.worktree_dir = '.worktrees-none';
  over(c);
  return c;
};
const file = path.join(tasks, 'P-0001-t.md');
const reset = (fm = '') => {
  fs.writeFileSync(
    file,
    `---\nstatus: review\nrepo: ${repo}\nbranch: task/T-1\nissue: https://github.com/acme/demo/issues/1\n${fm}---\n\n# My title\n\n## Goal\nx\n\n## Log\n\n## Result\n\ndid it\n\n## Review\n`,
  );
};
const task = () => readTask(file) as any;
const text = () => fs.readFileSync(file, 'utf8');
beforeEach(() => {
  pulls.length = 0;
  writes.length = 0;
  statuses = [];
  down = false;
  labels = [];
  failWrites = false;
  refusals = [];
  merges.length = 0;
  comments.length = 0;
});

test('publish creates one pull request, records its web link and updates it the next time', async () => {
  reset();
  assert.equal(await publishTask(task(), cfg()), true);
  assert.equal(task().fm.pr, `${WEB}/acme/demo/pulls/1`);
  assert.equal(pulls[0].title, 'My title');
  assert.match(pulls[0].body, /## Goal\n\nx/);
  assert.doesNotMatch(pulls[0].body, /Fixes /);
  assert.equal(git(bare, 'rev-parse', 'task/T-1'), git(repo, 'rev-parse', 'task/T-1'));

  assert.equal(await publishTask(task(), cfg()), true);
  // the link is lost: the branch's pull request is found again
  reset();
  assert.equal(await publishTask(task(), cfg()), true);
  assert.deepEqual(writes, ['POST /pulls', 'PATCH /pulls/1', 'PATCH /pulls/1']);
  assert.equal(task().fm.pr, `${WEB}/acme/demo/pulls/1`);
});

test('draft_pr creates a "WIP:" title, which an update keeps', async () => {
  reset();
  const draft = cfg((c) => (c.git.draft_pr = true));
  await publishTask(task(), draft);
  await publishTask(task(), draft);
  assert.equal(pulls[0].title, 'WIP: My title');
  assert.equal((await forgeFor(repo).view(task().fm.pr)).isDraft, true);
});

test('a pull request from a fork, with another target or of another repository is refused', async () => {
  for (const [over, why] of [
    [{ head: { ref: 'task/T-1', repo: { full_name: 'other/demo' } } }, /comes from another repository/],
    [{ base: { ref: 'dev', repo: { full_name: 'acme/demo' } } }, /targets dev, not main/],
  ] as const) {
    pulls.length = 0;
    pulls.push(pull(1, over));
    reset(`pr: ${WEB}/acme/demo/pulls/1\n`);
    assert.equal(await publishTask(task(), cfg()), true);
    assert.match(text(), why);
  }
  reset(`pr: ${WEB}/acme/other/pulls/1\n`);
  await publishTask(task(), cfg());
  assert.match(text(), /is not a pull request of acme\/demo/);
  assert.deepEqual(writes, []);
});

test('a publish failure is retried, then blocks the task', async () => {
  down = true;
  reset();
  const c = cfg((x) => (x.recovery.max_retries = 2));
  assert.equal(await publishTask(task(), c), false);
  assert.equal(task().fm.publish_failures, 1);
  assert.equal(await publishTask(task(), c), true);
  assert.equal(task().fm.blocked_reason, 'publish_failed');
  assert.match(text(), /`forgejo pr create` keeps failing/);
});

const status = (id: number, context: string, state: string) => ({
  id,
  context,
  status: state,
  target_url: '/acme/demo/actions/runs/4/jobs/0',
});

test('the latest status of each check decides; pending and failed are not green', async () => {
  reset();
  await publishTask(task(), cfg());
  const pr = task().fm.pr;
  const signals = async () => {
    const said: string[] = [];
    const act = Object.assign(() => {}, { dry: true });
    await prSignals(cfg(), (m: string) => said.push(m), act as any, { heavy: 1 } as any);
    return said.join('\n');
  };

  statuses = [status(1, 'CI / test (pull_request)', 'success'), status(2, 'CI / lint (pull_request)', 'pending')];
  assert.match(await signals(), /is pending; waiting/);
  statuses.push(status(3, 'CI / lint (pull_request)', 'failure'));
  assert.match(await signals(), /CI is red/);
  const red = await forgeFor(repo).view(pr);
  assert.deepEqual(red.statusCheckRollup?.[1], {
    __typename: 'StatusContext',
    context: 'CI / lint (pull_request)',
    headSha: red.headRefOid,
    name: 'lint',
    workflowName: 'CI',
    state: 'FAILURE',
    targetUrl: `${WEB}/acme/demo/actions/runs/4/jobs/0`,
  });
  statuses.push(status(4, 'CI / lint (pull_request)', 'success'));
  assert.doesNotMatch(await signals(), /pending|red/);
});

test('state, labels and conflicts: only a failed trial merge is a conflict', async () => {
  reset();
  await publishTask(task(), cfg());
  const view = () => forgeFor(repo).view(task().fm.pr);
  pulls[0].labels = [{ id: 1, name: 'approved' }];
  assert.deepEqual((await view()).labels, [{ name: 'approved' }]);

  pulls[0].mergeable = false;
  assert.equal((await view()).mergeable, 'MERGEABLE');

  git(repo, 'checkout', '-q', '-b', 'other', 'main');
  commit('a.txt', 'other\n');
  git(repo, 'push', '-q', bare, 'other:main');
  git(repo, 'checkout', '-q', 'main');
  // a fetch that fails (git exits 1 on a locked ref, as a merge-tree conflict does) says nothing
  const lock = path.join(repo, '.git/refs/remotes/origin/main.lock');
  fs.mkdirSync(path.dirname(lock), { recursive: true });
  fs.writeFileSync(lock, '');
  assert.equal((await view()).mergeable, 'UNKNOWN');
  fs.rmSync(lock);
  assert.equal((await view()).mergeable, 'CONFLICTING');

  // a commit id that is none never reaches git
  pulls[0].sha = '--output=x';
  assert.equal((await view()).mergeable, 'UNKNOWN');
  delete pulls[0].sha;

  // picked up for conflict handling
  const tip = git(repo, 'rev-parse', 'task/T-1');
  reset(`pr: ${task().fm.pr}\nreview_verdict: approved\nreviewed_sha: ${tip}\n`);
  const said: string[] = [];
  const act = Object.assign(() => {}, { dry: true });
  await prSignals(cfg(), (m: string) => said.push(m), act as any, { heavy: 1 } as any);
  assert.match(said.join('\n'), /is conflicting -> would merge the base/);

  pulls[0].state = 'closed';
  assert.equal(await forgeFor(repo).state(task().fm.pr), 'CLOSED');
  pulls[0].merged = true;
  assert.equal((await view()).state, 'MERGED');
});

const quiet = () => {};
const doing = Object.assign((f: () => void) => f(), { dry: false });
const pass = () => prSignals(cfg(), quiet, doing as any, { heavy: 1 } as any);
const names = () => pulls[0].labels.map((l: any) => l.name);
const published = async (fm = '') => {
  reset();
  await publishTask(task(), cfg());
  const pr = task().fm.pr as string;
  writes.length = 0;
  const tip = git(repo, 'rev-parse', 'task/T-1');
  const set = (more: string) => reset(`pr: ${pr}\n${more.replace('TIP', tip)}`);
  set(fm);
  return { pr, set };
};
const APPROVED = 'review_verdict: approved\nreviewed_sha: TIP\n';

test('a pull request not approved, or blocked, is held; approval makes it ready; settled ones are left alone', async () => {
  const { pr, set } = await published('review_verdict: changes\n');
  await pass();
  assert.equal(pulls[0].title, 'WIP: My title');
  assert.deepEqual(names(), ['do-not-merge']);
  assert.deepEqual(writes, ['PATCH /pulls/1', 'POST /labels', 'POST /issues/1/labels']);
  assert.equal(labels[0].color, '#B60205');
  writes.length = 0;
  await pass();
  assert.deepEqual(writes, []);

  set(APPROVED);
  assert.equal(await setApprovedLabel(repo, pr, 'approved'), '');
  await pass();
  assert.equal(pulls[0].title, 'My title');
  assert.deepEqual(names(), ['approved']);
  writes.length = 0;
  assert.equal(await setApprovedLabel(repo, pr, 'approved'), '');
  await pass();
  assert.deepEqual(writes, []);

  // blocked tasks are guarded too; the labels exist by now
  set(APPROVED);
  fs.writeFileSync(file, text().replace('status: review', 'status: blocked'));
  assert.equal(await setApprovedLabel(repo, pr, 'approved', false), '');
  await mergeApproved(cfg(), quiet, doing as any, { heavy: 1 } as any);
  assert.equal(pulls[0].title, 'WIP: My title');
  assert.deepEqual(names(), ['do-not-merge']);
  assert.equal(labels.length, 2);
});

test('a title a person marked is not doubled, and every marker goes when it is ready', async () => {
  const { set } = await published('review_verdict: changes\n');
  pulls[0].title = '[WIP] My title';
  await forgeFor(repo).setDraft(task().fm.pr, true);
  assert.equal(pulls[0].title, '[WIP] My title');
  assert.deepEqual(writes, []);
  pulls[0].title = 'WIP: [wip] My title';
  set(APPROVED);
  await pass();
  assert.equal(pulls[0].title, 'My title');
});

test('an approved pull request touching a protected path gets the needs-a-person label, once', async () => {
  await published(APPROVED);
  statuses = [status(1, 'CI / test (pull_request)', 'success')];
  const c = cfg((x) => (x.merge.protected_paths = ['a.txt']));
  const run = () => mergeApproved(c, quiet, doing as any, { heavy: 1 } as any);
  await run();
  assert.deepEqual(names(), ['needs-human-merge']);
  writes.length = 0;
  await run();
  assert.deepEqual(writes, []);
});

test('a refused label or title call is logged in the task and does not block it', async () => {
  await published('review_verdict: changes\n');
  failWrites = true;
  await pass();
  await pass();
  assert.equal(task().fm.status, 'review');
  const lines = text()
    .split('\n')
    .filter((l) => l.includes('do-not-merge guard'));
  assert.equal(lines.length, 1);
  assert.match(lines[0] as string, /could not convert to draft.*403.*could not add the do-not-merge label.*403/);
});

// From here on the base branch moves: these tests stay last.
const worktrees = path.join(root, '.wt');
const landing = () =>
  cfg((c) => {
    c.git.worktree_dir = '.wt';
    c.merge.pr_method = 'squash';
  });
const merge = () => mergeApproved(landing(), quiet, doing as any, { heavy: 1 } as any);
const approvedAndGreen = async () => {
  git(bare, 'update-ref', 'refs/heads/main', git(repo, 'rev-parse', 'main'));
  if (!fs.existsSync(path.join(worktrees, 'P-0001-t')))
    git(repo, 'worktree', 'add', '-q', path.join(worktrees, 'P-0001-t'), 'task/T-1');
  const made = await published(APPROVED);
  statuses = [status(1, 'CI / test (pull_request)', 'success')];
  return made;
};

test('a refused merge says why, read from the pull request and its checks', async () => {
  const { pr } = await published();
  const tip = git(repo, 'rev-parse', 'task/T-1');
  const refused = async (why: RegExp, head = tip) => {
    refusals = [405];
    await assert.rejects(forgeFor(repo).merge(pr, 'merge', head), why);
  };
  pulls[0].title = 'WIP: My title';
  await refused(/Forgejo refused the merge \(HTTP 405\): the pull request is a draft/);
  pulls[0].title = 'My title';
  statuses = [status(1, 'CI / lint (pull_request)', 'failure')];
  await refused(/failing checks: CI \/ lint/);
  statuses = [status(1, 'CI / lint (pull_request)', 'pending')];
  await refused(/checks not finished: CI \/ lint/);
  statuses = [];
  pulls[0].mergeable = false;
  git(repo, 'checkout', '-q', '-B', 'other', 'main');
  commit('a.txt', 'other\n');
  git(repo, 'push', '-q', '-f', bare, 'other:main');
  git(repo, 'checkout', '-q', 'main');
  await refused(/it conflicts with main/);
  git(bare, 'update-ref', 'refs/heads/main', git(repo, 'rev-parse', 'main'));
  // a refusal that passes on its own is asked again
  pulls[0].mergeable = true;
  merges.length = 0;
  refusals = [405];
  await forgeFor(repo).merge(pr, 'rebase', tip);
  assert.deepEqual(merges, [
    { Do: 'rebase', head_commit_id: tip },
    { Do: 'rebase', head_commit_id: tip },
  ]);
  git(bare, 'update-ref', 'refs/heads/main', git(repo, 'rev-parse', 'main'));
});

test('a refused merge leaves the task open with the reason in its log', async () => {
  await approvedAndGreen();
  refusals = [405, 405, 405];
  await merge();
  assert.equal(task().fm.status, 'review');
  assert.equal(task().fm.merge_attempts, 1);
  assert.match(
    text(),
    /merging the PR failed \(Forgejo refused the merge \(HTTP 405\): no cause visible.*attempt 1 of 3/,
  );
});

test('an approved pull request with green checks is merged, and the trace shows the commit and who merged', async () => {
  await approvedAndGreen();
  const tip = git(repo, 'rev-parse', 'task/T-1');
  await merge();
  assert.deepEqual(merges, [{ Do: 'squash', head_commit_id: tip }]);
  assert.equal(task().fm.status, 'done');
  assert.equal(task().fm.done_via, 'merged_by_dispatcher');
  assert.match(text(), /merged into main on Forgejo/);
  const trace = await traceOf('P-0001-t');
  assert.deepEqual(trace.merge, { sha: tip, by: 'sam' });
  assert.match(formatTrace(trace), new RegExp(`merge: ${tip.slice(0, 7)} by sam`));
  fs.writeFileSync(file, text().replace('merged_by_dispatcher', 'merged_by_person'));
  assert.ok((await traceOf('P-0001-t')).people.includes('PR merged by sam on Forgejo'));
});

test('a pull request merged by hand marks the task done; one closed unmerged blocks it', async () => {
  const c = cfg((x) => (x.reviewer.enabled = false));
  for (const [over, status_, more] of [
    [{ state: 'closed', merged: true }, 'done', /done: PR merged/],
    [{ state: 'closed' }, 'blocked', /PR closed without merging/],
  ] as const) {
    pulls.length = 0;
    const { set } = await published();
    set('');
    Object.assign(pulls[0], over);
    await dispatcherPass(c, false);
    assert.equal(task().fm.status, status_);
    assert.match(text(), more);
  }
});

const remoteHas = (branch: string) => git(bare, 'branch', '--list', branch) !== '';

test('cancelling closes the pull request with a comment and removes the remote branch', async () => {
  git(repo, 'branch', '-f', 'task/T-2', 'main');
  git(repo, 'push', '-q', bare, 'task/T-2');
  pulls.push(pull(1, { title: 'x', head: { ref: 'task/T-2', repo: { full_name: 'acme/demo' } } }));
  reset(`pr: ${WEB}/acme/demo/pulls/1\n`);
  fs.writeFileSync(file, text().replace('branch: task/T-1', 'branch: task/T-2'));
  assert.match(await cancelTask('P-0001-t'), /closed the PR/);
  assert.equal(pulls[0].state, 'closed');
  assert.deepEqual(comments, ['Task cancelled in the factory.']);
  assert.equal(remoteHas('task/T-2'), false);
  assert.equal(task().fm.status, 'cancelled');
});

test('an expired gardener pull request is closed on Forgejo and its branch removed', async () => {
  git(repo, 'push', '-q', bare, 'main:task/G-1');
  pulls.push(pull(1, { title: 'x', head: { ref: 'task/G-1', repo: { full_name: 'acme/demo' } } }));
  reset();
  const res = await expireGardenerPrs({
    cfg: cfg(),
    prs: [{ file, pr: `${WEB}/acme/demo/pulls/1`, repo, directory: '.', openedAt: 0 }],
    gardenerDir: path.join(root, 'gardener'),
  });
  assert.deepEqual(res.failed, []);
  assert.equal(pulls[0].state, 'closed');
  assert.equal(remoteHas('task/G-1'), false);
  assert.match(comments[0] as string, /The gardener closed this pull request/);
});
