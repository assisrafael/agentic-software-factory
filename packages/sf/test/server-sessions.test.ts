import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-srv-sessions-'));
process.env.FACTORY_CONTROL = path.join(root, 'control');
fs.mkdirSync(process.env.FACTORY_CONTROL, { recursive: true });
const { createServer, listen, setSessionManager } = await import('../src/server.ts');
const { SessionManager } = await import('../src/sessions.ts');

// Fake claude: echoes every stdin line until stdin closes.
const fake = path.join(root, 'fake-claude.mjs');
fs.writeFileSync(
  fake,
  `#!/usr/bin/env node
import readline from 'node:readline';
console.log(JSON.stringify({ type: 'system', subtype: 'init' }));
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (l) => console.log(JSON.stringify({ type: 'assistant', echo: JSON.parse(l).message.content })));
rl.on('close', () => process.exit(0));
process.on('SIGTERM', () => {});
`,
  { mode: 0o755 },
);
const mgr = new SessionManager({
  command: fake,
  cwd: root,
  transcriptDir: path.join(root, 'tr'),
  killGraceMs: 200,
  maxSessions: 2,
});
setSessionManager(mgr);

const TOKEN = 'sess-token';
const server = createServer(TOKEN);
await listen(server, 0, '127.0.0.1');
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
test.after(async () => {
  await mgr.stopAll();
  server.close();
  server.closeAllConnections();
});
const call = (
  p: string,
  method = 'GET',
  body?: object,
  token: string | null = TOKEN,
  headers: Record<string, string> = {},
) =>
  fetch(base + p, {
    method,
    headers: {
      ...(token === null ? {} : { authorization: `Bearer ${token}` }),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
const until = async (f: () => boolean) => {
  for (let i = 0; i < 200 && !f(); i++) await new Promise((r) => setTimeout(r, 25));
  assert.ok(f(), 'condition not reached');
};

// Reads SSE frames until `n` session events (or an end event) arrived, then drops the connection.
async function readEvents(
  p: string,
  headers: Record<string, string>,
  stopAt: (ids: number[], ended: boolean) => boolean,
) {
  const ac = new AbortController();
  const r = await fetch(base + p, {
    headers: { authorization: `Bearer ${TOKEN}`, ...headers },
    signal: ac.signal,
  });
  assert.equal(r.status, 200);
  const dec = new TextDecoder();
  let buf = '';
  const ids: number[] = [];
  const events: any[] = [];
  let ended = false;
  for await (const chunk of r.body as any) {
    buf += dec.decode(chunk);
    let i: number;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const frame = buf.slice(0, i);
      buf = buf.slice(i + 2);
      const id = /^id: (\d+)$/m.exec(frame);
      const name = /^event: (.+)$/m.exec(frame)?.[1];
      if (name === 'end') ended = true;
      if (id && name === 'session') {
        ids.push(Number(id[1]));
        events.push(JSON.parse(/^data: (.+)$/m.exec(frame)![1]!));
      }
    }
    if (stopAt(ids, ended)) break;
  }
  ac.abort();
  return { ids, events, ended };
}

test('every session route needs the token', async () => {
  for (const [p, m] of [
    ['/v1/sessions', 'GET'],
    ['/v1/sessions', 'POST'],
    ['/v1/sessions/x', 'GET'],
    ['/v1/sessions/x/events', 'GET'],
    ['/v1/sessions/x/messages', 'POST'],
    ['/v1/sessions/x/stop', 'POST'],
  ] as const) {
    assert.equal((await call(p, m, undefined, null)).status, 401, `${m} ${p}`);
    assert.equal((await call(p, m, undefined, 'wrong')).status, 401);
  }
});

test('start, list, stream with reconnect, message and stop', async () => {
  const r = await call('/v1/sessions', 'POST', {
    flow: 'task',
    prompt: 'add a thing',
  });
  assert.equal(r.status, 200);
  const { session } = (await r.json()) as any;
  assert.equal(session.state, 'running');
  const id = session.id;
  const s = mgr.get(id)!;
  assert.equal((s.events[0]!.event as any).message.content, '/sf:task:add add a thing');
  assert.ok((((await (await call('/v1/sessions')).json()) as any).sessions as any[]).some((x) => x.id === id));
  await until(() => s.events.length >= 3); // in, init, echo

  const first = await readEvents(`/v1/sessions/${id}/events`, {}, (ids) => ids.length >= 3);
  assert.deepEqual(first.ids.slice(0, 3), [0, 1, 2]); // replay from the start
  const last = first.ids.at(-1)!;

  assert.equal((await call(`/v1/sessions/${id}/messages`, 'POST', { text: 'second' })).status, 200);
  await until(() => s.events.some((e) => (e.event as any).echo === 'second'));
  const total = s.events.length;
  const second = await readEvents(
    `/v1/sessions/${id}/events`,
    { 'last-event-id': String(last) },
    (ids) => ids.length >= total - 1 - last,
  );
  assert.deepEqual(
    second.ids,
    Array.from({ length: total - 1 - last }, (_, i) => last + 1 + i),
  ); // no loss, no duplication
  const all = [...new Set([...first.ids, ...second.ids])];
  assert.deepEqual(
    all,
    Array.from({ length: all.length }, (_, i) => i),
  );

  // a live follower receives events written after it connected, then the end
  const live = readEvents(`/v1/sessions/${id}/events?after=${total - 1}`, {}, (_ids, ended) => ended);
  await new Promise((r) => setTimeout(r, 100));
  assert.equal((await call(`/v1/sessions/${id}/stop`, 'POST')).status, 200);
  const l = await live;
  assert.ok(l.ended);
  assert.equal(((await (await call(`/v1/sessions/${id}`)).json()) as any).state, 'stopped');

  // an ended session refuses messages and stop, clearly
  for (const p of ['messages', 'stop']) {
    const x = await call(`/v1/sessions/${id}/${p}`, 'POST', { text: 'late' });
    assert.equal(x.status, 409);
    assert.match(((await x.json()) as any).message, /not running/);
  }
  // and still replays its whole history
  const again = await readEvents(`/v1/sessions/${id}/events`, {}, (_i, ended) => ended);
  assert.equal(again.ids.length, s.events.length);
});

test('refusals are clear', async () => {
  assert.equal((await call('/v1/sessions', 'POST', {})).status, 400);
  assert.equal((await call('/v1/sessions', 'POST', { prompt: 'x', flow: 'nope' })).status, 400);
  assert.equal((await call('/v1/sessions', 'POST', { prompt: 'x', extra: 'y' })).status, 400);
  assert.equal((await call('/v1/sessions/none')).status, 404);
  assert.equal((await call('/v1/sessions/none/stop', 'POST')).status, 404);
  assert.equal((await call('/v1/sessions/none/events')).status, 404);
  const a = (await (await call('/v1/sessions', 'POST', { prompt: 'a' })).json()) as any;
  assert.equal((await call(`/v1/sessions/${a.session.id}/messages`, 'POST', {})).status, 400);
  await call('/v1/sessions', 'POST', { prompt: 'b' });
  const over = await call('/v1/sessions', 'POST', { prompt: 'c' });
  assert.equal(over.status, 409);
  assert.match(((await over.json()) as any).message, /Too many sessions/);
  await mgr.stopAll();
});

// Fake claude that asks questions: "ask single|multi|free" makes it call the question tool, the tool result is echoed.
const asker = path.join(root, 'fake-asker.mjs');
fs.writeFileSync(
  asker,
  `#!/usr/bin/env node
import readline from 'node:readline';
const rl = readline.createInterface({ input: process.stdin });
const ask = (id, multi, opts) => console.log(JSON.stringify({ type: 'assistant', message: { content: [
  { type: 'text', text: 'asking' },
  { type: 'tool_use', id, name: 'AskUserQuestion', input: { questions: [{ question: 'Which?', header: 'Pick', multiSelect: multi, options: opts }] } }] } }));
rl.on('line', (l) => {
  const c = JSON.parse(l).message.content;
  if (Array.isArray(c)) return console.log(JSON.stringify({ type: 'assistant', got: c[0] }));
  if (c.endsWith('single')) ask('tu_s', false, [{ label: 'A', description: 'first' }, { label: 'B' }]);
  if (c.endsWith('multi')) ask('tu_m', true, [{ label: 'A' }, { label: 'B' }, { label: 'C' }]);
  if (c.endsWith('free')) ask('tu_f', false, []);
});
rl.on('close', () => process.exit(0));
`,
  { mode: 0o755 },
);

test('questions: single choice, multiple choice and free text', async () => {
  const m2 = new SessionManager({ command: asker, cwd: root, transcriptDir: path.join(root, 'tr2'), killGraceMs: 200 });
  setSessionManager(m2);
  try {
    for (const [kind, tid, answer, expected] of [
      ['single', 'tu_s', ['B'], '"Which?"="B"'],
      ['multi', 'tu_m', [['A', 'C']], '"Which?"="A, C"'],
      ['free', 'tu_f', ['my own idea'], '"Which?"="my own idea"'],
    ] as const) {
      const r = (await (await call('/v1/sessions', 'POST', { prompt: kind })).json()) as any;
      const id = r.session.id;
      const s = m2.get(id)!;
      await until(() => s.pendingQuestions.length === 1);
      const q = s.events.find((e) => (e.event as any).type === 'question')!.event as any;
      assert.equal(q.id, tid);
      assert.equal(q.questions[0].question, 'Which?');
      assert.equal(q.questions[0].multiple, kind === 'multi');
      assert.equal(q.questions[0].options.length, kind === 'free' ? 0 : kind === 'single' ? 2 : 3);
      if (kind === 'single') assert.equal(q.questions[0].options[0].description, 'first');

      // still pending after a reconnect: replayed, listed, and in the info
      const re = await readEvents(`/v1/sessions/${id}/events`, {}, (_i) => s.events.length === _i.length);
      assert.ok(re.events.some((e) => e.event.type === 'question' && e.event.id === tid));
      const list = (await (await call(`/v1/sessions/${id}/questions`)).json()) as any;
      assert.equal(list.questions[0].id, tid);
      assert.equal(((await (await call(`/v1/sessions/${id}`)).json()) as any).pendingQuestions.length, 1);

      // bad answers are refused and leave it pending
      assert.equal((await call(`/v1/sessions/${id}/questions/${tid}/answer`, 'POST', { answers: [] })).status, 400);
      assert.equal((await call(`/v1/sessions/${id}/questions/${tid}/answer`, 'POST', { answers: [[1]] })).status, 400);
      if (kind !== 'multi')
        assert.equal(
          (await call(`/v1/sessions/${id}/questions/${tid}/answer`, 'POST', { answers: [['A']] })).status,
          400,
        );
      assert.equal(
        (await call(`/v1/sessions/${id}/questions/nope/answer`, 'POST', { answers: ['A'] })).status,
        404,
        'nope',
      );
      assert.equal(s.pendingQuestions.length, 1);

      assert.equal((await call(`/v1/sessions/${id}/questions/${tid}/answer`, 'POST', { answers: answer })).status, 200);
      await until(() => s.events.some((e) => (e.event as any).got));
      const got = s.events.find((e) => (e.event as any).got)!.event as any;
      assert.equal(got.got.type, 'tool_result');
      assert.equal(got.got.tool_use_id, tid);
      assert.ok(got.got.content.includes(expected), got.got.content);
      assert.equal(s.pendingQuestions.length, 0);
      assert.equal((await call(`/v1/sessions/${id}/questions/${tid}/answer`, 'POST', { answers: answer })).status, 404);
      await s.stop();
    }
  } finally {
    await m2.stopAll();
    setSessionManager(mgr);
  }
});

test('files a session created are listed and readable; other paths are refused', async () => {
  const ctl = root; // the test manager's cwd
  fs.mkdirSync(path.join(ctl, 'projects', 'old'), { recursive: true });
  fs.writeFileSync(path.join(ctl, 'projects', 'old', 'project.md'), 'before');
  fs.writeFileSync(path.join(ctl, 'config.yml'), 'secret: 1');
  const s = (await (await call('/v1/sessions', 'POST', { prompt: 'files' })).json()) as any;
  const id = s.session.id;
  assert.deepEqual(((await (await call(`/v1/sessions/${id}/files`)).json()) as any).files, []);
  fs.mkdirSync(path.join(ctl, 'projects', 'new'), { recursive: true });
  fs.writeFileSync(path.join(ctl, 'projects', 'new', 'project.md'), '# New plan');
  fs.mkdirSync(path.join(ctl, 'tasks'), { recursive: true });
  fs.writeFileSync(path.join(ctl, 'tasks', 'T-1.md'), '# A task');
  fs.writeFileSync(path.join(ctl, 'projects', 'new', 'notes.txt'), 'not markdown');
  const listed = ((await (await call(`/v1/sessions/${id}/files`)).json()) as any).files;
  assert.deepEqual(listed, ['projects/new/project.md', 'tasks/T-1.md']);
  const q = (rel: string) => call(`/v1/sessions/${id}/files/content?path=${encodeURIComponent(rel)}`);
  const ok = await q('projects/new/project.md');
  assert.equal(ok.status, 200);
  assert.equal(((await ok.json()) as any).content, '# New plan');
  for (const bad of [
    'config.yml',
    '../config.yml',
    'projects/../config.yml',
    'projects/new/../../config.yml',
    '/etc/passwd',
    'projects\\new\\project.md',
    'projects/new/notes.txt',
    'projects',
    '',
  ])
    assert.equal((await q(bad)).status, 400, bad);
  assert.equal((await q('projects/old/project.md')).status, 404); // allowed folder, not created by the session
  assert.equal((await call(`/v1/sessions/${id}/files`, 'GET', undefined, null)).status, 401);
  assert.equal((await call('/v1/sessions/nope/files')).status, 404);
  await call(`/v1/sessions/${id}/stop`, 'POST');
});
