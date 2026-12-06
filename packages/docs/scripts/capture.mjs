// Captures real output of the plugin's read-only commands, run by the built engine against a copy of the sample
// factory in a throwaway directory, and saves it as committed snippets under packages/docs/snippets/.
// Run with `pnpm --filter docs capture` after `pnpm build`. Not part of the docs build; no dependencies.
// Output is normalised so it is stable and holds no private data: temp and home paths, user names and
// timestamps are replaced by placeholders. The live control repo is never read.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..', '..');
const dispatch = path.join(root, 'packages', 'sf', 'dist', 'dispatch.mjs');
const sample = path.join(root, 'examples', 'factory');
const out = path.resolve(here, '..', 'snippets');

if (!fs.existsSync(dispatch)) {
  console.error(`${dispatch} is missing: run pnpm build first`);
  process.exit(1);
}

const ws = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'sf-docs-capture-')));
const factory = path.join(ws, 'factory');

const env = { ...process.env, FACTORY_CONTROL: factory, FACTORY_WORKSPACE: ws, NO_COLOR: '1', FORCE_COLOR: '0' };
delete env.CLAUDE_PLUGIN_ROOT;

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const user = os.userInfo().username;
const home = os.homedir();

function normalise(text) {
  let t = text.replace(/\x1b\[[0-9;]*m/g, '');
  const subs = [
    [ws, '/path/to/workspace'],
    [root, '/path/to/repo'],
    [os.tmpdir(), '/tmp'],
    [home, '/home/user'],
  ];
  for (const [from, to] of subs) t = t.replace(new RegExp(esc(from), 'g'), to);
  if (user && user !== 'root' && user.length > 2) t = t.replace(new RegExp(`\\b${esc(user)}\\b`, 'g'), 'user');
  // timestamps and durations, which change on every run
  t = t.replace(/\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?/g, '<timestamp>');
  t = t.replace(/\b\d+(\.\d+)?\s?(ms|s|min|m|h)\s+ago\b/g, '<time> ago');
  // machine-specific doctor values: account, git identity, tool versions, box size
  t = t.replace(/^(ok\s+gh auth: ).*$/gm, '$1<account>, fine-grained token');
  t = t.replace(/^(\w+\s+gh auth env: ).*$/gm, '$1<note about GH_TOKEN>');
  t = t.replace(/^(ok\s+git identity: ).*$/gm, '$1<name> <email>');
  t = t.replace(/^(ok\s+(?:node|git|pnpm|gh): ).*$/gm, '$1<version>');
  t = t.replace(/^(warn\s+box size: ).*$/gm, '$1<memory> and <cpus> for max_parallel_workers');
  t = t.replace(/\bpid[ =:]*\d+/gi, 'pid <pid>');
  t = t.replace(/\/home\/[^\s/]+/g, '/home/user').replace(/\/Users\/[^\s/]+/g, '/Users/user');
  return t.replace(/[ \t]+$/gm, '').replace(/\n*$/, '\n');
}

const commands = [
  ['status', ['status']],
  ['lint', ['lint']],
  ['doctor', ['doctor']],
  ['dry-run', ['dry-run']],
  ['graph', ['graph']],
];

try {
  fs.cpSync(sample, factory, { recursive: true, filter: (s) => path.basename(s) !== '.dispatcher' });
  fs.mkdirSync(path.join(ws, '.repos'));
  fs.mkdirSync(out, { recursive: true });
  for (const [name, args] of commands) {
    const r = spawnSync(process.execPath, [dispatch, ...args], { cwd: factory, env, encoding: 'utf8', timeout: 60e3 });
    const body = normalise(`${r.stdout || ''}${r.stderr || ''}`);
    const file = path.join(out, `${name}.txt`);
    fs.writeFileSync(file, `$ sf ${args.join(' ')}\n${body}`);
    console.log(`wrote ${path.relative(root, file)} (exit ${r.status})`);
  }
} finally {
  fs.rmSync(ws, { recursive: true, force: true });
}
