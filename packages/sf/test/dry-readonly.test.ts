import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DEFAULTS } from '@software-factory/core';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-dry-'));
const control = path.join(root, 'control');
const bin = path.join(root, 'bin');
const repo = path.join(root, 'repo');
fs.mkdirSync(path.join(control, 'projects/p/tasks'), { recursive: true });
fs.mkdirSync(path.join(control, '.dispatcher'), { recursive: true });
fs.mkdirSync(bin);
fs.mkdirSync(repo);
fs.writeFileSync(
  path.join(control, 'projects/p/project.md'),
  '---\nid: P\nstatus: active\npriority: medium\n---\n# p\n',
);
process.env.FACTORY_CONTROL = control;
const git = (...a: string[]) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8' }).trim();
git('init', '-q', '-b', 'main');
git('config', 'user.email', 't@t');
git('config', 'user.name', 't');
fs.writeFileSync(path.join(repo, 'f.txt'), 'a');
git('add', '.');
git('commit', '-qm', 'init');
git('branch', 'task/P-0001-t');
const tip = git('rev-parse', 'task/P-0001-t');
// fake gh: every `pr view` says mergeable and up to date at the branch tip
fs.writeFileSync(
  path.join(bin, 'gh'),
  `#!/bin/sh
if [ "$1 $2" = "pr view" ]; then
  echo '{"mergeable":"MERGEABLE","mergeStateStatus":"CLEAN","headRefOid":"${tip}","reviews":[],"comments":[],"statusCheckRollup":[]}'
fi
exit 0
`,
  { mode: 0o755 },
);
process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;
fs.writeFileSync(
  path.join(control, 'projects/p/tasks/P-0001-t.md'),
  `---\nstatus: review\nrepo: ${repo}\nbranch: task/P-0001-t\npr: "1"\nreview_verdict: approved\nreviewed_sha: ${tip}\nupdated: 2026-01-01 00:00\n---\n# t\n\n## Goal\nx\n`,
);
// an expired breaker and an expired usage limit
fs.writeFileSync(
  path.join(control, '.dispatcher/breaker.json'),
  JSON.stringify({ failures: 3, until: Date.now() - 60e3, message: 'boom' }),
);
fs.writeFileSync(path.join(control, '.dispatcher/limit'), JSON.stringify({ until: Date.now() - 60e3, message: 'x' }));

const { pass } = await import('../src/pass.ts');
const { buildView } = await import('../src/view.ts');
const { breakerFailure } = await import('../src/agents/run.ts');

const snapshot = (dir: string, out: Record<string, string> = {}): Record<string, string> => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) snapshot(p, out);
    else out[p] = fs.readFileSync(p, 'utf8');
  }
  return out;
};

test('dry-run and view write nothing (expired breaker, approved PR task)', async () => {
  const cfg = structuredClone(DEFAULTS) as any;
  const before = snapshot(control);
  await pass(cfg, true);
  buildView();
  assert.deepEqual(snapshot(control), before);
});

test('an expired breaker still half-opens: one failure reopens it', async () => {
  const cfg = structuredClone(DEFAULTS) as any;
  breakerFailure(cfg, 'again');
  const b = JSON.parse(fs.readFileSync(path.join(control, '.dispatcher/breaker.json'), 'utf8'));
  assert.ok(b.until > Date.now());
});
