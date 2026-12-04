// Smoke test: the built engine (dist/dispatch.mjs) against a copy of the sample factory, without calling Claude.
// Run with `pnpm smoke` after `pnpm build`. It copies examples/factory/ into a temp workspace with a tiny local git
// repo as target, runs `dry-run`, then one `once` pass whose agent command (`workers.claude_command`) is a fake
// script that commits a file and sets the task to `review`. Deterministic, no network, no real `claude`.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const dispatch = path.resolve(here, '..', 'dist', 'dispatch.mjs');
const sample = path.resolve(here, '..', '..', '..', 'examples', 'factory');

const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const ws = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'sf-smoke-')));
const factory = path.join(ws, 'factory');
const target = path.join(ws, 'target');
const env = {
  ...process.env,
  FACTORY_CONTROL: factory,
  FACTORY_WORKSPACE: ws,
  GIT_AUTHOR_NAME: 'smoke',
  GIT_AUTHOR_EMAIL: 'smoke@example.invalid',
  GIT_COMMITTER_NAME: 'smoke',
  GIT_COMMITTER_EMAIL: 'smoke@example.invalid',
};
delete env.CLAUDE_PLUGIN_ROOT;
const git = (cwd, ...a) => execFileSync('git', a, { cwd, env, encoding: 'utf8' }).trim();
const run = (...a) =>
  spawnSync(process.execPath, [dispatch, ...a], { cwd: factory, env, encoding: 'utf8', timeout: 60e3 });

try {
  if (!fs.existsSync(dispatch)) throw new Error(`${dispatch} is missing: run pnpm build first`);

  // the sample factory, as is
  fs.cpSync(sample, factory, { recursive: true, filter: (s) => path.basename(s) !== '.dispatcher' });
  fs.mkdirSync(path.join(ws, '.repos'));

  const dry = run('dry-run');
  check(dry.status === 0, `dry-run exits 0 (got ${dry.status}${dry.status ? `: ${dry.stderr}` : ''})`);

  const lintRun = run('lint');
  check(
    lintRun.status === 0,
    `lint of the sample factory exits 0 (got ${lintRun.status}: ${lintRun.stdout}${lintRun.stderr})`,
  );

  for (const args of [
    ['lint', '--json'],
    ['doctor', '--json'],
    ['graph', '--json'],
    ['trace', 'GOV-0001-protected-paths', '--json'],
  ]) {
    const r = run(...args);
    let ok = true;
    try {
      JSON.parse(r.stdout);
    } catch {
      ok = false;
    }
    check(ok, `${args.join(' ')} prints pure JSON (got: ${r.stdout.slice(0, 120)}${r.stderr.slice(0, 120)})`);
  }

  // a tiny target repo and one smoke task; every sample task is closed so the pass touches only the smoke task
  git(ws, 'init', '-q', '-b', 'main', target);
  fs.writeFileSync(path.join(target, 'README.md'), 'target\n');
  git(target, 'add', '.');
  git(target, 'commit', '-q', '-m', 'init');
  for (const f of fs.globSync('projects/*/tasks/*.md', { cwd: factory })) {
    const p = path.join(factory, f);
    fs.writeFileSync(
      p,
      fs.readFileSync(p, 'utf8').replace(/^status: (todo|doing|review|blocked)\s*$/m, 'status: done'),
    );
  }
  const proj = path.join(factory, 'projects', 'smoke');
  fs.mkdirSync(path.join(proj, 'tasks'), { recursive: true });
  fs.writeFileSync(
    path.join(proj, 'project.md'),
    `---\nid: SMK\nstatus: active\npriority: high\nmerge: manual\nrepos: [${target}]\n---\n\n# smoke\n\n## Goal\nSmoke test.\n`,
  );
  const task = path.join(proj, 'tasks', 'SMK-0001-smoke.md');
  fs.writeFileSync(
    task,
    `---\nstatus: todo\nrepo: ${target}\ndepends_on: []\ntouches: []\nupdated: 2026-01-01 00:00\n---\n\n# Smoke\n\n## Goal\nAdd a file.\n\n## Log\n\n`,
  );

  // the fake agent: commits a file in its cwd (the worktree) and reports through sf-builder
  const fake = path.join(ws, 'fake-claude.mjs');
  fs.writeFileSync(
    fake,
    `#!${process.execPath}
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
process.stdin.resume();
process.stdin.on('data', () => {});
process.stdin.on('end', () => {
  fs.writeFileSync('smoke.txt', 'built by the fake agent\\n');
  execFileSync('git', ['add', 'smoke.txt']);
  execFileSync('git', ['commit', '-q', '-m', 'fake agent work']);
  execFileSync('sf-builder', ['result', '--summary', 'fake agent done']); // on PATH, bound by FACTORY_*
  fs.writeFileSync(${JSON.stringify(path.join(ws, 'fake-ran'))}, process.argv.slice(2).join(' '));
  console.log(JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: 'ok' }));
});
`,
  );
  fs.chmodSync(fake, 0o755);
  const cfgFile = path.join(factory, 'config.yml');
  fs.writeFileSync(
    cfgFile,
    fs
      .readFileSync(cfgFile, 'utf8')
      .replace(/^(\s*claude_command:)\s*\S+/m, `$1 ${fake}`)
      .replace(/^(\s*open_pr:)\s*\S+/m, '$1 false')
      .replace(/^(\s*scout:)\s*\S+/m, '$1 false'),
  );

  const once = run('once');
  check(once.status === 0, `once exits 0 (got ${once.status}${once.status ? `: ${once.stderr}` : ''})`);

  const status = () => fs.readFileSync(task, 'utf8').match(/^status: (.*)$/m)?.[1];
  const seen = new Set([status()]);
  for (let i = 0; i < 100 && status() !== 'review'; i++) {
    await sleep(200);
    run('once'); // the next pass applies what the agent reported through its journal
    seen.add(status());
  }
  check(seen.has('doing') || status() === 'review', 'task left todo for doing');
  check(status() === 'review', `task reached review (is ${status()})`);

  const wt = path.join(ws, '.worktrees', 'SMK-0001-smoke');
  check(fs.existsSync(path.join(wt, '.git')), `worktree is under the shared .worktrees/ (${wt})`);
  check(fs.existsSync(path.join(wt, 'smoke.txt')), 'fake agent wrote its file in the worktree');
  check(
    git(target, 'log', '--format=%s', 'task/SMK-0001-smoke').includes('fake agent work'),
    'fake agent commit is on the task branch',
  );
  check(fs.existsSync(path.join(ws, 'fake-ran')), 'the agent command was the fake one');
} catch (e) {
  check(false, e instanceof Error ? e.message : String(e));
} finally {
  if (process.env.SMOKE_KEEP) console.log(ws);
  else fs.rmSync(ws, { recursive: true, force: true });
}

if (failures.length) {
  console.error(`smoke test failed: ${failures.length} check(s)`);
  process.exit(1);
}
console.log('smoke test passed');
