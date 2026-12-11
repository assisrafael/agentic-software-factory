import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

const wrapper = path.resolve(import.meta.dirname, '../../../scripts/test.mjs');
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-wrapper-'));
const runs = () => fs.readdirSync(base).filter((n) => n.startsWith('sf-testrun-'));
const env = () => {
  const e = { ...process.env, TMPDIR: base };
  delete e.NODE_TEST_CONTEXT; // else the nested run behaves as a child of this one
  return e;
};

// a fixture test file that leaks a temp dir, then passes or fails
const fixture = (name: string, body: string) => {
  const f = path.join(base, name);
  fs.writeFileSync(
    f,
    `import {test} from 'node:test';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
fs.mkdtempSync(path.join(os.tmpdir(),'leak-'));
${body}`,
  );
  return f;
};

test('wrapper cleans up after a passing run and keeps exit code 0', () => {
  const f = fixture('pass.test.mjs', `test('ok',()=>{});`);
  const r = spawnSync(process.execPath, [wrapper, f], { env: env(), encoding: 'utf8' });
  assert.equal(r.status, 0);
  assert.deepEqual(runs(), []);
});

test('wrapper cleans up after a failing run and keeps the non-zero exit code', () => {
  const f = fixture('fail.test.mjs', `test('bad',()=>{throw new Error('x')});`);
  const r = spawnSync(process.execPath, [wrapper, f], { env: env(), encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.deepEqual(runs(), []);
});

test('SIGTERM removes the per-run dir', async () => {
  const f = fixture('hang.test.mjs', `test('hang',()=>new Promise(()=>{setInterval(()=>{},1000)}));`);
  const p = spawn(process.execPath, [wrapper, f], { env: env(), stdio: 'ignore' });
  const closed = new Promise<number | null>((r) => p.on('close', (c) => r(c)));
  for (let i = 0; i < 100 && runs().length === 0; i++) await new Promise((r) => setTimeout(r, 50));
  assert.equal(runs().length, 1);
  p.kill('SIGTERM');
  await closed;
  assert.deepEqual(runs(), []);
});

test.after(() => fs.rmSync(base, { recursive: true, force: true }));
