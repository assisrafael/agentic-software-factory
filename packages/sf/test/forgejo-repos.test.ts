import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-forgejo-repos-'));
const control = path.join(tmp, 'factory');
const TOKEN = 'made-up-token';
const WEB = 'http://forgejo.invalid:3000';

// only the stored `fj` login may authenticate: no user or system git settings, no credential helper
const home = path.join(tmp, 'home');
fs.mkdirSync(home, { recursive: true });
Object.assign(process.env, {
  FACTORY_CONTROL: control,
  FACTORY_WORKSPACE: tmp,
  HOME: home,
  XDG_DATA_HOME: path.join(home, 'data'),
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_TERMINAL_PROMPT: '0',
});
delete process.env.GIT_CONFIG_COUNT;
delete process.env.NO_PROXY;
for (const k of ['HTTP_PROXY', 'http_proxy', 'ALL_PROXY', 'all_proxy']) delete process.env[k];

// a private Forgejo stand-in: git's HTTP backend behind the token, in its own process (git calls here block)
const projects = path.join(tmp, 'served');
const bare = path.join(projects, 'acme', 'demo.git');
const seed = path.join(tmp, 'seed');
const git = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, stdio: 'pipe' }).toString();
fs.mkdirSync(bare, { recursive: true });
git(bare, 'init', '-q', '--bare', '--initial-branch=main');
git(bare, 'config', 'http.receivepack', 'true');
git(tmp, 'init', '-q', '--initial-branch=main', seed);
fs.writeFileSync(path.join(seed, 'a.txt'), 'x');
git(seed, 'add', '.');
git(seed, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'init');
git(seed, 'push', '-q', bare, 'HEAD:refs/heads/main');

const script = path.join(tmp, 'server.mjs');
fs.writeFileSync(
  script,
  `import http from 'node:http';
import { spawn } from 'node:child_process';
const basic = 'Basic ' + Buffer.from('oauth2:${TOKEN}').toString('base64');
const server = http.createServer((req, res) => {
  if (req.headers.authorization !== basic) return res.writeHead(401, { 'www-authenticate': 'Basic realm="f"' }).end();
  const url = new URL(req.url, 'http://x');
  const cgi = spawn('git', ['http-backend'], {
    env: { ...process.env, GIT_PROJECT_ROOT: ${JSON.stringify(projects)}, GIT_HTTP_EXPORT_ALL: '1',
      PATH_INFO: url.pathname, QUERY_STRING: url.search.slice(1), REQUEST_METHOD: req.method, REMOTE_USER: 't',
      CONTENT_TYPE: req.headers['content-type'] ?? '', HTTP_CONTENT_ENCODING: req.headers['content-encoding'] ?? '',
      GIT_PROTOCOL: req.headers['git-protocol'] ?? '' },
  });
  req.pipe(cgi.stdin);
  let head = Buffer.alloc(0), sent = false;
  cgi.stdout.on('data', (d) => {
    if (sent) return res.write(d);
    head = Buffer.concat([head, d]);
    const at = head.indexOf('\\r\\n\\r\\n');
    if (at < 0) return;
    let status = 200;
    for (const line of head.subarray(0, at).toString().split('\\r\\n')) {
      const [k, v] = line.split(': ');
      if (k === 'Status') status = parseInt(v, 10); else res.setHeader(k, v);
    }
    res.writeHead(status);
    res.write(head.subarray(at + 4));
    sent = true;
  });
  cgi.stdout.on('end', () => res.end());
});
server.listen(0, '127.0.0.1', () => console.log(server.address().port));
`,
);
const server = spawn(process.execPath, [script], { stdio: ['ignore', 'pipe', 'inherit'] });
const port = await new Promise<string>((resolve) => server.stdout.once('data', (d) => resolve(String(d).trim())));
const API = `http://127.0.0.1:${port}`;
test.after(() => server.kill());

const keys = path.join(home, 'data', 'forgejo-cli', 'keys.json');
fs.mkdirSync(path.dirname(keys), { recursive: true });
fs.writeFileSync(keys, JSON.stringify({ hosts: { [`127.0.0.1:${port}`]: { token: TOKEN } } }));
const configText = `forge:\n  forgejo:\n    "${API}": ${WEB}\n`;
fs.mkdirSync(control, { recursive: true });
fs.writeFileSync(path.join(control, 'config.yml'), configText);

const { cloneRepo, cloneMissingRepos, resolveRepo } = await import('@software-factory/core');
const { forgejoGitEnv, commandEnv } = await import('../src/forge/git-auth.ts');
const { agentEnv } = await import('../src/agents/guard.ts');
const { git: engineGit, pushBranch } = await import('../src/lib-git.ts');
const { gitSync } = await import('../src/cli-sync.ts');
const { initFactory } = await import('../src/init.ts');

const hosts = { [API]: WEB };

test('an address on a declared host names a repository; others are refused as before', () => {
  for (const ref of [
    `${API}/acme/demo`,
    `${API}/acme/demo.git`,
    `${WEB}/acme/demo/`,
    `${WEB.replace('//', '//someone@')}/acme/demo.git`,
  ])
    assert.equal(resolveRepo(ref, tmp, hosts).path, path.join(tmp, '.repos', 'demo'), ref);
  for (const ref of [
    'http://other.invalid/acme/demo',
    `${API}/acme`,
    `${API}/acme/demo/pulls/1`,
    `${API}/acme/..`,
    `http://u:secret@127.0.0.1:${port}/acme/demo`,
    `${API}/acme/demo?token=1`,
  ])
    assert.match(resolveRepo(ref, tmp, hosts).error ?? '', /invalid repo reference/, ref);
  assert.match(resolveRepo(`${API}/acme/demo`, tmp).error ?? '', /invalid repo reference/);
  assert.throws(
    () => cloneRepo('http://u:secret@other.invalid/a/b', tmp, { forgejo: hosts }),
    (e: Error) => /forge\.forgejo/.test(e.message) && !e.message.includes('secret'),
  );
});

test('a private repository is cloned, fetched and pushed with the stored login only', async () => {
  const ws = path.join(tmp, 'ws');
  // the web address is out of reach: the clone goes through the API address
  const [done] = cloneMissingRepos([`${WEB}/acme/demo`], ws, { forgejo: hosts, env: forgejoGitEnv() });
  assert.equal(done?.cloned, true);
  const repo = done!.path;
  assert.ok(fs.existsSync(path.join(repo, 'a.txt')));
  await engineGit(repo, 'fetch', 'origin', 'main');
  assert.match(gitSync(repo, 'ls-remote', 'origin', 'refs/heads/main'), /refs\/heads\/main/);
  git(repo, 'branch', 'task/x');
  await pushBranch(repo, 'task/x');
  assert.match(git(bare, 'branch', '--list', 'task/x'), /task\/x/);
  const settings = fs.readFileSync(path.join(repo, '.git', 'config'), 'utf8');
  assert.match(settings, new RegExp(`url = ${API}/acme/demo.git`));
  for (const secret of [TOKEN, Buffer.from(`oauth2:${TOKEN}`).toString('base64')])
    assert.ok(!settings.includes(secret));
});

test('without the login the private repository is refused', () => {
  assert.throws(() => cloneRepo(`${API}/acme/demo`, path.join(tmp, 'nologin'), { forgejo: hosts }), /git clone/);
});

test('only git network commands of the engine get the token, never agents', () => {
  assert.equal(commandEnv('git', ['-C', tmp, 'commit']), undefined);
  assert.equal(commandEnv('sh', ['-c', 'true']), undefined);
  const env = commandEnv('git', ['-C', tmp, 'push'], { ...process.env, GIT_CONFIG_COUNT: '1' })!;
  assert.equal(env.GIT_CONFIG_KEY_1, `http.${API}/.extraHeader`);
  assert.equal(process.env.GIT_CONFIG_COUNT, undefined);
  assert.deepEqual(
    Object.keys(agentEnv(env)).filter((k) => k.startsWith('GIT_CONFIG')),
    [],
  );
});

test('init: a new factory says where to declare the host, and a second run clones', () => {
  const ws = path.join(tmp, 'new');
  const folder = path.join(ws, 'factory');
  const run = () => initFactory(folder, root, { ...process.env, FACTORY_WORKSPACE: ws }, [`${API}/acme/demo`]);
  assert.throws(run, (e: Error) => e.message.includes(path.join(folder, 'config.yml')) && /init again/.test(e.message));
  fs.writeFileSync(path.join(folder, 'config.yml'), configText);
  assert.ok(run().some((l) => l.startsWith('cloned ')));
});
