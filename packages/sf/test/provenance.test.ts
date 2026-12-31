import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

// @ts-expect-error plain ESM script without types
const { checkCommits, taskOfBranch } = await import('../../../scripts/check-provenance.mjs');
const script = path.resolve(import.meta.dirname, '../../../scripts/check-provenance.mjs');

const msg = (task?: string) =>
  `Do a thing\n\nbody\n${task ? `\nFactory-Task: ${task}\nFactory-Agent: builder; model=sonnet; effort=medium\n` : ''}`;

test('taskOfBranch: only task/* branches', async () => {
  assert.equal(taskOfBranch('task/GOV-0007-x'), 'GOV-0007-x');
  assert.equal(taskOfBranch('main'), null);
  assert.equal(taskOfBranch('feature/task/x'), null);
});

test('checkCommits: with, without and wrong trailer', async () => {
  const b = 'task/GOV-0007-x';
  assert.deepEqual(checkCommits(b, [{ sha: 'aaaaaaaa', message: msg('GOV-0007-x') }]), []);
  assert.match(checkCommits(b, [{ sha: 'bbbbbbbb', message: msg() }])[0], /^bbbbbbb: missing trailer/);
  assert.match(checkCommits(b, [{ sha: 'cccccccc', message: msg('GOV-0001-y') }])[0], /expected "GOV-0007-x"/);
  assert.deepEqual(checkCommits('main', [{ sha: 'dddddddd', message: msg() }]), []);
  // a trailer-looking line in the body (not the last block) does not count
  assert.equal(checkCommits(b, [{ sha: 'eeeeeeee', message: 'x\n\nFactory-Task: GOV-0007-x\n\nmore text' }]).length, 1);
});

test('script: git range, merge commits skipped, other branches skipped', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-prov-'));
  const g = (...a: string[]) =>
    execFileSync('git', ['-C', d, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' }).trim();
  g('init', '-q', '-b', 'main');
  g('commit', '-q', '--allow-empty', '-m', 'base');
  const base = g('rev-parse', 'HEAD');
  g('checkout', '-q', '-b', 'task/T-1');
  g('commit', '-q', '--allow-empty', '-m', 'ok', '--trailer', 'Factory-Task: T-1');
  const run = (branch: string) => {
    try {
      execFileSync('node', [script, branch, base, 'HEAD'], { cwd: d, encoding: 'utf8', stdio: 'pipe' });
      return 0;
    } catch (e) {
      return (e as { status: number }).status;
    }
  };
  assert.equal(run('task/T-1'), 0);
  g('commit', '-q', '--allow-empty', '-m', 'bad');
  assert.equal(run('task/T-1'), 1);
  assert.equal(run('other'), 0);
  g('commit', '-q', '--amend', '--allow-empty', '-m', 'wrong', '--trailer', 'Factory-Task: T-2');
  assert.equal(run('task/T-1'), 1);
});

// @ts-expect-error plain ESM script without types
const { normaliseTrailers, taskTrailers } = await import('../../../scripts/check-provenance.mjs');

test('normaliseTrailers: split blocks become one, a missing Factory-Task is added, bodies stay', async () => {
  const split =
    'Do a thing\n\nbody para\n\nFactory-Task: T-1\nFactory-Agent: builder; model=s; effort=m\n\nCo-Authored-By: X <x@x>\n';
  assert.deepEqual(taskTrailers(split), []);
  const r = normaliseTrailers(split, 'T-1');
  assert.equal(r.changed, true);
  assert.equal(
    r.message,
    'Do a thing\n\nbody para\n\nFactory-Task: T-1\nFactory-Agent: builder; model=s; effort=m\nCo-Authored-By: X <x@x>\n',
  );
  assert.deepEqual(taskTrailers(r.message), ['T-1']);
  const none = normaliseTrailers('Subject\n\nbody\n\nCo-Authored-By: X <x@x>\n', 'T-1');
  assert.equal(none.message, 'Subject\n\nbody\n\nFactory-Task: T-1\nCo-Authored-By: X <x@x>\n');
  assert.equal(normaliseTrailers('Subject only', 'T-1').message, 'Subject only\n\nFactory-Task: T-1\n');
  const ok = 'S\n\nFactory-Task: T-1\nCo-Authored-By: X <x@x>\n';
  assert.deepEqual(normaliseTrailers(ok, 'T-1'), { message: ok, changed: false });
});

test('fixBranchProvenance: unpushed commits are rewritten, pushed ones are only reported', async () => {
  const control = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-provfix-'));
  process.env.FACTORY_CONTROL = control;
  const { fixBranchProvenance } = await import('../src/agents/provenance.ts');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-provfix-r-'));
  const origin = path.join(root, 'origin.git');
  const d = path.join(root, 'w');
  const sh = (cwd: string, ...a: string[]) =>
    execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' }).trim();
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin]);
  execFileSync('git', ['clone', '-q', origin, d], { stdio: 'pipe' });
  sh(d, 'commit', '-q', '--allow-empty', '-m', 'base');
  const base = sh(d, 'rev-parse', 'HEAD');
  sh(d, 'checkout', '-q', '-b', 'task/T-1');
  const split = (n: string) => `${n}\n\nFactory-Task: T-1\n\nCo-Authored-By: X <x@x>\n`;
  sh(d, 'commit', '-q', '--allow-empty', '-m', split('pushed'));
  sh(d, 'push', '-q', 'origin', 'task/T-1');
  const pushedSha = sh(d, 'rev-parse', 'HEAD');
  fs.writeFileSync(path.join(d, 'f'), 'x');
  sh(d, 'add', 'f');
  sh(d, 'commit', '-q', '-m', split('local'));
  sh(d, 'commit', '-q', '--allow-empty', '-m', 'no trailer at all');
  const treeBefore = sh(d, 'rev-parse', 'HEAD^{tree}');
  const r = await fixBranchProvenance(d, 'task/T-1', base, 'T-1');
  assert.equal(r.rewritten.length, 2);
  assert.deepEqual(r.pushedBad, [pushedSha.slice(0, 7)]);
  assert.equal(sh(d, 'rev-parse', 'HEAD^{tree}'), treeBefore);
  assert.equal(sh(d, 'rev-parse', 'HEAD~2'), pushedSha);
  assert.equal(sh(d, 'status', '--porcelain'), '');
  assert.deepEqual(taskTrailers(sh(d, 'log', '-1', '--format=%B', 'HEAD')), ['T-1']);
  assert.deepEqual(taskTrailers(sh(d, 'log', '-1', '--format=%B', 'HEAD~1')), ['T-1']);
  assert.match(sh(d, 'log', '-1', '--format=%B', 'HEAD~1'), /^local\n\nFactory-Task: T-1\nCo-Authored-By: X <x@x>$/);
});

const setup = async () => {
  const control = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-provcp-'));
  process.env.FACTORY_CONTROL = control;
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-provcp-r-'));
  const origin = path.join(root, 'origin.git');
  const d = path.join(root, 'w');
  const sh = (...a: string[]) =>
    execFileSync('git', ['-C', d, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' }).trim();
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin]);
  execFileSync('git', ['clone', '-q', origin, d], { stdio: 'pipe' });
  sh('commit', '-q', '--allow-empty', '-m', 'base');
  sh('push', '-q', 'origin', 'main');
  const base = sh('rev-parse', 'HEAD');
  sh('checkout', '-q', '-b', 'task/T-1');
  const file = path.join(control, 'T-1.md');
  const fm = (status: string) =>
    `---\nstatus: ${status}\nrepo: ${d}\nbranch: task/T-1\nbase_sha: ${base}\n---\n\n# T\n\n## Log\n\n- 2026-01-01 00:00 start\n\n## Result\n\nx\n`;
  fs.writeFileSync(file, fm('review'));
  return { d, sh, file, fm };
};

test('fixBranchProvenance: a base-branch commit merged into the task branch is not the task’s', async () => {
  const { fixBranchProvenance } = await import('../src/agents/provenance.ts');
  const { d, sh } = await setup();
  sh('commit', '-q', '--allow-empty', '-m', 'mine', '--trailer', 'Factory-Task: T-1');
  sh('checkout', '-q', 'main');
  sh('commit', '-q', '--allow-empty', '-m', 'someone else, no trailer');
  sh('push', '-q', 'origin', 'main');
  sh('checkout', '-q', 'task/T-1');
  sh('merge', '-q', '--no-edit', 'main');
  const first = sh('rev-list', '--max-parents=0', 'HEAD');
  const r = await fixBranchProvenance(d, 'task/T-1', first, 'T-1', 'main');
  assert.deepEqual(r, { rewritten: [], pushedBad: [] });
});

test('checkProvenance: pushed bad commit blocks once with one Log line; unpushed one is rewritten and logged', async () => {
  const { checkProvenance } = await import('../src/agents/builder.ts');
  const { readTask } = await import('../src/lib.ts');
  const cfg = { git: { base_branch: 'main' } } as never;
  const { d, sh, file } = await setup();
  const lines = () =>
    fs
      .readFileSync(file, 'utf8')
      .split('\n')
      .filter((l) => l.startsWith('- ') && /provenance|already pushed/.test(l));
  sh('commit', '-q', '--allow-empty', '-m', 'pushed bad');
  sh('push', '-q', 'origin', 'task/T-1');
  await checkProvenance(readTask(file), cfg);
  await checkProvenance(readTask(file), cfg);
  assert.equal(lines().length, 1);
  assert.match(lines()[0], /already pushed/);
  assert.match(fs.readFileSync(file, 'utf8'), /status: blocked/);
  assert.match(fs.readFileSync(file, 'utf8'), /blocked_reason: needs_human/);
  assert.equal(sh('log', '-1', '--format=%B').trim(), 'pushed bad');

  sh('commit', '-q', '--allow-empty', '-m', 'local bad\n\nFactory-Task: T-1\n\nCo-Authored-By: X <x@x>');
  await checkProvenance(readTask(file), cfg);
  assert.equal(lines().filter((l) => /fixed the provenance trailers/.test(l)).length, 1);
  assert.match(sh('log', '-1', '--format=%B'), /Factory-Task: T-1\nCo-Authored-By: X <x@x>/);
});
