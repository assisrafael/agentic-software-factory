// Every git and gh call has a timeout: a hung call fails like any other instead of freezing the dispatcher.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-timeouts-'));
const control = path.join(root, 'control');
const bin = path.join(root, 'bin');
fs.mkdirSync(path.join(control, '.dispatcher'), { recursive: true });
fs.mkdirSync(bin);
process.env.FACTORY_CONTROL = control;
fs.writeFileSync(path.join(control, 'config.yml'), 'dispatcher:\n  command_timeout_seconds: 1\n');
// fake gh and git that hang
for (const c of ['gh', 'git']) fs.writeFileSync(path.join(bin, c), '#!/bin/sh\nexec sleep 30\n', { mode: 0o755 });
process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;

const { run, git, commandTimeoutMs, setApprovedLabel, LONG_FACTOR } = await import('../src/lib.ts');
const { pass } = await import('../src/pass.ts');
const { loadConfig } = await import('../src/lib.ts');

test('the timeout comes from config, longer for long calls', async () => {
  assert.equal(commandTimeoutMs(), 1000);
  assert.equal(commandTimeoutMs(true), 1000 * LONG_FACTOR);
});

test('a hung git or gh call throws after the timeout', async () => {
  for (const f of [() => run('gh', ['pr', 'view']), () => git(root, 'status')]) {
    const t0 = Date.now();
    await assert.rejects(f);
    assert.ok(Date.now() - t0 < 10_000, 'returned promptly');
  }
});

test('a caught call reports the failure instead of hanging', async () => {
  const t0 = Date.now();
  const err = await setApprovedLabel(root, 1, 'approved', false);
  assert.ok(err !== '', 'failure reported');
  assert.ok(Date.now() - t0 < 10_000);
});

test('a pass with a hung gh returns and leaves the task in review', async () => {
  const dir = path.join(control, 'projects', 'p', 'tasks');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(control, 'projects', 'p', 'project.md'),
    '---\nid: P\nstatus: active\npriority: medium\n---\n# p\n',
  );
  fs.writeFileSync(path.join(dir, 'P-0001-a.md'), '---\nstatus: review\npr: 7\n---\n\n# a\n\n## Log\n');
  const c = loadConfig();
  c.reviewer.enabled = false;
  c.scheduler.scout = false;
  const t0 = Date.now();
  await pass(c, true);
  assert.ok(Date.now() - t0 < 10_000, 'pass returned promptly');
  assert.match(fs.readFileSync(path.join(dir, 'P-0001-a.md'), 'utf8'), /status: review/);
});

test('no engine source runs git or gh without a timeout', async () => {
  const src = path.join(import.meta.dirname, '..', 'src');
  const files = fs
    .readdirSync(src, { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'));
  for (const f of files) {
    const text = fs.readFileSync(path.join(src, f), 'utf8');
    for (const m of text.matchAll(/(execFileSync|execFile|spawnSync|execSync)\(\s*['"](git|gh)['"]/g))
      assert.fail(`${f}: direct ${m[0]}; use run()`);
  }
  const lib = fs.readFileSync(path.join(src, 'lib.ts'), 'utf8');
  assert.match(lib, /commandTimeoutMs\(opts\.long\)/);
});
