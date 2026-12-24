import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { validate } from './server-schema.ts';

process.env.FACTORY_CONTROL = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-schema-'));
const { createServer, listen } = await import('../src/server.ts');

const schema = JSON.parse(
  fs.readFileSync(path.join(import.meta.dirname, '../../../docs/factory-control-api.schema.json'), 'utf8'),
);
const TOKEN = 'schema-test-token';
const server = createServer(TOKEN);
await listen(server, 0, '127.0.0.1');
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
test.after(() => server.close());
const get = (p: string, token: string | null = TOKEN, method = 'GET') =>
  fetch(base + p, {
    method,
    headers: token === null ? {} : { authorization: `Bearer ${token}` },
  });

const w = (rel: string, text: string) => {
  const f = path.join(process.env.FACTORY_CONTROL!, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, text);
};
w('config.yml', 'dispatcher:\n  paused: false\n');
w('projects/AAA/project.md', '---\nid: AAA\nstatus: active\npriority: high\n---\n\n# Aaa\n\n## Goal\nG\n');
w('projects/AAA/tasks/AAA-0001-x.md', '---\nstatus: done\n---\n\n# X\n\n## Goal\nDo x\n');
w(
  'projects/AAA/tasks/AAA-0002-y.md',
  '---\nstatus: blocked\nblocked_reason: boom\ndepends_on: [AAA-0001]\n---\n\n# Y\n',
);
w('tasks/ADHOC-0001-z.md', '---\nstatus: todo\n---\n\n# Z\n');

const routes: Record<string, string> = {
  'GET /v2/health': '/v2/health',
  'GET /v2/dispatcher': '/v2/dispatcher',
  'GET /v2/sessions': '/v2/sessions',
  'POST /v2/dispatcher/pause': '/v2/dispatcher/pause',
};
const writeRoutes: Record<string, string> = {
  'POST /v2/dispatcher/resume': '',
  'POST /v2/dispatcher/stop': '',
  'POST /v2/tasks': '',
  'POST /v2/set-field': '',
  'POST /v2/tasks/{name}/{action}': '',
  'POST /v2/projects': '',
  'POST /v2/projects/{id}/{action}': '',
  'POST /v2/sessions': '',
  'GET /v2/sessions/{id}': '',
  'POST /v2/sessions/{id}/messages': '',
  'POST /v2/sessions/{id}/stop': '',
  'GET /v2/sessions/{id}/questions': '',
  'GET /v2/sessions/{id}/files': '',
  'GET /v2/sessions/{id}/files/content': '',
  'POST /v2/sessions/{id}/questions/{qid}/answer': '',
};

test('the schema covers every documented route and nothing else', () => {
  assert.deepEqual(
    Object.keys(schema['x-routes']).sort(),
    [...Object.keys(routes), ...Object.keys(writeRoutes)].sort(),
  );
});

for (const [key, url] of Object.entries(routes)) {
  test(`response of ${key} matches the schema`, async () => {
    const r = await get(url, TOKEN, key.split(' ')[0]);
    assert.equal(r.status, 200);
    assert.deepEqual(validate(schema, schema['x-routes'][key], await r.json()), []);
  });
}

test('task write responses match the schema, refusals match the error schema', async () => {
  const post = (p: string, body: object) =>
    fetch(base + p, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${TOKEN}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    });
  const add = await post('/v2/tasks', {
    project: 'AAA',
    title: 'New one',
    goal: 'g',
    details: 'd',
    acceptance: 'a',
  });
  assert.equal(add.status, 200);
  const added = await add.json();
  assert.deepEqual(validate(schema, schema['x-routes']['POST /v2/tasks'], added), []);
  const set = await post('/v2/set-field', {
    kind: 'task',
    name: added.task,
    field: 'merge',
    value: 'manual',
  });
  assert.equal(set.status, 200);
  assert.deepEqual(validate(schema, schema['x-routes']['POST /v2/set-field'], await set.json()), []);
  for (const r of [await post('/v2/tasks', { project: 'NOPE', title: 'x' }), await post('/v2/tasks', {})]) {
    assert.ok([400, 409].includes(r.status));
    assert.deepEqual(validate(schema, schema['x-errors'], await r.json()), []);
  }
});

test('project write responses match the schema', async () => {
  const post = (p: string, body?: object) =>
    fetch(base + p, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${TOKEN}`,
        'content-type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  const d = await post('/v2/projects', {
    name: 'sch-proj',
    id: 'SCH',
    goal: 'A real goal',
  });
  assert.equal(d.status, 200);
  assert.deepEqual(validate(schema, schema['x-routes']['POST /v2/projects'], await d.json()), []);
  const a = await post('/v2/projects/SCH/approve');
  assert.equal(a.status, 200);
  assert.deepEqual(validate(schema, schema['x-routes']['POST /v2/projects/{id}/{action}'], await a.json()), []);
  const r = await post('/v2/projects/SCH/approve');
  assert.equal(r.status, 409);
  assert.deepEqual(validate(schema, schema['x-errors'], await r.json()), []);
});

test('a refused write matches the error schema', async () => {
  const r = await get('/v2/dispatcher/stop', TOKEN, 'POST');
  assert.equal(r.status, 409);
  assert.deepEqual(validate(schema, schema['x-errors'], await r.json()), []);
});

test('error responses match the error schema', async () => {
  for (const [res, status] of [
    [await get('/v2/health', null), 401],
    [await get('/v2/nothing'), 404],
    [await get('/v2/sessions/nope'), 404],
    [await get('/v2/health', TOKEN, 'POST'), 405],
  ] as const) {
    assert.equal(res.status, status);
    assert.deepEqual(validate(schema, schema['x-errors'], await res.json()), []);
  }
});

test('the checker rejects a response that no longer matches', async () => {
  const body = (await (await get('/v2/dispatcher')).json()) as any;
  const route = schema['x-routes']['GET /v2/dispatcher'];
  assert.deepEqual(validate(schema, route, body), []);
  delete body.running; // a field removed
  assert.ok(validate(schema, route, body).length > 0);
  body.running = 'yes'; // a field of the wrong type
  assert.ok(validate(schema, route, body).length > 0);
  assert.ok(validate(schema, route, []).length > 0);
});
