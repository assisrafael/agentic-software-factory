import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-twins-'));
fs.mkdirSync(path.join(root, '.git'));
const control = path.join(root, 'control');
fs.mkdirSync(path.join(control, 'projects'), { recursive: true });
process.env.FACTORY_CONTROL = control;
const lib = await import('../src/lib.ts');
const ci = await import('../src/ci.ts');

// Fake git and gh: each call appends its argv to $CALLS; the reply comes from the script's own rules.
const calls = path.join(root, 'calls.log');
const bin = path.join(root, 'bin');
fs.mkdirSync(bin);
const fake = (name: string, body: string) =>
  fs.writeFileSync(path.join(bin, name), `#!/bin/sh\necho "${name} $*" >> "${calls}"\n${body}\n`, { mode: 0o755 });
fake(
  'git',
  `case "$*" in
  *"push origin"*) echo "! [rejected] (non-fast-forward)" >&2; exit 1;;
  *ls-remote*) printf 'abc123\\trefs/heads/x\\n';;
  *--force-with-lease*) echo pushed;;
  *) echo ok;;
esac`,
);
fake(
  'gh',
  `case "$*" in
  "label create"*) echo exists >&2; exit 1;;
  "pr edit"*"--remove-label"*) echo "no such label" >&2; exit 1;;
  "pr view"*) echo '{"state":"OPEN","statusCheckRollup":[]}';;
  "run view"*"--json"*) echo '{"jobs":[{"name":"build","conclusion":"failure","steps":[{"name":"Test","conclusion":"failure"}]}]}';;
  "run view"*"--log-failed"*) printf 'build\\tTest\\t2026-01-01T00:00:00Z ##[error]boom\\n';;
  "run rerun"*) exit 1;;
  "api"*) echo '[]';;
  *) echo ok;;
esac`,
);
process.env.PATH = `${bin}:${process.env.PATH}`;

const seq = (): string[] => {
  const l = fs.existsSync(calls) ? fs.readFileSync(calls, 'utf8').trim().split('\n') : [];
  fs.rmSync(calls, { force: true });
  return l;
};
const outcome = async (f: () => unknown) => {
  try {
    return { ok: await f() };
  } catch (e: any) {
    return { err: e.message };
  }
};
const same = async (sync: () => unknown, async_: () => Promise<unknown>) => {
  seq();
  const a = await outcome(sync);
  const sa = seq();
  const b = await outcome(async_);
  const sb = seq();
  assert.deepEqual(b, a);
  assert.deepEqual(sb, sa);
  assert.ok(sa.length > 0);
  return a;
};

test('pushBranchAsync: diverged task branch retries with a pinned lease, like pushBranch', async () => {
  const r: any = await same(
    () => lib.pushBranch(root, 'task/x'),
    () => lib.pushBranchAsync(root, 'task/x'),
  );
  assert.equal(r.ok, 'pushed');
  await same(
    () => lib.pushBranch(root, 'feature'),
    () => lib.pushBranchAsync(root, 'feature'),
  );
  await same(
    () => lib.pushBranch(root, 'task/x', { lease: false }),
    () => lib.pushBranchAsync(root, 'task/x', { lease: false }),
  );
});

test('setApprovedLabelAsync: same result and commands, never throws', async () => {
  const on: any = await same(
    () => lib.setApprovedLabel(root, 5, 'approved'),
    () => lib.setApprovedLabelAsync(root, 5, 'approved'),
  );
  assert.equal(on.ok, '');
  const off: any = await same(
    () => lib.setApprovedLabel(root, 5, 'approved', false),
    () => lib.setApprovedLabelAsync(root, 5, 'approved', false),
  );
  assert.equal(off.ok, 'no such label');
  assert.equal(await lib.setApprovedLabelAsync(root, null, 'approved'), '');
});

test('setHoldStateAsync, gitOkAsync, baseBranchAsync: same results and commands', async () => {
  await same(
    () => lib.setHoldState(root, 7, 'hold', true, { isDraft: false, labels: [] }),
    () =>
      lib.setHoldStateAsync(root, 7, 'hold', true, {
        isDraft: false,
        labels: [],
      }),
  );
  await same(
    () =>
      lib.setHoldState(root, 7, 'hold', false, {
        isDraft: true,
        labels: [{ name: 'hold' }],
      }),
    () =>
      lib.setHoldStateAsync(root, 7, 'hold', false, {
        isDraft: true,
        labels: [{ name: 'hold' }],
      }),
  );
  await same(
    () => lib.gitOk(root, 'status'),
    () => lib.gitOkAsync(root, 'status'),
  );
  const cfg: any = { git: { base_branch: null } };
  await same(
    () => lib.baseBranch(root, cfg),
    () => lib.baseBranchAsync(root, cfg),
  );
  await same(
    () => lib.syncBaseFromRemote(root, cfg),
    () => lib.syncBaseFromRemoteAsync(root, cfg),
  );
  await same(
    () => lib.startPoint(root, cfg, 'main'),
    () => lib.startPointAsync(root, cfg, 'main'),
  );
});

test('CI readers: readViewAsync, rerunFailedAsync and ciEntryAsync match their sync twins', async () => {
  await same(
    () => ci.readView(root, 3),
    () => ci.readViewAsync(root, 3),
  );
  const failed = [
    {
      name: 'build',
      workflow: 'CI',
      url: 'https://x/actions/runs/9',
      runId: '9',
    },
  ];
  await same(
    () => ci.rerunFailed(root, failed),
    () => ci.rerunFailedAsync(root, failed),
  );
  const state = {
    state: 'red' as const,
    failed: [...failed, { name: 'CodeQL', workflow: '', url: '', runId: '9' }],
  };
  const r: any = await same(
    () => ci.ciEntry(root, '3', state, 1).replace(/\(\d{4}[^)]*\)/, '(t)'),
    async () => (await ci.ciEntryAsync(root, '3', state, 1)).replace(/\(\d{4}[^)]*\)/, '(t)'),
  );
  assert.match(r.ok, /step: Test/);
});

test('ciEntryAsync: timers keep firing while a slow gh call runs', async () => {
  fake('gh', 'sleep 3; echo \'{"jobs":[]}\'');
  let ticks = 0;
  const t = setInterval(() => ticks++, 500);
  const e = await ci.ciEntryAsync(
    root,
    '3',
    {
      state: 'red',
      failed: [{ name: 'b', workflow: '', url: '', runId: '9' }],
    },
    1,
  );
  clearInterval(t);
  assert.match(e, /check: b/);
  assert.ok(ticks >= 4, `ticks=${ticks}`);
});
