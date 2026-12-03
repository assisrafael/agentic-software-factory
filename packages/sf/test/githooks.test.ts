import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

const hooksSrc = resolve(import.meta.dirname, '../../../.githooks');

// A temp repo with the real hooks, a stub `pnpm` (build copies src/a.txt to dist) and node_modules present.
function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'githooks-'));
  const bin = join(dir, '..', `bin-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  mkdirSync(bin);
  const stub = join(bin, 'pnpm');
  writeFileSync(
    stub,
    `#!/bin/sh
echo "$@" >> "${dir}/pnpm.log"
[ "$1" = build ] || exit 0
[ -f "${dir}/FAIL" ] && { echo "boom"; exit 1; }
mkdir -p packages/sf/dist
cp packages/sf/src/a.txt packages/sf/dist/a.out
`,
  );
  chmodSync(stub, 0o755);
  const env = { ...process.env, PATH: `${bin}:${process.env.PATH}` };
  const git = (...args: string[]) => execFileSync('git', args, { cwd: dir, env, encoding: 'utf8', stdio: 'pipe' });
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 't@t');
  git('config', 'user.name', 't');
  git('config', 'commit.gpgsign', 'false');
  cpSync(hooksSrc, join(dir, '.githooks'), { recursive: true });
  git('config', 'core.hooksPath', '.githooks');
  mkdirSync(join(dir, 'node_modules'));
  mkdirSync(join(dir, 'packages/sf/src'), { recursive: true });
  writeFileSync(join(dir, 'packages/sf/src/a.txt'), '1\n');
  writeFileSync(join(dir, '.gitignore'), 'node_modules\npnpm.log\nFAIL\n');
  git('add', '-A');
  git('commit', '-qm', 'init');
  const builds = () =>
    existsSync(join(dir, 'pnpm.log'))
      ? readFileSync(join(dir, 'pnpm.log'), 'utf8')
          .split('\n')
          .filter((l) => l === 'build').length
      : 0;
  return { dir, git, builds };
}

test('commit with a changed source file includes rebuilt dist', () => {
  const { dir, git } = setup();
  writeFileSync(join(dir, 'packages/sf/src/a.txt'), '2\n');
  git('add', '-A');
  git('commit', '-qm', 'change');
  assert.match(git('show', '--name-only', '--format=', 'HEAD'), /packages\/sf\/dist\/a\.out/);
  assert.equal(git('show', 'HEAD:packages/sf/dist/a.out'), '2\n');
  assert.equal(git('status', '--porcelain'), '');
});

test('docs-only commit runs no build', () => {
  const { dir, git, builds } = setup();
  const before = builds();
  writeFileSync(join(dir, 'NOTES.md'), 'hi\n');
  git('add', '-A');
  git('commit', '-qm', 'docs');
  assert.equal(builds(), before);
});

test('clean merge commit contains rebuilt dist', () => {
  const { dir, git } = setup();
  git('checkout', '-qb', 'feature');
  writeFileSync(join(dir, 'packages/sf/src/a.txt'), 'feature\n');
  // commit without the hook so the branch carries a stale dist
  git('commit', '-qam', 'src only', '--no-verify');
  git('checkout', '-q', 'main');
  writeFileSync(join(dir, 'other.md'), 'x\n');
  git('add', '-A');
  git('commit', '-qm', 'main moves');
  git('merge', '--no-edit', 'feature');
  assert.equal(git('show', 'HEAD:packages/sf/dist/a.out'), 'feature\n');
  assert.equal(git('status', '--porcelain'), '');
});

test('a failing build aborts the commit', () => {
  const { dir, git } = setup();
  writeFileSync(join(dir, 'FAIL'), '');
  writeFileSync(join(dir, 'packages/sf/src/a.txt'), '3\n');
  git('add', '-A');
  const head = git('rev-parse', 'HEAD');
  assert.throws(() => git('commit', '-qm', 'bad'));
  assert.equal(git('rev-parse', 'HEAD'), head);
});

test('missing node_modules triggers a frozen install', () => {
  const { dir, git } = setup();
  execFileSync('rm', ['-rf', join(dir, 'node_modules')]);
  writeFileSync(join(dir, 'packages/sf/src/a.txt'), '4\n');
  git('add', '-A');
  git('commit', '-qm', 'change');
  assert.match(readFileSync(join(dir, 'pnpm.log'), 'utf8'), /install --frozen-lockfile/);
});
