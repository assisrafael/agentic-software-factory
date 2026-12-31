// The control folder is reached only through the role CLIs: deny rules before the fact, a read-only task file
// during a run, the shared per-role registry, and the revert backstop for everything else.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const control = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-cg-'));
process.env.FACTORY_CONTROL = control;
const lib = await import('../src/lib.ts');
const { runAgentCli } = await import('../src/agent-cli.ts');
const { runPlannerCli } = await import('../src/planner-cli.ts');
const { denyRules } = await import('../src/agents/guard.ts');
const { spawnClaude } = await import('../src/agents/run.ts');
const { ROLE_REGISTRY, ROLE_VERBS, ROLES } = await import('../src/journal.ts');
const { DEFAULTS } = await import('@software-factory/core');

const SHA = 'c'.repeat(40);
const tasks = path.join(control, 'projects', 'p', 'tasks');
fs.mkdirSync(tasks, { recursive: true });
fs.writeFileSync(
  path.join(control, 'projects', 'p', 'project.md'),
  '---\nstatus: active\nname: P\nid: P\n---\n\n# P\n',
);
let n = 0;
const mkTask = () => {
  const name = `P-020${++n}-t`;
  const file = path.join(tasks, `${name}.md`);
  fs.writeFileSync(
    file,
    `---\nstatus: doing\nrepo: .\ndepends_on: [P-0001]\nmerge: manual\nupdated: x\n---\n\n# T\n\n## Log\n\n- 2026-01-01 00:00 start\n`,
  );
  return { name, file };
};
const record = (kind: string, name: string, rec: Record<string, unknown>) => {
  fs.mkdirSync(path.join(lib.STATE, kind), { recursive: true });
  fs.writeFileSync(lib.recordFile(kind, name), JSON.stringify(rec));
};
const cli = (name: string, role: string, run: string, argv: string[]) =>
  runAgentCli([role, ...argv], {
    env: { FACTORY_TASK: name, FACTORY_ROLE: role, FACTORY_RUN: run, FACTORY_JOURNAL: lib.journalFile(name) },
    stdin: () => '',
  });

test('the registry lists the verbs of each role', async () => {
  assert.deepEqual(ROLE_REGISTRY.builder.journal, ['log', 'assumption', 'decision', 'result', 'blocked']);
  assert.deepEqual(ROLE_REGISTRY.reviewer.journal, ['log', 'finding', 'validate', 'verdict']);
  assert.deepEqual(ROLE_REGISTRY.resolver.journal, ['log', 'blocked']);
  assert.deepEqual(ROLE_REGISTRY.planner.direct, ['task add']);
  for (const r of ROLES) assert.deepEqual(ROLE_REGISTRY[r].journal, ROLE_VERBS[r]);
});

test('deny rules cover the control folder, the engine and the other roles CLIs, not the own CLI', async () => {
  const rules = denyRules(control, 'builder');
  const abs = (p: string) => `/${path.join(control, p)}`;
  for (const p of ['projects', 'tasks', 'config.yml', '.dispatcher']) {
    assert.ok(rules.includes(`Edit(${abs(p)})`), p);
    if (p !== 'config.yml') assert.ok(rules.includes(`Edit(${abs(p)}/**)`), p);
  }
  // claude rejects Write(...) and NotebookEdit(...) deny rules: only Edit rules are emitted
  assert.ok(!rules.some((r) => /^(Write|NotebookEdit)\(/.test(r)));
  assert.ok(rules.includes('Bash(node *dispatch.mjs*)'));
  assert.ok(rules.includes('Bash(sf-reviewer *)') && rules.includes('Bash(sf-planner:*)'));
  assert.ok(!rules.some((r) => r.startsWith('Bash(sf-builder')));
  assert.ok(denyRules(control, null).includes('Bash(sf-builder *)')); // a scout has no CLI
});

// A minimal matcher for the rule forms used: `Tool(pattern)` with `*` as a wildcard, and for Edit a path that
// is the directory itself or anything under it. Enough to show which commands and files a rule set reaches.
const denied = (rules: string[], tool: string, target: string): boolean =>
  rules.some((r) => {
    const m = /^(\w+)\((.*)\)$/.exec(r);
    if (!m || m[1] !== tool) return false;
    const pat = m[2] as string;
    if (tool === 'Edit') {
      const base = pat.replace(/^\//, '').replace(/\/\*\*$/, '');
      return target === base || target.startsWith(`${base}/`);
    }
    return new RegExp(`^${pat.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`).test(target);
  });

test('the rules reach another tasks file, project.md and the config, and the engine and other CLIs', async () => {
  const rules = denyRules(control, 'builder');
  for (const f of [
    path.join(control, 'projects', 'p', 'tasks', 'P-0999-other.md'),
    path.join(control, 'projects', 'p', 'project.md'),
    path.join(control, 'config.yml'),
    path.join(control, '.dispatcher', 'x.json'),
  ])
    assert.ok(denied(rules, 'Edit', f), f);
  assert.ok(!denied(rules, 'Edit', path.join(os.tmpdir(), 'elsewhere', 'file.ts')));
  assert.ok(denied(rules, 'Bash', 'node /opt/sf/dist/dispatch.mjs --once'));
  assert.ok(denied(rules, 'Bash', `node ${path.resolve(lib.ROOT)}/dist/view.mjs`));
  assert.ok(denied(rules, 'Bash', 'sf-reviewer verdict approved'));
  assert.ok(!denied(rules, 'Bash', 'sf-builder log "x"'));
});

test('git and file operations on dist files are not denied', async () => {
  const rules = denyRules(control, 'resolver');
  for (const cmd of [
    'git add packages/sf/dist/dispatch.mjs',
    'git checkout --ours packages/sf/dist/dispatch.mjs',
    'git diff packages/sf/dist/view.mjs',
    'cat packages/sf/dist/dispatch.mjs',
    'node packages/sf/dist/view.mjs',
    'pnpm build',
  ])
    assert.ok(!denied(rules, 'Bash', cmd), cmd);
});

test('every agent is started with the deny rules', async () => {
  const out = path.join(control, 'argv.txt');
  const fake = path.join(control, 'fake-claude');
  fs.writeFileSync(fake, `#!/bin/sh\nprintf '%s\\n' "$@" > ${out}.tmp\nmv ${out}.tmp ${out}\ncat > /dev/null\n`, {
    mode: 0o755,
  });
  const { name } = mkTask();
  const cfg = { ...DEFAULTS, workers: { ...DEFAULTS.workers, claude_command: fake } };
  spawnClaude({
    kind: 'builders',
    name,
    cwd: control,
    prompt: 'x',
    cfg,
    addDirs: [],
    logName: `${name}.log`,
    onError: (e) => assert.fail(String(e)),
  });
  for (let i = 0; i < 100 && !fs.existsSync(out); i++) await new Promise((r) => setTimeout(r, 50));
  const args = fs.readFileSync(out, 'utf8').split('\n');
  const i = args.indexOf('--disallowedTools');
  assert.ok(i >= 0);
  assert.match(args[i + 1] as string, /Bash\(sf-reviewer \*\)/);
  assert.match(args[i + 1] as string, /Edit\(\/.*projects\/\*\*\)/);
  // the task file is read-only while the run is recorded
  const file = lib.listTasks().find((t) => t.name === name)!.file;
  assert.equal(fs.statSync(file).mode & 0o222, 0);
  lib.removeRecord('builders', name); // the pass collecting a finished (or killed) agent
  assert.equal(fs.statSync(file).mode & 0o777, 0o644);
});

test('the factory can still write a locked task file, and a killed agent does not leave it locked', async () => {
  const { name, file } = mkTask();
  record('builders', name, { run: 'b1', pid: 1 });
  lib.snapshotTask(name);
  lib.lockTask(name);
  assert.equal(fs.statSync(file).mode & 0o222, 0);
  lib.appendLog(file, 'dispatcher wrote this');
  assert.match(fs.readFileSync(file, 'utf8'), /dispatcher wrote this/);
  assert.equal(fs.statSync(file).mode & 0o222, 0); // a write by rename keeps the mode
  lib.unlockIdleTasks(); // an agent record exists: stays locked
  assert.equal(fs.statSync(file).mode & 0o222, 0);
  fs.rmSync(lib.recordFile('builders', name)); // the record is gone without removeRecord (dispatcher killed)
  lib.unlockIdleTasks();
  assert.equal(fs.statSync(file).mode & 0o777, 0o644);
});

test('edits of control fields made outside the CLI are reverted and logged with the field and the agent', async () => {
  for (const [field, from, to] of [
    ['review_verdict', 'updated: x', 'review_verdict: approved\nupdated: x'],
    ['status', 'status: doing', 'status: done'],
    ['depends_on', 'depends_on: [P-0001]', 'depends_on: []'],
    ['merge', 'merge: manual', 'merge: auto'],
  ] as const) {
    const { name, file } = mkTask();
    record('reviewers', name, { run: 'r1', sha: SHA, pid: 1 });
    lib.snapshotTask(name);
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(from, to));
    const said: string[] = [];
    lib.restoreAgentEdits((m) => said.push(m));
    const t = fs.readFileSync(file, 'utf8');
    assert.ok(t.includes(from), field);
    assert.doesNotMatch(t, /review_verdict: approved/);
    assert.match(t, new RegExp(`reverted a direct edit of the task file by a reviewer \\(frontmatter: ${field}`));
    assert.match(said.join(), new RegExp(`by a reviewer \\(${field}`));
  }
});

test('journal entries outside the role registry are dropped', async () => {
  const { name, file } = mkTask();
  record('builders', name, { run: 'b9', pid: 1 });
  // a builder's CLI refuses verdict and the other roles' verbs
  assert.equal(cli(name, 'builder', 'b9', ['verdict', '--verdict', 'approved', '--sha', SHA]).code, 2);
  assert.equal(cli(name, 'builder', 'b9', ['finding', '--severity', 'nit', '--text', 'x']).code, 2);
  // a hand-written journal line claiming one is dropped by the consolidation
  fs.mkdirSync(path.dirname(lib.journalFile(name)), { recursive: true });
  fs.appendFileSync(
    lib.journalFile(name),
    `${JSON.stringify({ type: 'verdict', ts: 'x', run: 'b9', role: 'builder', verdict: 'approved', sha: SHA })}\n`,
  );
  lib.consolidateJournals(() => {});
  const t = fs.readFileSync(file, 'utf8');
  assert.doesNotMatch(t, /review_verdict/);
  assert.match(t, /journal: dropped 1 entry \(builder may not write verdict\)/);
});

test('control fields and other tasks cannot be named through a role CLI; the allowed verbs pass', async () => {
  const { name, file } = mkTask();
  record('builders', name, { run: 'b5', pid: 1 });
  for (const argv of [
    ['log', 'x', '--status', 'done'],
    ['log', 'x', '--review-verdict', 'approved'],
    ['log', 'x', '--depends-on', 'P-1'],
    ['log', 'x', '--merge', 'auto'],
  ])
    assert.equal(cli(name, 'builder', 'b5', argv).code, 2, argv.join(' '));
  // --task and --project cannot redirect a CLI to another task: the environment decides
  const r = cli(name, 'builder', 'b5', ['log', 'hello', '--task', 'P-9999-other']);
  assert.equal(r.code, 0);
  assert.match(r.out, /--task ignored/);
  assert.equal(cli(name, 'builder', 'b5', ['assumption', 'a']).code, 0);
  assert.equal(cli(name, 'builder', 'b5', ['blocked', '--reason', 'r']).code, 0);
  assert.equal(cli(name, 'builder', 'b5', ['result', '--summary', 's']).code, 0);
  lib.consolidateJournals(() => {});
  assert.match(fs.readFileSync(file, 'utf8'), /^status: review$/m);
  assert.match(fs.readFileSync(file, 'utf8'), /^depends_on: \[P-0001\]$/m);
  assert.ok(!fs.existsSync(path.join(tasks, 'P-9999-other.md')));
});

test('a planner can only add tasks to its own project, never edit one', async () => {
  const env = {
    FACTORY_TASK: 'p',
    FACTORY_ROLE: 'planner',
    FACTORY_RUN: 'pl1',
    FACTORY_JOURNAL: path.join(control, 'pj.jsonl'),
    FACTORY_CONTROL: control,
  };
  for (const argv of [
    ['task', 'edit'],
    ['task', 'delete'],
    ['result', '--summary', 's'],
  ])
    assert.equal(runPlannerCli(argv, { env, stdin: () => '' }).code, 2, argv.join(' '));
  assert.equal(runPlannerCli(['log', 'planning'], { env, stdin: () => '' }).code, 0);
});

test('a 444 snapshot can be refreshed and is not stale', async () => {
  const { name, file } = mkTask();
  record('builders', name, { pid: process.pid, started: Date.now(), run: 'r1' });
  lib.snapshotTask(name);
  fs.chmodSync(path.join(lib.SNAPSHOTS, `${name}.md`), 0o444);
  lib.setFields(file, { updated: 'y' });
  lib.setFields(file, { updated: 'z' });
  assert.equal(fs.readFileSync(path.join(lib.SNAPSHOTS, `${name}.md`), 'utf8'), fs.readFileSync(file, 'utf8'));
  const lines: string[] = [];
  lib.restoreAgentEdits((l) => lines.push(l));
  assert.deepEqual(lines, []);
  assert.match(fs.readFileSync(file, 'utf8'), /updated: z/);
  // independent of the uid (root ignores mode bits): the refreshed snapshot is a fresh 644 file
  assert.equal(fs.statSync(path.join(lib.SNAPSHOTS, `${name}.md`)).mode & 0o777, 0o644);
});

test('a failed snapshot refresh does not make restoreAgentEdits revert the factory write', (t) => {
  const { name, file } = mkTask();
  const hash = lib.snapshotTask(name);
  record('builders', name, { pid: process.pid, started: Date.now(), run: 'r1', snapHash: hash });
  const snap = path.join(lib.SNAPSHOTS, `${name}.md`);
  lib.setSnapshotSay(() => {});
  const real = fs.writeFileSync;
  const realRm = fs.rmSync;
  // the snapshot write fails whatever the uid (root ignores mode bits)
  const stub = t.mock.method(fs, 'writeFileSync', ((f: any, ...a: any[]) => {
    if (f === snap) throw Object.assign(new Error('EACCES'), { code: 'EACCES' });
    return (real as any)(f, ...a);
  }) as any);
  // the old snapshot stays in place (the removal fails too), as on a mount that denies the write
  const rm = t.mock.method(fs, 'rmSync', ((f: any, ...a: any[]) => {
    if (f === snap) throw Object.assign(new Error('EACCES'), { code: 'EACCES' });
    return (realRm as any)(f, ...a);
  }) as any);
  lib.setFields(file, { updated: 'FACTORY-WRITE' });
  rm.mock.restore();
  stub.mock.restore();
  const lines: string[] = [];
  lib.restoreAgentEdits((l) => lines.push(l));
  assert.deepEqual(lines, []);
  assert.match(fs.readFileSync(file, 'utf8'), /updated: FACTORY-WRITE/);
});

test('a snapshot failure inside spawnClaude leaves no child and no record', async () => {
  const { name } = mkTask();
  fs.mkdirSync(lib.SNAPSHOTS, { recursive: true });
  fs.mkdirSync(path.join(lib.SNAPSHOTS, `${name}.md`)); // a directory where the snapshot goes
  const marker = path.join(control, `${name}.ran`);
  const cmd = path.join(control, 'fake-claude.sh');
  fs.writeFileSync(cmd, `#!/bin/sh\ntouch ${marker}\n`, { mode: 0o755 });
  const cfg = { ...DEFAULTS, workers: { ...DEFAULTS.workers, claude_command: cmd } };
  assert.throws(() =>
    spawnClaude({
      kind: 'builders',
      name,
      cwd: control,
      prompt: 'x',
      cfg,
      addDirs: [],
      logName: `${name}.log`,
      onError: () => {},
    } as any),
  );
  assert.equal(lib.readRecord('builders', name), null);
  assert.equal(fs.existsSync(marker), false);
});

test('taskAgentAlive sees a live builder record', async () => {
  const { name } = mkTask();
  assert.equal(lib.taskAgentAlive(name), false);
  record('builders', name, { pid: process.pid, started: Date.now(), run: 'r1' });
  assert.equal(lib.taskAgentAlive(name), true);
});

test('a reviewer is not started while a builder record is live', async () => {
  const { execFileSync } = await import('node:child_process');
  const { startReviews } = await import('../src/agents/reviewer.ts');
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-cg-repo-'));
  const g = (...a: string[]) => execFileSync('git', ['-C', repo, ...a], { stdio: 'pipe' });
  g('init', '-q', '-b', 'main');
  g('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'x');
  g('branch', 'task/x');
  const { name, file } = mkTask();
  lib.setFields(file, { status: 'review', repo, branch: 'task/x', depends_on: '[]' });
  record('builders', name, { pid: process.pid, started: Date.now(), run: 'r1' });
  fs.rmSync(path.join(lib.STATE, 'reviewers'), { recursive: true, force: true });
  const lines: string[] = [];
  const cfg = { ...DEFAULTS, reviewer: { ...DEFAULTS.reviewer, enabled: true, max_parallel_reviewers: 2 } };
  await startReviews(cfg as any, (l) => lines.push(l), ((fn: () => void) => fn()) as any, false, { left: 5 });
  assert.equal(lib.readRecord('reviewers', name), null);
  assert.ok(!lines.some((l) => l.includes('starting reviewer')));
});

test('a task with a PR gets a reviewer only when ci_state is green', async () => {
  const { execFileSync } = await import('node:child_process');
  const { startReviews } = await import('../src/agents/reviewer.ts');
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-cg-ci-'));
  const g = (...a: string[]) => execFileSync('git', ['-C', repo, ...a], { stdio: 'pipe' });
  g('init', '-q', '-b', 'main');
  g('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'x');
  g('branch', 'task/x');
  const cfg = { ...DEFAULTS, reviewer: { ...DEFAULTS.reviewer, enabled: true, max_parallel_reviewers: 2 } };
  for (const [ci, pr, starts] of [
    [undefined, 'https://x/pull/1', false],
    ['pending', 'https://x/pull/1', false],
    ['red', 'https://x/pull/1', false],
    ['green', 'https://x/pull/1', true],
    [undefined, undefined, true],
  ] as const) {
    const { name, file } = mkTask();
    lib.setFields(file, { status: 'review', repo, branch: 'task/x', depends_on: '[]' });
    if (pr) lib.setFields(file, { pr });
    if (ci) lib.setFields(file, { ci_state: ci });
    fs.rmSync(path.join(lib.STATE, 'reviewers'), { recursive: true, force: true });
    const lines: string[] = [];
    await startReviews(cfg as any, (l) => lines.push(l), ((fn: () => void) => fn()) as any, false, { left: 5 });
    assert.equal(
      lines.some((l) => l.startsWith(`${name}: starting reviewer`)),
      starts,
      `ci=${ci} pr=${pr}: ${lines.join('|')}`,
    );
    fs.rmSync(path.join(lib.STATE, 'reviewers'), { recursive: true, force: true });
  }
});

test('a reviewer is not started while a dead builder record is kept (branch not yet published)', async () => {
  const { execFileSync } = await import('node:child_process');
  const { startReviews } = await import('../src/agents/reviewer.ts');
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-cg-dead-'));
  const g = (...a: string[]) => execFileSync('git', ['-C', repo, ...a], { stdio: 'pipe' });
  g('init', '-q', '-b', 'main');
  g('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'x');
  g('branch', 'task/x');
  const { name, file } = mkTask();
  lib.setFields(file, { status: 'review', repo, branch: 'task/x', depends_on: '[]' });
  record('builders', name, { pid: 2 ** 22 + 12345, started: Date.now(), run: 'r1' });
  fs.rmSync(path.join(lib.STATE, 'reviewers'), { recursive: true, force: true });
  const lines: string[] = [];
  const cfg = { ...DEFAULTS, reviewer: { ...DEFAULTS.reviewer, enabled: true, max_parallel_reviewers: 2 } };
  await startReviews(cfg as any, (l) => lines.push(l), ((fn: () => void) => fn()) as any, false, { left: 5 });
  assert.equal(lib.readRecord('reviewers', name), null);
  assert.ok(!lines.some((l) => l.includes('starting reviewer')));
});

test('each role has its own git and gh limits; none can push or merge', async () => {
  const { agentEnv } = await import('../src/agents/guard.ts');
  assert.equal(typeof agentEnv, 'function');
  for (const role of [...ROLES, null] as const) {
    const rules = denyRules(control, role);
    for (const cmd of [
      'git push origin HEAD',
      'git -C /w push',
      'gh pr merge 3',
      'gh pr review 3',
      'gh pr comment 3',
      'gh pr edit 3',
      'gh api repos/x/y',
    ])
      assert.ok(denied(rules, 'Bash', cmd), `${role}: ${cmd}`);
  }
  // builder and resolver: local git yes, gh no
  for (const role of ['builder', 'resolver'] as const) {
    const rules = denyRules(control, role);
    for (const cmd of ['git status', 'git diff', 'git add -A', 'git commit -m x', 'git branch x', 'git log'])
      assert.ok(!denied(rules, 'Bash', cmd), `${role}: ${cmd}`);
    for (const cmd of ['gh pr view 3', 'gh run view 1']) assert.ok(denied(rules, 'Bash', cmd), `${role}: ${cmd}`);
  }
  // reviewer, auditor, planner, scout: read-only git and gh
  for (const role of ['reviewer', 'auditor', 'planner', null] as const) {
    const rules = denyRules(control, role);
    for (const cmd of ['git diff', 'git log -3', 'git show HEAD', 'git status', 'gh pr view 3', 'gh pr diff 3'])
      assert.ok(!denied(rules, 'Bash', cmd), `${role}: ${cmd}`);
    for (const cmd of ['git add -A', 'git commit -m x', 'git reset --hard', 'git checkout main', 'git branch -D x'])
      assert.ok(denied(rules, 'Bash', cmd), `${role}: ${cmd}`);
  }
});

test('no role, the scout included, can run the Forgejo CLI', () => {
  for (const role of [...ROLES, null] as const) {
    const rules = denyRules(control, role);
    for (const cmd of ['fj', 'fj whoami', 'fj pr merge 3', 'fj -H forge.example repo view', 'fj auth add-key'])
      assert.ok(denied(rules, 'Bash', cmd), `${role}: ${cmd}`);
  }
});

test('agents get a filtered environment without token variables', async () => {
  const { agentEnv } = await import('../src/agents/guard.ts');
  const env = agentEnv({
    PATH: '/bin',
    HOME: '/h',
    GH_TOKEN: 'a',
    GITHUB_TOKEN: 'b',
    NPM_TOKEN: 'c',
    AWS_SECRET_ACCESS_KEY: 'd',
    ANTHROPIC_API_KEY: 'k',
    CLAUDE_CODE_FOO: '1',
    CLAUDE_SECRET_THING: 'x',
    LC_CTYPE: 'C',
  });
  assert.deepEqual(Object.keys(env).sort(), ['ANTHROPIC_API_KEY', 'CLAUDE_CODE_FOO', 'HOME', 'LC_CTYPE', 'PATH']);
});
