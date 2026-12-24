import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { initFactory } = await import('../src/init.ts');

test('first run creates the scaffold, second run changes nothing', () => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-init-'));
  const folder = path.join(ws, 'factory');
  const env = { FACTORY_WORKSPACE: ws };
  const first = initFactory(folder, root, env);
  assert.ok(first.length >= 6);
  for (const f of ['config.yml', 'RULES.md', '.factory-version']) assert.ok(fs.existsSync(path.join(folder, f)), f);
  assert.equal(fs.readFileSync(path.join(folder, '.factory-version'), 'utf8').trim(), '1');
  assert.ok(fs.statSync(path.join(folder, 'projects')).isDirectory());
  assert.ok(fs.statSync(path.join(folder, 'tasks')).isDirectory());
  assert.ok(fs.statSync(path.join(ws, '.repos')).isDirectory());
  const gi = fs.readFileSync(path.join(ws, '.gitignore'), 'utf8').split('\n');
  for (const l of ['.repos/', '.worktrees/', '.dispatcher/']) assert.ok(gi.includes(l), l);
  assert.deepEqual(initFactory(folder, root, env), []);
});

test('never overwrites and only appends missing gitignore lines', () => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-init-'));
  fs.writeFileSync(path.join(ws, '.gitignore'), 'node_modules/\n.repos/');
  fs.mkdirSync(path.join(ws, 'f'));
  fs.writeFileSync(path.join(ws, 'f', 'config.yml'), 'mine: true\n');
  initFactory(path.join(ws, 'f'), root, { FACTORY_WORKSPACE: ws });
  assert.equal(fs.readFileSync(path.join(ws, 'f', 'config.yml'), 'utf8'), 'mine: true\n');
  assert.equal(
    fs.readFileSync(path.join(ws, '.gitignore'), 'utf8'),
    'node_modules/\n.repos/\n.worktrees/\n.dispatcher/\n',
  );
});

test('dist/dispatch.mjs init, then dry-run in the new folder', () => {
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-init-'));
  const folder = path.join(ws, 'factory');
  const run = (args: string[], cwd = ws) =>
    execFileSync('node', [path.join(root, 'dist', 'dispatch.mjs'), ...args], {
      cwd,
      encoding: 'utf8',
      env: { PATH: process.env.PATH, HOME: process.env.HOME, FACTORY_WORKSPACE: ws },
    });
  assert.match(run(['init', folder]), /created/);
  assert.match(run(['init', folder]), /nothing to do/);
  assert.match(run(['dry-run'], folder), /nothing to do/);
});
