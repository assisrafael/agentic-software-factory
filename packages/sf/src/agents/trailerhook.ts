// Worktree-local commit hook that appends the factory's provenance trailers (W10): every commit made in a task
// worktree gets `Factory-Task` and `Factory-Agent` in the one final trailer block, so agents do not type them.
// Only the worktree's own git config and git dir are touched (`extensions.worktreeConfig`, `core.hooksPath` in
// config.worktree); the repo's tracked hooks (for example `.githooks`) are not edited, and stay in force: every
// hook the original hooks dir has is wrapped and delegated to. The normaliser (provenance.ts) stays the backstop.

import fs from 'node:fs';
import path from 'node:path';
import { git, gitOk, gitAsync, gitOkAsync } from '../lib.ts';

const HOOKS = 'sf-hooks';
const ORIG = 'orig-hooks-path';
const sq = (s: string): string => `'${s.replace(/'/g, `'\\''`)}'`;

/** Install (or refresh) the trailer hook in the linked worktree `wt`; `trailers` are `Key: value` lines. */
export function installTrailerHook(wt: string, trailers: string[]): void {
  const gitDir = path.resolve(wt, git(wt, 'rev-parse', '--absolute-git-dir'));
  const dir = path.join(gitDir, HOOKS);
  fs.mkdirSync(dir, { recursive: true });
  const origFile = path.join(dir, ORIG);
  let orig: string;
  if (fs.existsSync(origFile)) orig = fs.readFileSync(origFile, 'utf8').trim();
  else {
    const configured = gitOk(wt, 'config', '--get', 'core.hooksPath')
      ? git(wt, 'config', '--get', 'core.hooksPath')
      : '';
    orig = path.resolve(wt, configured || git(wt, 'rev-parse', '--git-path', 'hooks'));
    fs.writeFileSync(origFile, `${orig}\n`);
  }
  const write = (name: string, body: string): void => {
    const f = path.join(dir, name);
    fs.writeFileSync(f, `#!/bin/sh\n${body}\n`);
    fs.chmodSync(f, 0o755);
  };
  const delegate = (name: string): string => {
    const o = path.join(orig, name);
    return fs.existsSync(o) ? `[ -x ${sq(o)} ] && exec ${sq(o)} "$@"\nexit 0` : 'exit 0';
  };
  const args = trailers.map((t) => `--trailer ${sq(t)}`).join(' ');
  write(
    'prepare-commit-msg',
    `git interpret-trailers --in-place --if-exists doNothing ${args} "$1" || exit 1\n${delegate('prepare-commit-msg')}`,
  );
  if (fs.existsSync(orig)) {
    for (const name of fs.readdirSync(orig)) {
      if (name === 'prepare-commit-msg' || name.endsWith('.sample')) continue;
      if (!fs.statSync(path.join(orig, name)).isFile()) continue;
      write(name, delegate(name));
    }
  }
  git(wt, 'config', 'extensions.worktreeConfig', 'true');
  git(wt, 'config', '--worktree', 'core.hooksPath', dir);
}

/** Non-blocking twin of `installTrailerHook`: the same git commands, the same files. */
export async function installTrailerHookAsync(wt: string, trailers: string[]): Promise<void> {
  const gitDir = path.resolve(wt, await gitAsync(wt, 'rev-parse', '--absolute-git-dir'));
  const dir = path.join(gitDir, HOOKS);
  fs.mkdirSync(dir, { recursive: true });
  const origFile = path.join(dir, ORIG);
  let orig: string;
  if (fs.existsSync(origFile)) orig = fs.readFileSync(origFile, 'utf8').trim();
  else {
    const configured = (await gitOkAsync(wt, 'config', '--get', 'core.hooksPath'))
      ? await gitAsync(wt, 'config', '--get', 'core.hooksPath')
      : '';
    orig = path.resolve(wt, configured || (await gitAsync(wt, 'rev-parse', '--git-path', 'hooks')));
    fs.writeFileSync(origFile, `${orig}\n`);
  }
  const write = (name: string, body: string): void => {
    const f = path.join(dir, name);
    fs.writeFileSync(f, `#!/bin/sh\n${body}\n`);
    fs.chmodSync(f, 0o755);
  };
  const delegate = (name: string): string => {
    const o = path.join(orig, name);
    return fs.existsSync(o) ? `[ -x ${sq(o)} ] && exec ${sq(o)} "$@"\nexit 0` : 'exit 0';
  };
  const args = trailers.map((t) => `--trailer ${sq(t)}`).join(' ');
  write(
    'prepare-commit-msg',
    `git interpret-trailers --in-place --if-exists doNothing ${args} "$1" || exit 1\n${delegate('prepare-commit-msg')}`,
  );
  if (fs.existsSync(orig)) {
    for (const name of fs.readdirSync(orig)) {
      if (name === 'prepare-commit-msg' || name.endsWith('.sample')) continue;
      if (!fs.statSync(path.join(orig, name)).isFile()) continue;
      write(name, delegate(name));
    }
  }
  await gitAsync(wt, 'config', 'extensions.worktreeConfig', 'true');
  await gitAsync(wt, 'config', '--worktree', 'core.hooksPath', dir);
}
