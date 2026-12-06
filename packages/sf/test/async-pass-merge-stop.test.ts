// A stop request that lands while an approved task is being merged does not split the unit: the conflicting merge
// is handed to a resolver (merge left in progress, resolver started) before the pass ends.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DEFAULTS } from '@software-factory/core';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-passstop-'));
const control = path.join(root, 'control');
const ws = path.join(root, 'ws');
const bin = path.join(root, 'bin');
fs.mkdirSync(path.join(control, '.dispatcher'), { recursive: true });
fs.mkdirSync(path.join(control, 'projects/p/tasks'), { recursive: true });
fs.mkdirSync(ws);
fs.mkdirSync(bin);
for (const k of ['AUTHOR', 'COMMITTER']) {
  process.env[`GIT_${k}_NAME`] = 't';
  process.env[`GIT_${k}_EMAIL`] = 't@t';
}
fs.writeFileSync(
  path.join(control, 'projects/p/project.md'),
  '---\nid: P\nstatus: active\npriority: medium\n---\n# p\n',
);
process.env.FACTORY_CONTROL = control;
process.env.FACTORY_WORKSPACE = ws;
const marker = path.join(root, 'merge-started');
const realGit = execFileSync('sh', ['-c', 'command -v git'], {
  encoding: 'utf8',
}).trim();
fs.writeFileSync(
  path.join(bin, 'git'),
  `#!/bin/sh\nfor a in "$@"; do [ "$a" = merge ] && touch ${marker}; done\nsleep 0.1\nexec ${realGit} "$@"\n`,
  { mode: 0o755 },
);
fs.writeFileSync(path.join(bin, 'claude'), '#!/bin/sh\nsleep 30\n', {
  mode: 0o755,
});
process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;

const { pass } = await import('../src/pass.ts');
const { listTasks, removeRecord } = await import('../src/lib.ts');
const g = (cwd: string, ...a: string[]) =>
  execFileSync(realGit, ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' }).trim();

test('a stop requested during a merge still starts the resolver for the conflict', async () => {
  const name = 'P-0001-t';
  const repo = path.join(root, 'repo');
  fs.mkdirSync(repo);
  g(repo, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(repo, 'a'), 'base\n');
  g(repo, 'add', '.');
  g(repo, 'commit', '-q', '-m', 'base');
  const branch = `task/${name}`;
  g(repo, 'branch', branch);
  const wt = path.resolve(ws, DEFAULTS.git.worktree_dir, name);
  fs.mkdirSync(path.dirname(wt), { recursive: true });
  g(repo, 'worktree', 'add', '-q', wt, branch);
  fs.writeFileSync(path.join(wt, 'a'), 'task\n');
  g(wt, 'commit', '-q', '-am', 'task');
  fs.writeFileSync(path.join(repo, 'a'), 'main\n');
  g(repo, 'commit', '-q', '-am', 'main change');
  const tip = g(repo, 'rev-parse', branch);
  const file = path.join(control, 'projects/p/tasks', `${name}.md`);
  fs.writeFileSync(
    file,
    `---\nstatus: review\nrepo: ${repo}\nbranch: ${branch}\nreview_verdict: approved\nreviewed_sha: ${tip}\n---\n\n# t\n\n## Log\n`,
  );
  const cfg = structuredClone(DEFAULTS) as any;
  cfg.scheduler.scout = false;
  cfg.merge.mode = 'auto';
  cfg.workers.claude_command = path.join(bin, 'claude');

  // the stop request lands as soon as the merge command starts
  const out = await pass(cfg, false, {
    shouldStop: () => fs.existsSync(marker),
  });
  try {
    assert.match(out.join('\n'), /-> resolver \(round 1\)/, out.join('\n'));
    assert.match(fs.readFileSync(file, 'utf8'), /started a resolver \(round 1 of/);
    assert.ok(
      fs.existsSync(path.join(wt, '.git')) && g(wt, 'rev-parse', '-q', '--verify', 'MERGE_HEAD'),
      'merge left in progress',
    );
    assert.ok(
      out.some((l) => /stop requested/.test(l)),
      'the stop was honoured after the unit',
    );
    assert.equal(listTasks().find((t) => t.name === name)!.fm.status, 'review');
  } finally {
    removeRecord('resolvers', name);
  }
});
