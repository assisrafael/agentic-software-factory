// Parallel reads: three review tasks whose fake `gh pr view` takes a while. With the network lane open the pass takes
// about one call, not three; with the cap at 1 the calls run one after the other.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DEFAULTS } from '@software-factory/core';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-rec-'));
const control = path.join(root, 'control');
const bin = path.join(root, 'bin');
const logFile = path.join(root, 'calls.log');
const expectedDir = path.join(import.meta.dirname, 'recorded-order');
const realGit = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
fs.mkdirSync(path.join(control, 'projects/p/tasks'), { recursive: true });
fs.mkdirSync(bin);
fs.writeFileSync(
  path.join(control, 'projects/p/project.md'),
  '---\nid: P\nstatus: active\npriority: medium\n---\n# p\n',
);
process.env.FACTORY_CONTROL = control;
fs.writeFileSync(
  path.join(bin, 'git'),
  `#!/bin/sh\n[ -n "$REC_LOG" ] && echo "git $*" >> "$REC_LOG"\nexec ${realGit} "$@"\n`,
  { mode: 0o755 },
);
fs.writeFileSync(
  path.join(bin, 'gh'),
  `#!/bin/sh\n[ -n "$REC_LOG" ] && echo "gh $*" >> "$REC_LOG"\n[ "$1 $2" = "pr view" ] && { sleep 1.5; echo "$FAKE_VIEW"; }\nexit 0\n`,
  { mode: 0o755 },
);
fs.writeFileSync(path.join(bin, 'claude'), '#!/bin/sh\nsleep 30\n', { mode: 0o755 });
process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;

const { pass } = await import('../src/pass.ts');

const sh = (cwd: string, ...a: string[]) => execFileSync('git', ['-C', cwd, ...a], { encoding: 'utf8' }).trim();
let netCap = 1;
const cfg = () => {
  const c = structuredClone(DEFAULTS) as any;
  c.dispatcher.max_network_calls = netCap;
  c.merge.mode = 'auto';
  c.scheduler.scout = false;
  c.workers.claude_command = path.join(bin, 'claude');
  return c;
};
let n = 0;
function repo(): string {
  const i = ++n;
  const origin = path.join(root, `o${i}`);
  const r = path.join(root, `r${i}`);
  execFileSync('git', ['init', '-q', '-b', 'main', '--bare', origin]);
  execFileSync('git', ['clone', '-q', origin, r], { stdio: 'ignore' });
  sh(r, 'config', 'user.email', 'a@b.c');
  sh(r, 'config', 'user.name', 'a');
  fs.writeFileSync(path.join(r, 'f.txt'), 'one\n');
  sh(r, 'add', '.');
  sh(r, 'commit', '-qm', 'init');
  sh(r, 'push', '-q', 'origin', 'main');
  return r;
}
let seq = 0;
function task(r: string, fm: (tip: string) => string) {
  const name = `P-${String(++seq).padStart(4, '0')}-t`;
  const branch = `task/${name}`;
  const wt = path.join(root, '.worktrees', name);
  sh(r, 'branch', branch);
  sh(r, 'worktree', 'add', '-q', wt, branch);
  fs.writeFileSync(path.join(wt, 'f.txt'), `task ${name}\n`);
  sh(wt, 'commit', '-qam', 't');
  const tip = sh(r, 'rev-parse', branch);
  fs.writeFileSync(
    path.join(control, 'projects/p/tasks', `${name}.md`),
    `---\nstatus: review\nrepo: ${r}\nbranch: ${branch}\npr: https://example/pr/${seq}\n${fm(tip)}---\n\n# t\n\n## Log\n`,
  );
  return { name, tip, wt, branch };
}
const view = (v: object): string =>
  JSON.stringify({ mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN', reviews: [], comments: [], ...v });
const check = (conclusion: string | null) => ({
  __typename: 'CheckRun',
  name: 'ci',
  workflowName: 'ci',
  status: conclusion ? 'COMPLETED' : 'IN_PROGRESS',
  conclusion: conclusion ?? '',
  detailsUrl: 'https://github.com/o/r/actions/runs/1/job/2',
});

const run3 = async (cap: number): Promise<number> => {
  for (const f of fs.readdirSync(path.join(control, 'projects/p/tasks')))
    fs.rmSync(path.join(control, 'projects/p/tasks', f));
  fs.rmSync(path.join(control, '.dispatcher'), { recursive: true, force: true });
  fs.mkdirSync(path.join(control, '.dispatcher'), { recursive: true });
  const ts = [task(repo(), () => ''), task(repo(), () => ''), task(repo(), () => '')];
  process.env.FAKE_VIEW = view({ headRefOid: ts[0].tip, statusCheckRollup: [check(null)] });
  const c = cfg();
  c.dispatcher.max_network_calls = cap;
  const start = Date.now();
  await pass(c, false);
  return Date.now() - start;
};

test('per-task PR reads of different tasks run together on the network lane', async () => {
  const parallel = await run3(4);
  const serial = await run3(1);
  assert.ok(serial >= 4000, `with the cap at 1 the three reads add up (took ${serial} ms)`);
  assert.ok(parallel < serial - 1500, `with the cap at 4 they overlap (${parallel} ms against ${serial} ms)`);
});
