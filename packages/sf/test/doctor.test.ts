import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-doctor-'));
const bin = path.join(root, 'bin');
const ws = path.join(root, 'ws');
const control = path.join(ws, 'factory');
fs.mkdirSync(bin);
fs.mkdirSync(path.join(control, '.dispatcher'), { recursive: true });
fs.writeFileSync(path.join(control, '.factory-version'), '1\n');
const exe = (name: string, body: string) =>
  fs.writeFileSync(path.join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
for (const n of ['git', 'pnpm', 'claude'])
  exe(
    n,
    n === 'git'
      ? 'case "$1" in config) [ -n "$FAKE_NO_IDENT" ] && exit 1; echo "$2";; *) echo git 2;; esac'
      : 'echo 1.0',
  );
exe(
  'gh',
  'if [ "$1" = auth ]; then [ -n "$GH_FAIL" ] && { echo "not logged in" >&2; exit 1; }; printf "%s\\n" "$GH_OUT"; else echo gh 2; fi',
);
// the repo with .githooks whose core.hooksPath git answers via the fake (-C <dir> config --get core.hooksPath)
const repo = path.join(ws, '.repos', 'r');
fs.mkdirSync(path.join(repo, '.githooks'), { recursive: true });
const dispatch = path.resolve(import.meta.dirname, '../src/dispatch.ts');

function doctor(env: Record<string, string>, ...args: string[]) {
  const r = spawnSync(process.execPath, [dispatch, 'doctor', ...args], {
    encoding: 'utf8',
    env: { PATH: bin, FACTORY_CONTROL: control, FACTORY_WORKSPACE: ws, HOME: root, ...env },
  });
  return { code: r.status, out: r.stdout + r.stderr };
}
const FINE = '  ✓ Logged in to github.com account bob (keyring)\n  - Token: github_pat_****\n';
const CLASSIC =
  "  ✓ Logged in to github.com account bob (keyring)\n  - Token: ghp_****\n  - Token scopes: 'repo', 'read:org'\n";
const ADMIN =
  "  ✓ Logged in to github.com account bob (keyring)\n  - Token: ghp_****\n  - Token scopes: 'repo', 'delete_repo', 'admin:org'\n";

test('all ok with a fine-grained token: exit 0', () => {
  const r = doctor({ GH_OUT: FINE });
  assert.match(r.out, /ok\s+gh auth: bob, fine-grained token/);
  assert.doesNotMatch(r.out, /^fail/m);
  assert.equal(r.code, 0);
});

test('classic token and admin scopes warn, exit stays 0', () => {
  let r = doctor({ GH_OUT: CLASSIC });
  assert.match(r.out, /warn\s+gh auth: bob, classic token; use a fine-grained/);
  assert.equal(r.code, 0);
  r = doctor({ GH_OUT: ADMIN });
  assert.match(r.out, /scopes delete_repo, admin:org/);
  assert.equal(r.code, 0);
});

test('gh not logged in fails with exit 1', () => {
  const r = doctor({ GH_FAIL: '1' });
  assert.match(r.out, /fail\s+gh auth: not logged in/);
  assert.equal(r.code, 1);
});

test('missing git identity and missing claude_command fail', () => {
  let r = doctor({ GH_OUT: FINE, FAKE_NO_IDENT: '1' });
  assert.match(r.out, /fail\s+git identity: user.name and user.email not set/);
  assert.equal(r.code, 1);
  fs.writeFileSync(path.join(control, 'config.yml'), 'workers:\n  claude_command: nonexistent-claude\n');
  r = doctor({ GH_OUT: FINE });
  assert.match(r.out, /fail\s+claude_command \(nonexistent-claude\): not found/);
  assert.equal(r.code, 1);
  fs.rmSync(path.join(control, 'config.yml'));
});

test('config warning, stale lock, error file and repo hooks are reported', () => {
  fs.writeFileSync(path.join(control, 'config.yml'), 'workers:\n  effort: bogus\n');
  fs.writeFileSync(
    path.join(control, '.dispatcher', 'lock'),
    JSON.stringify({ pid: 999999, started: 1, host: os.hostname() }),
  );
  const r = doctor({ GH_OUT: FINE });
  assert.match(r.out, /warn\s+config.yml: config: workers.effort/);
  assert.match(r.out, /warn\s+dispatcher lock: stale/);
  assert.match(r.out, /warn\s+repo r: has \.githooks but core\.hooksPath is/);
  fs.rmSync(path.join(control, 'config.yml'));
  fs.rmSync(path.join(control, '.dispatcher', 'lock'));
});

test('--json is valid and follows the exit code', () => {
  const r = doctor({ GH_FAIL: '1' }, '--json');
  const j = JSON.parse(r.out);
  assert.equal(j.ok, false);
  assert.ok(j.checks.some((c: { name: string; level: string }) => c.name === 'gh auth' && c.level === 'fail'));
  assert.equal(r.code, 1);
  const ok = JSON.parse(doctor({ GH_OUT: FINE }, '--json').out);
  assert.equal(ok.ok, true);
});

test('unknown argument is a usage error', () => {
  assert.equal(doctor({}, '--bogus').code, 2);
});

test('a dispatcher error file fails', () => {
  const st = path.join(control, '.dispatcher');
  fs.writeFileSync(path.join(st, 'error.json'), JSON.stringify({ count: 3, at: 'now', message: 'boom' }));
  const r = doctor({ GH_OUT: FINE });
  assert.match(r.out, /fail\s+dispatcher error: dispatcher pass failed 3 times/);
  assert.equal(r.code, 1);
  fs.rmSync(path.join(st, 'error.json'));
});
