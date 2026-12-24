// Smoke test: the built engine (dist/dispatch.mjs) against a copy of the sample factory, without calling Claude.
// Run with `pnpm smoke` after `pnpm build`. It copies examples/factory/ into a temp workspace with a tiny local git
// repo as target, runs `dry-run`, then one `once` pass whose agent command (`workers.claude_command`) is a fake
// script that commits a file and sets the task to `review`. Deterministic, no network, no real `claude`.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const dispatch = path.resolve(here, '..', 'dist', 'dispatch.mjs');
const sample = path.resolve(here, '..', '..', '..', 'examples', 'factory');

const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failures.push(what);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const ws = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'sf-smoke-')));
const factory = path.join(ws, 'factory');
const target = path.join(ws, 'target');
const env = {
  ...process.env,
  FACTORY_CONTROL: factory,
  FACTORY_WORKSPACE: ws,
  GIT_AUTHOR_NAME: 'smoke',
  GIT_AUTHOR_EMAIL: 'smoke@example.invalid',
  GIT_COMMITTER_NAME: 'smoke',
  GIT_COMMITTER_EMAIL: 'smoke@example.invalid',
};
delete env.CLAUDE_PLUGIN_ROOT;
const git = (cwd, ...a) => execFileSync('git', a, { cwd, env, encoding: 'utf8' }).trim();
const run = (...a) =>
  spawnSync(process.execPath, [dispatch, ...a], {
    cwd: factory,
    env,
    encoding: 'utf8',
    timeout: 60e3,
  });

try {
  if (!fs.existsSync(dispatch)) throw new Error(`${dispatch} is missing: run pnpm build first`);

  // the sample factory, as is
  fs.cpSync(sample, factory, {
    recursive: true,
    filter: (s) => path.basename(s) !== '.dispatcher',
  });
  fs.mkdirSync(path.join(ws, '.repos'));

  const dry = run('dry-run');
  check(dry.status === 0, `dry-run exits 0 (got ${dry.status}${dry.status ? `: ${dry.stderr}` : ''})`);

  const lintRun = run('lint');
  check(
    lintRun.status === 0,
    `lint of the sample factory exits 0 (got ${lintRun.status}: ${lintRun.stdout}${lintRun.stderr})`,
  );

  for (const args of [
    ['lint', '--json'],
    ['doctor', '--json'],
    ['graph', '--json'],
    ['trace', 'NOTE-0001-scaffold', '--json'],
  ]) {
    const r = run(...args);
    let ok = true;
    try {
      JSON.parse(r.stdout);
    } catch {
      ok = false;
    }
    check(ok, `${args.join(' ')} prints pure JSON (got: ${r.stdout.slice(0, 120)}${r.stderr.slice(0, 120)})`);
  }

  // a tiny target repo and one smoke task; every sample task is closed so the pass touches only the smoke task
  git(ws, 'init', '-q', '-b', 'main', target);
  fs.writeFileSync(path.join(target, 'README.md'), 'target\n');
  git(target, 'add', '.');
  git(target, 'commit', '-q', '-m', 'init');
  for (const f of fs.globSync('projects/*/tasks/*.md', { cwd: factory })) {
    const p = path.join(factory, f);
    fs.writeFileSync(
      p,
      fs.readFileSync(p, 'utf8').replace(/^status: (todo|doing|review|blocked)\s*$/m, 'status: done'),
    );
  }
  const proj = path.join(factory, 'projects', 'smoke');
  fs.mkdirSync(path.join(proj, 'tasks'), { recursive: true });
  fs.writeFileSync(
    path.join(proj, 'project.md'),
    `---\nid: SMK\nstatus: active\npriority: high\nmerge: manual\nrepos: [${target}]\n---\n\n# smoke\n\n## Goal\nSmoke test.\n`,
  );
  const task = path.join(proj, 'tasks', 'SMK-0001-smoke.md');
  fs.writeFileSync(
    task,
    `---\nstatus: todo\nrepo: ${target}\ndepends_on: []\ntouches: []\nupdated: 2026-01-01 00:00\n---\n\n# Smoke\n\n## Goal\nAdd a file.\n\n## Log\n\n`,
  );

  const audit = path.join(proj, 'tasks', 'SMK-0002-audit.md');
  fs.writeFileSync(
    audit,
    `---\nstatus: todo\nrepo: ${target}\naudit: security\ndepends_on: []\ntouches: []\nupdated: 2026-01-01 00:00\n---\n\n# Audit\n\n## Goal\nAudit the target.\n\n## Log\n\n`,
  );

  const lensAudits = ['architecture', 'devops'].map((lens, i) => {
    const file = path.join(proj, 'tasks', `SMK-001${i + 1}-audit-${lens}.md`);
    fs.writeFileSync(
      file,
      `---\nstatus: todo\nrepo: ${target}\naudit: ${lens}\ndepends_on: []\ntouches: []\nupdated: 2026-01-01 00:00\n---\n\n# Audit ${lens}\n\n## Goal\nAudit the target (${lens}).\n\n## Log\n\n`,
    );
    return { lens, file };
  });

  // the fake agent: commits a file in its cwd (the worktree) and reports through sf-builder
  const fake = path.join(ws, 'fake-claude.mjs');
  fs.writeFileSync(
    fake,
    `#!${process.execPath}
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
let prompt = '';
process.stdin.on('data', (d) => (prompt += d));
process.stdin.on('end', async () => {
  const sh = (cmd, ...a) => execFileSync(cmd, a); // sf-* are on PATH, bound by FACTORY_*
  const done = () => console.log(JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: 'ok' }));
  const lensTask = /^SMK-001\\d-audit-/.test(process.env.FACTORY_TASK || '');
  if (/validate the findings/.test(prompt) && lensTask) {
    // architecture and devops: three findings (file with line, folder, whole repo), all confirmed
    for (const n of ['1', '2', '3']) sh('sf-reviewer', 'validate', '--finding', n, '--state', 'confirmed', '--reason', 'smoke confirmed ' + n);
    return done();
  }
  if (/validate the findings/.test(prompt)) {
    // the fake reviewer: confirms the first finding, cannot verify the second
    sh('sf-reviewer', 'validate', '--finding', '1', '--state', 'confirmed', '--reason', 'smoke confirmed');
    sh('sf-reviewer', 'validate', '--finding', '2', '--state', 'unverified', '--reason', 'smoke unverified');
    return done();
  }
  if (/sf-auditor result/.test(prompt) && lensTask) {
    // one finding per kind of location: file with line, folder, whole repo
    sh('sf-auditor', 'finding', '--severity', 'high', '--file', 'README.md', '--line', '1', '--evidence', 'smoke file', '--fix', 'fix file');
    sh('sf-auditor', 'finding', '--severity', 'medium', '--file', 'src/', '--evidence', 'smoke folder', '--fix', 'fix folder');
    sh('sf-auditor', 'finding', '--severity', 'low', '--file', '.', '--evidence', 'smoke repo', '--fix', 'fix repo');
    sh('sf-auditor', 'result', '--summary', 'fake audit done');
    return done();
  }
  if (/sf-auditor result/.test(prompt)) {
    // the fake auditor: reads only, reports two findings and a result
    for (const n of ['one', 'two'])
      sh('sf-auditor', 'finding', '--severity', 'high', '--file', 'README.md', '--line', '1', '--evidence', 'smoke ' + n, '--fix', 'fix ' + n);
    sh('sf-auditor', 'result', '--summary', 'fake audit done');
    return done();
  }
  const me = process.env.FACTORY_TASK;
  if (/^GH-/.test(me || '')) {
    // an imported issue has no repo: the result alone completes it
    execFileSync('sf-builder', ['result', '--summary', 'done: the imported issue was built by the fake agent']);
    fs.writeFileSync(${JSON.stringify(path.join(ws, 'imported-ran'))}, me);
    return done();
  }
  if (me === 'SMK-0003-frozen') await new Promise((r) => setTimeout(r, 4000)); // a builder that outlives the frozen-box gap
  if (me === 'SMK-0005-format') {
    // rework after a format-only CI failure: the task file must hold the formatter diff the engine wrote
    const file = fs.globSync('projects/*/tasks/' + me + '.md', { cwd: process.env.FACTORY_CONTROL })[0];
    const text = fs.readFileSync(process.env.FACTORY_CONTROL + '/' + file, 'utf8');
    if (/formatting-only failure/.test(text) && text.includes('+fn main() {}')) fs.writeFileSync(${JSON.stringify(path.join(ws, 'format-diff-seen'))}, '1');
  }
  fs.appendFileSync('smoke.txt', 'built by the fake agent\\n');
  execFileSync('git', ['add', 'smoke.txt']);
  execFileSync('git', ['commit', '-q', '-m', 'fake agent work']);
  // on PATH, bound by FACTORY_*; the summary has the sections a task with a repo requires
  execFileSync('sf-builder', ['result', '--summary', '-'], {
    input: '## What changed\\n- added smoke.txt\\n\\n## How it was checked\\n- the smoke test\\n',
  });
  fs.writeFileSync(${JSON.stringify(path.join(ws, 'fake-ran'))}, process.argv.slice(2).join(' '));
  done();
});
`,
  );
  fs.chmodSync(fake, 0o755);
  const cfgFile = path.join(factory, 'config.yml');
  fs.writeFileSync(
    cfgFile,
    fs
      .readFileSync(cfgFile, 'utf8')
      .replace(/^(\s*claude_command:)\s*\S+/m, `$1 ${fake}`)
      .replace(/^(\s*open_pr:)\s*\S+/m, '$1 false')
      .replace(/^(\s*scout:)\s*\S+/m, '$1 false'),
  );

  const mainHead = git(target, 'rev-parse', 'main');
  const once = run('once');
  check(once.status === 0, `once exits 0 (got ${once.status}${once.status ? `: ${once.stderr}` : ''})`);

  const status = () => fs.readFileSync(task, 'utf8').match(/^status: (.*)$/m)?.[1];
  const seen = new Set([status()]);
  for (let i = 0; i < 100 && status() !== 'review'; i++) {
    await sleep(200);
    run('once'); // the next pass applies what the agent reported through its journal
    seen.add(status());
  }
  check(seen.has('doing') || status() === 'review', 'task left todo for doing');
  check(status() === 'review', `task reached review (is ${status()})`);

  const wt = path.join(ws, '.worktrees', 'SMK-0001-smoke');
  check(fs.existsSync(path.join(wt, '.git')), `worktree is under the shared .worktrees/ (${wt})`);
  check(fs.existsSync(path.join(wt, 'smoke.txt')), 'fake agent wrote its file in the worktree');
  check(
    git(target, 'log', '--format=%s', 'task/SMK-0001-smoke').includes('fake agent work'),
    'fake agent commit is on the task branch',
  );
  check(fs.existsSync(path.join(ws, 'fake-ran')), 'the agent command was the fake one');

  // the audit task: auditor -> findings -> reviewer validates -> done
  const astatus = () => fs.readFileSync(audit, 'utf8').match(/^status: (.*)$/m)?.[1];
  for (let i = 0; i < 150 && astatus() !== 'done'; i++) {
    await sleep(200);
    run('once');
  }
  const atext = fs.readFileSync(audit, 'utf8');
  check(astatus() === 'done', `audit task reached done (is ${astatus()})`);
  check(/validation: confirmed - smoke confirmed/.test(atext), 'finding 1 is confirmed');
  check(/validation: unverified - smoke unverified/.test(atext), 'finding 2 is unverified');
  check(!/validation: pending/.test(atext), 'no finding is left pending');
  check(!/^(branch|pr):/m.test(atext), 'the audit task has no branch or pull request recorded');
  check(git(target, 'branch', '--list', 'task/SMK-0002*') === '', 'the audit task made no branch');
  check(!fs.existsSync(path.join(ws, '.worktrees', 'SMK-0002-audit')), 'the audit worktree is removed');
  check(git(target, 'rev-parse', 'main') === mainHead, 'the target main is unchanged');
  check(git(target, 'status', '--porcelain') === '', 'the target working tree is clean');
  check(status() === 'review', 'the builder task still sits in review');

  // the architecture and devops audits: three findings each, validated, done
  for (const { lens, file } of lensAudits) {
    const st = () => fs.readFileSync(file, 'utf8').match(/^status: (.*)$/m)?.[1];
    for (let i = 0; i < 150 && st() !== 'done'; i++) {
      await sleep(200);
      run('once');
    }
    const t = fs.readFileSync(file, 'utf8');
    check(st() === 'done', `${lens} audit task reached done (is ${st()})`);
    check(/README\.md:1/.test(t), `${lens}: a finding with a file and line`);
    check(/src\/ \(folder\)/.test(t), `${lens}: a finding on a folder`);
    check(/whole repo/.test(t), `${lens}: a whole-repo finding`);
    check(
      (t.match(/validation: confirmed/g) || []).length === 3 && !/validation: pending/.test(t),
      `${lens}: all findings validated`,
    );
  }

  // ---- recovery scenarios: the engine's three self-healing rules, with the fake agent and a fake `gh` ----
  const taskFile = (name) => path.join(proj, 'tasks', `${name}.md`);
  const field = (name, key) => fs.readFileSync(taskFile(name), 'utf8').match(new RegExp(`^${key}: (.*)$`, 'm'))?.[1];
  const field_of = (file, key) => fs.readFileSync(file, 'utf8').match(new RegExp(`^${key}: (.*)$`, 'm'))?.[1];
  const until = async (cond, tries = 300) => {
    for (let i = 0; i < tries && !cond(); i++) {
      await sleep(200);
      run('once');
    }
    return cond();
  };
  const seedBranch = (branch) => {
    git(target, 'checkout', '-q', '-b', branch, 'main');
    fs.writeFileSync(path.join(target, 'seed.txt'), `${branch}\n`);
    git(target, 'add', '.');
    git(target, 'commit', '-q', '-m', `seed ${branch}`);
    const tip = git(target, 'rev-parse', 'HEAD');
    git(target, 'checkout', '-q', 'main');
    return tip;
  };
  const newTask = (name, fm, title) =>
    fs.writeFileSync(
      taskFile(name),
      `---\n${fm}updated: 2026-01-01 00:00\n---\n\n# ${title}\n\n## Goal\n${title}.\n\n## Log\n\n`,
    );
  const HOUR = 3600e3;

  // 1. a frozen box: the box stops for 5 h while a builder runs (its limit is 4 h); the agent is not stopped
  newTask('SMK-0003-frozen', `status: todo\nrepo: ${target}\ndepends_on: []\ntouches: []\n`, 'Frozen box');
  const brec = path.join(ws, 'factory', '.dispatcher', 'builders', 'SMK-0003-frozen.json');
  run('once');
  check(await until(() => fs.existsSync(brec), 25), 'frozen box: the builder of SMK-0003 is running');
  const rec = JSON.parse(fs.readFileSync(brec, 'utf8'));
  rec.started -= 5 * HOUR; // as if it started 5 h ago, all of it inside the gap
  fs.writeFileSync(brec, JSON.stringify(rec));
  fs.writeFileSync(path.join(factory, '.dispatcher', 'last-pass.json'), JSON.stringify({ at: Date.now() - 5 * HOUR }));
  const frozenPass = run('once');
  check(/box frozen for/.test(frozenPass.stdout), 'frozen box: the pass notices the gap and says so');
  check(
    field('SMK-0003-frozen', 'status') !== 'blocked',
    'frozen box: the running builder is not stopped as timed out',
  );
  check(
    await until(() => field('SMK-0003-frozen', 'status') === 'review', 900),
    `frozen box: the builder finishes and the task reaches review (is ${field('SMK-0003-frozen', 'status')})`,
  );

  // 2. a task stuck in review after a rejection: nobody is working on it, the tip is the rejected commit
  const stuckTip = seedBranch('task/SMK-0004-stuck');
  newTask(
    'SMK-0004-stuck',
    `status: review\nrepo: ${target}\nbranch: task/SMK-0004-stuck\ndepends_on: []\ntouches: []\nreview_verdict: changes_requested\nreviewed_sha: ${stuckTip}\nrework_round: 0\n`,
    'Stuck review',
  );
  check(
    await until(() => field('SMK-0004-stuck', 'rework_round') === '1'),
    `stuck review: the rejected task goes back to rework (round ${field('SMK-0004-stuck', 'rework_round')})`,
  );
  check(
    await until(
      () =>
        field('SMK-0004-stuck', 'status') === 'review' &&
        git(target, 'log', '--format=%s', 'task/SMK-0004-stuck').includes('fake agent work'),
    ),
    `stuck review: the rework completes and the task is back in review (is ${field('SMK-0004-stuck', 'status')})`,
  );
  check(
    /recovered: the last review requested changes/.test(fs.readFileSync(taskFile('SMK-0004-stuck'), 'utf8')),
    'stuck review: the recovery is logged',
  );

  // 3. a format-only CI failure: the first rework round is free and the builder gets the formatter diff
  const fmtTip = seedBranch('task/SMK-0005-format');
  const bin = path.join(ws, 'bin');
  fs.mkdirSync(bin);
  const fakeGh = path.join(bin, 'gh');
  fs.writeFileSync(
    fakeGh,
    `#!${process.execPath}
const a = process.argv.slice(2);
require('node:fs').appendFileSync(${JSON.stringify(path.join(ws, 'gh-calls.log'))}, a.join(' ').replace(/\\n/g, ' ') + '\\n');
const out = (v) => process.stdout.write(typeof v === 'string' ? v : JSON.stringify(v));
const tip = () => require('node:child_process').execFileSync('git', ['rev-parse', 'task/SMK-0005-format'], { encoding: 'utf8' }).trim();
const red = () => tip() === ${JSON.stringify(fmtTip)};
const key = a.slice(0, 2).join(' ');
if (key === 'pr view')
  out({
    mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN', reviews: [], comments: [], labels: [], isDraft: false, state: 'OPEN', headRefOid: tip(),
    statusCheckRollup: red() ? [{ __typename: 'CheckRun', name: 'fmt', workflowName: 'CI', status: 'COMPLETED', conclusion: 'FAILURE', detailsUrl: 'https://github.com/smoke/target/actions/runs/77' }] : [],
  });
else if (key === 'run view' && a.includes('--log-failed'))
  out('fmt\\tcheck\\t2026-01-01T00:00:00Z Diff in src/main.rs:1:\\nfmt\\tcheck\\t2026-01-01T00:00:00Z -fn main(){}\\nfmt\\tcheck\\t2026-01-01T00:00:00Z +fn main() {}\\n');
else if (key === 'run view' && a.includes('attempt')) out({ attempt: 1 });
else if (key === 'run view') out({ jobs: [] });
else if (a[0] === 'api' && /\\/collaborators\\/[^/]+\\/permission/.test(a[1])) out(/alice/.test(a[1]) ? 'write' : 'read');
else if (a[0] === 'api' && /\\/issues\\?/.test(a.join(' '))) {
  const issue = (number, login, title, body) => ({ number, title, body, labels: [{ name: 'factory' }], state: 'open', html_url: 'https://github.com/smoke/target/issues/' + number, user: { login } });
  out('HTTP/2.0 200 OK\\nEtag: "smoke-1"\\n\\n' + JSON.stringify([
    issue(41, 'alice', 'Imported issue', 'Please build this.'),
    issue(42, 'mallory', 'Untrusted issue', 'Should be ignored.'),
  ]));
}
else if (a[0] === 'api' && /^(POST|DELETE)$/.test(a[a.indexOf('-X') + 1] || '')) out('');
else if (key === 'run list' || key === 'pr list') out([]);
else if (key === 'pr diff') out('src/main.rs\\n');
else if (['label create', 'pr edit', 'pr ready', 'pr comment'].includes(key)) out('');
else process.exit(1);
`,
  );
  fs.chmodSync(fakeGh, 0o755);
  env.PATH = `${bin}${path.delimiter}${env.PATH}`;
  // the failed jobs were already re-run once at this tip, so the next red result is read for what it is
  newTask(
    'SMK-0005-format',
    `status: review\nrepo: ${target}\nbranch: task/SMK-0005-format\npr: https://github.com/smoke/target/pull/9\nissue: https://github.com/smoke/target/issues/44\ndepends_on: []\ntouches: []\nreview_verdict: approved\nreviewed_sha: ${fmtTip}\nci_rerun_sha: ${fmtTip}\nci_rerun_at: 0\nci_round: 0\n`,
    'Format only',
  );
  check(
    await until(() => field('SMK-0005-format', 'ci_format_free') === '1'),
    `format CI: the red pull request goes back for a free round (ci_format_free ${field('SMK-0005-format', 'ci_format_free')})`,
  );
  check(
    field('SMK-0005-format', 'ci_round') === '0',
    `format CI: no CI round is counted (ci_round ${field('SMK-0005-format', 'ci_round')})`,
  );
  check(
    /formatting-only failure/.test(fs.readFileSync(taskFile('SMK-0005-format'), 'utf8')),
    'format CI: the review entry holds the formatter diff',
  );
  check(
    await until(() => fs.existsSync(path.join(ws, 'format-diff-seen')), 50),
    'format CI: the builder was started with the formatter diff in its task file',
  );

  // 3b. the tracker import: a fake gh lists a labelled issue by a collaborator and one by an outsider; only the
  //     first becomes a task, and it is built like any other task
  fs.writeFileSync(cfgFile, fs.readFileSync(cfgFile, 'utf8') + '\ntracker:\n  enabled: true\n');
  const imported = path.join(factory, 'tasks', 'GH-41.md');
  check(
    await until(() => fs.existsSync(imported) && field_of(imported, 'status') === 'done', 150),
    `tracker import: the labelled issue became a task and reached done (is ${fs.existsSync(imported) ? field_of(imported, 'status') : 'missing'})`,
  );
  check(fs.existsSync(path.join(ws, 'imported-ran')), 'tracker import: the fake agent built the imported task');
  check(
    /^issue: https:\/\/github\.com\/smoke\/target\/issues\/41$/m.test(fs.readFileSync(imported, 'utf8')),
    'tracker import: the task records its issue',
  );
  check(
    fs.globSync('**/GH-42*.md', { cwd: factory }).length === 0,
    'tracker import: no task file exists anywhere for the untrusted issue',
  );

  // 3c. the write-back: the fake gh recorded the label swap and the two comments on issue 41, never a close, and
  //     the pull request body of a task with that issue carries the Fixes line
  const logFile = path.join(ws, 'gh-calls.log');
  const ghCalls = () => (fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8').split('\n').filter(Boolean) : []);
  const forIssue = () => ghCalls().filter((c) => c.startsWith('api') && /issues\/41(\/|\s|$)/.test(c));
  const comments = () => forIssue().filter((c) => /-X POST repos\/smoke\/target\/issues\/41\/comments/.test(c));
  const linkComments = () =>
    ghCalls().filter((c) =>
      /-X POST repos\/smoke\/target\/issues\/44\/comments.*Pull request: https:\/\/github\.com\/smoke\/target\/pull\/9/.test(
        c,
      ),
    );
  check(
    await until(() => comments().length >= 1 && linkComments().length >= 1, 150),
    `tracker write-back: a result comment and a link comment were posted (${comments().length}, ${linkComments().length})`,
  );
  check(comments().length === 1 && linkComments().length === 1, 'tracker write-back: each comment was posted once');
  check(
    comments().some((c) => /the imported issue was built by the fake agent/.test(c)),
    'tracker write-back: the result comment carries the task result',
  );
  check(
    forIssue().some((c) => /-X POST repos\/smoke\/target\/issues\/41\/labels.*labels\[\]=factory:/.test(c)),
    'tracker write-back: a status label was added to the issue',
  );
  check(
    forIssue().some((c) => /-X DELETE repos\/smoke\/target\/issues\/41\/labels\/factory%3A/.test(c)),
    'tracker write-back: the previous status label was removed',
  );
  check(
    !ghCalls().some((c) => /issue close|-X PATCH|state=closed/.test(c)),
    'tracker write-back: the issue was never closed',
  );
  const { prText } = await import(path.resolve(here, '..', 'src', 'agents', 'publish.ts'));
  const pr = prText(
    { name: 'GH-41', file: imported, fm: { issue: 'https://github.com/smoke/target/issues/41' } },
    target,
  );
  check(
    /^Fixes https:\/\/github\.com\/smoke\/target\/issues\/41$/m.test(pr.body),
    'tracker write-back: the pull request body carries the Fixes line',
  );

  // 4. control sync: the factory folder is a git repo whose origin holds a diverged commit; the conflict is
  //    reported, the local edit survives, and status shows it
  const origin = path.join(ws, 'factory-origin.git');
  git(ws, 'init', '-q', '--bare', '-b', 'main', origin);
  fs.writeFileSync(path.join(factory, '.gitignore'), '.dispatcher/\n');
  git(factory, 'init', '-q', '-b', 'main');
  git(factory, 'add', '.gitignore', 'projects');
  git(factory, 'commit', '-q', '-m', 'factory');
  git(factory, 'remote', 'add', 'origin', origin);
  git(factory, 'push', '-q', 'origin', 'main');
  const other = path.join(ws, 'factory-other');
  git(ws, 'clone', '-q', origin, other);
  const projMd = path.join('projects', 'smoke', 'project.md');
  fs.writeFileSync(
    path.join(other, projMd),
    fs.readFileSync(path.join(other, projMd), 'utf8').replace('Smoke test.', 'Their goal.'),
  );
  git(other, 'commit', '-qam', 'diverged');
  git(other, 'push', '-q', 'origin', 'main');
  fs.writeFileSync(
    path.join(factory, projMd),
    fs.readFileSync(path.join(factory, projMd), 'utf8').replace('Smoke test.', 'My goal.'),
  );
  fs.writeFileSync(
    cfgFile,
    fs.readFileSync(cfgFile, 'utf8') +
      '\ncontrol_sync:\n  mode: push\n  interval_minutes: 1\n  paths: [projects/]\n  author_name: smoke\n  author_email: smoke@example.invalid\n',
  );
  const syncPass = run('once');
  check(
    /control sync: rebase onto origin\/main failed/.test(syncPass.stdout),
    `control sync: the conflict is reported (${syncPass.stdout.slice(-200)})`,
  );
  check(
    fs.readFileSync(path.join(factory, projMd), 'utf8').includes('My goal.'),
    'control sync: the local edit is kept',
  );
  check(git(factory, 'log', '-1', '--format=%s') === 'Sync factory files', 'control sync: the local commit is kept');
  check(
    git(factory, 'status', '--porcelain', '--', 'projects') === '',
    'control sync: no rebase or conflict left behind',
  );
  check(git(origin, 'log', '-1', '--format=%s', 'main') === 'diverged', 'control sync: nothing was forced onto origin');
  const st = run('status');
  check(
    /ERROR: factory folder not synced .*conflicts/.test(st.stdout),
    `control sync: status shows the conflict (${st.stdout.slice(0, 200)})`,
  );

  // 5. the gardener flow with a fake tool, a fake gardener agent and a fake pull request step (own process: the
  //    factory folder is read when the engine modules load)
  const garden = spawnSync(process.execPath, [path.join(here, 'smoke-gardener.mjs')], {
    env: { ...process.env, FACTORY_CONTROL: undefined, FACTORY_WORKSPACE: undefined },
    encoding: 'utf8',
    timeout: 120e3,
  });
  process.stdout.write(garden.stdout);
  check(garden.status === 0, `gardener flow with fakes exits 0 (got ${garden.status}: ${garden.stderr.slice(-300)})`);

  // 6. the Forgejo cycle against a fake Forgejo, with a GitHub repository in the same factory (own process: own factory)
  const forgejo = spawnSync(process.execPath, [path.join(here, 'smoke-forgejo.mjs')], {
    env: { ...process.env, FACTORY_CONTROL: undefined, FACTORY_WORKSPACE: undefined },
    encoding: 'utf8',
    timeout: 240e3,
  });
  process.stdout.write(forgejo.stdout);
  check(
    forgejo.status === 0,
    `forgejo cycle against a fake API exits 0 (got ${forgejo.status}: ${forgejo.stderr.slice(-300)})`,
  );
} catch (e) {
  check(false, e instanceof Error ? e.message : String(e));
} finally {
  if (process.env.SMOKE_KEEP) console.log(ws);
  else fs.rmSync(ws, { recursive: true, force: true });
}

if (failures.length) {
  console.error(`smoke test failed: ${failures.length} check(s)`);
  process.exit(1);
}
console.log('smoke test passed');
