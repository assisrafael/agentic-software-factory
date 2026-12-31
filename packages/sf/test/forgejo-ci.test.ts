// A red check on a fake Forgejo: one re-run of each failed job, then back to the builder with the job's log.
import { test, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { DEFAULTS } from '@software-factory/core';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-forgejo-ci-'));
const control = path.join(root, 'control');
const repo = path.join(root, 'repo');
const WEB = 'http://forgejo.invalid:3000';
const SHA = 'a'.repeat(40);

let statuses: any[] = [];
let reruns: number[] = [];
let logsDown = false;
let rerunsRefused = false;
const status = (job: number, name: string, state: string) =>
  statuses.push({
    id: statuses.length + 1,
    context: `CI / ${name} (pull_request)`,
    status: state,
    target_url: `/acme/demo/actions/runs/7/jobs/${job}`,
  });
const LOG = [
  '2026-12-23T10:00:00.1234567Z ##[error]early annotation',
  '2026-12-23T10:00:01.0000000Z \u001b[31mAssertionError: 1 != 2\u001b[0m',
  '2026-12-23T10:00:02.0000000Z Post job cleanup.',
  '2026-12-23T10:00:03.0000000Z git config --unset',
].join('\r\n');

const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? '', 'http://x');
  const route = url.pathname.replace('/api/v1/repos/acme/demo', '');
  const send = (data: unknown, code = 200) => {
    if (Array.isArray(data)) res.setHeader('x-total-count', String(data.length));
    res.writeHead(code).end(typeof data === 'string' ? data : JSON.stringify(data));
  };
  if (route === '/pulls/1')
    return send({ number: 1, state: 'open', mergeable: true, labels: [], head: { sha: SHA }, base: {} });
  if (route === `/commits/${SHA}/statuses`) return send(statuses);
  // the run's number in the link (7) is not its id (55)
  if (route === '/actions/runs' && url.searchParams.get('head_sha') === SHA)
    return send({ workflow_runs: [{ id: 55, index_in_repo: 7 }] });
  if (route === '/actions/runs/55/jobs')
    return send([
      { id: 70, name: 'lint' },
      { id: 71, name: 'test' },
      { id: 72, name: 'build' },
    ]);
  const job = /^\/actions\/jobs\/(\d+)(\/logs|\/rerun)?$/.exec(route);
  if (!job) return send({ message: 'not found' }, 404);
  if (job[2] === '/rerun' && req.method === 'POST') {
    if (rerunsRefused) return send({ message: 'job is still running' }, 400);
    reruns.push(Number(job[1]));
    return res.writeHead(204).end();
  }
  if (logsDown) return send({ message: 'gone' }, 404);
  if (job[2] === '/logs') return send(LOG);
  send({
    steps: [
      { name: 'Set up job', status: 'success' },
      { name: 'Run tests', status: 'failure' },
    ],
  });
});
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
const address = `127.0.0.1:${(server.address() as { port: number }).port}`;

const home = path.join(root, 'home');
fs.mkdirSync(path.join(home, 'data/forgejo-cli'), { recursive: true });
fs.writeFileSync(
  path.join(home, 'data/forgejo-cli/keys.json'),
  JSON.stringify({ hosts: { [address]: { token: 'made-up-token' } } }),
);
Object.assign(process.env, {
  FACTORY_CONTROL: control,
  FACTORY_WORKSPACE: root,
  HOME: home,
  XDG_DATA_HOME: path.join(home, 'data'),
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
});
for (const k of ['GIT_CONFIG_COUNT', 'NO_PROXY', 'HTTP_PROXY', 'http_proxy', 'ALL_PROXY', 'all_proxy'])
  delete process.env[k];

const tasks = path.join(control, 'projects/p/tasks');
fs.mkdirSync(tasks, { recursive: true });
fs.writeFileSync(path.join(control, 'config.yml'), `forge:\n  forgejo:\n    "http://${address}": "${WEB}"\n`);
fs.writeFileSync(path.join(control, 'projects/p/project.md'), '---\nid: P\nstatus: active\npriority: medium\n---\n');
execFileSync('git', ['init', '-q', '-b', 'task/t', repo]);
const git = (...a: string[]) =>
  execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' }).trim();
git('remote', 'add', 'origin', `http://${address}/acme/demo.git`);
git('commit', '-q', '--allow-empty', '-m', 'x');
const tip = git('rev-parse', 'HEAD');

const { forgeFor } = await import('../src/forge/index.ts');
const { classifyChecks } = await import('../src/ci.ts');
const { sendBackRed } = await import('../src/merge-ci.ts');
const { listTasks } = await import('../src/lib.ts');
const { loadConfig } = await import('../src/lib-config.ts');

after(() => {
  server.closeAllConnections();
  server.close();
  fs.rmSync(root, { recursive: true, force: true });
});

const cfg = () => {
  const c = structuredClone(DEFAULTS) as any;
  c.forge = loadConfig().forge;
  c.git.base_branch = 'main';
  c.recovery.ci_heal = { enabled: true, mode: 'auto', daily_limit: 3, max_reruns: 2 };
  return c;
};
const file = path.join(tasks, 'P-0001-t.md');
const reset = (fm = '') =>
  fs.writeFileSync(
    file,
    `---\nstatus: review\nrepo: ${repo}\nbranch: task/t\npr: ${WEB}/acme/demo/pulls/1\n${fm}---\n\n# t\n\n## Log\n\n## Result\n\n## Review\n`,
  );
const task = () => listTasks().find((t) => t.name === 'P-0001-t')!;
const text = () => fs.readFileSync(file, 'utf8');
const red = async () => classifyChecks((await forgeFor(repo).view(`${WEB}/acme/demo/pulls/1`)).statusCheckRollup);
const sendBack = async () => sendBackRed(task(), cfg(), await red(), tip, () => {});
const noHealing = () => {
  assert.doesNotMatch(text(), /CI verdict/);
  assert.equal(listTasks().length, 1);
};

beforeEach(() => {
  statuses = [];
  status(0, 'lint', 'success');
  status(1, 'test', 'failure');
  status(2, 'build', 'failure');
  reruns = [];
  logsDown = false;
  rerunsRefused = false;
});

test('the first red result re-runs each failed job, the second sends the task back with the log', async () => {
  reset();
  await sendBack();
  assert.deepEqual(reruns, [71, 72]);
  assert.equal(task().fm.status, 'review');
  assert.equal(task().fm.ci_round, undefined);

  status(1, 'test', 'failure');
  status(2, 'build', 'failure');
  reset(`ci_rerun_sha: ${tip}\nci_rerun_at: 0\n`);
  await sendBack();
  assert.deepEqual(reruns, [71, 72]);
  assert.equal(task().fm.status, 'todo');
  assert.equal(task().fm.ci_round, 1);
  assert.match(text(), /- check: CI \/ test\n {2}step: Run tests\n/);
  assert.ok(text().includes(`  url: ${WEB}/acme/demo/actions/runs/7/jobs/1\n`));
  assert.ok(text().includes('  log:\n  > ##[error]early annotation\n  > AssertionError: 1 != 2\n- check: CI / build'));
  assert.doesNotMatch(text(), /Post job cleanup|git config/);
  noHealing();
});

test('a log that cannot be read, and jobs that cannot be re-run, still send the task back', async () => {
  logsDown = true;
  rerunsRefused = true;
  reset();
  await sendBack();
  assert.equal(task().fm.status, 'todo');
  assert.equal(task().fm.ci_round, 1);
  assert.match(text(), /- check: CI \/ test\n {2}url: /);
  assert.doesNotMatch(text(), /log:/);
  noHealing();
});

test('at the CI limit the task is blocked with the reason', async () => {
  reset(`ci_round: ${DEFAULTS.ci.max_rounds}\nci_rerun_sha: ${tip}\nci_rerun_at: 0\n`);
  await sendBack();
  assert.equal(task().fm.status, 'blocked');
  assert.equal(task().fm.blocked_reason, 'ci_limit');
  assert.match(String(task().fm.blocked_detail), /ci\.max_rounds/);
  noHealing();
});
