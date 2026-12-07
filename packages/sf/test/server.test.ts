import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import type { AddressInfo } from 'node:net';

process.env.FACTORY_CONTROL = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-server-'));
const { createServer, listen, route, tokenMatches, main, API_VERSION, DEFAULT_PORT, STREAM_TIMING, activeWatchers } =
  await import('../src/server.ts');

const TOKEN = 'correct-horse-battery-staple';
const server = createServer(TOKEN);
await listen(server, 0, '127.0.0.1');
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
const get = (p: string, token?: string, method = 'GET') =>
  fetch(base + p, { method, headers: token === undefined ? {} : { authorization: `Bearer ${token}` } });
test.after(() => server.close());

test('health with the right token returns the API version', async () => {
  const r = await get('/v1/health', TOKEN);
  assert.equal(r.status, 200);
  const body = (await r.json()) as any;
  assert.equal(body.api_version, API_VERSION);
  assert.equal(body.status, 'ok');
});

test('no token or a wrong token is refused with no data, and the token is never echoed', async () => {
  for (const t of [undefined, '', 'wrong', TOKEN + 'x']) {
    const r = await get('/v1/health', t);
    assert.equal(r.status, 401);
    const text = await r.text();
    assert.ok(!text.includes('api_version'));
    assert.ok(!text.includes(TOKEN));
  }
  assert.equal((await get('/nope')).status, 401); // unknown routes do not leak existence either
});

test('unknown routes and wrong methods give JSON errors', async () => {
  const nf = await get('/v1/nothing', TOKEN);
  assert.equal(nf.status, 404);
  assert.equal(((await nf.json()) as any).error, 'not_found');
  assert.equal((await get('/health', TOKEN)).status, 404); // no prefix
  const bad = await get('/v1/health', TOKEN, 'POST');
  assert.equal(bad.status, 405);
  assert.equal(bad.headers.get('allow'), 'GET');
  assert.equal(((await bad.json()) as any).error, 'method_not_allowed');
});

test('route() adds routes; a throwing handler gives a generic 500', async () => {
  route('/echo', () => ({ ok: true }));
  route('/boom', () => {
    throw new Error(`secret ${TOKEN}`);
  });
  assert.deepEqual(await (await get('/v1/echo', TOKEN)).json(), { ok: true });
  const r = await get('/v1/boom', TOKEN);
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

test('dashboard returns the same snapshot as buildView, only with the token', async () => {
  const w = (rel: string, text: string) => {
    const f = path.join(process.env.FACTORY_CONTROL!, rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, text);
  };
  w('config.yml', 'dispatcher:\n  paused: false\n');
  w('projects/AAA/project.md', '---\nid: AAA\nstatus: active\n---\n\n# Aaa\n');
  w('projects/AAA/tasks/AAA-0001-x.md', '---\nstatus: blocked\nblocked_reason: boom\n---\n\n# X\n');
  w('projects/AAA/tasks/AAA-0002-y.md', '---\nstatus: todo\n---\n\n# Y\n');
  const { buildView } = await import('../src/view-build.ts');
  assert.equal((await get('/v1/dashboard')).status, 401);
  assert.equal((await get('/v1/dashboard', 'wrong')).status, 401);
  const r = await get('/v1/dashboard', TOKEN);
  assert.equal(r.status, 200);
  const body = (await r.json()) as any;
  for (const k of ['rows', 'projects', 'attention', 'heldPrs', 'weekly']) assert.ok(k in body, `missing ${k}`);
  assert.equal(body.rows.length, 2);
  assert.equal(body.projects.length, 1);
  const expected = JSON.parse(JSON.stringify(buildView()));
  assert.deepEqual(Object.keys(body).sort(), Object.keys(expected).sort());
  assert.deepEqual(body.rows, expected.rows);
  assert.deepEqual(body.projects, expected.projects);
  assert.deepEqual(body.attention, expected.attention);
  assert.equal((await get('/v1/dashboard', TOKEN, 'POST')).status, 405);
});

test('projects and tasks: list, detail, not found and path escapes', async () => {
  const w = (rel: string, text: string) => {
    const f = path.join(process.env.FACTORY_CONTROL!, rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, text);
  };
  w('config.yml', 'dispatcher:\n  paused: false\n');
  w('projects/AAA/project.md', '---\nid: AAA\nstatus: active\n---\n\n# Aaa\n');
  w('projects/AAA/tasks/AAA-0001-x.md', '---\nstatus: todo\n---\n\n# X\n\n## Goal\nDo x\n');
  w('secret.md', '---\nstatus: todo\n---\n\n# Secret\n');
  assert.equal((await get('/v1/tasks')).status, 401);
  const list = (await (await get('/v1/tasks', TOKEN)).json()) as any;
  assert.ok(list.tasks.some((t: any) => t.name === 'AAA-0001-x'));
  assert.ok(!list.tasks.some((t: any) => t.name === 'secret'));
  const plist = (await (await get('/v1/projects', TOKEN)).json()) as any;
  assert.equal(plist.projects[0].id, 'AAA');
  const t = await get('/v1/tasks/AAA-0001-x', TOKEN);
  assert.equal(t.status, 200);
  const tb = (await t.json()) as any;
  assert.equal(tb.name, 'AAA-0001-x');
  assert.ok(tb.body.includes('Do x'));
  assert.equal(tb.frontmatter.status, 'todo');
  const p = await get('/v1/projects/AAA', TOKEN);
  assert.equal(p.status, 200);
  assert.equal(((await p.json()) as any).kind, 'project');
  for (const bad of [
    '/v1/tasks/nope',
    '/v1/projects/nope',
    '/v1/tasks/..%2F..%2Fsecret',
    '/v1/tasks/%2e%2e%2fsecret',
    '/v1/tasks/..%5Csecret',
    '/v1/tasks/%2Fetc%2Fpasswd',
    '/v1/projects/..%2F..%2Fconfig.yml',
    '/v1/tasks/%00',
    '/v1/tasks/%E0%A4%A',
    '/v1/tasks/secret',
  ]) {
    const r = await get(bad, TOKEN);
    assert.equal(r.status, 404, bad);
    assert.equal(((await r.json()) as any).error, 'not_found');
  }
  assert.equal((await get('/v1/tasks/AAA-0001-x', TOKEN, 'POST')).status, 405);
});

test('graph lists every task as a node and every dependency as an edge, only with the token', async () => {
  const w = (rel: string, text: string) => {
    const f = path.join(process.env.FACTORY_CONTROL!, rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, text);
  };
  w('config.yml', 'dispatcher:\n  paused: false\n');
  w('projects/GGG/project.md', '---\nid: GGG\nstatus: active\n---\n\n# Ggg\n');
  w('projects/GGG/tasks/GGG-0001-a.md', '---\nstatus: done\n---\n\n# A\n');
  w('projects/GGG/tasks/GGG-0002-b.md', '---\nstatus: todo\ndepends_on: [GGG-0001]\n---\n\n# B\n');
  assert.equal((await get('/v1/graph')).status, 401);
  const r = await get('/v1/graph', TOKEN);
  assert.equal(r.status, 200);
  const body = (await r.json()) as any;
  const { currentGraph } = await import('../src/graph.ts');
  const { loadConfig } = await import('../src/lib.ts');
  const expected = JSON.parse(JSON.stringify(currentGraph(loadConfig())));
  assert.deepEqual({ ...body, computedAt: 0 }, { ...expected, computedAt: 0 }); // only the clock differs
  const ids = body.nodes.map((n: any) => n.id);
  assert.ok(ids.some((i: string) => i.includes('GGG-0001-a')) && ids.some((i: string) => i.includes('GGG-0002-b')));
  assert.ok(body.edges.some((e: any) => e.from.includes('GGG-0002-b') && e.to.includes('GGG-0001-a')));
  assert.equal((await get('/v1/graph', TOKEN, 'POST')).status, 405);
});

// ---- streams
STREAM_TIMING.pollMs = 50;
STREAM_TIMING.keepAliveMs = 100;
const open = (p: string) => {
  const ac = new AbortController();
  return { ac, res: fetch(base + p, { headers: { authorization: `Bearer ${TOKEN}` }, signal: ac.signal }) };
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

test('streams need the token', async () => {
  assert.equal((await get('/v1/log/stream')).status, 401);
  assert.equal((await get('/v1/events', 'wrong')).status, 401);
});

test('log stream sends the latest lines, then appended lines, and keep-alives', async () => {
  const log = path.join(process.env.FACTORY_CONTROL!, '.dispatcher', 'dispatcher.log');
  fs.mkdirSync(path.dirname(log), { recursive: true });
  fs.writeFileSync(log, 'first\nsecond\n');
  const o2 = open('/v1/log/stream');
  const r2 = await o2.res;
  assert.equal(r2.status, 200);
  assert.match(r2.headers.get('content-type')!, /text\/event-stream/);
  const reader = r2.body!.getReader();
  const dec = new TextDecoder();
  let got = '';
  const readUntil = async (re: RegExp) => {
    const t = setTimeout(() => o2.ac.abort(), 5000);
    while (!re.test(got)) {
      const { value, done } = await reader.read();
      if (done) break;
      got += dec.decode(value);
    }
    clearTimeout(t);
  };
  await readUntil(/second/);
  assert.match(got, /data: \{"line":"first"\}/);
  assert.match(got, /data: \{"line":"second"\}/);
  fs.appendFileSync(log, 'third\n');
  await readUntil(/third/);
  assert.match(got, /data: \{"line":"third"\}/);
  await readUntil(/keep-alive/);
  o2.ac.abort();
});

test('change stream reports a task file change, and a closed connection leaves no watcher', async () => {
  const dir = path.join(process.env.FACTORY_CONTROL!, 'tasks');
  fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, 'ZZZ-0001-watched.md');
  fs.writeFileSync(f, '---\nstatus: todo\n---\n\n# W\n');
  const before = activeWatchers();
  const o = open('/v1/events');
  const r = await o.res;
  assert.equal(r.status, 200);
  const reader = r.body!.getReader();
  const dec = new TextDecoder();
  await sleep(150); // the stream is subscribed and has its first snapshot
  assert.equal(activeWatchers(), before + 1);
  fs.writeFileSync(f, '---\nstatus: doing\n---\n\n# W changed\n');
  let got = '';
  const t = setTimeout(() => o.ac.abort(), 5000);
  while (!/ZZZ-0001-watched/.test(got)) {
    const { value, done } = await reader.read();
    if (done) break;
    got += dec.decode(value);
  }
  clearTimeout(t);
  assert.match(got, /event: change\ndata: \{"kind":"task","name":"ZZZ-0001-watched"\}/);
  assert.match(got, /"kind":"dashboard"/);
  o.ac.abort();
  for (let i = 0; i < 50 && activeWatchers() > before; i++) await sleep(20);
  assert.equal(activeWatchers(), before);
});

test('dispatcher routes: state, pause, resume, stop, refusals and token', async () => {
  const dir = process.env.FACTORY_CONTROL!;
  const cfg = path.join(dir, 'config.yml');
  fs.writeFileSync(cfg, 'dispatcher:\n  paused: false\n');
  const post = (p: string, token?: string) => get(p, token, 'POST');
  const { BEAT, STATE } = await import('../src/lib.ts');
  fs.rmSync(BEAT, { force: true });
  fs.rmSync(path.join(STATE, 'stop'), { force: true });
  const state = async () => (await (await get('/v1/dispatcher', TOKEN)).json()) as any;
  assert.equal((await state()).running, false);
  // without the token nothing changes
  for (const a of ['pause', 'resume', 'stop']) assert.equal((await post(`/v1/dispatcher/${a}`)).status, 401);
  assert.equal((await post('/v1/dispatcher/pause', 'wrong')).status, 401);
  assert.match(fs.readFileSync(cfg, 'utf8'), /paused: false/);
  assert.equal((await get('/v1/dispatcher/pause', TOKEN)).status, 405);
  // refused: not running
  for (const a of ['resume', 'stop']) {
    const r = await post(`/v1/dispatcher/${a}`, TOKEN);
    assert.equal(r.status, 409);
    const b = (await r.json()) as any;
    assert.equal(b.error, 'refused');
    assert.match(b.message, /not running/);
  }
  assert.ok(!fs.existsSync(path.join(STATE, 'stop')));
  // pause works, the state shows it
  const p = await post('/v1/dispatcher/pause', TOKEN);
  assert.equal(p.status, 200);
  assert.equal(((await p.json()) as any).state.paused, true);
  assert.equal((await state()).paused, true);
  assert.match(fs.readFileSync(cfg, 'utf8'), /paused: true/);
  // running dispatcher: resume and stop
  fs.mkdirSync(path.dirname(BEAT), { recursive: true });
  fs.writeFileSync(BEAT, String(Math.floor(Date.now() / 1000)));
  assert.equal((await state()).running, true);
  const r = await post('/v1/dispatcher/resume', TOKEN);
  assert.equal(r.status, 200);
  assert.equal(((await r.json()) as any).state.paused, false);
  assert.match(fs.readFileSync(cfg, 'utf8'), /paused: false/);
  assert.equal((await post('/v1/dispatcher/stop', TOKEN)).status, 200);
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
  assert.equal((await post('/v1/tasks', good, null)).status, 401);
  assert.equal((await post('/v1/tasks', good, 'wrong')).status, 401);
  assert.deepEqual(files(), []);
  // valid
  const ok = await post('/v1/tasks', good);
  assert.equal(ok.status, 200);
  const made = (await ok.json()) as any;
  assert.equal(made.ok, true);
  assert.match(made.task, /^WWW-0001/);
  assert.equal(files().length, 1);
  // invalid input: nothing is written
  for (const bad of ['nope', '[]', { ...good, extra: 'x' }, { ...good, title: 5 }, { project: 'WWW' }]) {
    assert.equal((await post('/v1/tasks', bad)).status, 400);
  }
  // engine refusals pass through
  const r = await post('/v1/tasks', { ...good, project: 'NOPE' });
  assert.equal(r.status, 409);
  const rb = (await r.json()) as any;
  assert.equal(rb.error, 'refused');
  assert.match(rb.message, /no project/);
  assert.equal(files().length, 1);
  // injection: values that look like flags or shell are plain text
  const inj = await post('/v1/tasks', {
    ...good,
    title: 'x',
    goal: '--adhoc --project=OTHER; rm -rf /',
    details: '$(id)',
  });
  assert.equal(inj.status, 200);
  assert.match(((await inj.json()) as any).task, /^WWW-0002/);
  const text = fs.readFileSync(path.join(dir, 'projects/WWW/tasks', files()[1]!), 'utf8');
  assert.ok(text.includes('--adhoc --project=OTHER; rm -rf /'));
  assert.equal((await post('/v1/tasks', { ...good, priority: 'high --adhoc' })).status, 409);
  assert.equal(files().length, 2);
  assert.equal((await post('/v1/tasks', { ...good, 'title --adhoc': 'x' })).status, 400);
  // set field
  const name = made.task as string;
  const sf = (b: unknown) => post('/v1/set-field', b);
  assert.equal((await sf({ kind: 'task', name, field: 'merge', value: 'manual' })).status, 200);
  assert.match(fs.readFileSync(path.join(dir, 'projects/WWW/tasks', `${name}.md`), 'utf8'), /merge: manual/);
  assert.equal((await sf({ kind: 'task', name, field: 'merge', value: 'bogus' })).status, 409);
  assert.equal((await sf({ kind: 'task', name: 'nothing', field: 'merge', value: 'manual' })).status, 409);
  assert.equal((await sf({ kind: 'task', name, field: 'status', value: 'done' })).status, 400);
  assert.equal((await sf({ kind: 'task', name, field: 'merge', value: 'manual status=done' })).status, 409);
  assert.doesNotMatch(fs.readFileSync(path.join(dir, 'projects/WWW/tasks', `${name}.md`), 'utf8'), /status: done/);
  assert.equal((await sf({ kind: 'oops', name, field: 'merge', value: 'manual' })).status, 400);
  assert.equal((await post('/v1/set-field', {}, null)).status, 401);
  assert.equal((await get('/v1/set-field', TOKEN)).status, 405);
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
  assert.equal((await post('/v1/projects', { name: 'pw-one', id: 'PWO' }, null)).status, 401);
  assert.equal((await post('/v1/projects/PWO/approve', undefined, 'wrong')).status, 401);
  assert.ok(!fs.existsSync(pf('pw-one')));
  // validation
  for (const bad of ['nope', {}, { name: 'pw-one' }, { name: 'pw-one', id: 'PWO', extra: 'x' }, { name: 5, id: 'PWO' }])
    assert.equal((await post('/v1/projects', bad)).status, 400);
  // draft refusals pass through
  const badName = await post('/v1/projects', { name: 'Bad Name', id: 'PWO' });
  assert.equal(badName.status, 409);
  assert.match(((await badName.json()) as any).message, /kebab-case/);
  assert.equal((await post('/v1/projects', { name: 'pw-one', id: 'PWO', goal: '# heading' })).status, 409);
  assert.ok(!fs.existsSync(pf('pw-one')));
  // draft
  const ok = await post('/v1/projects', { name: 'pw-one', id: 'PWO', priority: 'high', goal: 'Do the thing' });
  assert.equal(ok.status, 200);
  assert.equal(((await ok.json()) as any).project, 'PWO');
  assert.match(fs.readFileSync(pf('pw-one'), 'utf8'), /status: draft/);
  assert.equal((await post('/v1/projects', { name: 'pw-one', id: 'PWO' })).status, 409);
  // refusals of actions: draft cannot be paused; unknown project / action
  const r = await post('/v1/projects/PWO/pause');
  assert.equal(r.status, 409);
  assert.match(((await r.json()) as any).message, /only an active project can be paused/);
  assert.equal((await post('/v1/projects/NOPE/pause')).status, 404);
  assert.equal((await post('/v1/projects/PWO/explode')).status, 404);
  assert.equal((await get('/v1/projects/PWO/pause', TOKEN)).status, 405);
  // approve
  assert.equal((await post('/v1/projects/PWO/approve')).status, 200);
  assert.match(fs.readFileSync(pf('pw-one'), 'utf8'), /status: planning/);
  assert.equal((await post('/v1/projects/PWO/approve')).status, 409);
  // an active project: pause, resume, done
  fs.mkdirSync(path.join(dir, 'projects/pw-two/tasks'), { recursive: true });
  fs.writeFileSync(pf('pw-two'), '---\nid: PWT\nstatus: active\n---\n\n# Pw two\n');
  assert.equal((await post('/v1/projects/PWT/resume')).status, 409);
  assert.equal((await post('/v1/projects/pw-two/pause')).status, 200);
  assert.match(fs.readFileSync(pf('pw-two'), 'utf8'), /status: paused/);
  assert.equal((await post('/v1/projects/PWT/resume')).status, 200);
  assert.equal((await post('/v1/projects/PWT/done')).status, 200);
  assert.match(fs.readFileSync(pf('pw-two'), 'utf8'), /status: done/);
  assert.equal((await post('/v1/projects/PWT/cancel')).status, 409);
  // an unfinished task refuses done and cancel
  fs.mkdirSync(path.join(dir, 'projects/pw-three/tasks'), { recursive: true });
  fs.writeFileSync(pf('pw-three'), '---\nid: PWH\nstatus: active\n---\n\n# Pw three\n');
  fs.writeFileSync(path.join(dir, 'projects/pw-three/tasks/PWH-0001-a.md'), '---\nstatus: todo\n---\n\n# A\n');
  const open = await post('/v1/projects/PWH/close');
  assert.equal(open.status, 409);
  assert.match(((await open.json()) as any).message, /unfinished/);
  assert.match(fs.readFileSync(pf('pw-three'), 'utf8'), /status: active/);
  assert.equal((await post('/v1/projects/PWH/cancel')).status, 409);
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
  assert.equal((await post('/v1/tasks/TAC-0001-a/retry', null)).status, 401);
  assert.equal(st('TAC-0001-a'), 'blocked');
  assert.equal((await get('/v1/tasks/TAC-0001-a/retry', TOKEN)).status, 405);
  // retry: success, then refusal (no longer blocked)
  assert.equal((await post('/v1/tasks/TAC-0001-a/retry')).status, 200);
  assert.equal(st('TAC-0001-a'), 'todo');
  const r1 = await post('/v1/tasks/TAC-0001-a/retry');
  assert.equal(r1.status, 409);
  assert.equal(((await r1.json()) as any).error, 'refused');
  // cancel: success, then refusal
  assert.equal((await post('/v1/tasks/TAC-0002-b/cancel')).status, 200);
  assert.equal(st('TAC-0002-b'), 'cancelled');
  assert.equal((await post('/v1/tasks/TAC-0002-b/cancel')).status, 409);
  // done: refused while dependencies are open, refused for an agent task, success for a human task
  const r2 = await post('/v1/tasks/TAC-0004-d/done');
  assert.equal(r2.status, 409);
  assert.equal(st('TAC-0004-d'), 'todo');
  assert.equal((await post('/v1/tasks/TAC-0001-a/done')).status, 409);
  assert.equal((await post('/v1/tasks/TAC-0003-c/done')).status, 200);
  assert.equal(st('TAC-0003-c'), 'done');
  // unknown task / action
  assert.equal((await post('/v1/tasks/NOPE/retry')).status, 404);
  assert.equal((await post('/v1/tasks/TAC-0001-a/explode')).status, 404);
});
