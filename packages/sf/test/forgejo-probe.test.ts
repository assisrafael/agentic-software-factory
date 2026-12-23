// scripts/forgejo-probe.mjs against a fake Forgejo API and a fake git.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../../../scripts/forgejo-probe.mjs', import.meta.url));
const TOKEN = 'fake0token1fake2token3fake4token5fake6tok';
const BASIC = Buffer.from(`igor:${TOKEN}`).toString('base64');
const SECTIONS = [
  'Allowed merge methods',
  'Refused merge: draft',
  'Refused merge: conflict',
  'Refused merge: outdated head',
  'Refused merge: failing checks',
  '"WIP:" title and draft state',
  'Commit statuses written by Actions',
  'actions/checkout and a command on the runner',
  'From a status to its job and log',
  'Re-running a job',
  "Another user's permission on the repository",
  'Reviews',
  'Inline comments',
  'Labels',
  'Git fetch over HTTP with the token',
  'Git push over HTTP with the token',
  'SSH remotes on another host name',
];

type Json = Record<string, any>;
let server: http.Server;
let url: string;
let tmp: string;
let requests: { method: string; path: string; body: Json }[] = [];
let branches = new Map<string, string>();
let pulls: Json[] = [];
let statuses: Json[] = [];
let rules = new Set<string>();
let labels = new Set<number>();
let runs: Json[] = [];
let ids = 100;
let runnerOnline = true;
let reran = false;

function reset() {
  requests = [];
  branches = new Map([['main', 'a'.repeat(40)]]);
  pulls = [];
  statuses = [];
  rules = new Set();
  labels = new Set();
  runs = [];
  runnerOnline = true;
  reran = false;
}

const sha = () => String(++ids).padStart(40, '0');
const status = (commit: string, job: number, name: string, state: string) =>
  statuses.push({
    id: ++ids,
    sha: commit,
    context: `sf-probe / ${name} (pull_request)`,
    status: state,
    target_url: `/igor/repo/actions/runs/7/jobs/${job}`,
  });

function handle(method: string, route: string, query: URLSearchParams, body: Json): [number, any] {
  const at = (pattern: RegExp) => pattern.exec(route);
  let m: RegExpExecArray | null;
  if (route === '/user') return [200, { login: 'igor' }];
  if (route === '/version') return [200, { version: '17.0.4' }];
  if (route === '')
    return [
      200,
      {
        default_branch: 'main',
        allow_merge_commits: true,
        allow_squash_merge: false,
        default_merge_style: 'merge',
        clone_url: 'http://web.invalid/igor/repo.git',
        ssh_url: 'git@ssh.invalid:igor/repo.git',
        owner: { login: 'igor' },
      },
    ];
  if (route === '/collaborators') return [200, [{ login: 'kim' }]];
  // The token echoed by the server must not reach the output.
  if (at(/^\/collaborators\/kim\/permission$/)) return [403, { message: `denied ${TOKEN}` }];
  if (route === '/pulls' && method === 'GET') return [200, pulls];
  if (route === '/pulls') {
    const head = branches.get(body.head)!;
    const pull = {
      number: pulls.length + 1,
      title: body.title,
      draft: body.title.startsWith('WIP:'),
      state: 'open',
      merged: false,
      mergeable: !body.head.endsWith('-conflict'),
      base: { ref: body.base },
      head: { ref: body.head, sha: head },
      labels: [],
      reviews: [] as Json[],
    };
    pulls.push(pull);
    if (!body.title.includes('conflicting')) {
      runs.push({ id: 55, index_in_repo: 7, status: 'failure', sha: head });
      status(head, 0, 'pass', 'pending');
      if (runnerOnline) {
        status(head, 0, 'pass', 'success');
        status(head, 1, 'fail', 'failure');
      }
    }
    return [201, pull];
  }
  if ((m = at(/^\/pulls\/(\d+)$/))) {
    const pull = pulls.find((p) => p.number === Number(m![1]))!;
    if (method === 'PATCH') {
      Object.assign(pull, body);
      pull.draft = pull.title.startsWith('WIP:');
    }
    return [method === 'PATCH' ? 201 : 200, pull];
  }
  if (at(/^\/pulls\/\d+\/merge$/)) return [405, { message: `not allowed ${BASIC}` }];
  if ((m = at(/^\/pulls\/(\d+)\/reviews$/))) {
    const { reviews } = pulls.find((p) => p.number === Number(m![1]))!;
    if (method === 'POST') reviews.push({ id: 9, state: 'COMMENT', comments_count: 1, user: { login: 'igor' } });
    return [200, reviews];
  }
  if (at(/\/reviews\/9\/comments$/)) return [200, [{ id: 31, pull_request_review_id: 9, path: 'x.txt', position: 1 }]];
  if (route === '/labels') {
    labels.add(4);
    return [201, { id: 4, name: body.name }];
  }
  if (route === '/labels/4') {
    labels.delete(4);
    return [204, null];
  }
  if (at(/^\/issues\/\d+\/labels$/)) return [200, [{ id: 4, name: 'sf-probe', color: '888888' }]];
  if ((m = at(/^\/issues\/(\d+)$/))) {
    pulls = pulls.filter((pull) => pull.number !== Number(m![1]));
    return [204, null];
  }
  if (route === '/branches') {
    branches.set(body.new_branch_name, branches.get(body.old_branch_name)!);
    return [201, {}];
  }
  if ((m = at(/^\/branches\/(.+)$/))) {
    const name = decodeURIComponent(m[1]!);
    if (method === 'DELETE') return [branches.delete(name) ? 204 : 404, null];
    return [200, { commit: { id: branches.get(name) } }];
  }
  if (route === '/contents') {
    const commit = sha();
    branches.set(body.branch, commit);
    return [201, { commit: { sha: commit } }];
  }
  if (at(/^\/contents\//)) return [404, {}];
  if (route === '/branch_protections') {
    rules.add(body.rule_name);
    return [201, {}];
  }
  if ((m = at(/^\/branch_protections\/(.+)$/))) {
    if (method === 'DELETE') rules.delete(decodeURIComponent(m[1]!));
    return [200, {}];
  }
  if ((m = at(/^\/(?:statuses\/(\w+)|commits\/(\w+)\/status)$/))) {
    if (m[2]) return [200, { state: 'failure' }];
    return [200, statuses.filter((row) => row.sha === m![1])];
  }
  if (route === '/actions/runners') return [200, [{ name: 'lxc', status: 'online', labels: ['ubuntu-latest'] }]];
  if (route === '/actions/runs')
    return [200, { workflow_runs: runs.filter((run) => run.sha === query.get('head_sha')) }];
  if ((m = at(/^\/actions\/runs\/(\d+)$/))) {
    runs = runs.filter((run) => run.id !== Number(m![1]));
    return [204, null];
  }
  if (at(/^\/actions\/runs\/55\/jobs$/))
    return [
      200,
      [
        { id: 70, run_id: 55, name: 'pass', attempt: 1 },
        { id: 71, run_id: 55, name: 'fail', attempt: 1 },
      ],
    ];
  if ((m = at(/^\/actions\/jobs\/(\d+)$/)))
    return [200, { status: 'success', attempt: 1, steps: [{ number: 0, name: 'Set up job' }] }];
  if (at(/^\/actions\/jobs\/\d+\/logs$/))
    return [200, `secret ${TOKEN}\n2026-12-23T10:00:00Z 0123abc sf-probe: change\n`];
  if (at(/^\/actions\/jobs\/71\/rerun$/)) {
    if (reran) return [400, { message: 'the job has not finished' }];
    reran = true;
    status(runs[0]!.sha, 1, 'fail', 'pending');
    status(runs[0]!.sha, 1, 'fail', 'failure');
    return [204, null];
  }
  return [404, { message: `no route ${route}` }];
}

before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-probe-test-'));
  // A git that records its arguments and, on push, fails while printing the credentials it was given.
  fs.writeFileSync(
    path.join(tmp, 'git'),
    `#!/bin/sh
echo "$@" >> "${tmp}/git.log"
if [ "$1" = push ]; then echo "rejected $GIT_CONFIG_VALUE_2 ${TOKEN}" >&2; exit 1; fi
`,
    { mode: 0o755 },
  );
  server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      const { pathname, searchParams } = new URL(req.url!, 'http://x');
      const route = pathname.replace('/api/v1', '').replace('/repos/igor/repo', '');
      const body = raw ? JSON.parse(raw) : {};
      requests.push({ method: req.method!, path: route, body });
      assert.equal(req.headers.authorization, `token ${TOKEN}`);
      const [code, data] = handle(req.method!, route, searchParams, body);
      res.statusCode = code;
      res.end(typeof data === 'string' ? data : data === null ? '' : JSON.stringify(data));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const host = `127.0.0.1:${(server.address() as AddressInfo).port}`;
  url = `http://${host}`;
  fs.writeFileSync(
    path.join(tmp, 'keys.json'),
    JSON.stringify({ hosts: { [host]: { type: 'Application', token: TOKEN } } }),
  );
});

after(() => {
  server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

function probe(args: string[], input = '', instance = url) {
  const out = path.join(tmp, 'report.md');
  fs.rmSync(out, { force: true });
  fs.rmSync(path.join(tmp, 'git.log'), { force: true });
  const child = spawn(
    process.execPath,
    [
      script,
      ...['--url', instance, '--repo', 'igor/repo', '--keys', path.join(tmp, 'keys.json')],
      ...['--out', out, '--poll', '0', '--wait', '1', ...args],
    ],
    { env: { ...process.env, PATH: `${tmp}${path.delimiter}${process.env.PATH}` } },
  );
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (chunk) => (stdout += chunk));
  child.stderr.on('data', (chunk) => (stderr += chunk));
  child.stdin.end(input);
  return new Promise<{
    code: number | null;
    stdout: string;
    stderr: string;
    file: string;
    git: string;
  }>((resolve) =>
    child.on('close', (code) => {
      const read = (file: string) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '');
      resolve({ code, stdout, stderr, file: read(out), git: read(path.join(tmp, 'git.log')) });
    }),
  );
}

const section = (report: string, title: string) =>
  report.split('\n## ').find((part) => part.startsWith(`${title}\n`)) ?? '';

function assertEveryPoint(report: string) {
  for (const title of SECTIONS) assert.match(section(report, title), /^- \S/m, `no answer or reason for ${title}`);
}

function assertNoToken(...texts: string[]) {
  for (const text of texts) {
    assert.ok(!text.includes(TOKEN), 'the token is in the output');
    assert.ok(!text.includes(BASIC), 'the encoded token is in the output');
  }
}

test('without --write it only reads, and every point is answered or not checked', async () => {
  reset();
  const run = await probe([]);
  assert.equal(run.code, 0, run.stderr);
  assert.deepEqual([...new Set(requests.map((r) => r.method))], ['GET']);
  assert.doesNotMatch(run.git, /push|fetch/);
  assert.equal(run.file, run.stdout);
  assertEveryPoint(run.stdout);
  assert.match(section(run.stdout, 'Re-running a job'), /Not checked: .*--write/);
  assert.match(section(run.stdout, 'Allowed merge methods'), /allow_squash_merge=false/);
  assertNoToken(run.stdout, run.stderr, run.file, run.git);
});

test('a confirmation that does not match creates nothing', async () => {
  reset();
  const run = await probe(['--write'], 'yes\n');
  assert.equal(run.code, 1);
  assert.match(run.stderr, /This will create[\s\S]*branches[\s\S]*not confirmed/);
  assert.ok(requests.every((r) => r.method === 'GET'));
});

test('with --write it answers every point, keeps off the default branch and cleans up', async () => {
  reset();
  const run = await probe(['--write'], 'create in igor/repo\n');
  assert.equal(run.code, 0, run.stderr);
  const report = run.stdout;
  assertEveryPoint(report);
  for (const [title, expected] of [
    ['Refused merge: draft', /refused: HTTP 405/],
    ['Refused merge: conflict', /refused: HTTP 405/],
    ['Refused merge: outdated head', /behind a base[^\n]*refused: HTTP 405/],
    ['Refused merge: failing checks', /one failed: refused/],
    ['"WIP:" title and draft state', /draft=`true`[\s\S]*draft=`false`/],
    ['actions/checkout and a command on the runner', /0123abc sf-probe: change/],
    ['From a status to its job and log', /job id 70 matched by name[\s\S]*job id 71/],
    ['Re-running a job', /HTTP 204[\s\S]*Statuses added by the re-run: 2/],
    ['Reviews', /"id":9/],
    ['Inline comments', /"id":31/],
    ['Labels', /label id 4: HTTP 200/],
    ['Git push over HTTP with the token', /rejected/],
  ] as const)
    assert.match(section(report, title), expected, title);

  for (const { method, path: route, body } of requests) {
    if (method === 'GET') continue;
    for (const branch of [body.branch, body.new_branch_name, body.head, body.base].filter(Boolean))
      assert.match(branch, /^sf-probe-[0-9a-f]{8}-/, `${method} ${route}`);
    assert.doesNotMatch(route, /^\/branches\/main$/);
  }
  assert.deepEqual([...branches.keys()], ['main']);
  assert.equal(branches.get('main'), 'a'.repeat(40));
  assert.deepEqual([pulls, runs, [...rules], [...labels]], [[], [], [], []]);
  assertNoToken(run.stdout, run.stderr, run.file, run.git);
});

test('jobs that never finish are reported as not checked, and cleanup still runs', async () => {
  reset();
  runnerOnline = false;
  const run = await probe(['--write'], 'create in igor/repo\n');
  assertEveryPoint(run.stdout);
  for (const title of ['actions/checkout and a command on the runner', 'Re-running a job'])
    assert.match(section(run.stdout, title), /Not checked: /);
  assert.deepEqual([...branches.keys()], ['main']);
});

test('a host without a stored login is named, and nothing is called', async () => {
  reset();
  const run = await probe([], '', 'http://other.invalid:3000');
  assert.equal(run.code, 1);
  assert.match(run.stderr, /no login for other\.invalid:3000 .*auth add-token/);
  assert.equal(requests.length, 0);
});
