import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DEFAULTS } from '@software-factory/core';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-publish-'));
const control = path.join(root, 'control');
const bin = path.join(root, 'bin');
const calls = path.join(root, 'gh-calls.txt');
fs.mkdirSync(path.join(control, '.dispatcher'), { recursive: true });
fs.mkdirSync(bin);
process.env.FACTORY_CONTROL = control;
// fake gh: `pr view <x> --json url` fails until $FAKE_EXISTING is set; `pr view <pr> --json headRefName...` answers
// $FAKE_VIEW; `pr create` prints a URL. Every call is recorded.
fs.writeFileSync(
  path.join(bin, 'gh'),
  `#!/bin/sh
echo "$@" >> ${calls}
if [ "$1 $2" = "pr view" ]; then
  case "$*" in
    *headRefName*) echo "$FAKE_VIEW"; exit 0;;
    *) [ -n "$FAKE_EXISTING" ] && echo "$FAKE_EXISTING" && exit 0; exit 1;;
  esac
fi
if [ "$1 $2" = "pr create" ]; then echo "https://github.com/o/r/pull/7"; exit 0; fi
exit 0
`,
  { mode: 0o755 },
);
process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;

const { publishTask } = await import('../src/agents/publish.ts');
const { readTask } = await import('../src/lib.ts');

const sh = (cwd: string, ...a: string[]) =>
  execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' }).trim();
const remote = path.join(root, 'remote.git');
const repo = path.join(root, 'repo');
sh(root, 'init', '-q', '--bare', '-b', 'main', remote);
sh(root, 'clone', '-q', remote, repo);
sh(repo, 'commit', '-q', '--allow-empty', '-m', 'base');
sh(repo, 'push', '-q', 'origin', 'HEAD:main');
sh(repo, 'checkout', '-q', '-b', 'task/T-1');
sh(repo, 'commit', '-q', '--allow-empty', '-m', 'work');
sh(repo, 'checkout', '-q', 'main');

const cfg = (over: (c: any) => void = () => {}) => {
  const c = structuredClone(DEFAULTS) as any;
  c.git.worktree_dir = '.worktrees-none';
  over(c);
  return c;
};
let n = 0;
const mk = (extra = '') => {
  const name = `T-${++n}`;
  const dir = path.join(control, 'projects', 'p', 'tasks');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${name}.md`);
  fs.writeFileSync(
    file,
    `---\nstatus: review\nrepo: ${repo}\nbranch: task/T-1\n${extra}---\n\n# My title\n\n## Goal\nx\n\n## Log\n\n- 2026-01-01 10:00 assumption: it is fine\n\n## Result\n\ndid it with ghp_abcdefghijklmnopqrstuvwxyz0123456789\n`,
  );
  return readTask(file) as any;
};
const ghCalls = () => (fs.existsSync(calls) ? fs.readFileSync(calls, 'utf8') : '');
const reset = () => {
  fs.rmSync(calls, { force: true });
  delete process.env.FAKE_EXISTING;
  process.env.FAKE_VIEW = JSON.stringify({ headRefName: 'task/T-1', baseRefName: 'main', isCrossRepository: false });
};

test('the engine pushes the branch, creates the PR and records pr', async () => {
  reset();
  const t = mk();
  assert.equal(await publishTask(t, cfg()), true);
  assert.equal(sh(remote, 'rev-parse', 'task/T-1'), sh(repo, 'rev-parse', 'task/T-1'));
  const c = ghCalls();
  assert.match(c, /pr create --head task\/T-1 --base main --title My title --body /);
  assert.match(c, /it is fine/);
  assert.match(c, /\[redacted\]/);
  assert.doesNotMatch(c, /ghp_abc/);
  assert.doesNotMatch(c, /--draft/);
  assert.match(fs.readFileSync(t.file, 'utf8'), /^pr: https:\/\/github.com\/o\/r\/pull\/7$/m);
});

test('a rework updates the existing PR instead of creating one', async () => {
  reset();
  const t = mk('pr: https://github.com/o/r/pull/7\n');
  assert.equal(await publishTask(t, cfg()), true);
  assert.match(ghCalls(), /pr edit https:\/\/github.com\/o\/r\/pull\/7 --title My title/);
  assert.doesNotMatch(ghCalls(), /pr create/);
});

test('an existing PR for the branch is found and not created twice', async () => {
  reset();
  process.env.FAKE_EXISTING = 'https://github.com/o/r/pull/9';
  const t = mk();
  assert.equal(await publishTask(t, cfg()), true);
  assert.doesNotMatch(ghCalls(), /pr create/);
  assert.match(fs.readFileSync(t.file, 'utf8'), /^pr: https:\/\/github.com\/o\/r\/pull\/9$/m);
});

test('a PR from another head, base or repository is refused', async () => {
  for (const view of [
    { headRefName: 'evil', baseRefName: 'main', isCrossRepository: false },
    { headRefName: 'task/T-1', baseRefName: 'dev', isCrossRepository: false },
    { headRefName: 'task/T-1', baseRefName: 'main', isCrossRepository: true },
  ]) {
    reset();
    process.env.FAKE_VIEW = JSON.stringify(view);
    const t = mk('pr: https://github.com/o/r/pull/66\n');
    await publishTask(t, cfg());
    assert.doesNotMatch(ghCalls(), /pr edit/);
    assert.match(fs.readFileSync(t.file, 'utf8'), /dispatcher refused to use PR/);
  }
  reset();
  process.env.FAKE_VIEW = JSON.stringify({ headRefName: 'evil', baseRefName: 'main' });
  const t = mk();
  await publishTask(t, cfg());
  assert.doesNotMatch(fs.readFileSync(t.file, 'utf8'), /^pr:/m);
});

test('open_pr false pushes nothing; a failed push is a logged retryable failure; draft_pr is honoured', async () => {
  reset();
  assert.equal(
    await publishTask(
      mk(),
      cfg((c) => (c.git.open_pr = false)),
    ),
    true,
  );
  assert.equal(ghCalls(), '');
  const bad = mk('repo: /nonexistent/xyz\n');
  assert.equal(await publishTask(bad, cfg()), false);
  const bad2 = mk();
  sh(repo, 'remote', 'set-url', 'origin', path.join(root, 'nowhere.git'));
  assert.equal(await publishTask(bad2, cfg()), false);
  assert.match(fs.readFileSync(bad2.file, 'utf8'), /could not publish task\/T-1: `git push` failed \(will retry\)/);
  sh(repo, 'remote', 'set-url', 'origin', remote);
  assert.equal(
    await publishTask(
      mk(),
      cfg((c) => (c.git.draft_pr = true)),
    ),
    true,
  );
  assert.match(ghCalls(), /--draft/);
});

test('a publish that keeps failing logs its error once and blocks after max_retries; a success clears the count', async () => {
  reset();
  const max = DEFAULTS.recovery.max_retries;
  const t = mk();
  sh(repo, 'remote', 'set-url', 'origin', path.join(root, 'nowhere.git'));
  for (let i = 1; i < max; i++) {
    assert.equal(await publishTask(readTask(t.file) as any, cfg()), false);
    assert.equal((readTask(t.file) as any).fm.status, 'review');
  }
  const text = fs.readFileSync(t.file, 'utf8');
  assert.equal(text.split('`git push` failed (will retry)').length - 1, 1);
  assert.equal(await publishTask(readTask(t.file) as any, cfg()), true);
  const b = readTask(t.file) as any;
  assert.equal(b.fm.status, 'blocked');
  assert.equal(b.fm.blocked_reason, 'publish_failed');
  assert.match(fs.readFileSync(t.file, 'utf8'), /`git push` keeps failing/);
  // success after one failure resets the count
  const t2 = mk();
  assert.equal(await publishTask(readTask(t2.file) as any, cfg()), false);
  assert.equal((readTask(t2.file) as any).fm.publish_failures, 1);
  sh(repo, 'remote', 'set-url', 'origin', remote);
  assert.equal(await publishTask(readTask(t2.file) as any, cfg()), true);
  assert.equal(Number((readTask(t2.file) as any).fm.publish_failures), 0);
});
