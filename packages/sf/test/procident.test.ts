import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.FACTORY_CONTROL = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-pid-'));
const { isAlive, procStart } = await import('../src/lib.ts');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-proc-'));
const pid = process.pid;
fs.mkdirSync(path.join(root, String(pid)));
// comm with spaces and a paren; start time is field 22 (index 19 after the state field)
const rest = ['S', ...Array.from({ length: 18 }, () => '0'), '4242', '0'];
fs.writeFileSync(path.join(root, String(pid), 'stat'), `${pid} (a b) c) ${rest.join(' ')}\n`);

test('procStart reads field 22', () => assert.equal(procStart(pid, root), 4242));
test('matching start time is alive', () => assert.equal(isAlive({ pid, pstart: 4242 }, root), true));
test('different start time is not alive', () => assert.equal(isAlive({ pid, pstart: 1 }, root), false));
test('record without pstart behaves as before', () => {
  assert.equal(isAlive({ pid }, root), true);
  assert.equal(isAlive(pid, root), true);
});
test('no /proc falls back to the pid check', () => assert.equal(isAlive({ pid, pstart: 1 }, '/nonexistent'), true));
