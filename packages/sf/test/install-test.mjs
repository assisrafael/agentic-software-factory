// Install test: what the marketplace installs (the `sf` plugin folder, per .claude-plugin/marketplace.json) is copied
// into a temp plugin folder, then used from an empty temp workspace with plain Node and no node_modules.
// Run with `pnpm install-test`. Deterministic, no network; runs `claude plugin validate` only when `claude` exists.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'sf-install-')));
const plugin = path.join(tmp, 'plugin-cache', 'sf');
const ws = path.join(tmp, 'workspace');
const env = { ...process.env, FACTORY_WORKSPACE: ws };
for (const k of ['FACTORY_CONTROL', 'CLAUDE_PLUGIN_ROOT', 'NODE_PATH']) delete env[k];
const node = (cwd, ...a) => spawnSync(process.execPath, a, { cwd, env, encoding: 'utf8', timeout: 60e3 });
const fail = (r) => (r.status ? `: ${r.stderr || r.stdout}` : '');

try {
  const market = JSON.parse(fs.readFileSync(path.join(root, '.claude-plugin', 'marketplace.json'), 'utf8'));
  const entry = market.plugins.find((p) => p.name === 'sf');
  check(!!entry, 'marketplace lists the sf plugin');
  const srcPath = typeof entry.source === 'string' ? entry.source : entry.source.path;
  const src = path.resolve(root, srcPath);
  check(fs.existsSync(path.join(src, '.claude-plugin', 'plugin.json')), `plugin manifest at ${srcPath}`);

  // only the plugin folder, as an installed copy has it: no node_modules (workspace links), no outside files
  fs.mkdirSync(plugin, { recursive: true });
  fs.cpSync(src, plugin, { recursive: true, filter: (s) => path.basename(s) !== 'node_modules' });
  fs.mkdirSync(ws);

  // the sample factory and the other packages are not in the copy
  const names = fs.readdirSync(plugin);
  check(!fs.existsSync(path.join(plugin, 'examples')) && !names.includes('factory'), 'sample factory not in the copy');
  check(
    !fs.existsSync(path.join(plugin, 'packages')) && !fs.existsSync(path.join(tmp, 'plugin-cache', 'core')),
    'other packages not in the copy',
  );
  check(fs.readdirSync(path.dirname(plugin)).join() === 'sf', 'copy holds only the plugin folder');

  // dist/ imports only node builtins and files inside the copied folder
  const bad = [];
  const dist = path.join(plugin, 'dist');
  const files = fs.readdirSync(dist).filter((f) => f.endsWith('.mjs'));
  check(files.length > 0, `dist has ${files.length} bundle(s)`);
  const spec = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)(['"])([^'"\n]+)\1/g;
  for (const f of files) {
    const text = fs.readFileSync(path.join(dist, f), 'utf8');
    for (const m of text.matchAll(spec)) {
      const s = m[2];
      if (s.startsWith('node:')) continue;
      if (s.startsWith('.') || s.startsWith('/') || s.startsWith('file:')) {
        const target = s.startsWith('file:') ? fileURLToPath(s) : path.resolve(dist, s);
        if (target === plugin || target.startsWith(plugin + path.sep)) continue;
      }
      bad.push(`${f}: ${s}`);
    }
  }
  check(
    !bad.length,
    `dist imports nothing outside the plugin folder${bad.length ? ` (${[...new Set(bad)].join(', ')})` : ''}`,
  );
  check(!fs.existsSync(path.join(plugin, 'node_modules')), 'no node_modules in the copy');

  const dispatch = path.join(plugin, 'dist', 'dispatch.mjs');
  const factory = path.join(ws, 'factory');
  const init = node(ws, dispatch, 'init', factory);
  check(init.status === 0, `init exits 0${fail(init)}`);
  for (const f of ['config.yml', 'RULES.md', '.factory-version', 'projects'])
    check(fs.existsSync(path.join(factory, f)), `init created ${f}`);

  env.FACTORY_CONTROL = factory;
  const dry = node(factory, dispatch, 'dry-run');
  check(dry.status === 0, `dry-run exits 0${fail(dry)}`);

  const view = node(factory, path.join(plugin, 'dist', 'view.mjs'), 'json');
  let parsed = null;
  try {
    parsed = JSON.parse(view.stdout);
  } catch {}
  check(view.status === 0 && parsed !== null, `view.mjs json exits 0 and prints JSON${fail(view)}`);

  // the plugin must not have been written to
  check(!fs.existsSync(path.join(plugin, '.dispatcher')), 'the plugin folder was not written to');

  const has = spawnSync('claude', ['--version'], { encoding: 'utf8' });
  if (has.error || has.status) console.log('skip claude plugin validate (claude not available)');
  else {
    const v = spawnSync('claude', ['plugin', 'validate', plugin], { encoding: 'utf8', timeout: 60e3 });
    check(v.status === 0, `claude plugin validate exits 0${fail(v)}`);
  }
} catch (e) {
  check(false, e instanceof Error ? e.message : String(e));
} finally {
  if (process.env.INSTALL_TEST_KEEP) console.log(tmp);
  else fs.rmSync(tmp, { recursive: true, force: true });
}

if (failures.length) {
  console.error(`install test failed: ${failures.length} check(s)`);
  process.exit(1);
}
console.log('install test passed');
