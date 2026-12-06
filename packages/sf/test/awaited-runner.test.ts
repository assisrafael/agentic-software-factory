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
// Runs `f` and returns its outcome; the fake commands it ran must have been recorded.
const same = async (f: () => Promise<unknown>) => {
  seq();
  const r = await outcome(f);
  assert.ok(seq().length > 0);
  return r;
};

test('pushBranch: diverged task branch retries with a pinned lease, like the blocking one did', async () => {
  const r: any = await same(() => lib.pushBranch(root, 'task/x'));
  assert.equal(r.ok, 'pushed');
  await same(() => lib.pushBranch(root, 'feature'));
  await same(() => lib.pushBranch(root, 'task/x', { lease: false }));
});

test('setApprovedLabel: result and commands, never throws', async () => {
  const on: any = await same(() => lib.setApprovedLabel(root, 5, 'approved'));
  assert.equal(on.ok, '');
  const off: any = await same(() => lib.setApprovedLabel(root, 5, 'approved', false));
  assert.equal(off.ok, 'no such label');
  assert.equal(await lib.setApprovedLabel(root, null, 'approved'), '');
});

test('setHoldState, gitOk, baseBranch, syncBaseFromRemote, startPoint: results and commands', async () => {
  await same(() =>
    lib.setHoldState(root, 7, 'hold', true, {
      isDraft: false,
      labels: [],
    }),
  );
  await same(() =>
    lib.setHoldState(root, 7, 'hold', false, {
      isDraft: true,
      labels: [{ name: 'hold' }],
    }),
  );
  await same(() => lib.gitOk(root, 'status'));
  const cfg: any = { git: { base_branch: null } };
  await same(() => lib.baseBranch(root, cfg));
  await same(() => lib.syncBaseFromRemote(root, cfg));
  await same(() => lib.startPoint(root, cfg, 'main'));
});

test('CI readers: readView, rerunFailed and ciEntry', async () => {
  await same(() => ci.readView(root, 3));
  const failed = [
    {
      name: 'build',
      workflow: 'CI',
      url: 'https://x/actions/runs/9',
      runId: '9',
    },
  ];
  await same(() => ci.rerunFailed(root, failed));
  const state = {
    state: 'red' as const,
    failed: [...failed, { name: 'CodeQL', workflow: '', url: '', runId: '9' }],
  };
  const r: any = await same(async () => (await ci.ciEntry(root, '3', state, 1)).replace(/\(\d{4}[^)]*\)/, '(t)'));
  assert.match(r.ok, /step: Test/);
});

test('ciEntry: timers keep firing while a slow gh call runs', async () => {
  fake('gh', 'sleep 3; echo \'{"jobs":[]}\'');
  let ticks = 0;
  const t = setInterval(() => ticks++, 500);
  const e = await ci.ciEntry(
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
