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
