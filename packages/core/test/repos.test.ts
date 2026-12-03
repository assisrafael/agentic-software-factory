import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { resolveRepo } from '../src/repos/index.ts';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'core-repos-'));
const mkRepo = (p: string): string => {
  fs.mkdirSync(path.join(p, '.git'), { recursive: true });
  return p;
};
const app = mkRepo(path.join(root, '.repos', 'app'));
fs.mkdirSync(path.join(root, '.repos', 'plain'), { recursive: true });
const abs = mkRepo(path.join(root, 'elsewhere', 'thing'));

test('bare name maps to .repos/<name>', () => {
  const r = resolveRepo('app', root);
  assert.deepEqual([r.path, r.exists, r.isGit, r.ok, r.error], [app, true, true, true, undefined]);
});

test('github URLs map to .repos/<name>', () => {
  for (const ref of [
    'https://github.com/acme/app',
    'https://github.com/acme/app.git',
    'https://github.com/acme/app/',
    'git@github.com:acme/app.git',
    'git@github.com:acme/app',
  ]) {
    const r = resolveRepo(ref, root);
    assert.equal(r.path, app, ref);
    assert.ok(r.ok, ref);
  }
});

test('absolute path is used as is, trailing slash ignored', () => {
  assert.equal(resolveRepo(abs, root).path, abs);
  const r = resolveRepo(abs + '/', root);
  assert.equal(r.path, abs);
  assert.ok(r.ok);
});

test('bare name with trailing slash', () => {
  assert.equal(resolveRepo('app/', root).path, app);
});

test('missing repo: says to clone or fix the name, never clones', () => {
  const r = resolveRepo('nope', root);
  assert.equal(r.path, path.join(root, '.repos', 'nope'));
  assert.equal(r.exists, false);
  assert.equal(r.ok, false);
  assert.match(r.error ?? '', /clone it/);
  assert.match(r.error ?? '', /fix the name/);
  assert.equal(fs.existsSync(r.path), false);
});

test('missing repo from a URL suggests the clone command', () => {
  const r = resolveRepo('https://github.com/acme/nope.git', root);
  assert.match(r.error ?? '', /git clone https:\/\/github\.com\/acme\/nope\.git /);
});

test('missing absolute path says to fix the path', () => {
  const r = resolveRepo(path.join(root, 'gone'), root);
  assert.equal(r.exists, false);
  assert.match(r.error ?? '', /fix the path/);
});

test('existing directory that is not a git repo', () => {
  const r = resolveRepo('plain', root);
  assert.deepEqual([r.exists, r.isGit, r.ok], [true, false, false]);
  assert.match(r.error ?? '', /not a git repo/);
});

test('invalid references', () => {
  for (const ref of ['', '  ', 'a/b', '..', 'https://example.com/x/y']) {
    const r = resolveRepo(ref, root);
    assert.equal(r.ok, false, ref);
    assert.match(r.error ?? '', /invalid repo reference/);
  }
});

test('"." is the workspace root itself', () => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-ws-'));
  fs.mkdirSync(path.join(ws, '.git'));
  const r = resolveRepo('.', ws);
  assert.equal(r.path, ws);
  assert.equal(r.ok, true);
});
