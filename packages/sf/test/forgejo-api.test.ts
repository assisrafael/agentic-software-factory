// The Forgejo client against a local fake server: login, host detection, pagination, time limit and secrecy.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { inspect } from 'node:util';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-forgejo-'));
const factory = path.join(root, 'factory');
fs.mkdirSync(factory);
fs.writeFileSync(path.join(factory, 'config.yml'), 'dispatcher:\n  command_timeout_seconds: 1\n');
process.env.FACTORY_CONTROL = factory;
const { forgejoApi, forgejoHostOf, readToken } = await import('../src/forge/forgejo-api.ts');
const { enableHeartbeat } = await import('../src/lib-run.ts');
const { EVENTS } = await import('../src/lib-config.ts');

// a fake value, built so the secret scan does not take it for a real token
const TOKEN = 'f0'.repeat(20);
// ordinary text in a comment that the redaction patterns match
const BODIES = [
  'call it with ?token="abc"',
  `paste the ${['-----BEGIN', 'PRIVATE KEY-----'].join(' ')} line`,
  'see https://user@example.com/x',
];
const seen: { url: string; auth: string | undefined }[] = [];
const server = http.createServer((req, res) => {
  seen.push({ url: req.url ?? '', auth: req.headers.authorization });
  const url = new URL(req.url ?? '', 'http://x');
  const route = url.pathname.replace('/api/v1', '');
  const page = Number(url.searchParams.get('page'));
  if (route === '/hang') return;
  if (route === '/stall') return void res.writeHead(200).write('[');
  if (route === '/moved') return void res.writeHead(302, { location: '/api/v1/elsewhere' }).end();
  // an instance that repeats the request's credentials in its error
  if (route === '/fail') return void res.writeHead(500).end(`bad ${req.headers.authorization}`);
  if (route === '/comments') {
    const comments = [...BODIES, `echo ${TOKEN}`].map((body) => ({ body }));
    return void res.end(JSON.stringify(page === 1 ? comments : []));
  }
  // caps pages at 2, below what the client asks for
  const items = [1, 2, 3, 4, 5].slice((page - 1) * 2, page * 2);
  if (route === '/counted') return void res.writeHead(200, { 'x-total-count': '5' }).end(JSON.stringify(items));
  if (route === '/uncounted') return void res.end(JSON.stringify(items));
  res.end(JSON.stringify({ login: 'someone' }));
});
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
const address = `127.0.0.1:${(server.address() as { port: number }).port}`;
const host = { apiUrl: `http://${address}`, webUrl: 'http://web.example:3000' };

const home = (keys?: string): NodeJS.ProcessEnv => {
  const dir = fs.mkdtempSync(path.join(root, 'home-'));
  if (keys !== undefined) {
    fs.mkdirSync(path.join(dir, '.local/share/forgejo-cli'), { recursive: true });
    fs.writeFileSync(path.join(dir, '.local/share/forgejo-cli/keys.json'), keys);
  }
  return { HOME: dir };
};
const login = home(JSON.stringify({ hosts: { [address]: { type: 'Application', token: TOKEN } } }));

after(() => {
  server.closeAllConnections();
  server.close();
  fs.rmSync(root, { recursive: true, force: true });
});

test('readToken: a missing or unreadable login names the command that stores it', () => {
  const command = new RegExp(`fj --host ${host.apiUrl} auth add-token`);
  for (const env of [home(), home('{"hosts":{}}'), home(`{"token": "${TOKEN}" oops`)]) {
    assert.throws(
      () => readToken(host.apiUrl, env),
      (e: Error) => command.test(e.message) && !inspect(e).includes(TOKEN),
    );
  }
  assert.equal(readToken(host.apiUrl, login), TOKEN);
});

test('forgejoApi: sends the token and reads every page, with or without a total', async () => {
  const api = forgejoApi(host, login);
  assert.deepEqual((await api.call('GET', '/user')).data, { login: 'someone' });
  assert.equal(seen.at(-1)?.auth, `token ${TOKEN}`);
  assert.deepEqual(await api.list('/counted'), [1, 2, 3, 4, 5]);
  assert.deepEqual(await api.list('/uncounted?state=all'), [1, 2, 3, 4, 5]);
});

test('forgejoApi: text that looks like a secret does not break the answer; the token is still removed', async () => {
  const api = forgejoApi(host, login);
  const want = [...BODIES, 'echo [redacted]'].map((body) => ({ body }));
  assert.deepEqual(await api.list('/comments'), want);
  const answer = await api.call('GET', '/comments?page=1');
  assert.deepEqual(answer.data, want);
  assert.ok(!answer.text.includes(TOKEN));
});

test('forgejoApi: a redirect is an error and is not followed', async () => {
  await assert.rejects(forgejoApi(host, login).call('GET', '/moved'), { status: 302 });
  assert.ok(!seen.some((r) => r.url.includes('elsewhere')));
});

test('forgejoApi: a hung or stalled call ends at the time limit while timers keep running', async () => {
  let ticks = 0;
  const timer = setInterval(() => ticks++, 100);
  const api = forgejoApi(host, login);
  await Promise.all(['/hang', '/stall'].map((route) => assert.rejects(api.call('GET', route), /no answer within 1 s/)));
  clearInterval(timer);
  assert.ok(ticks > 3);
});

test('forgejoApi: the token is in no error message and no event', async () => {
  enableHeartbeat(); // only the live dispatcher records events
  const bad = home(JSON.stringify({ hosts: { [address]: { token: `${TOKEN}\nx` } } }));
  for (const [env, route] of [
    [login, '/fail'],
    [login, '/hang'],
    [bad, '/user'], // fetch refuses the header and quotes it
  ] as const) {
    await assert.rejects(forgejoApi(host, env).call('GET', route), (e: Error) => !inspect(e).includes(TOKEN));
  }
  const events = fs.readFileSync(EVENTS, 'utf8');
  assert.match(events, /"kind":"forgejo GET"/);
  assert.ok(!events.includes(TOKEN));
});

test('forgejoHostOf: a checkout is on a declared host by either address, else it is GitHub', async () => {
  const repo = path.join(root, 'repo');
  execFileSync('git', ['init', '--quiet', repo]);
  const forgejo = { [host.apiUrl]: host.webUrl };
  assert.equal(await forgejoHostOf(repo, forgejo), null); // no origin yet
  execFileSync('git', ['-C', repo, 'remote', 'add', 'origin', `${host.apiUrl}/o/r.git`]);
  for (const [url, want] of [
    [`${host.apiUrl}/o/r.git`, host],
    [`${host.webUrl}/o/r`, host],
    ['https://github.com/o/r.git', null],
  ] as const) {
    execFileSync('git', ['-C', repo, 'remote', 'set-url', 'origin', url]);
    assert.deepEqual(await forgejoHostOf(repo, forgejo), want, url);
  }
});
