import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { locate, locateFactory, locatePluginRoot, locateWorkspace } from '../src/index.ts';

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'loc-')));
const mkFactory = (d: string) => {
  fs.mkdirSync(path.join(d, 'projects'), { recursive: true });
  fs.writeFileSync(path.join(d, 'config.yml'), '');
};

test('plugin root: env wins, else parent of the bundle folder', () => {
  assert.equal(locatePluginRoot({ env: { CLAUDE_PLUGIN_ROOT: '/x/y' }, bundleDir: '/a/b/dist' }), '/x/y');
  assert.equal(locatePluginRoot({ env: {}, bundleDir: '/a/b/dist' }), '/a/b');
});

test('factory: FACTORY_CONTROL first, even when cwd is a factory', () => {
  const t = tmp();
  mkFactory(t);
  assert.equal(locateFactory({ env: { FACTORY_CONTROL: '/ctl' }, cwd: t, bundleDir: t + '/p/dist' }), '/ctl');
});

test('factory: cwd when it has config.yml and projects/', () => {
  const t = tmp();
  mkFactory(t);
  assert.equal(locateFactory({ env: {}, cwd: t, bundleDir: '/nowhere/p/dist' }), t);
});

test('factory: cwd without projects/ is skipped; sibling factory-control, then monorepo sample, then plugin root', () => {
  const t = tmp();
  const empty = path.join(t, 'empty');
  fs.mkdirSync(empty);
  fs.writeFileSync(path.join(empty, 'config.yml'), '');
  const bundleDir = path.join(t, 'mono', 'packages', 'sf', 'dist');
  const root = path.join(t, 'mono', 'packages', 'sf');
  fs.mkdirSync(bundleDir, { recursive: true });
  const o = { env: {}, cwd: empty, bundleDir };
  assert.equal(locateFactory(o), root);
  fs.mkdirSync(path.join(t, 'mono', 'examples', 'factory'), { recursive: true });
  assert.equal(locateFactory(o), path.join(t, 'mono', 'examples', 'factory'));
  fs.mkdirSync(path.join(t, 'mono', 'packages', 'factory-control'));
  assert.equal(locateFactory(o), path.join(t, 'mono', 'packages', 'factory-control'));
});

test('workspace: FACTORY_WORKSPACE, else nearest parent holding .repos, else null', () => {
  const t = tmp();
  const f = path.join(t, 'a', 'b', 'factory');
  fs.mkdirSync(f, { recursive: true });
  assert.equal(locateWorkspace(f, {}), null);
  fs.mkdirSync(path.join(t, 'a', '.repos'));
  assert.equal(locateWorkspace(f, {}), path.join(t, 'a'));
  assert.equal(locateWorkspace(f, { FACTORY_WORKSPACE: '/ws' }), '/ws');
});

test('locate combines the three', () => {
  const t = tmp();
  mkFactory(path.join(t, 'f'));
  fs.mkdirSync(path.join(t, '.repos'));
  const r = locate({ env: { FACTORY_CONTROL: path.join(t, 'f') }, bundleDir: '/p/dist' });
  assert.deepEqual(r, { pluginRoot: '/p', factory: path.join(t, 'f'), workspaceRoot: t });
});
