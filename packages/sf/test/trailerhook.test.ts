import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { installTrailerHook } from '../src/agents/trailerhook.ts';
import { provenanceTrailers } from '../src/agents/rules.ts';

// @ts-expect-error plain ESM script without types
const { checkCommits } = await import('../../../scripts/check-provenance.mjs');

test('commits in a worktree get the trailer block without the test adding it', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-th-'));
  const repo = path.join(d, 'repo');
  const wt = path.join(d, 'wt');
  const g = (cwd: string, ...a: string[]) =>
    execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' }).trim();
  g(d, 'init', '-q', '-b', 'main', repo);
  // a tracked hook dir like the repo's .githooks: must keep running in the worktree
  fs.mkdirSync(path.join(repo, '.githooks'));
  fs.writeFileSync(
    path.join(repo, '.githooks/pre-commit'),
    '#!/bin/sh\ntouch "$(git rev-parse --git-dir)/ran-pre-commit"\n',
    {
      mode: 0o755,
    },
  );
  g(repo, 'config', 'core.hooksPath', '.githooks');
  g(repo, 'add', '.githooks');
  g(repo, '-c', 'core.hooksPath=/dev/null', 'commit', '-q', '-m', 'base');
  g(repo, 'worktree', 'add', '-q', '-b', 'task/T-1', wt);
  await installTrailerHook(wt, provenanceTrailers('builder', 'T-1', 'sonnet', 'medium'));

  fs.writeFileSync(path.join(wt, 'a.txt'), 'a');
  g(wt, 'add', '.');
  g(wt, 'commit', '-q', '-m', 'one', '-m', 'body');
  fs.writeFileSync(path.join(wt, 'b.txt'), 'b');
  g(wt, 'add', '.');
  g(wt, 'commit', '-q', '-m', 'two', '--trailer', 'Co-Authored-By: X <x@x>');

  const msgs = ['HEAD~1', 'HEAD'].map((r) => g(wt, 'log', '-1', '--format=%B', r));
  for (const m of msgs) {
    assert.match(m, /Factory-Task: T-1\nFactory-Agent: builder; model=sonnet; effort=medium/);
    assert.deepEqual(checkCommits('task/T-1', [{ sha: 'abcdefgh', message: m }]), []);
  }
  assert.match(msgs[1], /Co-Authored-By: X <x@x>/);
  assert.equal(msgs[1].trim().split(/\n\s*\n/).length, 2, 'one trailer block, no split paragraph');
  const gitDir = g(wt, 'rev-parse', '--absolute-git-dir');
  assert.ok(fs.existsSync(path.join(gitDir, 'ran-pre-commit')), "the repo's own hook still runs");
  // the main checkout is untouched
  assert.equal(g(repo, 'config', '--get', 'core.hooksPath'), '.githooks');
});
