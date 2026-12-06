// Recorded order: the external commands (git, gh) one dispatcher pass runs, in order, for typical situations.
// Fake `git` (logs, then runs the real one) and `gh` (logs, answers from $FAKE_VIEW) record every call; the sequence
// is compared exactly with test/recorded-order/<situation>.txt. Regenerate with UPDATE_RECORDED=1 after a deliberate change.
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
  `#!/bin/sh\n[ -n "$REC_LOG" ] && echo "gh $*" >> "$REC_LOG"\n[ "$1 $2" = "pr view" ] && echo "$FAKE_VIEW"\nexit 0\n`,
  { mode: 0o755 },
);
fs.writeFileSync(path.join(bin, 'claude'), '#!/bin/sh\nsleep 30\n', { mode: 0o755 });
process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;

const { pass } = await import('../src/pass.ts');
const { readRecord, removeRecord, listTasks } = await import('../src/lib.ts');

const sh = (cwd: string, ...a: string[]) => execFileSync('git', ['-C', cwd, ...a], { encoding: 'utf8' }).trim();
const cfg = () => {
  const c = structuredClone(DEFAULTS) as any;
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
const approved = (tip: string) => `review_verdict: approved\nreviewed_sha: ${tip}\n`;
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

// Paths and commit ids differ per run: tmp dir -> <tmp>, each 40-hex id -> <sha1>, <sha2>, ...
function normalize(lines: string[]): string {
  const ids = new Map<string, string>();
  return (
    lines
      .map((l) =>
        l
          .split(root)
          .join('<tmp>')
          .replace(/\b[0-9a-f]{40}\b/g, (s) => {
            if (!ids.has(s)) ids.set(s, `<sha${ids.size + 1}>`);
            return ids.get(s)!;
          }),
      )
      .join('\n') + '\n'
  );
}

async function record(setup: () => void, v: () => string): Promise<string> {
  for (const f of fs.readdirSync(path.join(control, 'projects/p/tasks')))
    fs.rmSync(path.join(control, 'projects/p/tasks', f));
  fs.rmSync(path.join(control, '.dispatcher'), { recursive: true, force: true });
  fs.mkdirSync(path.join(control, '.dispatcher'), { recursive: true });
  setup();
  fs.writeFileSync(logFile, '');
  process.env.REC_LOG = logFile;
  process.env.FAKE_VIEW = v();
  try {
    await pass(cfg(), false);
  } finally {
    delete process.env.REC_LOG;
    for (const t of listTasks()) {
      const rec = readRecord('resolvers', t.name) as { pid: number } | null;
      if (rec) {
        try {
          process.kill(-rec.pid, 'SIGTERM');
        } catch {
          /* gone */
        }
        removeRecord('resolvers', t.name);
      }
    }
  }
  return normalize(fs.readFileSync(logFile, 'utf8').split('\n').filter(Boolean));
}

function expect(name: string, got: string) {
  const file = path.join(expectedDir, `${name}.txt`);
  if (process.env.UPDATE_RECORDED) {
    fs.mkdirSync(expectedDir, { recursive: true });
    fs.writeFileSync(file, got);
    return;
  }
  const want = fs.readFileSync(file, 'utf8');
  assert.ok(got === want, `command order for "${name}" changed.\n--- expected ---\n${want}--- actual ---\n${got}`);
}

// the PR view the fake gh returns is computed once the tasks exist, so the tests pass a function of the tasks
function scenario(name: string, setup: () => any[], view_: (ts: any[]) => string) {
  test(`recorded order: ${name}`, async () => {
    let ts: any[] = [];
    expect(
      name,
      await record(
        () => {
          ts = setup();
        },
        () => view_(ts),
      ),
    );
  });
}

scenario(
  'ci-pending',
  () => [task(repo(), () => '')],
  ([a]) => view({ headRefOid: a.tip, statusCheckRollup: [check(null)] }),
);

scenario(
  'approved-lands',
  () => [task(repo(), approved)],
  ([a]) => view({ headRefOid: a.tip, statusCheckRollup: [check('SUCCESS')] }),
);

scenario(
  'approved-queued-behind',
  () => {
    const r = repo();
    const a = task(r, approved);
    const b = task(r, approved);
    return [a, b];
  },
  ([a]) => view({ headRefOid: a.tip, statusCheckRollup: [check('SUCCESS')] }),
);

scenario(
  'conflict-synced-to-resolver',
  () => {
    const r = repo();
    const a = task(r, approved);
    fs.writeFileSync(path.join(r, 'f.txt'), 'base\n');
    sh(r, 'commit', '-qam', 'base moves');
    sh(r, 'push', '-q', 'origin', 'main');
    return [a];
  },
  ([a]) => view({ mergeable: 'CONFLICTING', headRefOid: a.tip, statusCheckRollup: [] }),
);

scenario(
  'ci-red-sent-back',
  () => [task(repo(), (tip) => `ci_rerun_sha: ${tip}\nci_rerun_at: 1\n`)],
  ([a]) => view({ headRefOid: a.tip, statusCheckRollup: [check('FAILURE')] }),
);

scenario(
  'branch-needs-push',
  () => {
    const r = repo();
    const a = task(r, () => '');
    a.old = sh(r, 'rev-parse', 'main');
    return [a];
  },
  ([a]) => view({ headRefOid: a.old, statusCheckRollup: [check(null)] }),
);
