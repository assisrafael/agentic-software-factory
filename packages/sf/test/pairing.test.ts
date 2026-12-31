import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';

process.env.FACTORY_CONTROL = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-pair-'));
const P = await import('../src/pairing.ts');
const { createServer, listen } = await import('../src/server.ts');
P.PAIR_THROTTLE.stepMs = 1;

const server = createServer('env-token');
await listen(server, 0, '127.0.0.1');
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
test.after(() => server.close());
const file = P.connectionFile();
const pair = (code?: unknown) =>
  fetch(base + '/v2/pair', {
    method: 'POST',
    body: JSON.stringify(code === undefined ? {} : { code }),
  });
const health = (t: string) => fetch(base + '/v2/health', { headers: { authorization: `Bearer ${t}` } });
const read = () => JSON.parse(fs.readFileSync(file, 'utf8'));

test('pair writes the file with the fields, mode 0600, and replaces an unexpired one', () => {
  const a = P.writePairing({ port: 8787 });
  assert.deepEqual(Object.keys(read()).sort(), ['api_version', 'code', 'expires_at', 'host', 'port']);
  assert.equal(a.host, '127.0.0.1');
  assert.equal(read().port, 8787);
  assert.equal(read().api_version, 'v2');
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.equal(fs.readdirSync(path.dirname(file)).filter((f) => f.endsWith('.tmp')).length, 0);
  const left = Date.parse(read().expires_at) - Date.now();
  assert.ok(left > 9 * 60000 && left <= 10 * 60000);
  const b = P.writePairing({ port: 8787 });
  assert.notEqual(a.code, b.code);
  assert.equal(read().code, b.code);
});

test('a valid code returns a token that works, deletes the file, and cannot be used twice', async () => {
  const { code } = P.writePairing({ port: 1 });
  const r = await pair(code);
  assert.equal(r.status, 200);
  const { token } = (await r.json()) as { token: string };
  assert.equal((await health(token)).status, 200);
  assert.equal(fs.existsSync(file), false);
  assert.equal((await pair(code)).status, 401);
  assert.equal((await health('env-token')).status, 200); // the environment token still works
});

test('an expired code is refused and its file removed (at the exchange and at the next pair)', async () => {
  const { code } = P.writePairing({ port: 1, ttlMs: -1000 });
  assert.equal((await pair(code)).status, 401);
  assert.equal(fs.existsSync(file), false);
  P.writePairing({ port: 1, ttlMs: 1000, now: () => Date.now() - 10 * 60000 });
  P.removeExpired();
  assert.equal(fs.existsSync(file), false);
});

test('consumeCode honours an injected clock', () => {
  const t0 = 1_000_000;
  const { code } = P.writePairing({ port: 1, ttlMs: 60000, now: () => t0 });
  assert.equal(
    P.consumeCode(code, () => t0 + 60001),
    false,
  );
  assert.equal(fs.existsSync(file), false);
  const w = P.writePairing({ port: 1, ttlMs: 60000, now: () => t0 });
  assert.equal(
    P.consumeCode(w.code, () => t0 + 59000),
    true,
  );
});

test('wrong, missing and malformed codes get one generic refusal that echoes nothing', async () => {
  const { code } = P.writePairing({ port: 1 });
  const bodies: string[] = [];
  for (const c of ['wrong', '', undefined, 42, code + 'x']) {
    const r = await pair(c as any);
    assert.equal(r.status, 401);
    bodies.push(await r.text());
  }
  const bad = await fetch(base + '/v2/pair', {
    method: 'POST',
    body: 'not json',
  });
  bodies.push(await bad.text());
  assert.equal(new Set(bodies).size, 1);
  assert.ok(!bodies[0]!.includes(code));
  assert.equal(fs.existsSync(file), true); // wrong codes do not burn the file
  assert.equal((await pair(code)).status, 200);
});

test('repeated wrong codes are slowed down', () => {
  P.resetFailures();
  P.PAIR_THROTTLE.stepMs = 100;
  const d = [1, 2, 3].map(() => P.failureDelay());
  assert.ok(d[0]! < d[1]! && d[1]! < d[2]!);
  P.resetFailures();
  P.PAIR_THROTTLE.stepMs = 1;
});

test('a minted token is refused after the memory is cleared (a restart)', async () => {
  const { code } = P.writePairing({ port: 1 });
  const { token } = (await (await pair(code)).json()) as { token: string };
  assert.equal((await health(token)).status, 200);
  P.clearMintedTokens(); // what a new process starts with
  assert.equal((await health(token)).status, 401);
});

test('other routes still need a token; GET /v2/pair is not open', async () => {
  assert.equal((await fetch(base + '/v2/health')).status, 401);
  assert.equal((await fetch(base + '/v2/pair')).status, 401);
});
