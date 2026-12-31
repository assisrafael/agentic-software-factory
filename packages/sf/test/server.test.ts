import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import type { AddressInfo } from 'node:net';

process.env.FACTORY_CONTROL = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-server-'));
const { createServer, listen, route, tokenMatches, main, API_VERSION, DEFAULT_PORT, STREAM_TIMING } =
  await import('../src/server.ts');

const TOKEN = 'correct-horse-battery-staple';
const server = createServer(TOKEN);
await listen(server, 0, '127.0.0.1');
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
const get = (p: string, token?: string, method = 'GET') =>
  fetch(base + p, { method, headers: token === undefined ? {} : { authorization: `Bearer ${token}` } });
test.after(() => server.close());

test('health with the right token returns the API version', async () => {
  const r = await get('/v2/health', TOKEN);
  assert.equal(r.status, 200);
  const body = (await r.json()) as any;
  assert.equal(body.api_version, API_VERSION);
  assert.equal(body.status, 'ok');
});

test('no token or a wrong token is refused with no data, and the token is never echoed', async () => {
  for (const t of [undefined, '', 'wrong', TOKEN + 'x']) {
    const r = await get('/v2/health', t);
    assert.equal(r.status, 401);
    const text = await r.text();
    assert.ok(!text.includes('api_version'));
    assert.ok(!text.includes(TOKEN));
  }
  assert.equal((await get('/nope')).status, 401); // unknown routes do not leak existence either
});

test('unknown routes and wrong methods give JSON errors', async () => {
  const nf = await get('/v2/nothing', TOKEN);
  assert.equal(nf.status, 404);
  assert.equal(((await nf.json()) as any).error, 'not_found');
  assert.equal((await get('/health', TOKEN)).status, 404); // no prefix
  const bad = await get('/v2/health', TOKEN, 'POST');
  assert.equal(bad.status, 405);
  assert.equal(bad.headers.get('allow'), 'GET');
  assert.equal(((await bad.json()) as any).error, 'method_not_allowed');
});

test('route() adds routes; a throwing handler gives a generic 500', async () => {
  route('/echo', () => ({ ok: true }));
  route('/boom', () => {
    throw new Error(`secret ${TOKEN}`);
  });
  assert.deepEqual(await (await get('/v2/echo', TOKEN)).json(), { ok: true });
  const r = await get('/v2/boom', TOKEN);
  assert.equal(r.status, 500);
  assert.ok(!(await r.text()).includes(TOKEN));
});

test('tokenMatches compares exactly', () => {
  assert.ok(tokenMatches('a', 'a'));
  assert.ok(!tokenMatches('a', 'ab'));
  assert.ok(!tokenMatches('', 'a'));
});

test('starting without a token fails with a clear error', async () => {
  assert.equal(await main({}), 1);
  const r = spawnSync(process.execPath, [path.join(import.meta.dirname, '../src/server.ts')], {
    env: { PATH: process.env.PATH },
    encoding: 'utf8',
  });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /FACTORY_SERVER_TOKEN/);
});

test('default port is fixed', () => assert.equal(DEFAULT_PORT, 8787));

// ---- streams
STREAM_TIMING.keepAliveMs = 100;
const open = (p: string) => {
  const ac = new AbortController();
  return { ac, res: fetch(base + p, { headers: { authorization: `Bearer ${TOKEN}` }, signal: ac.signal }) };
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

test('the read-only routes are gone (the app reads the folder), the token is still checked first', async () => {
  for (const p of [
    '/v2/dashboard',
    '/v2/graph',
    '/v2/projects',
    '/v2/projects/AAA',
    '/v2/tasks',
    '/v2/tasks/AAA-0001-x',
    '/v2/log/stream',
    '/v2/events',
  ]) {
    assert.equal((await get(p)).status, 401, p);
    assert.equal((await get(p, TOKEN)).status, p === '/v2/projects' || p === '/v2/tasks' ? 405 : 404, p);
  }
});

test('dispatcher routes: state, pause, resume, stop, refusals and token', async () => {
  const dir = process.env.FACTORY_CONTROL!;
  const cfg = path.join(dir, 'config.yml');
  fs.writeFileSync(cfg, 'dispatcher:\n  paused: false\n');
  const post = (p: string, token?: string) => get(p, token, 'POST');
  const { BEAT, STATE } = await import('../src/lib.ts');
  fs.rmSync(BEAT, { force: true });
  fs.rmSync(path.join(STATE, 'stop'), { force: true });
  const state = async () => (await (await get('/v2/dispatcher', TOKEN)).json()) as any;
  assert.equal((await state()).running, false);
  // without the token nothing changes
  for (const a of ['pause', 'resume', 'stop']) assert.equal((await post(`/v2/dispatcher/${a}`)).status, 401);
  assert.equal((await post('/v2/dispatcher/pause', 'wrong')).status, 401);
  assert.match(fs.readFileSync(cfg, 'utf8'), /paused: false/);
  assert.equal((await get('/v2/dispatcher/pause', TOKEN)).status, 405);
  // refused: not running
  for (const a of ['resume', 'stop']) {
    const r = await post(`/v2/dispatcher/${a}`, TOKEN);
    assert.equal(r.status, 409);
    const b = (await r.json()) as any;
    assert.equal(b.error, 'refused');
    assert.match(b.message, /not running/);
  }
  assert.ok(!fs.existsSync(path.join(STATE, 'stop')));
  // pause works, the state shows it
  const p = await post('/v2/dispatcher/pause', TOKEN);
  assert.equal(p.status, 200);
  assert.equal(((await p.json()) as any).state.paused, true);
  assert.equal((await state()).paused, true);
  assert.match(fs.readFileSync(cfg, 'utf8'), /paused: true/);
  // running dispatcher: resume and stop
  fs.mkdirSync(path.dirname(BEAT), { recursive: true });
  fs.writeFileSync(BEAT, String(Math.floor(Date.now() / 1000)));
  assert.equal((await state()).running, true);
  const r = await post('/v2/dispatcher/resume', TOKEN);
  assert.equal(r.status, 200);
  assert.equal(((await r.json()) as any).state.paused, false);
  assert.match(fs.readFileSync(cfg, 'utf8'), /paused: false/);
  assert.equal((await post('/v2/dispatcher/stop', TOKEN)).status, 200);
  assert.ok(fs.existsSync(path.join(STATE, 'stop')));
});

test('task write routes: add, set field, refusals, validation and no argument injection', async () => {
  const dir = process.env.FACTORY_CONTROL!;
  fs.writeFileSync(path.join(dir, 'config.yml'), 'dispatcher:\n  paused: false\n');
  fs.mkdirSync(path.join(dir, 'projects/WWW/tasks'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'projects/WWW/project.md'), '---\nid: WWW\nstatus: active\n---\n\n# Www\n');
  const post = (p: string, body: unknown, token: string | null = TOKEN) =>
    fetch(base + p, {
      method: 'POST',
      headers: {
        ...(token === null ? {} : { authorization: `Bearer ${token}` }),
        'content-type': 'application/json',
      },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
  const files = () => fs.readdirSync(path.join(dir, 'projects/WWW/tasks')).sort();
  const good = { project: 'WWW', title: 'Do it', goal: 'g', details: 'd', acceptance: 'a' };
  // token required, nothing changes
  assert.equal((await post('/v2/tasks', good, null)).status, 401);
  assert.equal((await post('/v2/tasks', good, 'wrong')).status, 401);
  assert.deepEqual(files(), []);
  // valid
  const ok = await post('/v2/tasks', good);
  assert.equal(ok.status, 200);
  const made = (await ok.json()) as any;
  assert.equal(made.ok, true);
  assert.match(made.task, /^WWW-0001/);
  assert.equal(files().length, 1);
  // invalid input: nothing is written
  for (const bad of ['nope', '[]', { ...good, extra: 'x' }, { ...good, title: 5 }, { project: 'WWW' }]) {
    assert.equal((await post('/v2/tasks', bad)).status, 400);
  }
  // engine refusals pass through
  const r = await post('/v2/tasks', { ...good, project: 'NOPE' });
  assert.equal(r.status, 409);
  const rb = (await r.json()) as any;
  assert.equal(rb.error, 'refused');
  assert.match(rb.message, /no project/);
  assert.equal(files().length, 1);
  // injection: values that look like flags or shell are plain text
  const inj = await post('/v2/tasks', {
    ...good,
    title: 'x',
    goal: '--adhoc --project=OTHER; rm -rf /',
    details: '$(id)',
  });
  assert.equal(inj.status, 200);
  assert.match(((await inj.json()) as any).task, /^WWW-0002/);
  const text = fs.readFileSync(path.join(dir, 'projects/WWW/tasks', files()[1]!), 'utf8');
  assert.ok(text.includes('--adhoc --project=OTHER; rm -rf /'));
  assert.equal((await post('/v2/tasks', { ...good, priority: 'high --adhoc' })).status, 409);
  assert.equal(files().length, 2);
  assert.equal((await post('/v2/tasks', { ...good, 'title --adhoc': 'x' })).status, 400);
  // set field
  const name = made.task as string;
  const sf = (b: unknown) => post('/v2/set-field', b);
  assert.equal((await sf({ kind: 'task', name, field: 'merge', value: 'manual' })).status, 200);
  assert.match(fs.readFileSync(path.join(dir, 'projects/WWW/tasks', `${name}.md`), 'utf8'), /merge: manual/);
  assert.equal((await sf({ kind: 'task', name, field: 'merge', value: 'bogus' })).status, 409);
  assert.equal((await sf({ kind: 'task', name: 'nothing', field: 'merge', value: 'manual' })).status, 409);
  assert.equal((await sf({ kind: 'task', name, field: 'status', value: 'done' })).status, 400);
  assert.equal((await sf({ kind: 'task', name, field: 'merge', value: 'manual status=done' })).status, 409);
  assert.doesNotMatch(fs.readFileSync(path.join(dir, 'projects/WWW/tasks', `${name}.md`), 'utf8'), /status: done/);
  assert.equal((await sf({ kind: 'oops', name, field: 'merge', value: 'manual' })).status, 400);
  assert.equal((await post('/v2/set-field', {}, null)).status, 401);
  assert.equal((await get('/v2/set-field', TOKEN)).status, 405);
});

test('project write routes: draft, actions, refusals, validation and token', async () => {
  const dir = process.env.FACTORY_CONTROL!;
  fs.writeFileSync(path.join(dir, 'config.yml'), 'dispatcher:\n  paused: false\n');
  const post = (p: string, body?: unknown, token: string | null = TOKEN) =>
    fetch(base + p, {
      method: 'POST',
      headers: {
        ...(token === null ? {} : { authorization: `Bearer ${token}` }),
        'content-type': 'application/json',
      },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
  const pf = (n: string) => path.join(dir, 'projects', n, 'project.md');
  // token required, nothing written
  assert.equal((await post('/v2/projects', { name: 'pw-one', id: 'PWO' }, null)).status, 401);
  assert.equal((await post('/v2/projects/PWO/approve', undefined, 'wrong')).status, 401);
  assert.ok(!fs.existsSync(pf('pw-one')));
  // validation
  for (const bad of ['nope', {}, { name: 'pw-one' }, { name: 'pw-one', id: 'PWO', extra: 'x' }, { name: 5, id: 'PWO' }])
    assert.equal((await post('/v2/projects', bad)).status, 400);
  // draft refusals pass through
  const badName = await post('/v2/projects', { name: 'Bad Name', id: 'PWO' });
  assert.equal(badName.status, 409);
  assert.match(((await badName.json()) as any).message, /kebab-case/);
  assert.equal((await post('/v2/projects', { name: 'pw-one', id: 'PWO', goal: '# heading' })).status, 409);
  assert.ok(!fs.existsSync(pf('pw-one')));
  // draft
  const ok = await post('/v2/projects', { name: 'pw-one', id: 'PWO', priority: 'high', goal: 'Do the thing' });
  assert.equal(ok.status, 200);
  assert.equal(((await ok.json()) as any).project, 'PWO');
  assert.match(fs.readFileSync(pf('pw-one'), 'utf8'), /status: draft/);
  assert.equal((await post('/v2/projects', { name: 'pw-one', id: 'PWO' })).status, 409);
  // refusals of actions: draft cannot be paused; unknown project / action
  const r = await post('/v2/projects/PWO/pause');
  assert.equal(r.status, 409);
  assert.match(((await r.json()) as any).message, /only an active project can be paused/);
  assert.equal((await post('/v2/projects/NOPE/pause')).status, 404);
  assert.equal((await post('/v2/projects/PWO/explode')).status, 404);
  assert.equal((await get('/v2/projects/PWO/pause', TOKEN)).status, 405);
  // approve
  assert.equal((await post('/v2/projects/PWO/approve')).status, 200);
  assert.match(fs.readFileSync(pf('pw-one'), 'utf8'), /status: planning/);
  assert.equal((await post('/v2/projects/PWO/approve')).status, 409);
  // an active project: pause, resume, done
  fs.mkdirSync(path.join(dir, 'projects/pw-two/tasks'), { recursive: true });
  fs.writeFileSync(pf('pw-two'), '---\nid: PWT\nstatus: active\n---\n\n# Pw two\n');
  assert.equal((await post('/v2/projects/PWT/resume')).status, 409);
  assert.equal((await post('/v2/projects/pw-two/pause')).status, 200);
  assert.match(fs.readFileSync(pf('pw-two'), 'utf8'), /status: paused/);
  assert.equal((await post('/v2/projects/PWT/resume')).status, 200);
  assert.equal((await post('/v2/projects/PWT/done')).status, 200);
  assert.match(fs.readFileSync(pf('pw-two'), 'utf8'), /status: done/);
  assert.equal((await post('/v2/projects/PWT/cancel')).status, 409);
  // an unfinished task refuses done and cancel
  fs.mkdirSync(path.join(dir, 'projects/pw-three/tasks'), { recursive: true });
  fs.writeFileSync(pf('pw-three'), '---\nid: PWH\nstatus: active\n---\n\n# Pw three\n');
  fs.writeFileSync(path.join(dir, 'projects/pw-three/tasks/PWH-0001-a.md'), '---\nstatus: todo\n---\n\n# A\n');
  const open = await post('/v2/projects/PWH/close');
  assert.equal(open.status, 409);
  assert.match(((await open.json()) as any).message, /unfinished/);
  assert.match(fs.readFileSync(pf('pw-three'), 'utf8'), /status: active/);
  assert.equal((await post('/v2/projects/PWH/cancel')).status, 409);
});

test('task action routes: retry, cancel, done, refusals and token', async () => {
  const dir = process.env.FACTORY_CONTROL!;
  fs.writeFileSync(path.join(dir, 'config.yml'), 'dispatcher:\n  paused: false\n');
  const td = path.join(dir, 'projects/TAC/tasks');
  fs.mkdirSync(td, { recursive: true });
  fs.writeFileSync(path.join(dir, 'projects/TAC/project.md'), '---\nid: TAC\nstatus: active\n---\n\n# Tac\n');
  const mk = (n: string, fm: string) =>
    fs.writeFileSync(path.join(td, `${n}.md`), `---\n${fm}\n---\n\n# ${n}\n\n## Goal\ng\n\n## Log\n`);
  const st = (n: string) => fs.readFileSync(path.join(td, `${n}.md`), 'utf8').match(/^status: (\S+)/m)?.[1];
  mk('TAC-0001-a', 'status: blocked');
  mk('TAC-0002-b', 'status: todo');
  mk('TAC-0003-c', 'status: todo\nassignee: human');
  mk('TAC-0004-d', 'status: todo\nassignee: human\ndepends_on: [TAC-0002-b]');
  const post = (p: string, token: string | null = TOKEN) =>
    fetch(base + p, { method: 'POST', headers: token === null ? {} : { authorization: `Bearer ${token}` } });
  assert.equal((await post('/v2/tasks/TAC-0001-a/retry', null)).status, 401);
  assert.equal(st('TAC-0001-a'), 'blocked');
  assert.equal((await get('/v2/tasks/TAC-0001-a/retry', TOKEN)).status, 405);
  // retry: success, then refusal (no longer blocked)
  assert.equal((await post('/v2/tasks/TAC-0001-a/retry')).status, 200);
  assert.equal(st('TAC-0001-a'), 'todo');
  const r1 = await post('/v2/tasks/TAC-0001-a/retry');
  assert.equal(r1.status, 409);
  assert.equal(((await r1.json()) as any).error, 'refused');
  // cancel: success, then refusal
  assert.equal((await post('/v2/tasks/TAC-0002-b/cancel')).status, 200);
  assert.equal(st('TAC-0002-b'), 'cancelled');
  assert.equal((await post('/v2/tasks/TAC-0002-b/cancel')).status, 409);
  // done: refused while dependencies are open, refused for an agent task, success for a human task
  const r2 = await post('/v2/tasks/TAC-0004-d/done');
  assert.equal(r2.status, 409);
  assert.equal(st('TAC-0004-d'), 'todo');
  assert.equal((await post('/v2/tasks/TAC-0001-a/done')).status, 409);
  assert.equal((await post('/v2/tasks/TAC-0003-c/done')).status, 200);
  assert.equal(st('TAC-0003-c'), 'done');
  // unknown task / action
  assert.equal((await post('/v2/tasks/NOPE/retry')).status, 404);
  assert.equal((await post('/v2/tasks/TAC-0001-a/explode')).status, 404);
});
