import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DEFAULTS } from '@software-factory/core';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-protected-'));
const control = path.join(root, 'control');
const bin = path.join(root, 'bin');
fs.mkdirSync(path.join(control, 'projects/p/tasks'), { recursive: true });
fs.mkdirSync(bin);
const projectFile = path.join(control, 'projects/p/project.md');
const plainProject = '---\nid: P\nstatus: active\npriority: medium\n---\n# p\n';
fs.writeFileSync(projectFile, plainProject);
process.env.FACTORY_CONTROL = control;
const ghLog = path.join(root, 'gh.log');
fs.writeFileSync(
  path.join(bin, 'gh'),
  `#!/bin/sh
echo "$@" >> ${ghLog}
if [ "$1 $2" = "pr view" ]; then
  echo "{\\"mergeable\\":\\"MERGEABLE\\",\\"mergeStateStatus\\":\\"CLEAN\\",\\"headRefOid\\":\\"$FAKE_HEAD\\",\\"isDraft\\":false,\\"state\\":\\"OPEN\\",\\"labels\\":[],\\"reviews\\":[],\\"comments\\":[],\\"statusCheckRollup\\":[{\\"status\\":\\"COMPLETED\\",\\"conclusion\\":\\"SUCCESS\\",\\"name\\":\\"x\\"}]}"
fi
exit 0
`,
  { mode: 0o755 },
);
process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;

const { mergeApproved } = await import('../src/merge.ts');
const { listTasks } = await import('../src/lib.ts');

const sh = (cwd: string, ...a: string[]) => execFileSync('git', ['-C', cwd, ...a], { encoding: 'utf8' }).trim();
let seq = 0;
// an approved task with a PR whose branch changes `files`
function world(files: string[], fm = '', opts: { base?: string[]; prep?: (wt: string) => void } = {}) {
  const n = ++seq;
  const name = `P-000${n}-t`;
  const origin = path.join(root, `origin${n}`);
  const repo = path.join(root, `repo${n}`);
  execFileSync('git', ['init', '-q', '-b', 'main', '--bare', origin]);
  execFileSync('git', ['clone', '-q', origin, repo]);
  sh(repo, 'config', 'user.email', 'a@b.c');
  sh(repo, 'config', 'user.name', 'a');
  fs.writeFileSync(path.join(repo, 'f.txt'), 'one\n');
  for (const f of opts.base ?? []) {
    fs.mkdirSync(path.dirname(path.join(repo, f)), { recursive: true });
    fs.writeFileSync(path.join(repo, f), 'x\n');
  }
  sh(repo, 'add', '.');
  sh(repo, 'commit', '-qm', 'init');
  sh(repo, 'push', '-q', 'origin', 'main');
  const branch = `task/${name}`;
  const wt = path.join(root, '.worktrees', name);
  sh(repo, 'worktree', 'add', '-q', '-b', branch, wt);
  for (const f of files) {
    fs.mkdirSync(path.dirname(path.join(wt, f)), { recursive: true });
    fs.writeFileSync(path.join(wt, f), 'x\n');
  }
  opts.prep?.(wt);
  sh(wt, 'add', '-A');
  sh(wt, 'commit', '-qm', 'task');
  const tip = sh(repo, 'rev-parse', branch);
  process.env.FAKE_HEAD = tip;
  const file = path.join(control, 'projects/p/tasks', `${name}.md`);
  fs.writeFileSync(
    file,
    `---\nstatus: review\nrepo: ${repo}\nbranch: ${branch}\npr: https://example/pr/${n}\nreview_verdict: approved\nreviewed_sha: ${tip}\nci_seen: ${tip}\n${fm}---\n\n# t\n\n## Log\n`,
  );
  return { name, file };
}
const cfg = (over: Record<string, unknown> = {}) => {
  const c = structuredClone(DEFAULTS) as any;
  c.merge.mode = 'auto';
  Object.assign(c.merge, over);
  return c;
};
const run = async (c = cfg()) => {
  fs.rmSync(ghLog, { force: true });
  const said: string[] = [];
  await mergeApproved(
    c,
    (m: string) => said.push(m),
    Object.assign((f: () => void) => f(), { dry: false }),
    { left: 3 },
  );
  return said;
};
const calls = () => (fs.existsSync(ghLog) ? fs.readFileSync(ghLog, 'utf8') : '');
const task = (name: string) => listTasks().find((t) => t.name === name)!;

test('a PR touching package.json is not landed, is labeled and listed', async () => {
  const w = world(['src/a.ts', 'package.json']);
  await run();
  assert.doesNotMatch(calls(), /pr merge/);
  assert.match(calls(), /pr edit .*--add-label needs-human-merge/);
  assert.equal(task(w.name).fm.status, 'review');
  assert.equal(task(w.name).fm.review_verdict, 'approved');
  assert.equal(task(w.name).fm.human_merge, 'package.json');
  assert.match(fs.readFileSync(w.file, 'utf8'), /touches protected path\(s\) package\.json/);
  // a second pass changes nothing on GitHub
  await run();
  assert.doesNotMatch(calls(), /pr edit|pr merge/);
});

test('nested CODEOWNERS and .github files are protected', async () => {
  const w = world(['docs/CODEOWNERS', '.github/workflows/ci.yml']);
  await run();
  assert.doesNotMatch(calls(), /pr merge/);
  assert.equal(task(w.name).fm.human_merge, '.github/workflows/ci.yml, docs/CODEOWNERS');
});

test('a PR touching only source is landed', async () => {
  const w = world(['src/a.ts', 'sub/package.json']);
  await run();
  assert.match(calls(), /pr merge/);
  assert.equal(task(w.name).fm.status, 'done');
});

test('a custom list is honored, and a task or project extends it', async () => {
  let w = world(['src/a.ts', 'package.json']);
  await run(cfg({ protected_paths: ['src/**'] }));
  assert.equal(task(w.name).fm.human_merge, 'src/a.ts');
  w = world(['src/a.ts', 'package.json']);
  await run(cfg({ protected_paths: [] }));
  assert.match(calls(), /pr merge/);
  w = world(['src/a.ts'], 'protected_paths: [src/**]\n');
  await run();
  assert.doesNotMatch(calls(), /pr merge/);
  assert.equal(task(w.name).fm.human_merge, 'src/a.ts');
  fs.writeFileSync(projectFile, plainProject.replace('---\n#', 'protected_paths: [lib/**]\n---\n#'));
  w = world(['lib/b.ts']);
  await run();
  assert.doesNotMatch(calls(), /pr merge/);
  assert.equal(task(w.name).fm.human_merge, 'lib/b.ts');
  fs.writeFileSync(projectFile, plainProject);
});

const manualCfg = (over: Record<string, unknown> = {}) => {
  const c = cfg(over);
  c.merge.mode = 'manual';
  return c;
};

test('a merge: manual PR is labeled once, not merged, and the reason is recorded', async () => {
  const w = world(['src/a.ts']);
  await run(manualCfg());
  assert.doesNotMatch(calls(), /pr merge/);
  assert.match(calls(), /pr edit .*--add-label needs-human-merge/);
  assert.equal(task(w.name).fm.human_hold, 'merge: manual');
  assert.equal(task(w.name).fm.human_merge ?? '', '');
  assert.match(
    fs.readFileSync(w.file, 'utf8'),
    /merge: manual; not merged by the dispatcher.*labeled needs-human-merge/,
  );
  await run(manualCfg());
  assert.doesNotMatch(calls(), /pr edit|pr merge/);
});

test('manual and protected together are recorded as both and keep the label until neither applies', async () => {
  const w = world(['package.json']);
  await run(manualCfg());
  assert.equal(task(w.name).fm.human_hold, 'merge: manual, protected path');
  assert.equal(task(w.name).fm.human_merge, 'package.json');
  await run(cfg()); // auto: the protected path still holds it
  assert.doesNotMatch(calls(), /remove-label/);
  assert.equal(task(w.name).fm.human_hold, 'protected path');
  await run(cfg({ protected_paths: [] })); // neither: the label goes and it lands
  assert.match(calls(), /--remove-label needs-human-merge/);
  assert.match(calls(), /pr merge/);
});

test('switching a manual task to auto removes the label and merges it', async () => {
  const w = world(['src/a.ts']);
  await run(manualCfg());
  assert.equal(task(w.name).fm.human_hold, 'merge: manual');
  await run(cfg());
  assert.match(calls(), /--remove-label needs-human-merge/);
  assert.match(calls(), /pr merge/);
  assert.equal(task(w.name).fm.human_hold ?? '', '');
});

test('cancelling, reworking or merging by hand removes the label', async () => {
  for (const patch of [{ status: 'cancelled' }, { review_verdict: 'failed' }, { status: 'done' }]) {
    const w = world(['src/a.ts']);
    await run(manualCfg());
    assert.equal(task(w.name).fm.human_hold, 'merge: manual');
    const { setFields } = await import('../src/lib.ts');
    setFields(w.file, patch);
    await run(manualCfg());
    assert.match(calls(), /--remove-label needs-human-merge/);
    assert.equal(task(w.name).fm.human_hold ?? '', '');
  }
});

test('an empty label setting records the hold without any label call', async () => {
  const w = world(['src/a.ts']);
  await run(manualCfg({ pr_label_human: '' }));
  assert.doesNotMatch(calls(), /needs-human-merge/);
  assert.equal(task(w.name).fm.human_hold, 'merge: manual');
});

test('a protected file marked linguist-generated is still held', async () => {
  const w = world(['.github/workflows/ci.yml', 'src/a.ts'], '', {
    prep: (wt) => fs.writeFileSync(path.join(wt, '.gitattributes'), '.github/** linguist-generated\n'),
  });
  await run();
  assert.doesNotMatch(calls(), /pr merge/);
  assert.match(String(task(w.name).fm.human_merge), /\.github\/workflows\/ci\.yml/);
});

test('a rename out of a protected folder is held', async () => {
  const w = world([], '', {
    base: ['.github/workflows/ci.yml'],
    prep: (wt) => {
      fs.mkdirSync(path.join(wt, 'src'), { recursive: true });
      fs.renameSync(path.join(wt, '.github/workflows/ci.yml'), path.join(wt, 'src/ci.yml'));
    },
  });
  await run();
  assert.doesNotMatch(calls(), /pr merge/);
  assert.equal(task(w.name).fm.human_merge, '.github/workflows/ci.yml');
});

test('a protected file with a non-ASCII name is held', async () => {
  const w = world(['.github/workflows/é.yml']);
  await run();
  assert.doesNotMatch(calls(), /pr merge/);
  assert.equal(task(w.name).fm.human_merge, '.github/workflows/é.yml');
});

test('.gitattributes is protected by default', async () => {
  const w = world(['sub/.gitattributes']);
  await run();
  assert.doesNotMatch(calls(), /pr merge/);
  assert.equal(task(w.name).fm.human_merge, 'sub/.gitattributes');
});

test('the default protected paths cover the files that configure agents', async () => {
  const { DEFAULTS, AGENT_CONFIG_PATHS } = await import('@software-factory/core');
  const { globRe } = await import('../src/overlap.ts');
  const res = DEFAULTS.merge.protected_paths.map(globRe);
  for (const f of [
    '.claude/settings.json',
    '.mcp.json',
    'CLAUDE.md',
    'packages/x/CLAUDE.md',
    'CLAUDE.local.md',
    'packages/sf/rules/builder.md',
  ])
    assert.ok(
      res.some((r) => r.test(f)),
      f,
    );
  assert.ok(AGENT_CONFIG_PATHS.length >= 5);
});

test('an approved diff that changes agent configuration is held for a person, not merged', async () => {
  const w = world(['src/a.ts', '.claude/settings.json', 'CLAUDE.md']);
  await run();
  assert.doesNotMatch(calls(), /pr merge/);
  assert.match(calls(), /pr edit .*--add-label needs-human-merge/);
  assert.equal(task(w.name).fm.status, 'review');
  assert.equal(task(w.name).fm.review_verdict, 'approved');
  assert.equal(task(w.name).fm.human_merge, '.claude/settings.json, CLAUDE.md');
  assert.notEqual(task(w.name).fm.blocked_reason, 'agent_config');
});
