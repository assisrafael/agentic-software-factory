// Smoke test of the gardener flow with fakes only: a fake tool (`git grep FIXME`) reports findings, a fake gardener
// agent fixes them, the pull request step is a fake, and the flow ends with the directory marked done. It also
// covers a directory with nothing to fix and the idle-only start rule. No real agent, no network.
// Run by smoke.mjs (a child process, so the factory folder is set before the engine modules are imported); it
// can also be run alone: `node packages/sf/test/smoke-gardener.mjs`.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} gardener: ${what}`);
  if (!ok) failures.push(what);
};

const ws = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'sf-smoke-gardener-')));
process.env.FACTORY_CONTROL = path.join(ws, 'factory');
process.env.FACTORY_WORKSPACE = ws;
fs.mkdirSync(process.env.FACTORY_CONTROL, { recursive: true });
Object.assign(process.env, {
  GIT_AUTHOR_NAME: 'smoke',
  GIT_AUTHOR_EMAIL: 'smoke@example.invalid',
  GIT_COMMITTER_NAME: 'smoke',
  GIT_COMMITTER_EMAIL: 'smoke@example.invalid',
});

try {
  const src = (f) => import(new URL(`../src/${f}`, import.meta.url).href);
  const { DEFAULTS } = await import('@software-factory/core');
  const { gardenerMayStart } = await src('idle.ts');
  const { scanNext } = await src('gardener-scan.ts');
  const { loadState, saveState, stateFor, treeHash } = await src('gardener-state.ts');
  const { runManagedGardener } = await src('agents/gardener-lifecycle.ts');
  const { publishGardenerRun } = await src('agents/gardener-publish.ts');
  const { recordRunEnd, recordPrEnd } = await src('gardener-done.ts');
  const { taskStore, listTasks, WITH_GARDENER } = await src('lib.ts');

  const git = (cwd, ...a) => execFileSync('git', ['-C', cwd, ...a], { encoding: 'utf8' }).trim();
  const repo = path.join(ws, 'repo');
  const gardenerDir = path.join(ws, 'gardener');
  for (const [dir, text] of [
    ['docs', 'FIXME the agent will not fix this\n'], // findings, but the fake agent leaves them: nothing to fix
    ['lib', 'all good\n'], // the tool reports nothing
    ['src', 'FIXME rename this\n'], // findings the fake agent fixes
  ]) {
    fs.mkdirSync(path.join(repo, dir), { recursive: true });
    fs.writeFileSync(path.join(repo, dir, 'a.txt'), text);
  }
  git(ws, 'init', '-q', '-b', 'main', repo);
  git(repo, 'add', '.');
  git(repo, 'commit', '-q', '-m', 'init');

  const cfg = structuredClone(DEFAULTS);
  const tools = [
    {
      name: 'fixme',
      spec: {
        command: 'git grep -n FIXME',
        okExitCodes: [0, 1], // git grep exits 1 when it finds nothing
        format: { kind: 'regex', pattern: '^(?<file>[^:]+):(?<line>\\d+):(?<message>.*)$' },
      },
    },
  ];
  const scan = () =>
    scanNext({
      repoDir: repo,
      directories: ['docs', 'lib', 'src'],
      state: stateFor(gardenerDir, tools),
      tools,
      maxFiles: 50,
    });
  const save = (state) => saveState(gardenerDir, state);
  const open = () =>
    listTasks(WITH_GARDENER).filter((t) => t.source === 'gardener' && !['done', 'cancelled'].includes(t.fm.status));

  // idle-only rule: a start needs a free slot and nothing else going on
  const idleGate = { freeSlots: 1, readyTodo: 0, runningGardeners: 0, openGardenerPrs: 0 };
  check(gardenerMayStart(idleGate).start === true, 'an idle factory starts a run');
  for (const [name, busy, reason] of [
    ['a ready task', { readyTodo: 1 }, 'work-ready'],
    ['no free slot', { freeSlots: 0 }, 'no-slot'],
    ['a run in progress', { runningGardeners: 1 }, 'running'],
    ['an open gardener pull request', { openGardenerPrs: 1 }, 'pr-open'],
  ]) {
    const r = gardenerMayStart({ ...idleGate, ...busy });
    check(!r.start && r.reason === reason, `a busy factory (${name}) does not start a run`);
  }

  const agentFixing =
    (dir, name) =>
    async ({ cwd }) => {
      fs.writeFileSync(path.join(cwd, dir, 'a.txt'), 'fixed\n');
      git(cwd, 'add', '.');
      git(cwd, 'commit', '-q', '-m', `fix: FIXME in ${dir}/a.txt (fixme ${dir}/a.txt:1)`);
      return `${name}: fixed 1 finding`;
    };
  const doRun = (s, name, agent) =>
    runManagedGardener({
      repo,
      directory: s.directory,
      findings: s.findings,
      cfg,
      name,
      workspace: ws,
      stateDir: path.join(ws, 'state'),
      say: () => {},
      agent,
    });

  // 1. docs: the tool finds something, the fake agent changes nothing -> nothing to fix, hash stored
  let s = await scan();
  check(s.kind === 'findings' && s.directory === 'docs', 'the scan starts with the first due directory (docs)');
  let outcome = await doRun(s, 'garden-1', async () => 'nothing to do');
  check(outcome.kind === 'nothing', `a run that changes nothing ends as nothing to fix (is ${outcome.kind})`);
  const pub0 = await publishGardenerRun({
    outcome,
    repo,
    directory: 'docs',
    dirHash: 'x',
    findings: s.findings,
    cfg,
    workspace: ws,
  });
  check(pub0.kind === 'none' && open().length === 0, 'nothing to fix makes no task and no pull request');
  check(git(repo, 'branch', '--list', 'task/garden-1') === '', 'nothing to fix leaves no branch behind');
  save(s.state);
  check(
    await recordRunEnd({ outcome, repo, directory: 'docs', gardenerDir }),
    'the directory is stored as done when a run ends with nothing to fix',
  );
  check(loadState(gardenerDir).hashes.docs === (await treeHash(repo, 'docs')), 'the stored hash is the directory hash');

  // 2. lib: the tool reports nothing -> clean, hash stored, no run
  s = await scan();
  check(s.kind === 'clean' && s.directory === 'lib', 'a directory with no findings is clean and starts no run');
  save(s.state);
  check(!!loadState(gardenerDir).hashes.lib, 'a clean directory is stored as done');

  // 3. src: the tool finds something, the fake agent fixes it, a pull request is made
  s = await scan();
  check(s.kind === 'findings' && s.directory === 'src', 'the next due directory is src');
  check(
    s.findings.length === 1 && s.findings[0].file === 'src/a.txt' && s.findings[0].tool === 'fixme',
    'the fake tool reported the finding',
  );
  // the state of a scan with findings is not saved: the hash is stored when the pull request ends
  outcome = await doRun(s, 'garden-2', agentFixing('src', 'garden-2'));
  check(outcome.kind === 'committed', `the fake gardener fixed it and committed (is ${outcome.kind})`);
  const dirHash = await treeHash(repo, 'src');
  let prCalls = 0;
  const pub = await publishGardenerRun({
    outcome,
    repo,
    directory: 'src',
    dirHash,
    findings: s.findings,
    cfg,
    workspace: ws,
    publish: async (t, _cfg, store) => {
      prCalls++;
      store.setFields(t.file, { pr: 'https://example.test/smoke/pull/1' });
      return true;
    },
  });
  check(pub.kind === 'published' && prCalls === 1, 'a pull request is made for the change');
  check(pub.kind === 'published' && pub.pr === 'https://example.test/smoke/pull/1', 'the pull request is recorded');
  const rec = pub.kind === 'published' ? taskStore.read(pub.file, null, 'gardener') : null;
  check(
    rec?.fm.status === 'review' && rec.fm.branch === 'task/garden-2' && rec.fm.dir_hash === dirHash,
    'the gardener task is in review with its branch and directory hash',
  );
  check(
    git(repo, 'log', '--format=%s', 'task/garden-2').includes('fix: FIXME in src/a.txt'),
    'the fake gardener commit is on the branch',
  );
  check(
    loadState(gardenerDir).hashes.src === undefined,
    'the directory is not marked done while its pull request is open',
  );
  check(
    !gardenerMayStart({ ...idleGate, openGardenerPrs: open().length }).start,
    'with the pull request open the factory is busy and starts no run',
  );

  // 4. the pull request is merged: the directory is marked done and the gardener rests
  git(repo, 'merge', '-q', '--ff-only', 'task/garden-2');
  const st = await recordPrEnd({
    pr: 'https://example.test/smoke/pull/1',
    repo,
    directory: 'src',
    dirHash,
    gardenerDir,
    state: async () => 'merged',
  });
  check(st === 'merged', 'the merged pull request is seen as merged');
  check(
    loadState(gardenerDir).hashes.src === (await treeHash(repo, 'src')),
    'the flow ends with the directory marked done at its merged hash',
  );
  taskStore.setFields(pub.file, { status: 'done' });
  check(gardenerMayStart({ ...idleGate, openGardenerPrs: open().length }).start, 'the idle factory may start again');
  s = await scan();
  check(s.kind === 'rest', 'every directory is done: the gardener rests');
} catch (e) {
  check(false, e instanceof Error ? (e.stack ?? e.message) : String(e));
} finally {
  fs.rmSync(ws, { recursive: true, force: true });
}

if (failures.length) {
  console.error(`gardener smoke failed: ${failures.length} check(s)`);
  process.exit(1);
}
