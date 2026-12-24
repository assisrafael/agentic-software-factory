// Smoke test of the Forgejo cycle: the built engine (dist/dispatch.mjs) against a fake Forgejo on localhost (REST API,
// git over HTTP on bare repos) with a fake agent. One factory holds a GitHub repository (fake `gh`) and a Forgejo one.
// The Forgejo task is published, gets a red check (re-run, then rework), is approved, gets a person's change request
// (rework, summary reply) and is merged; a second one is cancelled. No real instance, network, `claude` or `fj`.
// Run by smoke.mjs; it can also be run alone after `pnpm build`: `node packages/sf/test/smoke-forgejo.mjs`.
import { execFile, execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const here = path.dirname(fileURLToPath(import.meta.url));
const dispatch = path.resolve(here, '..', 'dist', 'dispatch.mjs');
const sample = path.resolve(here, '..', '..', '..', 'examples', 'factory');

const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} forgejo: ${what}`);
  if (!ok) failures.push(what);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const ws = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'sf-smoke-forgejo-')));
const factory = path.join(ws, 'factory');
const remotes = path.join(ws, 'remotes');
const bin = path.join(ws, 'bin');
const TOKEN = 'smoke-forgejo-token';

// an isolated home: no login, git settings or proxy of the person running the test is read
const env = {
  ...process.env,
  HOME: path.join(ws, 'home'),
  XDG_DATA_HOME: path.join(ws, 'data'),
  XDG_CONFIG_HOME: path.join(ws, 'home', '.config'),
  GIT_CONFIG_NOSYSTEM: '1',
  NO_PROXY: '127.0.0.1',
  no_proxy: '127.0.0.1',
  PATH: `${bin}${path.delimiter}${process.env.PATH}`,
  FACTORY_CONTROL: factory,
  FACTORY_WORKSPACE: ws,
  GIT_AUTHOR_NAME: 'smoke',
  GIT_AUTHOR_EMAIL: 'smoke@example.invalid',
  GIT_COMMITTER_NAME: 'smoke',
  GIT_COMMITTER_EMAIL: 'smoke@example.invalid',
};
delete env.CLAUDE_PLUGIN_ROOT;
delete env.GIT_CONFIG_GLOBAL;
delete env.GIT_CONFIG_COUNT;

const git = (cwd, ...a) => execFileSync('git', a, { cwd, env, encoding: 'utf8', stdio: 'pipe' }).trim();

// asynchronous: the fake Forgejo answers from this process while the engine runs
const run = (...a) =>
  new Promise((resolve) =>
    execFile(process.execPath, [dispatch, ...a], { cwd: factory, env, timeout: 60e3 }, (error, stdout, stderr) =>
      resolve({ status: error ? (error.code ?? 1) : 0, stdout, stderr }),
    ),
  );

// ---- the fake Forgejo -----------------------------------------------------------------------------------------------
const bare = path.join(remotes, 'igor', 'app.git');
const fj = {
  pulls: [],
  labels: [],
  comments: [], // { pr, body }
  reviews: [], // { pr, review, inline }
  statuses: new Map(), // sha -> list
  redShas: new Set(),
  greenBranches: new Set(),
  reruns: [],
  unauthorized: 0,
  unknown: [],
  nextStatus: 1,
};
const headOf = (branch) => {
  try {
    return git(bare, 'rev-parse', '--verify', `refs/heads/${branch}`);
  } catch {
    return '';
  }
};
const addStatus = (sha, state) => {
  const list = fj.statuses.get(sha) ?? [];
  list.push({
    id: fj.nextStatus++,
    context: 'CI / test (pull_request)',
    status: state,
    target_url: '/igor/app/actions/runs/1/jobs/0',
  });
  fj.statuses.set(sha, list);
};
// Checks of a commit: red for the first published tip, green on a later one of a branch allowed to pass, else waiting.
const statusesOf = (sha) => {
  if (!fj.statuses.has(sha)) {
    const p = fj.pulls.find((x) => headOf(x.branch) === sha);
    addStatus(sha, fj.redShas.has(sha) ? 'failure' : p && fj.greenBranches.has(p.branch) ? 'success' : 'pending');
  }
  return fj.statuses.get(sha);
};
const pullView = (p) => ({
  number: p.number,
  title: p.title,
  body: p.body,
  state: p.state,
  merged: p.merged,
  merge_commit_sha: p.mergeCommit,
  merged_by: p.merged ? { login: 'igor' } : null,
  draft: /^WIP:/i.test(p.title),
  mergeable: !/^WIP:/i.test(p.title),
  labels: fj.labels.filter((l) => p.labels.has(l.id)),
  created_at: p.createdAt,
  head: { ref: p.branch, sha: p.state === 'open' ? headOf(p.branch) : p.lastHead, repo: { full_name: 'igor/app' } },
  base: { ref: p.base, repo: { full_name: 'igor/app' } },
});

function api(method, url, body) {
  const route = url.pathname.replace(/^\/api\/v1/, '');
  const list = (all) => ({
    data: Number(url.searchParams.get('page') ?? 1) === 1 ? all : [],
    headers: { 'x-total-count': String(all.length) },
  });
  const repo = '/repos/igor/app';
  if (!route.startsWith(`${repo}/`)) return null;
  const rest = route.slice(repo.length);
  let m;
  if (rest === '/pulls' && method === 'GET') return list(fj.pulls.filter((p) => p.state === 'open').map(pullView));
  if (rest === '/pulls' && method === 'POST') {
    const p = {
      number: fj.pulls.length + 1,
      title: body.title,
      body: body.body,
      branch: body.head,
      base: body.base,
      state: 'open',
      merged: false,
      mergeCommit: null,
      labels: new Set(),
      createdAt: new Date().toISOString(),
    };
    fj.pulls.push(p);
    if (p.branch.includes('FJS-0001')) fj.redShas.add(headOf(p.branch));
    return { status: 201, data: pullView(p) };
  }
  if ((m = /^\/pulls\/(\d+)(\/.*)?$/.exec(rest))) {
    const p = fj.pulls[Number(m[1]) - 1];
    if (!p) return null;
    const sub = m[2] ?? '';
    if (!sub && method === 'GET') return { data: pullView(p) };
    if (!sub && method === 'PATCH') {
      if (body.title !== undefined) p.title = body.title;
      if (body.body !== undefined) p.body = body.body;
      if (body.state === 'closed') {
        p.lastHead = headOf(p.branch);
        p.state = 'closed';
      }
      return { status: 201, data: pullView(p) };
    }
    if (sub === '/merge' && method === 'POST') {
      const head = headOf(p.branch);
      const green = statusesOf(head).at(-1).status === 'success';
      if (p.state !== 'open' || /^WIP:/i.test(p.title) || !green)
        return { status: 405, data: { message: 'Please try again later' } };
      if (body.head_commit_id && body.head_commit_id !== head)
        return { status: 409, data: { message: 'head out of date' } };
      // a squash merge in the bare repo
      const tree = git(bare, 'merge-tree', '--write-tree', p.base, head).split('\n')[0];
      p.mergeCommit = git(bare, 'commit-tree', tree, '-p', headOf(p.base), '-m', p.title);
      git(bare, 'update-ref', `refs/heads/${p.base}`, p.mergeCommit);
      Object.assign(p, { state: 'closed', merged: true, lastHead: head, mergeMethod: body.Do });
      return { data: null };
    }
    if (sub === '/reviews' && method === 'GET')
      return list(fj.reviews.filter((r) => r.pr === p.number).map((r) => r.review));
    const c = /^\/reviews\/(\d+)\/comments$/.exec(sub);
    if (c && method === 'GET') return { data: fj.reviews.find((r) => r.review.id === Number(c[1]))?.inline ?? [] };
    return null;
  }
  if ((m = /^\/commits\/([0-9a-f]+)\/statuses$/.exec(rest))) return list(statusesOf(m[1]));
  if (rest === '/labels' && method === 'GET') return list(fj.labels);
  if (rest === '/labels' && method === 'POST') {
    const label = { id: fj.labels.length + 1, name: body.name, color: body.color };
    fj.labels.push(label);
    return { status: 201, data: label };
  }
  if ((m = /^\/issues\/(\d+)\/labels(?:\/(\d+))?$/.exec(rest))) {
    const p = fj.pulls[Number(m[1]) - 1];
    if (method === 'POST') for (const id of body.labels) p.labels.add(id);
    else if (method === 'DELETE') p.labels.delete(Number(m[2]));
    else return null;
    return { data: [] };
  }
  if ((m = /^\/issues\/(\d+)\/comments$/.exec(rest)) && method === 'POST') {
    fj.comments.push({ pr: Number(m[1]), body: body.body });
    return { status: 201, data: {} };
  }
  if ((m = /^\/branches\/(.+)$/.exec(rest)) && method === 'DELETE') {
    git(bare, 'update-ref', '-d', `refs/heads/${m[1].split('/').map(decodeURIComponent).join('/')}`);
    return { status: 204, data: null };
  }
  if (rest === '/actions/runs') return { data: { workflow_runs: [{ id: 7, index_in_repo: 1 }] } };
  if (rest === '/actions/runs/7/jobs') return { data: [{ id: 11, name: 'test' }] };
  if (rest === '/actions/jobs/11')
    return { data: { id: 11, steps: [{ name: 'run the smoke tests', status: 'failure' }] } };
  if (rest === '/actions/jobs/11/logs')
    return { text: '2026-01-01T00:00:00.000Z expected 2 lines in smoke.txt, got 1\n' };
  if (rest === '/actions/jobs/11/rerun' && method === 'POST') {
    for (const sha of fj.redShas) {
      fj.reruns.push(sha);
      addStatus(sha, 'pending');
      addStatus(sha, 'failure');
    }
    return { status: 204, data: null };
  }
  if ((m = /^\/collaborators\/([^/]+)\/permission$/.exec(rest)))
    return { data: { permission: m[1] === 'alice' ? 'write' : 'read' } };
  return null;
}

// git over HTTP, through `git http-backend` (CGI)
function gitHttp(req, res, url) {
  const child = spawn('git', ['http-backend'], {
    env: {
      ...env,
      GIT_PROJECT_ROOT: remotes,
      GIT_HTTP_EXPORT_ALL: '1',
      PATH_INFO: url.pathname,
      QUERY_STRING: url.search.slice(1),
      REQUEST_METHOD: req.method,
      CONTENT_TYPE: req.headers['content-type'] ?? '',
      GIT_PROTOCOL: req.headers['git-protocol'] ?? '',
      REMOTE_USER: 'smoke',
    },
  });
  (req.headers['content-encoding'] === 'gzip' ? req.pipe(zlib.createGunzip()) : req).pipe(child.stdin);
  const out = [];
  child.stdout.on('data', (d) => out.push(d));
  child.on('close', () => {
    const all = Buffer.concat(out);
    const end = all.indexOf('\r\n\r\n');
    let status = 200;
    for (const line of all.subarray(0, end).toString().split('\r\n')) {
      const [name, value] = line.split(/:\s*/, 2);
      if (name.toLowerCase() === 'status') status = parseInt(value, 10);
      else if (name) res.setHeader(name, value);
    }
    res.writeHead(status);
    res.end(all.subarray(end + 4));
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const isApi = url.pathname.startsWith('/api/v1/');
  const basic = `Basic ${Buffer.from(`oauth2:${TOKEN}`).toString('base64')}`;
  if (req.headers.authorization !== (isApi ? `token ${TOKEN}` : basic)) {
    // the engine sends the login with every API call and every git network command
    fj.unauthorized++;
    res.writeHead(401, { 'www-authenticate': 'Basic realm="smoke"' });
    res.end();
    return;
  }
  if (!isApi) return gitHttp(req, res, url);
  let text = '';
  req.on('data', (d) => (text += d));
  req.on('end', () => {
    let r;
    try {
      r = api(req.method, url, text ? JSON.parse(text) : {});
    } catch (e) {
      r = { status: 500, data: { message: String(e) } };
    }
    if (!r) {
      fj.unknown.push(`${req.method} ${url.pathname}`);
      r = { status: 404, data: { message: 'not found' } };
    }
    res.writeHead(r.status ?? 200, {
      'content-type': r.text === undefined ? 'application/json' : 'text/plain',
      ...r.headers,
    });
    res.end(r.text ?? (r.data === null ? '' : JSON.stringify(r.data)));
  });
});

// ---- the fakes on PATH and the fake agent ---------------------------------------------------------------------------
const writeScript = (file, text) => {
  fs.writeFileSync(file, `#!${process.execPath}\n${text}`);
  fs.chmodSync(file, 0o755);
};
const ghLog = path.join(ws, 'gh-calls.jsonl');
const fjUsed = path.join(ws, 'fj-used');

function writeFakes() {
  fs.mkdirSync(bin);
  // stands where the Forgejo command line tool would be: any call is a failure
  writeScript(
    path.join(bin, 'fj'),
    `require('node:fs').appendFileSync(${JSON.stringify(fjUsed)}, 'x');\nprocess.exit(127);\n`,
  );
  writeScript(
    path.join(bin, 'gh'),
    `const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const a = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(ghLog)}, JSON.stringify({ cwd: process.cwd(), args: a.slice(0, 2).join(' ') }) + '\\n');
const state = ${JSON.stringify(path.join(ws, 'gh-pr.json'))};
const pr = fs.existsSync(state) ? JSON.parse(fs.readFileSync(state, 'utf8')) : null;
const save = (v) => fs.writeFileSync(state, JSON.stringify(v));
const out = (v) => process.stdout.write(typeof v === 'string' ? v : JSON.stringify(v));
const key = a.slice(0, 2).join(' ');
if (key === 'pr create') {
  const url = 'https://github.com/smoke/gh-app/pull/1';
  save({ url, head: a[a.indexOf('--head') + 1], base: a[a.indexOf('--base') + 1], draft: false, labels: [] });
  out(url);
} else if (key === 'pr view' && pr) {
  if (a.includes('.url')) out(pr.url);
  else
    out({
      headRefName: pr.head, baseRefName: pr.base, isCrossRepository: false, state: 'OPEN', mergeable: 'MERGEABLE',
      mergeStateStatus: 'CLEAN', reviews: [], comments: [], statusCheckRollup: [], isDraft: pr.draft,
      labels: pr.labels.map((name) => ({ name })),
      headRefOid: execFileSync('git', ['rev-parse', pr.head], { encoding: 'utf8' }).trim(),
    });
} else if (key === 'pr edit' && pr) {
  const add = a.indexOf('--add-label');
  const remove = a.indexOf('--remove-label');
  if (add > 0) pr.labels.push(a[add + 1]);
  if (remove > 0) pr.labels = pr.labels.filter((l) => l !== a[remove + 1]);
  save(pr);
} else if (key === 'pr ready' && pr) save({ ...pr, draft: a.includes('--undo') });
else if (key === 'label create') out('');
else process.exit(1);
`,
  );
  // the builder commits a line and reports, noting the person's comment once there is one; the reviewer approves
  writeScript(
    path.join(ws, 'fake-claude.cjs'),
    `const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
process.stdin.on('data', () => {});
process.stdin.on('end', () => {
  const me = process.env.FACTORY_TASK;
  if (process.env.FACTORY_ROLE === 'reviewer') {
    const sha = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    execFileSync('sf-reviewer', ['verdict', '--verdict', 'approved', '--sha', sha]);
  } else {
    const file = fs.globSync('projects/*/tasks/' + me + '.md', { cwd: process.env.FACTORY_CONTROL })[0];
    const human = fs.readFileSync(process.env.FACTORY_CONTROL + '/' + file, 'utf8').includes('source: human');
    fs.appendFileSync('smoke.txt', 'built by the fake agent\\n');
    execFileSync('git', ['add', 'smoke.txt']);
    execFileSync('git', ['commit', '-q', '-m', 'fake agent work']);
    execFileSync('sf-builder', ['result', '--summary', '-'], {
      input: '## What changed\\n- added a line to smoke.txt\\n\\n## How it was checked\\n- the smoke test\\n' +
        (human ? '\\n## Notes for the reviewer\\n- smoke.txt:1 fixed: reworded the first line\\n' : ''),
    });
  }
  console.log(JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: 'ok' }));
});
`,
  );
}

// ---- the factory ----------------------------------------------------------------------------------------------------
const proj = path.join(factory, 'projects', 'forge');
const taskFile = (name) => path.join(proj, 'tasks', `${name}.md`);
const text = (name) => fs.readFileSync(taskFile(name), 'utf8');
const field = (name, key) => text(name).match(new RegExp(`^${key}: (.*)$`, 'm'))?.[1];
const writeProject = (merge) =>
  fs.writeFileSync(
    path.join(proj, 'project.md'),
    `---\nid: FJS\nstatus: active\npriority: high\nmerge: ${merge}\nrepos: [app, gh-app]\n---\n\n# forge\n\n## Goal\nSmoke test.\n`,
  );
const newTask = (name, repo) =>
  fs.writeFileSync(
    taskFile(name),
    `---\nstatus: todo\nrepo: ${repo}\ndepends_on: []\ntouches: []\noverlap: off\nupdated: 2026-01-01 00:00\n---\n\n# ${name}\n\n## Goal\nAdd a line.\n\n## Log\n\n`,
  );

// passes of the dispatcher until `cond` holds
let last = { stdout: '', stderr: '' };
const until = async (cond, tries = 100) => {
  for (let i = 0; i < tries && !cond(); i++) {
    await sleep(200);
    last = await run('once');
  }
  return cond();
};
const step = async (what, cond) => {
  const ok = await until(cond);
  check(ok, what);
  if (!ok) throw new Error(`stopped at "${what}"; last pass: ${last.stdout.slice(-600)}${last.stderr.slice(-600)}`);
};

try {
  if (!fs.existsSync(dispatch)) throw new Error(`${dispatch} is missing: run pnpm build first`);
  for (const d of [env.HOME, path.join(env.XDG_DATA_HOME, 'forgejo-cli'), path.join(ws, '.repos')])
    fs.mkdirSync(d, { recursive: true });
  writeFakes();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const host = `127.0.0.1:${server.address().port}`;
  const address = `http://${host}`;
  fs.writeFileSync(
    path.join(env.XDG_DATA_HOME, 'forgejo-cli', 'keys.json'),
    JSON.stringify({ hosts: { [host]: { type: 'Application', name: 'smoke', token: TOKEN } } }),
  );

  // two bare remotes with one commit: `app` is served by the fake Forgejo, `gh-app` stands for GitHub
  const seed = path.join(ws, 'seed');
  git(ws, 'init', '-q', '-b', 'main', seed);
  fs.writeFileSync(path.join(seed, 'README.md'), 'target\n');
  git(seed, 'add', '.');
  git(seed, 'commit', '-q', '-m', 'init');
  const ghBare = path.join(remotes, 'gh-app.git');
  git(ws, 'clone', '-q', '--bare', seed, bare);
  git(ws, 'clone', '-q', '--bare', seed, ghBare);
  git(bare, 'config', 'http.receivepack', 'true');
  git(ws, 'clone', '-q', ghBare, path.join(ws, '.repos', 'gh-app'));

  fs.cpSync(sample, factory, {
    recursive: true,
    filter: (s) => !['.dispatcher', 'projects', 'tasks'].includes(path.basename(s)),
  });
  const cfgFile = path.join(factory, 'config.yml');
  fs.writeFileSync(
    cfgFile,
    fs
      .readFileSync(cfgFile, 'utf8')
      .replace(/^(\s*claude_command:)\s*\S+/m, `$1 ${path.join(ws, 'fake-claude.cjs')}`)
      .replace(/^(\s*scout:)\s*\S+/m, '$1 false') + `\nforge:\n  forgejo:\n    "${address}": "${address}"\n`,
  );
  fs.mkdirSync(path.join(proj, 'tasks'), { recursive: true });
  writeProject('manual');

  const clone = await run('repo', 'clone', `${address}/igor/app`);
  check(clone.status === 0, `the Forgejo repository is cloned with the stored login (${clone.stdout}${clone.stderr})`);

  const red = 'FJS-0001-cycle';
  const cancelled = 'FJS-0002-cancel';
  const gh = 'FJS-0003-github';
  newTask(red, 'app');
  newTask(gh, 'gh-app');
  const pull = () => fj.pulls.find((p) => p.branch === `task/${red}`);
  const approvedOnPr = () =>
    !!pull() && pullView(pull()).labels.some((l) => l.name === 'approved') && !pullView(pull()).draft;

  // publish
  await step('publish: the branch is pushed and a pull request is opened', () => !!pull() && !!field(red, 'pr'));
  check(
    field(red, 'pr') === `${address}/igor/app/pulls/${pull().number}`,
    `publish: the task records ${field(red, 'pr')}`,
  );
  check(/added a line to smoke\.txt/.test(pull().body), 'publish: the pull request carries the builder summary');
  const firstTip = [...fj.redShas][0];

  // red check: one re-run, then rework
  await step('red check: the failed job is re-run once', () => field(red, 'ci_rerun_sha') === firstTip);
  check(fj.reruns.length === 1, `red check: exactly one re-run was requested (${fj.reruns.length})`);
  check(field(red, 'ci_round') === undefined, 'red check: the re-run counts no CI round');
  // the engine gives a re-run two minutes before reading the result again: age it
  fs.chmodSync(taskFile(red), 0o644);
  fs.writeFileSync(taskFile(red), text(red).replace(/^ci_rerun_at: .*$/m, 'ci_rerun_at: 0'));
  fj.greenBranches.add(`task/${red}`); // tips pushed from now on pass
  await step('red check: a second failure sends the task back to the builder', () => field(red, 'ci_round') === '1');
  check(
    /run the smoke tests/.test(text(red)) && /expected 2 lines in smoke\.txt/.test(text(red)),
    'red check: the builder gets the failing step and the end of its log',
  );
  await step(
    'approval: the reworked tip is pushed, approved and labelled on a ready pull request',
    () => headOf(`task/${red}`) !== firstTip && approvedOnPr(),
  );
  check(field(red, 'status') === 'review' && !pull().merged, 'approval: with manual merge it waits for a person');

  // a person's change request, rework and summary reply
  const approvedTip = headOf(`task/${red}`);
  const when = new Date().toISOString();
  fj.reviews.push({
    pr: pull().number,
    review: {
      id: 1,
      user: { login: 'alice' },
      body: 'Please reword.',
      state: 'REQUEST_CHANGES',
      submitted_at: when,
      updated_at: when,
      comments_count: 1,
    },
    inline: [
      { id: 5, user: { login: 'alice' }, body: 'Reword this line.', path: 'smoke.txt', position: 1, created_at: when },
    ],
  });
  await step(
    'change request: the task goes back to the builder as human feedback',
    () => field(red, 'rework_round') === '1',
  );
  check(
    /source: human/.test(text(red)) && /Reword this line\./.test(text(red)),
    "change request: the task holds the person's words",
  );
  check(
    fj.comments.some((c) => c.pr === pull().number && /Taken in: rework round 1/.test(c.body)),
    'change request: the pull request is told the comments were taken in',
  );
  const summaries = () => fj.comments.filter((c) => c.pr === pull().number && /Reworked in /.test(c.body));
  await step('summary reply: posted once the reworked tip is approved', () => summaries().length > 0 && approvedOnPr());
  check(headOf(`task/${red}`) !== approvedTip, 'summary reply: the rework pushed a new tip');
  check(
    /`smoke\.txt:1` fixed: reworded the first line/.test(summaries()[0].body),
    `summary reply: it lists the comment as fixed (${summaries()[0].body})`,
  );

  // merge
  writeProject('auto');
  await step(
    'merge: the approved pull request is merged and the task is done',
    () => pull().merged && field(red, 'status') === 'done',
  );
  check(pull().mergeMethod === 'squash', `merge: with the configured method (${pull().mergeMethod})`);
  check(/smoke\.txt/.test(git(bare, 'ls-tree', '--name-only', 'main')), 'merge: the work is on main of the remote');
  check(summaries().length === 1, `summary reply: posted only once (${summaries().length})`);

  // cancel: its checks never finish, so it stays in review
  writeProject('manual');
  newTask(cancelled, 'app');
  const second = () => fj.pulls.find((p) => p.branch === `task/${cancelled}`);
  await step(
    'cancel: a second task is published',
    () => !!second() && !!field(cancelled, 'pr') && field(cancelled, 'status') === 'review',
  );
  const out = await run('cancel', cancelled);
  check(
    out.status === 0 && field(cancelled, 'status') === 'cancelled',
    `cancel: the task is cancelled (${out.stdout}${out.stderr})`,
  );
  check(second().state === 'closed' && !second().merged, 'cancel: the pull request is closed without merging');
  check(
    fj.comments.some((c) => c.pr === second().number && /cancelled/i.test(c.body)),
    'cancel: the pull request says why',
  );
  check(headOf(`task/${cancelled}`) === '', 'cancel: the branch is deleted on the remote');

  // the GitHub task of the same factory went through `gh`, and `gh` never ran for the Forgejo repository
  await step(
    'GitHub side: the other task of this factory is published and approved',
    () => field(gh, 'status') === 'review' && field(gh, 'review_verdict') === 'approved',
  );
  check(
    field(gh, 'pr') === 'https://github.com/smoke/gh-app/pull/1',
    `GitHub side: its pull request is on GitHub (${field(gh, 'pr')})`,
  );
  const ghCalls = fs
    .readFileSync(ghLog, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l));
  const forgejoDirs = [path.join(ws, '.repos', 'app'), ...[red, cancelled].map((n) => path.join(ws, '.worktrees', n))];
  check(!ghCalls.some((c) => forgejoDirs.includes(c.cwd)), 'gh is never run for the Forgejo repository');
  check(fj.unauthorized === 0, `every request carried the stored login (${fj.unauthorized} without)`);
  check(!fs.existsSync(fjUsed), 'no Forgejo command line tool was used');
  check(fj.unknown.length === 0, `every API call was one the fake knows (${fj.unknown.join(', ')})`);
} catch (e) {
  check(false, e instanceof Error ? e.message : String(e));
} finally {
  server.closeAllConnections();
  server.close();
  if (process.env.SMOKE_KEEP) console.log(ws);
  else fs.rmSync(ws, { recursive: true, force: true, maxRetries: 3 });
}

if (failures.length) {
  console.error(`forgejo smoke test failed: ${failures.length} check(s)`);
  process.exit(1);
}
