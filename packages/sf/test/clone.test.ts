import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-clone-'));
process.env.FACTORY_CONTROL = path.join(tmp, 'factory');
process.env.FACTORY_WORKSPACE = tmp;

// A local bare repo stands in for GitHub: git rewrites https://github.com/ to it.
const remote = path.join(tmp, 'remote');
const seed = path.join(tmp, 'seed');
const git = (cwd: string, ...a: string[]) => execFileSync('git', a, { cwd, stdio: 'pipe' });
fs.mkdirSync(path.join(remote, 'acme'), { recursive: true });
git(tmp, 'init', '-q', '--bare', '--initial-branch=main', path.join(remote, 'acme', 'demo.git'));
git(tmp, 'init', '-q', '--initial-branch=main', seed);
fs.writeFileSync(path.join(seed, 'a.txt'), 'x');
git(seed, 'add', '.');
git(seed, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'init');
git(seed, 'push', '-q', path.join(remote, 'acme', 'demo.git'), 'HEAD:refs/heads/main');
Object.assign(process.env, {
  GIT_CONFIG_COUNT: '1',
  GIT_CONFIG_KEY_0: `url.${remote}/.insteadOf`,
  GIT_CONFIG_VALUE_0: 'https://github.com/',
});

const URL = 'https://github.com/acme/demo';
const { cloneRepo, cloneMissingRepos } = await import('@software-factory/core');

test('cloneRepo clones into .repos/<name> and is a no-op the second time', () => {
  const ws = path.join(tmp, 'ws1');
  const a = cloneRepo(URL, ws);
  assert.equal(a.cloned, true);
  assert.equal(a.path, path.join(ws, '.repos', 'demo'));
  assert.ok(fs.existsSync(path.join(a.path, 'a.txt')));
  assert.equal(cloneRepo(URL, ws).cloned, false);
  assert.equal(cloneRepo('demo', ws).cloned, false);
});

test('cloneRepo refuses a missing bare name and a failing clone leaves nothing behind', () => {
  const ws = path.join(tmp, 'ws2');
  assert.throws(() => cloneRepo('nope', ws), /cannot clone/);
  assert.throws(() => cloneRepo('https://github.com/acme/missing', ws), /git clone/);
  assert.ok(!fs.existsSync(path.join(ws, '.repos', 'missing')));
});

test('cloneMissingRepos only touches URL entries', () => {
  const ws = path.join(tmp, 'ws3');
  const r = cloneMissingRepos(['/some/abs/path', 'name-only', URL], ws);
  assert.equal(r.length, 1);
  assert.equal(r[0]!.cloned, true);
});

test('approving a project clones its repos: URLs first, once', async () => {
  const { WORKSPACE } = await import('../src/lib.ts');
  const proj = await import('../src/projects.ts');
  fs.mkdirSync(path.join(process.env.FACTORY_CONTROL!, 'projects'), { recursive: true });
  proj.newProject('clonep', 'CLN', 'medium', true);
  const file = path.join(process.env.FACTORY_CONTROL!, 'projects', 'clonep', 'project.md');
  let t = fs.readFileSync(file, 'utf8');
  t = t
    .replace('priority: medium', `priority: medium\nrepos: [${URL}]`)
    .replace(/## Goal\n.*\n/, '## Goal\nShip it.\n');
  fs.writeFileSync(file, t);
  const out = proj.approveProject('CLN');
  assert.match(out, /cloned https:\/\/github.com\/acme\/demo/);
  assert.ok(fs.existsSync(path.join(WORKSPACE, '.repos', 'demo', 'a.txt')));
  assert.match(fs.readFileSync(file, 'utf8'), /status: planning/);
});

test('init --repo clones, and running it again does nothing', async () => {
  const { initFactory } = await import('../src/init.ts');
  const ws = path.join(tmp, 'ws4');
  const root = path.resolve(src, '..');
  const env = { FACTORY_WORKSPACE: ws };
  const first = initFactory(path.join(ws, 'f'), root, env, [URL]);
  assert.ok(first.some((l) => l.startsWith('cloned ')));
  assert.deepEqual(initFactory(path.join(ws, 'f'), root, env, [URL]), []);
});

test('the dispatcher pass path never clones', () => {
  const allowed = new Set(['init.ts', 'projects.ts', 'dispatch.ts']);
  const files = [...fs.readdirSync(src), ...fs.readdirSync(path.join(src, 'agents')).map((f) => `agents/${f}`)];
  for (const f of files.filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts') && !allowed.has(f))) {
    assert.doesNotMatch(fs.readFileSync(path.join(src, f), 'utf8'), /cloneRepo|cloneMissingRepos|git['", ]+clone/, f);
  }
  // dispatch.ts only clones in the `repo` and `init` subcommands, which the run loop does not reach.
  const d = fs.readFileSync(path.join(src, 'dispatch.ts'), 'utf8');
  assert.equal([...d.matchAll(/cloneRepo\(/g)].length, 1);
  assert.match(d, /cmd === 'repo'[\s\S]{0,300}cloneRepo\(/);
});
