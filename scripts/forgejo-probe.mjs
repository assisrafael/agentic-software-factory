#!/usr/bin/env node
// Checks the Forgejo behaviour that the API description cannot show and prints a Markdown report.
// Run with --help. A development tool of this repository: it is not part of the shipped plugin.
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs, promisify } from 'node:util';

const HELP = `Usage: node scripts/forgejo-probe.mjs --url <instance> --repo <owner/name> [options]

Reports how a Forgejo instance behaves. It only reads unless you pass --write.
It uses the login stored by \`fj --host <instance> auth add-token\` and never prints the token.

  --url <url>           instance address, for example http://10.10.10.101:3000
  --repo <owner/name>   repository to look at
  --write               also create throwaway branches, pull requests and a test workflow, after
                        you confirm the list by typing; everything it creates is removed afterwards
  --out <file>          also save the report to this file
  --keys <file>         fj login file (default: ~/.local/share/forgejo-cli/keys.json)
  --other-user <login>  user whose permission on the repository is asked for
  --runner-label <l>    label of an online runner for the test workflow (default: ubuntu-latest)
  --wait <seconds>      longest wait for Actions results (default: 300)
  --poll <seconds>      pause between two looks at Actions results (default: 5)

Save the report as projects/forgejo-support/api-check.md in the factory folder, for example:

  node scripts/forgejo-probe.mjs --url http://10.10.10.101:3000 --repo igor/pj-finance \\
    --out <factory folder>/projects/forgejo-support/api-check.md
`;

const POINTS = {
  methods: 'Allowed merge methods',
  refuseDraft: 'Refused merge: draft',
  refuseConflict: 'Refused merge: conflict',
  refuseOutdated: 'Refused merge: outdated head',
  refuseChecks: 'Refused merge: failing checks',
  wip: '"WIP:" title and draft state',
  statuses: 'Commit statuses written by Actions',
  checkout: 'actions/checkout and a command on the runner',
  jobLog: 'From a status to its job and log',
  rerun: 'Re-running a job',
  permission: "Another user's permission on the repository",
  reviews: 'Reviews',
  inline: 'Inline comments',
  labels: 'Labels',
  gitFetch: 'Git fetch over HTTP with the token',
  gitPush: 'Git push over HTTP with the token',
  ssh: 'SSH remotes on another host name',
};
const FINISHED = ['success', 'failure', 'error', 'skipped', 'warning'];
const WORKFLOW = 'sf-probe';

const secrets = [];
const scrub = (text) => secrets.reduce((out, secret) => out.replaceAll(secret, '[token]'), String(text));
const say = (text) => process.stderr.write(`${scrub(text)}\n`);
/** Text from the instance, kept on one line and short. */
const brief = (value, max = 300) => {
  const text = (typeof value === 'string' ? value : JSON.stringify(value ?? null))
    .replace(/\s+/g, ' ')
    .replaceAll('`', "'")
    .trim();
  return text.length > max ? `${text.slice(0, max)}…` : text;
};
const code = (value) => `\`${brief(value)}\``;
const pick = (object, keys) => Object.fromEntries(keys.map((key) => [key, object?.[key]]));
const answered = (res) => `HTTP ${res.status}${res.text ? ` ${code(res.text)}` : ' (empty body)'}`;

class Report {
  found = new Map(Object.keys(POINTS).map((id) => [id, []]));
  missing = new Map(Object.keys(POINTS).map((id) => [id, []]));
  left = [];
  add(id, line) {
    this.found.get(id).push(line);
  }
  skip(id, reason) {
    this.missing.get(id).push(reason);
  }
  has(id) {
    return this.found.get(id).length > 0;
  }
  render(header) {
    const out = ['# Forgejo API check', '', ...header.map((line) => `- ${line}`)];
    for (const [id, title] of Object.entries(POINTS)) {
      out.push('', `## ${title}`, '');
      const found = this.found.get(id);
      const missing = [...new Set(this.missing.get(id))];
      if (!found.length && !missing.length) missing.push('nothing on the instance showed it');
      out.push(...found.map((line) => `- ${line}`));
      out.push(...missing.map((reason) => `- Not checked: ${reason}`));
    }
    if (this.left.length) out.push('', '## Left behind', '', ...this.left.map((l) => `- ${l}`));
    return scrub(`${out.join('\n')}\n`);
  }
}

/** The token that fj stored for this instance. Host keys are `host[:port][/path]`, as fj writes them. */
function readToken(url, keysFile) {
  const home = os.homedir();
  const files = keysFile
    ? [keysFile]
    : [
        path.join(process.env.XDG_DATA_HOME || path.join(home, '.local/share'), 'forgejo-cli/keys.json'),
        path.join(home, 'Library/Application Support/forgejo-cli.forgejo-cli/keys.json'),
      ];
  const file = files.find((candidate) => fs.existsSync(candidate));
  const hint = `Run: fj --host ${url.href} auth add-token`;
  if (!file) throw new Error(`no fj login file at ${files[0]}. ${hint}`);
  let keys;
  try {
    keys = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    // The parser's message quotes the file, which holds tokens.
    throw new Error(`cannot read ${file} as JSON`);
  }
  const name = `${url.host}${url.pathname}`.replace(/\/$/, '');
  const login = keys.hosts?.[name] ?? keys.hosts?.[keys.aliases?.[name]];
  if (!login?.token) {
    const known = Object.keys(keys.hosts ?? {}).join(', ') || 'none';
    throw new Error(`no login for ${name} in ${file} (hosts there: ${known}). ${hint}`);
  }
  return login.token;
}

/** API client. Refuses every write until `writable` is set, and never follows a redirect. */
function client(base, token) {
  const api = {
    writable: false,
    async call(method, route, body) {
      if (method !== 'GET' && !api.writable) throw new Error(`refusing ${method} in read-only mode`);
      const res = await fetch(`${base}/api/v1${route}`, {
        method,
        redirect: 'manual',
        signal: AbortSignal.timeout(60_000),
        headers: {
          authorization: `token ${token}`,
          ...(body && { 'content-type': 'application/json' }),
        },
        body: body && JSON.stringify(body),
      });
      const text = scrub(await res.text());
      let data = null;
      try {
        data = JSON.parse(text);
      } catch {}
      return { status: res.status, ok: res.ok, text, data, headers: res.headers };
    },
    async get(route) {
      const res = await api.call('GET', route);
      if (!res.ok) throw new Error(`GET ${route} answered HTTP ${res.status} ${brief(res.text)}`);
      return res.data;
    },
    async send(method, route, body) {
      const res = await api.call(method, route, body);
      if (!res.ok) throw new Error(`${method} ${route} answered HTTP ${res.status} ${brief(res.text)}`);
      return res.data;
    },
  };
  return api;
}

/** Run one part of the check; a failure becomes the "not checked" reason of the points it covers. */
async function part(ctx, ids, run) {
  const had = new Map(ids.map((id) => [id, ctx.report.found.get(id).length]));
  try {
    ctx.signal.throwIfAborted();
    await run();
  } catch (error) {
    const reason = ctx.signal.aborted ? 'interrupted' : brief(scrub(error.message));
    for (const id of ids) if (ctx.report.found.get(id).length === had.get(id)) ctx.report.skip(id, reason);
  }
}

async function git(ctx, args, { auth = true, cwd } = {}) {
  const config = [
    ['credential.helper', ''],
    ['http.followRedirects', 'false'],
  ];
  if (auth) config.push([`http.${ctx.base}/.extraHeader`, `Authorization: Basic ${ctx.basic}`]);
  // Through the environment, so the token is in no process argument list and no file.
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_CONFIG_COUNT: `${config.length}` };
  config.forEach(([key, value], i) => {
    env[`GIT_CONFIG_KEY_${i}`] = key;
    env[`GIT_CONFIG_VALUE_${i}`] = value;
  });
  try {
    const { stdout } = await promisify(execFile)('git', args, { cwd, env, timeout: 60_000 });
    return { ok: true, out: scrub(stdout) };
  } catch (error) {
    return { ok: false, out: brief(scrub(error.stderr || error.message)) };
  }
}

async function readRepo(ctx) {
  const { report, repo } = ctx;
  const allowed = Object.entries(repo)
    .filter(([key]) => key.startsWith('allow_') && /merge|rebase|squash/.test(key))
    .map(([key, value]) => `${key}=${value}`);
  report.add('methods', `Repository settings: ${code(allowed.join(', '))}`);
  report.add('methods', `Default method: ${code(repo.default_merge_style)}`);

  report.add('ssh', `The instance advertises clone_url ${code(repo.clone_url)}`);
  report.add('ssh', `The instance advertises ssh_url ${code(repo.ssh_url)}`);

  const remote = `${ctx.base}/${ctx.slug}.git`;
  const signed = await git(ctx, ['ls-remote', remote]);
  report.add('gitFetch', `ls-remote with the token: ${signed.ok ? 'works' : code(signed.out)}`);
  const anonymous = await git(ctx, ['ls-remote', remote], { auth: false });
  report.add('gitFetch', `ls-remote without the token: ${anonymous.ok ? 'works' : 'refused'}`);
  ctx.fetchWorks = signed.ok;
}

async function readPermission(ctx, me) {
  const { api, report, route } = ctx;
  let other = ctx.options['other-user'];
  if (!other) {
    const seen = [];
    for (const list of [`${route}/collaborators`, `${route}/pulls?state=all&limit=50`]) {
      const res = await api.call('GET', list);
      if (res.ok) seen.push(...res.data.map((item) => item.user?.login ?? item.login));
    }
    other = [...seen, ctx.repo.owner?.login].find((login) => login && login !== me.login);
  }
  if (!other) {
    report.skip('permission', 'no other user is known on the repository; pass --other-user <login>');
    return;
  }
  const res = await api.call('GET', `${route}/collaborators/${encodeURIComponent(other)}/permission`);
  const shown = res.ok ? `HTTP ${res.status} ${code(pick(res.data, ['permission', 'role_name']))}` : answered(res);
  report.add('permission', `Asked for ${code(other)}: ${shown}`);
}

/** Reviews, inline comments and labels of one pull request. */
async function describePull(ctx, number) {
  const { api, report, route } = ctx;
  const pull = await api.get(`${route}/pulls/${number}`);
  if (pull.labels?.length && !report.has('labels')) {
    const labels = pull.labels.map((label) => pick(label, ['id', 'name', 'color', 'exclusive']));
    report.add('labels', `Labels of #${number}: ${code(labels)}`);
  }
  for (const review of await api.get(`${route}/pulls/${number}/reviews`)) {
    const shown = pick(review, [
      'id',
      'state',
      'commit_id',
      'submitted_at',
      'updated_at',
      'stale',
      'official',
      'dismissed',
      'comments_count',
    ]);
    shown.user = review.user?.login;
    if (report.found.get('reviews').length < 5) report.add('reviews', `Review on #${number}: ${code(shown)}`);
    if (report.has('inline') || !review.comments_count) continue;
    const [comment] = await api.get(`${route}/pulls/${number}/reviews/${review.id}/comments`);
    if (!comment) continue;
    const fields = pick(comment, [
      'id',
      'pull_request_review_id',
      'path',
      'position',
      'original_position',
      'commit_id',
      'original_commit_id',
      'created_at',
      'updated_at',
    ]);
    fields.resolver = comment.resolver?.login ?? null;
    report.add('inline', `Comment on #${number}: ${code(fields)}`);
  }
}

async function readPulls(ctx) {
  const { api, report, route } = ctx;
  const pulls = await api.get(`${route}/pulls?state=all&sort=recentupdate&limit=20`);
  const wip = pulls.find((pull) => /^\s*(\[wip\]|wip:)/i.test(pull.title));
  if (wip) report.add('wip', `#${wip.number} has a WIP title and reports draft=${code(wip.draft)}`);
  else report.skip('wip', 'no existing pull request has a "WIP:" title');
  for (const pull of pulls) await describePull(ctx, pull.number);
  for (const id of ['reviews', 'inline', 'labels'])
    if (!report.has(id)) report.skip(id, 'none found on the latest 20 pull requests');
  return pulls;
}

/** Find the run and job a status links to. Built from ids only: returned URLs are never fetched. */
async function jobOfStatus(ctx, sha, status) {
  const match = /\/actions\/runs\/(\d+)(?:\/jobs\/(\d+))?/.exec(status.target_url ?? '');
  if (!match) throw new Error(`the status link ${brief(status.target_url)} names no Actions run`);
  const number = Number(match[1]);
  const list = await ctx.api.get(`${ctx.route}/actions/runs?head_sha=${sha}&limit=50`);
  const runs = list.workflow_runs ?? [];
  const byIndex = runs.find((run) => run.index_in_repo === number);
  const run = byIndex ?? runs.find((candidate) => candidate.id === number);
  if (!run) throw new Error(`no run of commit ${sha} matches the number ${number} in the link`);
  const jobs = await ctx.api.get(`${ctx.route}/actions/runs/${run.id}/jobs`);
  const byName = jobs.find((job) => status.context.includes(`/ ${job.name} (`));
  const job = byName ?? jobs[Number(match[2])];
  if (!job) throw new Error(`run ${run.id} has no job that matches ${brief(status.context)}`);
  const how =
    `link ${code(status.target_url)} -> number ${number} is the run's ` +
    `${byIndex ? 'index_in_repo' : 'id'} (run id ${run.id}); job id ${job.id} matched by ` +
    `${byName ? `name (position in the job list: ${jobs.indexOf(job)}, in the link: ${match[2]})` : 'position'}`;
  return { run, job, how };
}

async function jobLog(ctx, job, attempt) {
  const query = attempt ? `?attempt=${attempt}` : '';
  return ctx.api.call('GET', `${ctx.route}/actions/jobs/${job.id}/logs${query}`);
}

const latestByContext = (rows) => {
  const latest = new Map();
  for (const row of [...rows].sort((a, b) => a.id - b.id)) latest.set(row.context, row);
  return latest;
};
const statusLine = (row) =>
  code({
    ...pick(row, ['id', 'context', 'status', 'description', 'target_url']),
    created_at: row.created_at,
  });

/** Statuses that are already there, on the default branch and the latest pull requests. */
async function readStatuses(ctx, pulls) {
  const { api, report, route, repo } = ctx;
  const branch = await api.get(`${route}/branches/${encodeURIComponent(repo.default_branch)}`);
  const shas = [branch.commit.id, ...pulls.slice(0, 5).map((pull) => pull.head.sha)];
  for (const sha of shas) {
    const rows = await api.get(`${route}/statuses/${sha}?limit=50`);
    if (!rows.length) continue;
    report.add('statuses', `On existing commit ${code(sha)}:`);
    for (const row of latestByContext(rows).values()) report.add('statuses', statusLine(row));
    await part(ctx, ['jobLog'], async () => {
      const { job, how } = await jobOfStatus(ctx, sha, rows[0]);
      report.add('jobLog', how);
      const log = await jobLog(ctx, job);
      // The content of the repository's own logs is not copied into the report.
      report.add('jobLog', `Log request: HTTP ${log.status}, ${log.text.length} characters`);
    });
    return;
  }
  report.skip('statuses', 'no commit status on the default branch or the latest pull requests');
  report.skip('jobLog', 'no existing commit status to start from');
}

function plan(ctx) {
  const { prefix } = ctx;
  return [
    `branches ${prefix}-base, ${prefix}-head, ${prefix}-conflict (from ${ctx.repo.default_branch}) and ${prefix}-git`,
    `commits on the first three, with a test workflow (one passing job, one failing job) on runner label ${ctx.options['runner-label']}`,
    `two pull requests into ${prefix}-base, with one review, one inline comment and a label ${prefix}`,
    `a branch protection rule for ${prefix}-base only`,
    'Actions runs for these commits, including one re-run of the failing job',
    'merge attempts into the throwaway base branch only (one may succeed)',
  ];
}

async function confirm(ctx) {
  say(`\nThis will create in ${ctx.slug} on ${ctx.base}:`);
  for (const item of plan(ctx)) say(`  - ${item}`);
  say('Workflows of the repository that react to these branches or pull requests will run too.');
  say(`The default branch is not touched. Everything above is removed at the end.`);
  const phrase = `create in ${ctx.slug}`;
  say(`Type "${phrase}" to continue:`);
  const lines = readline.createInterface({ input: process.stdin });
  const answer = await new Promise((resolve) => {
    lines.once('line', resolve);
    lines.once('close', () => resolve(''));
  });
  lines.close();
  return answer.trim() === phrase;
}

/** Every branch that is written to goes through here, so a slip cannot reach the default branch. */
function own(ctx, branch) {
  if (!branch.startsWith(`${ctx.prefix}-`)) throw new Error(`not a throwaway branch: ${branch}`);
  return branch;
}

async function newBranch(ctx, name, from) {
  await ctx.api.send('POST', `${ctx.route}/branches`, {
    new_branch_name: own(ctx, name),
    old_branch_name: from,
  });
}

/** Write files in one commit on a throwaway branch; returns the new commit sha. */
async function commit(ctx, branch, message, files) {
  const operations = [];
  for (const [file, content] of Object.entries(files)) {
    const existing = await ctx.api.call('GET', `${ctx.route}/contents/${file}?ref=${encodeURIComponent(branch)}`);
    operations.push({
      path: file,
      content: Buffer.from(content).toString('base64'),
      operation: existing.ok ? 'update' : 'create',
      ...(existing.ok && { sha: existing.data.sha }),
    });
  }
  const done = await ctx.api.send('POST', `${ctx.route}/contents`, {
    branch: own(ctx, branch),
    message,
    files: operations,
  });
  ctx.shas.add(done.commit.sha);
  return done.commit.sha;
}

async function workflowDir(ctx) {
  // Forgejo reads only the first of these folders that exists, so use that one.
  for (const dir of ['.forgejo/workflows', '.gitea/workflows', '.github/workflows']) {
    const res = await ctx.api.call('GET', `${ctx.route}/contents/${dir}`);
    if (res.ok) return dir;
  }
  return '.forgejo/workflows';
}

const workflow = (label) => `name: ${WORKFLOW}
on: [pull_request]
jobs:
  pass:
    runs-on: ${label}
    steps:
      - uses: actions/checkout@v4
      - run: git log -1 --oneline
  fail:
    runs-on: ${label}
    steps:
      - run: exit 1
`;

async function prepare(ctx) {
  const { prefix, repo } = ctx;
  const base = `${prefix}-base`;
  const head = `${prefix}-head`;
  const conflict = `${prefix}-conflict`;
  const shared = `${prefix}-shared.txt`;
  await newBranch(ctx, base, repo.default_branch);
  const start = await commit(ctx, base, 'sf-probe: set up [skip ci]', {
    [`${await workflowDir(ctx)}/${prefix}.yml`]: workflow(ctx.options['runner-label']),
    [shared]: 'start\n',
  });
  await newBranch(ctx, head, base);
  await newBranch(ctx, conflict, base);
  const headSha = await commit(ctx, head, 'sf-probe: change', {
    [`${prefix}-head.txt`]: 'one line\n',
  });
  await commit(ctx, conflict, 'sf-probe: conflicting change [skip ci]', { [shared]: 'theirs\n' });
  // The base moves on: the head branch is now behind and the other one conflicts.
  await commit(ctx, base, 'sf-probe: move the base [skip ci]', { [shared]: 'ours\n' });
  return { base, head, conflict, headSha, oldSha: start };
}

/** Try to merge a throwaway pull request and record the answer. */
async function tryMerge(ctx, id, pull, label, body = {}) {
  const current = await ctx.api.get(`${ctx.route}/pulls/${pull.number}`);
  own(ctx, current.base.ref);
  if (current.state !== 'open') {
    ctx.report.skip(id, `#${pull.number} was no longer open (an earlier attempt merged it)`);
    return;
  }
  const res = await ctx.api.call('POST', `${ctx.route}/pulls/${pull.number}/merge`, {
    Do: 'merge',
    ...body,
  });
  const after = await ctx.api.get(`${ctx.route}/pulls/${pull.number}`);
  const outcome = after.merged ? 'NOT refused, it merged' : 'refused';
  const state = pick(current, ['mergeable', 'draft']);
  ctx.report.add(id, `${label}: ${outcome}: ${answered(res)}; pull request before: ${code(state)}`);
}

async function openPull(ctx, head, base, title) {
  return ctx.api.send('POST', `${ctx.route}/pulls`, {
    head: own(ctx, head),
    base: own(ctx, base),
    title,
    body: 'Throwaway pull request of scripts/forgejo-probe.mjs.',
  });
}

/** Poll the statuses of a commit until `done(rows)` or the time is up, noting every change. */
async function watch(ctx, sha, done, seen = new Set()) {
  const started = Date.now();
  const timeline = [];
  for (;;) {
    const rows = await ctx.api.get(`${ctx.route}/statuses/${sha}?limit=50`);
    const seconds = Math.round((Date.now() - started) / 1000);
    for (const row of [...rows].sort((a, b) => a.id - b.id)) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      timeline.push(`after ${seconds} s: ${statusLine(row)}`);
    }
    const complete = done(rows);
    if (complete || Date.now() - started >= ctx.options.wait * 1000) return { rows, timeline, complete };
    await sleep(ctx.options.poll * 1000, undefined, { signal: ctx.signal });
  }
}

const probeStatuses = (rows) =>
  [...latestByContext(rows).values()].filter((row) => row.context.startsWith(`${WORKFLOW} /`));
const probeFinished = (rows) => {
  const mine = probeStatuses(rows);
  return mine.length >= 2 && mine.every((row) => FINISHED.includes(row.status));
};

async function checkActions(ctx, sha) {
  const { api, report, route } = ctx;
  const runners = await api.call('GET', `${route}/actions/runners?visible=true`);
  const shown = runners.ok
    ? code(runners.data.map((runner) => pick(runner, ['name', 'status', 'labels'])))
    : answered(runners);
  report.add('statuses', `Runners visible to the repository: ${shown}`);

  const { rows, timeline, complete } = await watch(ctx, sha, probeFinished);
  for (const line of timeline) report.add('statuses', line);
  const combined = await api.get(`${route}/commits/${sha}/status`);
  report.add('statuses', `Combined state of the commit: ${code(combined.state)}`);
  const mine = probeStatuses(rows);
  const waited = `the test jobs did not both finish within ${ctx.options.wait} s (is a runner with label ${ctx.options['runner-label']} online?)`;
  if (!complete) report.skip('statuses', waited);

  const jobs = {};
  for (const name of ['pass', 'fail']) {
    const status = mine.find((row) => row.context.includes(`/ ${name} (`));
    if (!status || !FINISHED.includes(status.status)) continue;
    await part(ctx, ['jobLog'], async () => {
      const found = await jobOfStatus(ctx, sha, status);
      jobs[name] = found.job;
      report.add('jobLog', `${name}: ${found.how}`);
      const detail = await api.get(`${route}/actions/jobs/${found.job.id}`);
      report.add(
        'jobLog',
        `${name}: job ${code(pick(detail, ['status', 'attempt', 'task_id']))}, steps ${code(
          (detail.steps ?? []).map((step) => `${step.number} ${step.name}: ${step.status}`),
        )}`,
      );
      const log = await jobLog(ctx, found.job);
      const type = log.headers.get('content-type');
      report.add('jobLog', `${name}: log HTTP ${log.status}, ${code(type)}`);
      if (name !== 'pass') return;
      const line = log.text.split('\n').find((text) => /\b[0-9a-f]{7,40} sf-probe:/.test(text));
      report.add(
        'checkout',
        `The job ended as ${code(status.status)}; output of git log: ${line ? code(line) : 'not found in the log'}`,
      );
    });
  }
  if (!jobs.pass) report.skip('checkout', complete ? 'the passing job was not found' : waited);
  if (!jobs.fail) report.skip('jobLog', 'the failing job was not reached');
  return { rows, job: jobs.fail, complete };
}

async function checkRerun(ctx, sha, { rows, job }) {
  const { api, report, route } = ctx;
  if (!job) {
    report.skip('rerun', 'the failing job did not finish, so there was nothing to re-run');
    return;
  }
  const before = new Set(rows.map((row) => row.id));
  const rerun = () => api.call('POST', `${route}/actions/jobs/${job.id}/rerun`);
  const first = await rerun();
  report.add('rerun', `Re-run of the finished failing job: ${answered(first)}`);
  if (!first.ok) return;
  report.add('rerun', `A second request right after: ${answered(await rerun())}`);
  const finished = (now) =>
    probeStatuses(now).some(
      (row) => row.context.includes('/ fail (') && !before.has(row.id) && row.status === 'failure',
    );
  const after = await watch(ctx, sha, finished, new Set(before));
  const added = after.timeline;
  if (!after.complete) report.add('rerun', `No new failure status appeared within ${ctx.options.wait} s`);
  report.add('rerun', `Statuses added by the re-run: ${added.length}; old ones stay listed`);
  for (const line of added) report.add('rerun', line);
  const jobs = await api.get(`${route}/actions/runs/${job.run_id}/jobs`);
  const list = jobs.map((item) => pick(item, ['id', 'name', 'attempt', 'status', 'task_id']));
  report.add('rerun', `Jobs of the run afterwards (job id before: ${job.id}): ${code(list)}`);
  const old = await jobLog(ctx, job, 1);
  report.add('rerun', `Log of attempt 1 afterwards: HTTP ${old.status}`);
}

async function checkReview(ctx, pull, sha) {
  const { api, report, route, prefix } = ctx;
  await part(ctx, ['labels'], async () => {
    const label = await api.send('POST', `${route}/labels`, { name: prefix, color: '#888888' });
    ctx.labelId = label.id;
    const res = await api.call('POST', `${route}/issues/${pull.number}/labels`, {
      labels: [label.id],
    });
    const shown = (res.data ?? []).map?.((item) => pick(item, ['id', 'name', 'color']));
    report.add('labels', `Adding label id ${label.id}: HTTP ${res.status} ${code(shown)}`);
  });
  await part(ctx, ['reviews', 'inline'], async () => {
    await api.send('POST', `${route}/pulls/${pull.number}/reviews`, {
      event: 'COMMENT',
      body: 'sf-probe review',
      commit_id: sha,
      comments: [{ path: `${prefix}-head.txt`, new_position: 1, body: 'sf-probe inline comment' }],
    });
    // Show the review just made, not the older ones the read-only pass listed.
    for (const id of ['reviews', 'inline']) report.found.set(id, []);
    await describePull(ctx, pull.number);
  });
}

async function checkMerges(ctx, pull, { base, head, conflict, headSha, oldSha }, actions) {
  const { api, report, route } = ctx;
  await part(ctx, ['refuseOutdated'], () =>
    tryMerge(ctx, 'refuseOutdated', pull, 'head_commit_id is not the head any more', {
      head_commit_id: oldSha,
    }),
  );
  await part(ctx, ['refuseChecks', 'refuseOutdated'], async () => {
    const rule = {
      apply_to_admins: true,
      enable_push: true,
      enable_status_check: true,
      status_check_contexts: ['*'],
    };
    await api.send('POST', `${route}/branch_protections`, { rule_name: own(ctx, base), ...rule });
    const failed = probeStatuses(actions.rows).some((row) => row.status === 'failure');
    const label = `base requires all checks, ${failed ? 'one failed' : 'checks not finished'}`;
    await tryMerge(ctx, 'refuseChecks', pull, label, { head_commit_id: headSha });
    await api.send('PATCH', `${route}/branch_protections/${encodeURIComponent(base)}`, {
      enable_status_check: false,
      block_on_outdated_branch: true,
    });
    await tryMerge(ctx, 'refuseOutdated', pull, `${head} is behind a base that forbids it`);
  });
  await part(ctx, ['refuseConflict'], async () => {
    const other = await openPull(ctx, conflict, base, 'sf-probe: conflicting');
    for (let i = 0; i < 10; i++) {
      if ((await api.get(`${route}/pulls/${other.number}`)).mergeable === false) break;
      await sleep(ctx.options.poll * 1000, undefined, { signal: ctx.signal });
    }
    await tryMerge(ctx, 'refuseConflict', other, 'both sides changed the same line');
  });
  if (!report.has('refuseChecks')) report.skip('refuseChecks', 'the merge with failing checks was not attempted');
}

async function checkPush(ctx) {
  const { report } = ctx;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-probe-'));
  try {
    const remote = `${ctx.base}/${ctx.slug}.git`;
    const branch = own(ctx, `${ctx.prefix}-git`);
    const steps = [
      ['init', '--quiet'],
      ['fetch', '--quiet', '--depth', '1', remote, ctx.repo.default_branch],
      ['push', '--quiet', remote, `FETCH_HEAD:refs/heads/${branch}`],
    ];
    for (const args of steps) {
      const res = await git(ctx, args, { cwd: dir });
      if (args[0] === 'fetch')
        report.add('gitFetch', `fetch of the default branch: ${res.ok ? 'works' : code(res.out)}`);
      if (args[0] === 'push') {
        ctx.pushWorks = res.ok;
        report.add('gitPush', `push of a new branch: ${res.ok ? 'works' : code(res.out)}`);
      }
      if (!res.ok) {
        if (args[0] !== 'push') report.skip('gitPush', `git ${args[0]} failed first`);
        return;
      }
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

async function writeChecks(ctx) {
  const { api, report, route } = ctx;
  await part(ctx, ['gitPush'], () => checkPush(ctx));
  const ids = [
    'refuseDraft',
    'refuseConflict',
    'refuseOutdated',
    'refuseChecks',
    'statuses',
    'checkout',
    'jobLog',
    'rerun',
  ];
  await part(ctx, [...ids, 'wip', 'reviews', 'inline', 'labels'], async () => {
    // What the read-only pass found about existing data is replaced by the controlled test.
    for (const id of ['wip', 'reviews', 'inline', 'labels', 'jobLog', 'statuses']) report.missing.set(id, []);
    const branches = await prepare(ctx);
    let pull = await openPull(ctx, branches.head, branches.base, 'WIP: sf-probe');
    pull = await api.get(`${route}/pulls/${pull.number}`);
    report.add('wip', `Created with title "WIP: sf-probe": draft=${code(pull.draft)}`);
    await part(ctx, ['refuseDraft'], () => tryMerge(ctx, 'refuseDraft', pull, 'title starts with "WIP:"'));
    await api.send('PATCH', `${route}/pulls/${pull.number}`, { title: 'sf-probe' });
    const renamed = await api.get(`${route}/pulls/${pull.number}`);
    report.add('wip', `After removing "WIP: " from the title: draft=${code(renamed.draft)}`);

    let actions = { rows: [] };
    await part(ctx, ['statuses', 'checkout', 'jobLog'], async () => {
      actions = await checkActions(ctx, branches.headSha);
    });
    await checkReview(ctx, pull, branches.headSha);
    await checkMerges(ctx, pull, branches, actions);
    // Last: a re-run changes the statuses the merge attempts rely on.
    await part(ctx, ['rerun'], () => checkRerun(ctx, branches.headSha, actions));
  });
}

/** Remove everything with this run's prefix. Runs even after a failure or Ctrl-C. */
async function cleanup(ctx) {
  const { api, report, route, prefix } = ctx;
  const attempt = async (what, run) => {
    try {
      const res = await run();
      if (res && !res.ok && res.status !== 404)
        report.left.push(`${what}: not removed (HTTP ${res.status} ${brief(res.text)})`);
    } catch (error) {
      report.left.push(`${what}: not removed (${brief(scrub(error.message))})`);
    }
  };
  await attempt('pull requests', async () => {
    const pulls = await api.get(`${route}/pulls?state=all&sort=recentupdate&limit=50`);
    for (const pull of pulls) {
      // A deleted head branch changes head.ref, so match the base, which is always one of ours.
      if (pull.base.ref !== `${prefix}-base`) continue;
      if (pull.state === 'open')
        await attempt(`open pull request #${pull.number}`, () =>
          api.call('PATCH', `${route}/pulls/${pull.number}`, { state: 'closed' }),
        );
      await attempt(`closed pull request #${pull.number}`, () => api.call('DELETE', `${route}/issues/${pull.number}`));
    }
  });
  await attempt('branch protection rule', () =>
    api.call('DELETE', `${route}/branch_protections/${encodeURIComponent(`${prefix}-base`)}`),
  );
  for (const sha of ctx.shas) {
    await attempt(`Actions runs of ${sha}`, async () => {
      const list = await api.get(`${route}/actions/runs?head_sha=${sha}&limit=50`);
      for (const run of list.workflow_runs ?? []) {
        if (!FINISHED.includes(run.status) && run.status !== 'cancelled')
          await api.call('POST', `${route}/actions/runs/${run.id}/cancel`);
        await attempt(`Actions run id ${run.id}`, () => api.call('DELETE', `${route}/actions/runs/${run.id}`));
      }
    });
  }
  for (const suffix of ['head', 'conflict', 'base', 'git']) {
    const branch = `${prefix}-${suffix}`;
    await attempt(`branch ${branch}`, () => api.call('DELETE', `${route}/branches/${encodeURIComponent(branch)}`));
  }
  if (ctx.labelId) await attempt(`label ${prefix}`, () => api.call('DELETE', `${route}/labels/${ctx.labelId}`));
}

async function main() {
  const { values: options } = parseArgs({
    options: {
      url: { type: 'string' },
      repo: { type: 'string' },
      write: { type: 'boolean', default: false },
      out: { type: 'string' },
      keys: { type: 'string' },
      'other-user': { type: 'string' },
      'runner-label': { type: 'string', default: 'ubuntu-latest' },
      wait: { type: 'string', default: '300' },
      poll: { type: 'string', default: '5' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (options.help) return void process.stdout.write(HELP);
  if (!options.url || !/^[\w.-]+\/[\w.-]+$/.test(options.repo ?? ''))
    throw new Error(`--url and --repo <owner/name> are needed\n\n${HELP}`);
  for (const name of ['wait', 'poll']) {
    options[name] = Number(options[name]);
    if (!(options[name] >= 0)) throw new Error(`--${name} takes a number of seconds`);
  }
  if (!/^[\w.-]+$/.test(options['runner-label'])) throw new Error('unusable --runner-label');
  const url = new URL(options.url);
  if (!/^https?:$/.test(url.protocol) || url.username || url.password)
    throw new Error('--url must be an http(s) address without a user or password');
  const base = url.href.replace(/\/+$/, '');
  const token = readToken(url, options.keys);
  secrets.push(token, encodeURIComponent(token));

  const api = client(base, token);
  const me = await api.get('/user');
  const basic = Buffer.from(`${me.login}:${token}`).toString('base64');
  secrets.push(basic);
  const slug = options.repo;
  const route = `/repos/${slug}`;
  const abort = new AbortController();
  const ctx = {
    api,
    base,
    basic,
    slug,
    route,
    options,
    signal: abort.signal,
    report: new Report(),
    shas: new Set(),
    repo: await api.get(route),
    prefix: `sf-probe-${randomBytes(4).toString('hex')}`,
  };
  const { report } = ctx;

  if (options.write && !(await confirm(ctx))) throw new Error('not confirmed: nothing was created');

  const version = await api.get('/version');
  await part(ctx, ['methods', 'ssh', 'gitFetch'], () => readRepo(ctx));
  await part(ctx, ['permission'], () => readPermission(ctx, me));
  let pulls = [];
  await part(ctx, ['wip', 'reviews', 'inline', 'labels'], async () => {
    pulls = await readPulls(ctx);
  });
  await part(ctx, ['statuses', 'jobLog'], () => readStatuses(ctx, pulls));

  if (options.write) {
    const stop = () => {
      say('Interrupted: removing what was created...');
      abort.abort();
    };
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
    api.writable = true;
    try {
      await writeChecks(ctx);
    } finally {
      say('Removing what was created...');
      await cleanup(ctx);
      api.writable = false;
    }
  } else {
    for (const id of ['refuseDraft', 'refuseConflict', 'refuseOutdated', 'refuseChecks'])
      report.skip(id, 'needs a merge attempt; run with --write');
    report.skip('checkout', 'needs a test workflow; run with --write');
    report.skip('rerun', 'needs a re-run; run with --write');
    report.skip('gitPush', 'needs a push; run with --write');
  }

  const transport = ctx.pushWorks && ctx.fetchWorks;
  report.add(
    'ssh',
    transport
      ? 'Fetch and push work over HTTP with the token, so SSH remotes are not needed to reach the repository'
      : 'Whether SSH is needed follows from the fetch and push results above (push is only tried with --write)',
  );

  const text = report.render([
    `Instance: ${base}, version ${brief(version.version)}`,
    `Repository: ${slug}`,
    `Token user: ${brief(me.login)}`,
    `Mode: ${options.write ? `write (throwaway prefix ${ctx.prefix})` : 'read-only'}`,
    `Date: ${new Date().toISOString()}`,
  ]);
  process.stdout.write(text);
  if (options.out) {
    fs.writeFileSync(options.out, text);
    say(`Report saved to ${options.out}`);
  }
  if (report.left.length || abort.signal.aborted) process.exitCode = 1;
  for (const line of report.left) say(`LEFT BEHIND, remove by hand: ${line}`);
}

main().catch((error) => {
  say(`forgejo-probe: ${error.message}`);
  process.exitCode = 1;
});
