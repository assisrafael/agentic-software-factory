import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-doctor-'));
const bin = path.join(root, 'bin');
const ws = path.join(root, 'ws');
const control = path.join(ws, 'factory');
fs.mkdirSync(bin);
fs.mkdirSync(path.join(control, '.dispatcher'), { recursive: true });
fs.writeFileSync(path.join(control, '.factory-version'), '1\n');
const exe = (name: string, body: string) =>
  fs.writeFileSync(path.join(bin, name), `#!/bin/sh\n${body}\n`, {
    mode: 0o755,
  });
for (const n of ['git', 'pnpm', 'claude'])
  exe(
    n,
    n === 'git'
      ? 'case "$1" in config) [ -n "$FAKE_NO_IDENT" ] && exit 1; echo "$2";; *) echo git 2;; esac'
      : 'echo 1.0',
  );
exe(
  'gh',
  'if [ "$1" = auth ]; then [ -n "$GH_FAIL" ] && { echo "not logged in" >&2; exit 1; }; printf "%s\\n" "$GH_OUT"; else echo gh 2; fi',
);
// the repo with .githooks whose core.hooksPath git answers via the fake (-C <dir> config --get core.hooksPath)
const repo = path.join(ws, '.repos', 'r');
fs.mkdirSync(path.join(repo, '.githooks'), { recursive: true });
const dispatch = path.resolve(import.meta.dirname, '../src/dispatch.ts');

function doctor(env: Record<string, string>, ...args: string[]) {
  const r = spawnSync(process.execPath, [dispatch, 'doctor', ...args], {
    encoding: 'utf8',
    env: {
      PATH: bin,
      FACTORY_CONTROL: control,
      FACTORY_WORKSPACE: ws,
      HOME: root,
      ...env,
    },
  });
  return { code: r.status, out: r.stdout + r.stderr };
}
const FINE = '  ✓ Logged in to github.com account bob (keyring)\n  - Token: github_pat_****\n';
const CLASSIC =
  "  ✓ Logged in to github.com account bob (keyring)\n  - Token: ghp_****\n  - Token scopes: 'repo', 'read:org'\n";
const ADMIN =
  "  ✓ Logged in to github.com account bob (keyring)\n  - Token: ghp_****\n  - Token scopes: 'repo', 'delete_repo', 'admin:org'\n";

test('all ok with a fine-grained token: exit 0', () => {
  const r = doctor({ GH_OUT: FINE });
  assert.match(r.out, /ok\s+gh auth: bob, fine-grained token/);
  assert.doesNotMatch(r.out, /^fail/m);
  assert.equal(r.code, 0);
});

test('classic token and admin scopes warn, exit stays 0', () => {
  let r = doctor({ GH_OUT: CLASSIC });
  assert.match(r.out, /warn\s+gh auth: bob, classic token; use a fine-grained/);
  assert.equal(r.code, 0);
  r = doctor({ GH_OUT: ADMIN });
  assert.match(r.out, /scopes delete_repo, admin:org/);
  assert.equal(r.code, 0);
});

test('gh not logged in fails with exit 1', () => {
  const r = doctor({ GH_FAIL: '1' });
  assert.match(r.out, /fail\s+gh auth: not logged in/);
  assert.equal(r.code, 1);
});

test('missing git identity and missing claude_command fail', () => {
  let r = doctor({ GH_OUT: FINE, FAKE_NO_IDENT: '1' });
  assert.match(r.out, /fail\s+git identity: user.name and user.email not set/);
  assert.equal(r.code, 1);
  fs.writeFileSync(path.join(control, 'config.yml'), 'workers:\n  claude_command: nonexistent-claude\n');
  r = doctor({ GH_OUT: FINE });
  assert.match(r.out, /fail\s+claude_command \(nonexistent-claude\): not found/);
  assert.equal(r.code, 1);
  fs.rmSync(path.join(control, 'config.yml'));
});

test('config warning, stale lock, error file and repo hooks are reported', () => {
  fs.writeFileSync(path.join(control, 'config.yml'), 'workers:\n  effort: bogus\n');
  fs.writeFileSync(
    path.join(control, '.dispatcher', 'lock'),
    JSON.stringify({ pid: 999999, started: 1, host: os.hostname() }),
  );
  const r = doctor({ GH_OUT: FINE });
  assert.match(r.out, /warn\s+config.yml: config: workers.effort/);
  assert.match(r.out, /warn\s+dispatcher lock: stale/);
  assert.match(r.out, /warn\s+repo r: has \.githooks but core\.hooksPath is/);
  fs.rmSync(path.join(control, 'config.yml'));
  fs.rmSync(path.join(control, '.dispatcher', 'lock'));
});

test('--json is valid and follows the exit code', () => {
  const r = doctor({ GH_FAIL: '1' }, '--json');
  const j = JSON.parse(r.out);
  assert.equal(j.ok, false);
  assert.ok(j.checks.some((c: { name: string; level: string }) => c.name === 'gh auth' && c.level === 'fail'));
  assert.equal(r.code, 1);
  const ok = JSON.parse(doctor({ GH_OUT: FINE }, '--json').out);
  assert.equal(ok.ok, true);
});

test('unknown argument is a usage error', () => {
  assert.equal(doctor({}, '--bogus').code, 2);
});

test('a dispatcher error file fails', () => {
  const st = path.join(control, '.dispatcher');
  fs.writeFileSync(path.join(st, 'error.json'), JSON.stringify({ count: 3, at: 'now', message: 'boom' }));
  const r = doctor({ GH_OUT: FINE });
  assert.match(r.out, /fail\s+dispatcher error: dispatcher pass failed 3 times/);
  assert.equal(r.code, 1);
  fs.rmSync(path.join(st, 'error.json'));
});

// --- direct unit tests of doctor() with a controlled PATH ---
import { doctor as runDoctor, satisfies, checkGhAuth, checkForgejo } from '../src/doctor.ts';

function fakeBin(tools: Record<string, string>) {
  const d = fs.mkdtempSync(path.join(root, 'bin-'));
  for (const [n, body] of Object.entries(tools))
    fs.writeFileSync(path.join(d, n), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  return d;
}
const GOOD = {
  git: 'case "$1" in config) echo x;; -C) echo .githooks;; *) echo git 2;; esac',
  pnpm: 'echo 9',
  gh: 'if [ "$1" = auth ]; then echo "  ✓ Logged in to github.com account bob"; echo "  - Token: github_pat_****"; else echo gh 2; fi',
  claude: 'echo 1',
};
function run(over: Record<string, unknown> = {}, tools: Record<string, string> = GOOD, ctl = control) {
  const saved = process.env.PATH;
  process.env.PATH = fakeBin(tools);
  const tok = [process.env.GH_TOKEN, process.env.GITHUB_TOKEN];
  delete process.env.GH_TOKEN;
  delete process.env.GITHUB_TOKEN;
  try {
    return runDoctor({
      nodeVersion: '22.18.0',
      engines: '>=22.18.0',
      claudeCommand: 'claude',
      configWarnings: [],
      control: ctl,
      workspace: ws,
      dispatcher: {
        running: false,
        lockFile: false,
        passError: null,
        restartFailure: null,
        restartFile: false,
      },
      ...over,
    });
  } finally {
    if (tok[0] != null) process.env.GH_TOKEN = tok[0];
    if (tok[1] != null) process.env.GITHUB_TOKEN = tok[1];
    process.env.PATH = saved;
  }
}
const find = (cs: { name: string; level: string; message: string }[], re: RegExp) => cs.find((c) => re.test(c.name));

test('satisfies compares >= ranges', () => {
  assert.equal(satisfies('22.18.0', '>=22.18.0'), true);
  assert.equal(satisfies('22.17.9', '>=22.18.0'), false);
  assert.equal(satisfies('24.0.0', '>=22'), true);
  assert.equal(satisfies('22.0.0', '^22'), null);
});

test('checkGhAuth: missing gh and failed status fail', () => {
  assert.equal(checkGhAuth({ status: null, out: '', missing: true }).level, 'fail');
  assert.equal(checkGhAuth({ status: 1, out: 'x', missing: false }).level, 'fail');
});

test('all-good environment has no warn or fail, including core.hooksPath ok', () => {
  const cs = run();
  assert.deepEqual(
    cs.filter((c) => c.level !== 'ok'),
    [],
  );
  assert.equal(find(cs, /^repo r$/)?.level, 'ok');
});

test('node below engines fails', () => {
  assert.equal(find(run({ nodeVersion: '20.0.0' }), /^node$/)?.level, 'fail');
});

test('missing git, pnpm and gh fail', () => {
  const cs = run({}, { claude: 'echo 1' });
  for (const n of ['git', 'pnpm', 'gh']) assert.equal(find(cs, new RegExp(`^${n}$`))?.level, 'fail', n);
});

test('a tool that exits non-zero on --version fails; claude_command is not executed', () => {
  const cs = run({}, { ...GOOD, pnpm: 'exit 3', claude: 'exit 9' });
  assert.equal(find(cs, /^pnpm$/)?.level, 'fail');
  assert.equal(find(cs, /^claude_command/)?.level, 'ok');
});

test('pending migration warns, newer or unsupported version fails', () => {
  const mk = (v: string | null) => {
    const d = fs.mkdtempSync(path.join(root, 'ctl-'));
    if (v !== null) fs.writeFileSync(path.join(d, '.factory-version'), v);
    return d;
  };
  assert.equal(find(run({}, GOOD, mk(null)), /factory format/)?.level, 'warn');
  assert.equal(find(run({}, GOOD, mk('99\n')), /factory format/)?.level, 'fail');
});

test('config parse error, restart failure and restart marker are reported', () => {
  assert.equal(find(run({ configError: 'bad yaml' }), /config\.yml/)?.level, 'fail');
  const d = {
    running: true,
    pid: 5,
    lockFile: true,
    passError: null,
    restartFailure: ['no go'],
    restartFile: true,
  };
  assert.equal(find(run({ dispatcher: d }), /dispatcher restart/)?.level, 'fail');
  assert.equal(find(run({ dispatcher: { ...d, restartFailure: null } }), /dispatcher restart/)?.level, 'warn');
});

test('env-based gh auth warns; file-based does not', () => {
  const a = doctor({ GH_OUT: FINE, GH_TOKEN: 'x' });
  assert.match(a.out, /warn\s+gh auth env: .*GH_TOKEN/);
  assert.doesNotMatch(doctor({ GH_OUT: FINE }).out, /gh auth env/);
});

test('config keys missing from config.yml warn; --json stays pure JSON', () => {
  fs.writeFileSync(path.join(control, 'config.yml'), 'dispatcher:\n  max_parallel_workers: 3\n');
  const r = doctor({ GH_OUT: FINE });
  assert.match(r.out, /warn\s+config keys: .*feedback\.authors.*budget\./);
  const j = JSON.parse(doctor({ GH_OUT: FINE }, '--json').out);
  assert.ok(j.checks.some((c: { name: string }) => c.name === 'config keys'));
});

test('box size is reported against max_parallel_workers', () => {
  assert.match(doctor({ GH_OUT: FINE }).out, /(ok|warn)\s+box size: .*max_parallel_workers 3/);
});

test('migrate --add-missing-keys adds commented defaults; a second run is a no-op', () => {
  const run = () =>
    spawnSync(process.execPath, [dispatch, 'migrate', '--add-missing-keys'], {
      encoding: 'utf8',
      env: { PATH: bin, FACTORY_CONTROL: control, FACTORY_WORKSPACE: ws, HOME: root },
    });
  const cfg = path.join(control, 'config.yml');
  fs.writeFileSync(cfg, 'dispatcher:\n  max_parallel_workers: 3\n');
  assert.match(run().stdout, /added commented defaults/);
  const after = fs.readFileSync(cfg, 'utf8');
  assert.match(after, /#\s+authors:/);
  assert.equal(fs.readFileSync(path.join(control, '.factory-version'), 'utf8'), '1\n');
  assert.match(run().stdout, /already/);
  assert.equal(fs.readFileSync(cfg, 'utf8'), after);
  assert.doesNotMatch(doctor({ GH_OUT: FINE }).out, /config keys/);
});

test('migrate --add-missing-keys is idempotent on the sample config and clears the doctor warning', () => {
  const run = () =>
    spawnSync(process.execPath, [dispatch, 'migrate', '--add-missing-keys'], {
      encoding: 'utf8',
      env: { PATH: bin, FACTORY_CONTROL: control, FACTORY_WORKSPACE: ws, HOME: root },
    });
  const cfg = path.join(control, 'config.yml');
  fs.writeFileSync(cfg, 'dispatcher:\n  max_parallel_workers: 3\nscheduler:\n  weights:\n    a: 1\n\nhuman:\n  x: 1\n');
  assert.match(run().stdout, /added commented defaults/);
  const after = fs.readFileSync(cfg, 'utf8');
  assert.match(run().stdout, /already/);
  assert.equal(fs.readFileSync(cfg, 'utf8'), after);
  assert.doesNotMatch(doctor({ GH_OUT: FINE }).out, /config keys/);
});

test('withMissingKeys is idempotent on a copy of the sample config', async () => {
  const { withMissingKeys } = await import('../src/add-missing-keys.ts');
  const sample = fs.readFileSync(path.resolve(import.meta.dirname, '../../../examples/factory/config.yml'), 'utf8');
  const one = withMissingKeys(sample);
  const two = withMissingKeys(one.text);
  assert.deepEqual(two.added, []);
  assert.equal(two.text, one.text);
});

test('withMissingKeys adds the auditor keys to an older config, once', async () => {
  const { withMissingKeys } = await import('../src/add-missing-keys.ts');
  const one = withMissingKeys('dispatcher:\n  max_parallel_workers: 3\n');
  for (const k of ['model', 'effort', 'max_minutes', 'max_parallel_auditors'])
    assert.ok(one.added.includes(`auditor.${k}`), k);
  assert.match(one.text, /# auditor:\n#\s+model: opus\n#\s+effort: high/);
  const two = withMissingKeys(one.text);
  assert.deepEqual(
    two.added.filter((k) => k.startsWith('auditor.')),
    [],
  );
  assert.equal(two.text, one.text);
});

test('withMissingKeys adds the freeze gap and usage guard keys to an older config, once', async () => {
  const { withMissingKeys } = await import('../src/add-missing-keys.ts');
  const one = withMissingKeys('dispatcher:\n  max_parallel_workers: 3\n');
  assert.ok(one.added.includes('dispatcher.freeze_gap_minutes'));
  assert.ok(one.added.includes('budget.weekly_usage_guard_pct'));
  assert.match(one.text, /freeze_gap_minutes: 30/);
  assert.match(one.text, /weekly_usage_guard_pct: null/);
  assert.deepEqual(withMissingKeys(one.text).added, []);
});

test('auditor settings and lens rules files', async () => {
  const { checkAuditor, checkLensFiles } = await import('../src/doctor.ts');
  const good = { model: 'opus', effort: 'high', max_minutes: 30, max_parallel_auditors: 1 };
  assert.equal(checkAuditor(good).level, 'ok');
  assert.equal(checkAuditor({ ...good, model: 'claude-opus-5-5' }).level, 'ok');
  assert.equal(checkAuditor({ ...good, model: null }).level, 'ok');
  assert.match(checkAuditor({ ...good, model: 'Not A Model' }).message, /auditor.model "Not A Model"/);
  assert.match(checkAuditor({ ...good, effort: 'huge' }).message, /auditor.effort "huge"/);
  assert.match(checkAuditor({ ...good, max_minutes: 0 }).message, /max_minutes must be a positive/);
  assert.match(
    checkAuditor({ ...good, max_parallel_auditors: -1 }).message,
    /max_parallel_auditors must be a positive/,
  );
  assert.equal(checkAuditor({ ...good, max_minutes: 0 }).level, 'warn');
  const pr = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-lens-'));
  fs.mkdirSync(path.join(pr, 'rules', 'lenses'), { recursive: true });
  fs.writeFileSync(path.join(pr, 'rules', 'lenses', 'security.md'), '#\n');
  assert.deepEqual(checkLensFiles(['security'], pr), []);
  const w = checkLensFiles(['security', 'perf'], pr);
  assert.equal(w.length, 1);
  assert.equal(w[0]!.level, 'warn');
  assert.match(w[0]!.message, /no rules file rules\/lenses\/perf.md/);
});

test('checkProtectedPaths warns when the agent configuration paths are not protected', async () => {
  const { checkProtectedPaths } = await import('../src/doctor.ts');
  const { DEFAULTS } = await import('@software-factory/core');
  assert.equal(checkProtectedPaths(DEFAULTS.merge.protected_paths).level, 'ok');
  const w = checkProtectedPaths(['.github/**']);
  assert.equal(w.level, 'warn');
  assert.match(w.message, /\.claude\/\*\*/);
});

test('checkRustToolchain warns per missing tool, and only for a Rust repo', async () => {
  const { checkRustToolchain, hasRustProject } = await import('../src/doctor.ts');
  const none = () => false;
  const warns = checkRustToolchain('r', true, none);
  assert.deepEqual(
    warns.map((c) => c.level),
    ['warn', 'warn'],
  );
  assert.match(warns[0]!.message, /cargo.*Rust toolchain/);
  assert.match(warns[1]!.message, /rustfmt/);
  assert.equal(checkRustToolchain('r', true, (t) => t === 'cargo').length, 1);
  assert.deepEqual(
    checkRustToolchain('r', true, () => true),
    [],
  );
  assert.deepEqual(checkRustToolchain('r', false, none), []);
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-rust-'));
  assert.equal(hasRustProject(d), false);
  fs.mkdirSync(path.join(d, 'sub'));
  fs.writeFileSync(path.join(d, 'sub', 'Cargo.toml'), '');
  assert.equal(hasRustProject(d), true);
});

test('doctor prints the Rust warning from a repo with Cargo.toml and a fake lookup', async () => {
  const { doctor } = await import('../src/doctor.ts');
  const ws2 = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-rust-ws-'));
  fs.mkdirSync(path.join(ws2, '.repos', 'rr'), { recursive: true });
  fs.writeFileSync(path.join(ws2, '.repos', 'rr', 'Cargo.toml'), '');
  const input = {
    nodeVersion: '22.18.0',
    engines: null,
    claudeCommand: 'claude',
    configWarnings: [],
    configError: 'x',
    control,
    workspace: ws2,
    dispatcher: { running: false, lockFile: false, passError: null, restartFailure: null, restartFile: false },
  };
  const rust = (c: { name: string }) => c.name.includes('toolchain');
  assert.equal(doctor({ ...input, hasTool: () => false }).filter(rust).length, 2);
  assert.equal(doctor({ ...input, hasTool: () => true }).filter(rust).length, 0);
});

test('gardener settings: unknown key, zero cap, bad model and effort are flagged; no section means no output', async () => {
  const { gardenerSettingProblems, checkGardenerTools } = await import('../src/doctor.ts');
  assert.deepEqual(gardenerSettingProblems('workers:\n  model: sonnet\n'), []);
  assert.deepEqual(gardenerSettingProblems('gardener:\n  model: sonnet\n  max_files: 5\n  tools:\n'), []);
  const bad = gardenerSettingProblems(
    'gardener:\n  max_files: 0\n  max_tokns: 5\n  effort: huge\n  model: Not A Model\n  pr_timeout_days: -2\n',
  );
  const all = bad.join('\n');
  assert.match(all, /gardener.max_files must be a whole number above zero \(got 0\)/);
  assert.match(all, /unknown key gardener.max_tokns \(did you mean gardener.max_tokens\?\)/);
  assert.match(all, /gardener.effort "huge"/);
  assert.match(all, /gardener.model "Not A Model"/);
  assert.match(all, /pr_timeout_days/);
  assert.equal(checkGardenerTools('workers:\n  model: sonnet\n', '/x', () => false).length, 0);
});

test('gardener tools: a tool that cannot be run is a warning', async () => {
  const { checkGardenerTools } = await import('../src/doctor.ts');
  const text =
    'gardener:\n  tools:\n    app: [pnpm lint, ./check.sh, nosuchtool x]\n    gone: [pnpm test]\n  max_files: 5\n';
  const w = checkGardenerTools(
    text,
    '/repos',
    (c) => c === 'pnpm',
    (p) => p === '/repos/app',
  );
  assert.equal(w.length, 3);
  assert.ok(w.every((c) => c.level === 'warn'));
  assert.match(w.map((c) => c.message).join('\n'), /\.\/check\.sh does not exist/);
  assert.match(w.map((c) => c.message).join('\n'), /`nosuchtool` is not on PATH/);
  assert.match(w.map((c) => c.message).join('\n'), /\.repos\/gone does not exist/);
  assert.deepEqual(
    checkGardenerTools(
      text,
      '/repos',
      () => true,
      () => true,
    ),
    [],
  );
});

test('control sync: warnings for a missing author, repo or origin; silent when off', async () => {
  const { checkControlSync } = await import('../src/doctor.ts');
  const base = {
    mode: 'commit',
    authorName: null,
    authorEmail: null,
    isRepo: true,
    hasOrigin: true,
    gitIdentity: true,
  };
  assert.equal(checkControlSync({ ...base, mode: 'off', isRepo: false })[0]?.level, 'ok');
  assert.equal(checkControlSync(base)[0]?.level, 'ok');
  const noId = checkControlSync({ ...base, gitIdentity: false });
  assert.match(noId[0]?.message ?? '', /no author/);
  assert.equal(checkControlSync({ ...base, gitIdentity: false, authorName: 'a', authorEmail: 'a@b' })[0]?.level, 'ok');
  assert.match(
    checkControlSync({ ...base, isRepo: false, hasOrigin: false })[0]?.message ?? '',
    /not a git repository/,
  );
  assert.match(checkControlSync({ ...base, hasOrigin: false })[0]?.message ?? '', /no `origin`/);
});

test('doctor accepts the architecture and devops lenses of the plugin and warns on an unknown one', async () => {
  const { checkLensFiles } = await import('../src/doctor.ts');
  const { AUDIT_LENSES } = await import('../src/agents/rules.ts');
  const { ROOT } = await import('../src/lib.ts');
  assert.deepEqual(checkLensFiles(AUDIT_LENSES, ROOT), []);
  assert.deepEqual(checkLensFiles(['architecture', 'devops'], ROOT), []);
  const w = checkLensFiles(['architecture', 'devops', 'nonsense'], ROOT);
  assert.equal(w.length, 1);
  assert.match(w[0]!.message, /no rules file rules\/lenses\/nonsense.md/);
});

// --- Forgejo hosts, against a local fake server ---
const TOKEN = 'ab'.repeat(20); // built so the secret scan does not take it for a real token

async function fakeForgejo(answers: Record<string, [number, unknown]>) {
  const server = http.createServer((req, res) => {
    const [status, body] = answers[(req.url ?? '').replace('/api/v1', '')] ?? [404, {}];
    res.writeHead(status).end(typeof body === 'string' ? body : JSON.stringify(body));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = `127.0.0.1:${(server.address() as { port: number }).port}`;
  const stop = () => new Promise((resolve) => server.close(resolve));
  return { address, url: `http://${address}`, stop };
}
function loginHome(address?: string): NodeJS.ProcessEnv {
  const home = fs.mkdtempSync(path.join(root, 'home-'));
  if (address) {
    const dir = path.join(home, '.local/share/forgejo-cli');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'keys.json'), JSON.stringify({ hosts: { [address]: { token: TOKEN } } }));
  }
  return { HOME: home };
}
const HEALTHY: Record<string, [number, unknown]> = {
  '/version': [200, { version: '17.0.1+gitea-1.22.0' }],
  '/user': [200, { login: 'bot' }],
};
/** The lines for one fake host, as `level message`. */
async function forgejoLines(answers: Record<string, [number, unknown]>, login = true) {
  const f = await fakeForgejo(answers);
  try {
    const cs = await checkForgejo({ [f.url]: f.url }, loginHome(login ? f.address : undefined));
    assert.ok(cs.every((c) => c.name === `forgejo ${f.url}`));
    assert.ok(!JSON.stringify(cs).includes(TOKEN));
    return cs.map((c) => `${c.level} ${c.message}`);
  } finally {
    await f.stop();
  }
}

test('forgejo: no host declared, no lines', async () => {
  assert.deepEqual(await checkForgejo({}), []);
});

test('forgejo: a healthy host passes, and plain HTTP is only a warning', async () => {
  const [ok, http, ...rest] = await forgejoLines(HEALTHY);
  assert.equal(ok, 'ok version 17.0.1+gitea-1.22.0, logged in as bot');
  assert.match(http!, /^warn plain HTTP sends the token unencrypted/);
  assert.deepEqual(rest, []);
});

test('forgejo: too old, no login and rejected login each give their own line', async () => {
  const old: Record<string, [number, unknown]> = { ...HEALTHY, '/version': [200, { version: '16.0.0' }] };
  const fails = async (...a: Parameters<typeof forgejoLines>) =>
    (await forgejoLines(...a)).filter((l) => l.startsWith('fail'));
  let f = await fails(old);
  assert.equal(f.length, 1);
  assert.match(f[0]!, /version 16\.0\.0 is too old; upgrade/);
  f = await fails(HEALTHY, false);
  assert.equal(f.length, 1);
  assert.match(f[0]!, /no Forgejo login.*fj --host .* auth add-token/);
  for (const status of [401, 403]) {
    f = await fails({ ...HEALTHY, '/user': [status, {}] });
    assert.equal(f.length, 1);
    assert.match(f[0]!, /login was rejected.*fj --host .* auth add-token/);
  }
  f = await fails(old, false);
  assert.equal(f.length, 2);
});

test('forgejo: a host that wants a login for its version', async () => {
  const locked: Record<string, [number, unknown]> = { '/version': [403, {}] };
  assert.match((await forgejoLines(locked))[0]!, /^fail the stored login was rejected/);
  const lines = await forgejoLines(locked, false);
  assert.match(lines[0]!, /^fail no Forgejo login/);
  assert.equal(lines.length, 2); // and the HTTP warning
});

test('forgejo: an address that does not answer as the API is unreachable', async () => {
  for (const version of [
    [502, {}],
    [302, ''],
    [200, '<html>'],
    [200, {}],
  ] as [number, unknown][])
    assert.match((await forgejoLines({ '/version': version }))[0]!, /^fail cannot reach the API .*forge\.forgejo/);
  const gone = await fakeForgejo({});
  await gone.stop();
  const cs = await checkForgejo({ [gone.url]: gone.url }, loginHome(gone.address));
  assert.deepEqual(
    cs.map((c) => c.level),
    ['fail', 'warn'],
  );
  assert.match(cs[0]!.message, /cannot reach the API/);
});

test('a factory with only Forgejo repositories is not failed for a missing GitHub login', () => {
  const forgejo = { 'http://forge.lan:3000': 'http://forge.lan:3000' };
  const space = fs.mkdtempSync(path.join(root, 'fj-ws-'));
  const addRepo = (name: string, origin: string) => {
    const dir = path.join(space, '.repos', name);
    fs.mkdirSync(path.join(dir, '.git'), { recursive: true });
    fs.writeFileSync(path.join(dir, '.git', 'origin'), origin);
  };
  const tools = {
    ...GOOD,
    git: 'case "$1" in config) echo x;; -C) read -r u < "$2/.git/origin"; echo "$u";; *) echo git 2;; esac',
    gh: 'if [ "$1" = auth ]; then exit 1; else echo gh 2; fi',
  };
  const auth = (over: Record<string, unknown> = { forgejo }, t: Record<string, string> = tools) =>
    find(run({ workspace: space, ...over }, t), /^gh auth$/)?.level;
  assert.equal(auth(), 'fail'); // no repository yet
  addRepo('a', 'http://forge.lan:3000/o/a.git');
  assert.equal(auth(), 'ok');
  const { gh: _, ...noGh } = tools;
  assert.equal(find(run({ workspace: space, forgejo }, noGh), /^gh$/)?.level, 'ok');
  assert.equal(auth({}), 'fail'); // no host declared
  addRepo('b', 'https://github.com/o/b.git');
  assert.equal(auth(), 'fail');
});
