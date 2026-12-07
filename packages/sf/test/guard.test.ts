import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DEFAULTS } from '@software-factory/core';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-guard-'));
const control = path.join(root, 'control');
const bin = path.join(root, 'bin');
fs.mkdirSync(path.join(control, 'projects/p/tasks'), { recursive: true });
fs.mkdirSync(bin);
fs.writeFileSync(
  path.join(control, 'projects/p/project.md'),
  '---\nid: P\nstatus: active\npriority: medium\n---\n# p\n',
);
process.env.FACTORY_CONTROL = control;
// fake gh with a tiny PR state in $STATE_DIR: `draft` (true/false) and `labels` (one per line)
const ghLog = path.join(root, 'gh.log');
const state = path.join(root, 'state');
fs.mkdirSync(state);
fs.writeFileSync(
  path.join(bin, 'gh'),
  `#!/bin/sh
echo "$@" >> ${ghLog}
S=${state}
if [ -e $S/fail ]; then echo "gh broke" >&2; [ "$1 $2" = "pr view" ] || exit 1; fi
if [ "$1 $2" = "pr view" ]; then
  L=$(sed 's/.*/{"name":"&"}/' $S/labels | paste -sd, -)
  echo "{\\"mergeable\\":\\"MERGEABLE\\",\\"mergeStateStatus\\":\\"CLEAN\\",\\"headRefOid\\":\\"$(cat $S/head)\\",\\"isDraft\\":$(cat $S/draft),\\"state\\":\\"OPEN\\",\\"labels\\":[$L],\\"reviews\\":[],\\"comments\\":[],\\"statusCheckRollup\\":[{\\"status\\":\\"COMPLETED\\",\\"conclusion\\":\\"SUCCESS\\",\\"name\\":\\"x\\"}]}"
elif [ "$1 $2" = "pr ready" ]; then
  if [ "$4" = "--undo" ]; then echo true > $S/draft; else echo false > $S/draft; fi
elif [ "$1 $2" = "pr edit" ]; then
  if [ "$4" = "--add-label" ]; then echo "$5" >> $S/labels; else grep -vx "$5" $S/labels > $S/l2; mv $S/l2 $S/labels; fi
fi
exit 0
`,
  { mode: 0o755 },
);
process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;

const { mergeApproved } = await import('../src/merge.ts');
const { listTasks } = await import('../src/lib.ts');

const sh = (cwd: string, ...a: string[]) => execFileSync('git', ['-C', cwd, ...a], { encoding: 'utf8' }).trim();
const repo = path.join(root, 'repo');
execFileSync('git', ['init', '-q', '-b', 'main', repo]);
sh(repo, 'config', 'user.email', 'a@b.c');
sh(repo, 'config', 'user.name', 'a');
fs.writeFileSync(path.join(repo, 'f.txt'), 'one\n');
sh(repo, 'add', '.');
sh(repo, 'commit', '-qm', 'init');
sh(repo, 'branch', 'task/P-0001-t');
const tip = sh(repo, 'rev-parse', 'task/P-0001-t');
fs.writeFileSync(path.join(state, 'head'), tip);

const cfg = () => {
  const c = structuredClone(DEFAULTS) as any;
  c.merge.mode = 'manual';
  return c;
};
const file = path.join(control, 'projects/p/tasks/P-0001-t.md');
const setup = (fm: string, draft: boolean, labels: string[]) => {
  fs.rmSync(ghLog, { force: true });
  fs.rmSync(path.join(state, 'fail'), { force: true });
  fs.writeFileSync(path.join(state, 'draft'), String(draft));
  fs.writeFileSync(path.join(state, 'labels'), labels.map((l) => l + '\n').join(''));
  fs.writeFileSync(
    file,
    `---\nrepo: ${repo}\nbranch: task/P-0001-t\npr: https://example/pr/1\n${fm}\n---\n\n# t\n\n## Log\n\n## Result\n\n## Review\n`,
  );
};
const run = async () =>
  await mergeApproved(
    cfg(),
    () => {},
    Object.assign((f: () => void) => f(), { dry: false }),
    { left: 3 },
  );
const calls = () => (fs.existsSync(ghLog) ? fs.readFileSync(ghLog, 'utf8') : '');
const writes = () =>
  calls()
    .split('\n')
    .filter((l) => /^(pr ready|pr edit|label)/.test(l));
const pr = () => ({
  draft: fs.readFileSync(path.join(state, 'draft'), 'utf8').trim(),
  labels: fs.readFileSync(path.join(state, 'labels'), 'utf8').trim(),
});

test('blocked task: draft and hold label, second pass changes nothing', async () => {
  setup('status: blocked\nreview_verdict: approved\nreviewed_sha: ' + tip, false, []);
  await run();
  assert.deepEqual(pr(), { draft: 'true', labels: 'do-not-merge' });
  fs.rmSync(ghLog);
  await run();
  assert.deepEqual(writes(), []);
});

test('task under rework (todo, sent back): held', async () => {
  setup('status: todo\nreview_verdict: sent_back', false, []);
  await run();
  assert.deepEqual(pr(), { draft: 'true', labels: 'do-not-merge' });
});

test('review with an unreviewed tip: held; approved tip: ready, hold label swapped for the human-merge one', async () => {
  setup('status: review', false, []);
  await run();
  assert.deepEqual(pr(), { draft: 'true', labels: 'do-not-merge' });
  fs.writeFileSync(
    file,
    fs
      .readFileSync(file, 'utf8')
      .replace('status: review', `status: review\nreview_verdict: approved\nreviewed_sha: ${tip}`),
  );
  await run();
  // merge: manual (this file's mode): the approved PR now carries the human-merge label instead
  assert.deepEqual(pr(), { draft: 'false', labels: 'needs-human-merge' });
  fs.rmSync(ghLog);
  await run();
  assert.deepEqual(writes(), []);
});

test('a failed gh call is logged in the task and does not block it', async () => {
  setup('status: blocked', false, []);
  fs.writeFileSync(path.join(state, 'fail'), '');
  await run();
  await run();
  const t = listTasks().find((x) => x.name === 'P-0001-t')!;
  assert.equal(t.fm.status, 'blocked');
  assert.match(fs.readFileSync(file, 'utf8'), /do-not-merge guard: could not convert to draft: gh broke/);
  assert.equal(
    fs.readFileSync(file, 'utf8').split('do-not-merge guard:').length - 1,
    1,
    'the errors of a pass are one line, logged once over two passes',
  );
});
