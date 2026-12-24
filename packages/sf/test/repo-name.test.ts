// A `repo:` given as a name (.repos/<name>) works through review, resolve, cancel and finish: every path use
// goes through repoOf(). A guard test fails when task.fm.repo is used directly as a path.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DEFAULTS } from '@software-factory/core';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-reponame-'));
fs.mkdirSync(path.join(root, '.git'));
const control = path.join(root, 'control');
const tasksDir = path.join(control, 'projects/p/tasks');
fs.mkdirSync(tasksDir, { recursive: true });
fs.mkdirSync(path.join(control, '.dispatcher'), { recursive: true });
fs.writeFileSync(
  path.join(control, 'projects/p/project.md'),
  '---\nid: P\nstatus: active\npriority: medium\n---\n# p\n',
);
process.env.FACTORY_CONTROL = control;
const bin = path.join(root, 'bin');
fs.mkdirSync(bin);
const ghLog = path.join(root, 'gh.log');
fs.writeFileSync(path.join(bin, 'gh'), `#!/bin/sh\necho "$PWD :: $*" >> ${ghLog}\nexit 0\n`, { mode: 0o755 });
const fake = path.join(bin, 'fake-claude');
fs.writeFileSync(fake, '#!/bin/sh\nexit 0\n', { mode: 0o755 });
process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;

const lib = await import('../src/lib.ts');
const { startReviews } = await import('../src/agents/reviewer.ts');
const { startResolver, collectResolvers } = await import('../src/agents/resolver.ts');
const { cancelTask } = await import('../src/projects.ts');

const repo = path.join(root, '.repos', 'notes-app');
fs.mkdirSync(repo, { recursive: true });
const g = (cwd: string, ...a: string[]) =>
  execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' }).trim();
g(repo, 'init', '-q', '-b', 'main');
g(repo, 'commit', '-q', '--allow-empty', '-m', 'base');
const baseSha = g(repo, 'rev-parse', 'HEAD');

const cfg = () => {
  const c = structuredClone(DEFAULTS) as any;
  c.workers.claude_command = fake;
  c.reviewer.enabled = true;
  return c;
};
const act = Object.assign((f: () => void) => f(), { dry: false });
let n = 0;
// a task with a branch (one commit past base) and its worktree under <root>/.worktrees
const mk = (status: string, extra = '') => {
  const name = `P-010${++n}-t`;
  const branch = `task/${name}`;
  g(repo, 'worktree', 'add', '-q', '-b', branch, path.join(root, '.worktrees', name), baseSha);
  g(path.join(root, '.worktrees', name), 'commit', '-q', '--allow-empty', '-m', 'work');
  const file = path.join(tasksDir, `${name}.md`);
  fs.writeFileSync(
    file,
    `---\nstatus: ${status}\nrepo: notes-app\nbranch: ${branch}\nbase_sha: ${baseSha}\n${extra}---\n\n# ${name}\n\n## Log\n`,
  );
  return { name, file, branch, wt: path.join(root, '.worktrees', name) };
};
const get = (name: string) => lib.listTasks().find((t) => t.name === name)!;
const waitDead = async (kind: string, name: string) => {
  for (let i = 0; i < 100; i++) {
    const r = lib.readRecord(kind, name);
    if (!r || !lib.isAlive(r)) return;
    await new Promise((r) => setTimeout(r, 50));
  }
};

test('review start works with repo: <name>', async () => {
  const t = mk('review');
  const lines: string[] = [];
  await startReviews(cfg(), (l) => lines.push(l), act as any, false, { left: 5 });
  assert.ok(
    lines.some((l) => l.includes(`${t.name}: starting reviewer`)),
    lines.join('\n'),
  );
  assert.ok(lib.readRecord('reviewers', t.name));
  assert.doesNotMatch(fs.readFileSync(t.file, 'utf8'), /could not start the reviewer/);
  await waitDead('reviewers', t.name);
});

test('resolver start and collect work with repo: <name>', async () => {
  const t = mk('review', 'pr: https://github.com/x/y/pull/9\n');
  await startResolver(get(t.name), cfg(), ['a.txt']);
  const rec = lib.readRecord('resolvers', t.name);
  assert.ok(rec);
  await waitDead('resolvers', t.name);
  g(t.wt, 'commit', '-q', '--allow-empty', '-m', 'resolved'); // the "resolver" moved the tip
  await collectResolvers(cfg(), () => {}, act as any);
  const text = fs.readFileSync(t.file, 'utf8');
  assert.match(text, /conflicts resolved at/);
  assert.match(text, /could not push|pushed/);
  assert.match(fs.readFileSync(ghLog, 'utf8'), /pr edit|label/);
});

test('cancel works with repo: <name>', async () => {
  const t = mk('review', 'pr: https://github.com/x/y/pull/9\n');
  const out = await cancelTask(t.name);
  assert.match(out, /closed the PR/);
  assert.match(out, /removed the worktree/);
  assert.match(out, /deleted the branch/);
  assert.equal(fs.existsSync(t.wt), false);
  assert.match(
    fs.readFileSync(ghLog, 'utf8'),
    new RegExp(`${repo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} :: pr close`),
  );
});

test('finish works with repo: <name>: stats and worktree removal', async () => {
  const t = mk('review');
  await lib.finish(get(t.name), cfg(), 'merged', 'merged_by_dispatcher');
  const ev = fs
    .readFileSync(lib.EVENTS, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l))
    .find((e) => e.type === 'done' && e.task === t.name);
  assert.equal(ev.commits, 1);
  assert.equal(fs.existsSync(t.wt), false);
});

// Guard: `fm.repo` is a reference (a name, a URL or a path), never a path. Only repoOf()/repoProblem() in lib.ts
// resolve it; anywhere else it may be tested for presence, logged or compared, not destructured or passed on.
test('guard: task.fm.repo is not used as a path outside lib.ts', async () => {
  const src = path.resolve(import.meta.dirname, '../src');
  const files: string[] = [];
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.isDirectory()) walk(path.join(d, e.name));
      else if (e.name.endsWith('.ts')) files.push(path.join(d, e.name));
    }
  };
  walk(src);
  const bad: string[] = [];
  for (const f of files) {
    if (path.basename(f) === 'lib.ts') continue;
    fs.readFileSync(f, 'utf8')
      .split('\n')
      .forEach((line, i) => {
        // destructuring `repo` out of fm, or fm.repo passed as a value (not just tested for presence / printed)
        const destructured = /\{[^}]*\brepo\b[^}]*\}\s*=\s*\w+\.fm\b/.test(line);
        const passed =
          /\.fm\.repo\b/.test(line) &&
          !/(!!|&&|\?|!)\s*\w+\.fm\.repo|\.fm\.repo\s*(&&|\?|\|\|)|String\(\w+\.fm\.repo\)|\.fm\.repo\)?\s*;?\s*$/.test(
            line,
          );
        if (destructured || passed) bad.push(`${path.relative(src, f)}:${i + 1}: ${line.trim()}`);
      });
  }
  assert.deepEqual(bad, []);
});
