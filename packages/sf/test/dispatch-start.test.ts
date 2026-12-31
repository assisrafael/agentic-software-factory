// `dispatch start` and `dispatch restart`: detached start, already running, restart with a fake dispatcher, exit codes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-start-'));
const control = path.join(root, 'control');
const state = path.join(control, '.dispatcher');
fs.mkdirSync(path.join(control, 'projects'), { recursive: true });
fs.mkdirSync(state, { recursive: true });
fs.writeFileSync(path.join(control, '.factory-version'), '1\n');
const script = path.join(import.meta.dirname, '../src/dispatch.ts');
const env = { ...process.env, FACTORY_CONTROL: control };
const dispatch = (...a: string[]) =>
  spawnSync(process.execPath, [script, ...a], { env, cwd: control, encoding: 'utf8' });
const lockPid = (): number | null => {
  try {
    return JSON.parse(fs.readFileSync(path.join(state, 'lock'), 'utf8')).pid;
  } catch {
    return null;
  }
};
const waitFor = async (f: () => boolean, ms = 15000) => {
  const until = Date.now() + ms;
  while (!f() && Date.now() < until) await new Promise((r) => setTimeout(r, 100));
};

// a fake dispatcher: holds the lock and heartbeat like the real one, leaves on SIGTERM
const fakeSrc = `
const fs=require('fs'),os=require('os'),p=require('path');const s=process.argv[1];
fs.writeFileSync(p.join(s,'lock'),JSON.stringify({pid:process.pid,started:Date.now(),host:os.hostname()}));
fs.writeFileSync(p.join(s,'heartbeat'),String(Date.now()/1000));
process.on('SIGTERM',()=>{fs.rmSync(p.join(s,'lock'),{force:true});process.exit(0)});
setInterval(()=>{},1000);
`;
const fake = () => {
  const c = spawn(process.execPath, ['-e', fakeSrc, state], { stdio: 'ignore', detached: true });
  c.unref();
  return c.pid!;
};

test('start launches a detached dispatcher, then reports it already running', async () => {
  const r = dispatch('start');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /dispatcher started \(pid \d+\)/);
  const pid = Number(/pid (\d+)/.exec(r.stdout)![1]);
  await waitFor(() => lockPid() === pid);
  assert.equal(lockPid(), pid);
  const again = dispatch('start');
  assert.equal(again.status, 0);
  assert.match(again.stdout, new RegExp(`already running \\(pid ${pid}\\)`));
  dispatch('stop');
  await waitFor(() => lockPid() === null);
});

test('restart replaces a fake dispatcher and exits 0', async () => {
  const old = fake();
  await waitFor(() => lockPid() === old);
  const r = dispatch('restart', '--wait', '10');
  assert.equal(r.status, 0, r.stderr);
  const pid = Number(/pid (\d+)/.exec(r.stdout)![1]);
  assert.notEqual(pid, old);
  assert.equal(lockPid(), pid);
  dispatch('stop');
  await waitFor(() => lockPid() === null);
});

test('restart exits 1 when the old dispatcher does not leave', async () => {
  const stubborn = `
const fs=require('fs'),os=require('os'),p=require('path');const s=process.argv[1];
fs.writeFileSync(p.join(s,'lock'),JSON.stringify({pid:process.pid,started:Date.now(),host:os.hostname()}));
process.on('SIGTERM',()=>{});setInterval(()=>{},1000);`;
  const c = spawn(process.execPath, ['-e', stubborn, state], { stdio: 'ignore', detached: true });
  c.unref();
  await waitFor(() => lockPid() === c.pid);
  const r = dispatch('restart', '--wait', '1');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /still running/);
  process.kill(c.pid!, 'SIGKILL');
  fs.rmSync(path.join(state, 'lock'), { force: true });
});

test('restart with a bad --wait exits 2', () => {
  assert.equal(dispatch('restart', '--wait', 'x').status, 2);
});

test('restart with nothing running just starts', async () => {
  const r = dispatch('restart', '--wait', '10');
  assert.equal(r.status, 0, r.stderr);
  dispatch('stop');
  await waitFor(() => lockPid() === null);
});
