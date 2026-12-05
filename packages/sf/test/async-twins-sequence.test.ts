// The async twins of provenance, trailer hook, publishing, fixups and setup run the same git/gh command sequence and
// give the same results as the blocking versions: a git and a gh wrapper on PATH record every call.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DEFAULTS } from '@software-factory/core';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-twins-seq-'));
const control = path.join(root, 'control');
const bin = path.join(root, 'bin');
const seqLog = path.join(root, 'seq.log');
fs.mkdirSync(path.join(control, '.dispatcher'), { recursive: true });
fs.mkdirSync(bin);
process.env.FACTORY_CONTROL = control;
const realGit = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
// both wrappers append "<tool> <cwd> <argv>" to $SEQ_LOG while it is set, then do the real work (or fake gh)
fs.writeFileSync(
  path.join(bin, 'git'),
  `#!/bin/sh\n[ -n "$SEQ_LOG" ] && echo "git $(pwd) $*" >> "$SEQ_LOG"\nexec ${realGit} "$@"\n`,
  { mode: 0o755 },
);
fs.writeFileSync(
  path.join(bin, 'gh'),
  `#!/bin/sh
[ -n "$SEQ_LOG" ] && echo "gh $(pwd) $*" >> "$SEQ_LOG"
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

const prov = await import('../src/agents/provenance.ts');
const hook = await import('../src/agents/trailerhook.ts');
const pub = await import('../src/agents/publish.ts');
const rc = await import('../src/agents/repocmds.ts');
const { readTask } = await import('../src/lib.ts');

const g = (cwd: string, ...a: string[]) =>
  execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' }).trim();

/** Records the calls made by `f`, with the fixture folder and object ids normalised so two fixtures compare equal. */
const record = async <T>(dir: string, f: () => Promise<T> | T): Promise<{ value: T; seq: string[] }> => {
  fs.rmSync(seqLog, { force: true });
  process.env.SEQ_LOG = seqLog;
  let value: T;
  try {
    value = await f();
  } finally {
    delete process.env.SEQ_LOG;
  }
  const raw = fs.existsSync(seqLog) ? fs.readFileSync(seqLog, 'utf8') : '';
  const seq = raw
    .split('\n')
    .filter(Boolean)
    .map((l) =>
      l
        .split(dir)
        .join('<V>')
        .replace(/projects\/seq-\w+/, 'projects/<v>')
        .replace(/\b[0-9a-f]{40}\b/g, '<sha>'),
    );
  return { value, seq };
};
const norm = (s: string, dir: string) =>
  s
    .split(dir)
    .join('<V>')
    .replace(/projects\/seq-\w+/g, 'projects/<v>')
    .replace(/\d{4}-\d\d-\d\d \d\d:\d\d/g, '<ts>')
    .replace(/^updated: .*$/m, 'updated: <ts>');

const mkProvRepo = (name: string) => {
  const d = path.join(root, name);
  fs.mkdirSync(d);
  g(d, 'init', '-q', '-b', 'main');
  fs.writeFileSync(path.join(d, 'a'), '1');
  g(d, 'add', '.');
  g(d, 'commit', '-q', '-m', 'base');
  g(d, 'checkout', '-q', '-b', 'task/T-1');
  for (const n of ['b', 'c']) {
    fs.writeFileSync(path.join(d, n), n);
    g(d, 'add', '.');
    g(d, 'commit', '-q', '-m', `add ${n}\n\nFactory-Task: T-1\n\nbody\n\nFactory-Agent: x`);
  }
  return d;
};

test('provenance and trailer hook: same git command sequence and results', async () => {
  const a = mkProvRepo('seq-pa');
  const b = mkProvRepo('seq-pb');
  const ra = await record(a, () => prov.fixBranchProvenance(a, 'task/T-1', g(a, 'rev-parse', 'main'), 'T-1', 'main'));
  const rb = await record(b, () =>
    prov.fixBranchProvenanceAsync(b, 'task/T-1', g(b, 'rev-parse', 'main'), 'T-1', 'main'),
  );
  assert.ok(ra.seq.length > 3);
  assert.deepEqual(rb.seq, ra.seq);
  assert.equal(rb.value.rewritten.length, ra.value.rewritten.length);
  assert.deepEqual(rb.value.pushedBad, ra.value.pushedBad);
  const ha = await record(a, () => hook.installTrailerHook(a, ['Factory-Task: T-1']));
  const hb = await record(b, () => hook.installTrailerHookAsync(b, ['Factory-Task: T-1']));
  assert.ok(ha.seq.length > 0);
  assert.deepEqual(hb.seq, ha.seq);
});

type Variant = { name: string; dir: string; remote: string; repo: string; wt: string; cfg: any };
const variant = (name: string, over: (c: any) => void = () => {}): Variant => {
  const dir = path.join(root, name);
  const remote = path.join(dir, 'remote.git');
  const repo = path.join(dir, 'app');
  const wt = path.join(dir, 'wts');
  fs.mkdirSync(dir);
  g(dir, 'init', '-q', '--bare', '-b', 'main', remote);
  g(dir, 'clone', '-q', remote, repo);
  g(repo, 'commit', '-q', '--allow-empty', '-m', 'base');
  g(repo, 'push', '-q', 'origin', 'HEAD:main');
  g(repo, 'worktree', 'add', '-q', '-b', 'task/T-1', path.join(wt, 'T-A'));
  g(path.join(wt, 'T-A'), 'commit', '-q', '--allow-empty', '-m', 'work');
  const cfg = structuredClone(DEFAULTS) as any;
  cfg.git.worktree_dir = wt;
  cfg.fixups = { app: ['echo formatted > f.txt', 'exit 1'] };
  over(cfg);
  return { name, dir, remote, repo, wt, cfg };
};
const mkTask = (v: Variant, id: string, branch: string, extra = '') => {
  const d = path.join(control, 'projects', v.name, 'tasks');
  fs.mkdirSync(d, { recursive: true });
  const file = path.join(d, `${id}.md`);
  fs.writeFileSync(
    file,
    `---\nstatus: review\nrepo: ${v.repo}\nbranch: ${branch}\n${extra}---\n\n# My title\n\n## Goal\nx\n\n## Log\n\n- 2026-01-01 10:00 assumption: it is fine\n\n## Result\n\ndone\n`,
  );
  return readTask(file) as any;
};

const publishScenarios = async (v: Variant, fn: (t: any, c: any) => Promise<boolean> | boolean) => {
  const steps: Array<[string, string, string]> = [
    // a new PR, with a fixup that changes a file and one that fails
    ['T-A', 'task/T-1', ''],
    // a rework: the task already has its PR, which is edited
    ['T-B', 'task/T-1', 'pr: https://github.com/o/r/pull/7\n'],
    // a PR from another branch is refused
    ['T-C', 'task/T-1', 'pr: https://github.com/o/r/pull/9\n'],
    // no local branch: a retryable failure
    ['T-D', 'task/none', ''],
  ];
  const out: unknown[] = [];
  for (const [id, branch, extra] of steps) {
    delete process.env.FAKE_EXISTING;
    process.env.FAKE_VIEW = JSON.stringify({
      headRefName: id === 'T-C' ? 'other' : 'task/T-1',
      baseRefName: 'main',
      isCrossRepository: false,
    });
    const t = mkTask(v, id, branch, extra);
    const r = await record(v.dir, () => fn(t, v.cfg));
    out.push({
      id,
      result: r.value,
      seq: r.seq,
      task: norm(fs.readFileSync(t.file, 'utf8'), v.dir),
      head: id === 'T-A' ? g(path.join(v.wt, 'T-A'), 'log', '-2', '--format=%s%n%b') : '',
      remote: g(v.remote, 'for-each-ref', '--format=%(refname)').replace(/\n/g, ','),
    });
  }
  return out as any[];
};

test('publishTaskAsync: same results, task log lines and git/gh sequence as publishTask', async () => {
  const sa = variant('seq-sync');
  const sb = variant('seq-async');
  const a = await publishScenarios(sa, (t, c) => pub.publishTask(t, c));
  const b = await publishScenarios(sb, (t, c) => pub.publishTaskAsync(t, c));
  assert.deepEqual(
    a.map((x) => x.result),
    [true, true, true, false],
  );
  assert.ok(a[0].seq.some((l: string) => l.startsWith('gh ') && l.includes('pr create')));
  assert.ok(a[1].seq.some((l: string) => l.includes('pr edit')));
  assert.match(a[2].task, /dispatcher refused to use PR .* is from branch other/);
  assert.match(a[3].task, /could not push for task\/none/);
  assert.match(a[0].head, /^chore: fixups/);
  assert.deepEqual(b, a);
});

test('verifyPrAsync and beforePushAsync match their blocking versions', async () => {
  const sa = variant('seq-vsync');
  const sb = variant('seq-vasync');
  process.env.FAKE_VIEW = JSON.stringify({ headRefName: 'x', baseRefName: 'main', isCrossRepository: false });
  const va = await record(sa.dir, () => pub.verifyPr(sa.repo, '7', 'task/T-1', 'main'));
  const vb = await record(sb.dir, () => pub.verifyPrAsync(sb.repo, '7', 'task/T-1', 'main'));
  assert.equal(vb.value, va.value);
  assert.deepEqual(vb.seq, va.seq);
  const ta = mkTask(sa, 'T-A', 'task/T-1');
  const tb = mkTask(sb, 'T-A', 'task/T-1');
  const ba = await record(sa.dir, () => pub.beforePush(ta, sa.cfg, path.join(sa.wt, 'T-A')));
  const bb = await record(sb.dir, () => pub.beforePushAsync(tb, sb.cfg, path.join(sb.wt, 'T-A')));
  assert.deepEqual(bb.seq, ba.seq);
  assert.equal(norm(fs.readFileSync(tb.file, 'utf8'), sb.dir), norm(fs.readFileSync(ta.file, 'utf8'), sa.dir));
  assert.match(fs.readFileSync(ta.file, 'utf8'), /fixup failed/);
});

test('runFixupsAsync and runSetupAsync: same results and sequence; setup keeps the timer firing', async () => {
  const sa = variant('seq-fsync');
  const sb = variant('seq-fasync');
  const ta = mkTask(sa, 'T-A', 'task/T-1');
  const tb = mkTask(sb, 'T-A', 'task/T-1');
  const fa = await record(sa.dir, () => rc.runFixups(ta, sa.cfg, path.join(sa.wt, 'T-A')));
  const fb = await record(sb.dir, () => rc.runFixupsAsync(tb, sb.cfg, path.join(sb.wt, 'T-A')));
  assert.equal(fa.value.committed, true);
  assert.deepEqual(fb.value, fa.value);
  assert.deepEqual(fb.seq, fa.seq);
  assert.equal(g(path.join(sb.wt, 'T-A'), 'log', '-1', '--format=%s'), 'chore: fixups');
  // nothing left to commit: the second run makes no commit in either version
  assert.equal(rc.runFixups(ta, sa.cfg, path.join(sa.wt, 'T-A')).committed, false);
  assert.equal((await rc.runFixupsAsync(tb, sb.cfg, path.join(sb.wt, 'T-A'))).committed, false);

  // setup: a lookup by repo key, a failure message equal to the blocking one, and a timer that keeps firing
  sa.cfg.setup = { app: 'echo oops >&2; exit 4' };
  const msg = async (f: () => unknown) => {
    try {
      await f();
      return 'ok';
    } catch (e: any) {
      return e.message;
    }
  };
  const m1 = await msg(() => rc.runSetup(ta, sa.cfg, sa.wt));
  assert.match(m1, /failed: oops/);
  assert.equal(await msg(() => rc.runSetupAsync(ta, sa.cfg, sa.wt)), m1);
  sa.cfg.setup = { other: 'exit 1' };
  assert.equal(await msg(() => rc.runSetupAsync(ta, sa.cfg, sa.wt)), 'ok');
  sa.cfg.setup = { app: 'sleep 2' };
  let ticks = 0;
  const iv = setInterval(() => ticks++, 50);
  const t0 = Date.now();
  await rc.runSetupAsync(ta, sa.cfg, sa.wt);
  clearInterval(iv);
  assert.ok(Date.now() - t0 >= 1900);
  assert.ok(ticks >= 15, `timer fired ${ticks} times`);
});
