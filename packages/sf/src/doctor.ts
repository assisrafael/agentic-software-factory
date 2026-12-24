// `dispatch doctor`: one line per check (ok / warn / fail) about what the factory runs with.
// Pure over its inputs where it can be; the command runner is real (tests put fake `gh`/`git` on PATH).

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  planMigration,
  readFormatVersion,
  FORMAT_VERSION,
  AGENT_CONFIG_PATHS,
  hostForRemote,
  parseScalar,
  stripComment,
} from '@software-factory/core';
import { missingConfigKeys } from './add-missing-keys.ts';
import { didYouMean } from './lint.ts';
import { forgejoApi, ForgejoError, type ForgejoApi } from './forge/forgejo-api.ts';

export type Level = 'ok' | 'warn' | 'fail';
export interface Check {
  name: string;
  level: Level;
  message: string;
}
export interface DispatcherState {
  running: boolean;
  pid?: number;
  lockFile: boolean; // a lock file exists (stale when nothing runs)
  passError: string | null;
  restartFailure: string[] | null;
  restartFile: boolean;
}
export interface DoctorInput {
  nodeVersion: string; // process.versions.node
  engines: string | null; // semver range from package.json, e.g. ">=22.18.0"
  claudeCommand: string;
  configWarnings: string[];
  configError?: string | null;
  control: string;
  workspace: string;
  dispatcher: DispatcherState;
  maxParallelWorkers?: number;
  memTotalMb?: number | null; // box memory, MB; null = unknown
  cpus?: number | null;
  /** The `auditor` settings, as loaded (absent = not checked). */
  auditor?: { model: string | null; effort: string | null; max_minutes: number; max_parallel_auditors: number };
  /** The audit lenses to look for in `<pluginRoot>/rules/lenses/` (absent = not checked). */
  /** `merge.protected_paths` as loaded (absent = not checked). */
  protectedPaths?: readonly string[];
  /** `forge.forgejo` as loaded: API address to web address (absent or empty = GitHub only). */
  forgejo?: Record<string, string>;
  /** `ci.required_checks` as loaded (absent = not checked). */
  requiredChecks?: readonly string[];
  /** The `control_sync` settings as loaded (absent = not checked). */
  controlSync?: { mode: string; author_name: string | null; author_email: string | null };
  auditLenses?: readonly string[];
  pluginRoot?: string;
  /** Tool lookup for the repo toolchain check (default: look on PATH). */
  hasTool?: (cmd: string) => boolean;
}

const MODEL_ALIAS = /^(sonnet|opus|fable|haiku|best|default|opusplan)(\[\d+[km]\])?$/;
const MODEL_FULL = /^[a-z][a-z0-9.:/_-]*$/;
const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];

const GARDENER_KEYS = [
  'model',
  'effort',
  'max_tokens',
  'max_files',
  'max_changed_lines',
  'pr_timeout_days',
  'tools',
  'forbidden_paths',
  'checks',
  'coverage',
];
const GARDENER_CAPS = ['max_tokens', 'max_files', 'max_changed_lines', 'pr_timeout_days'];

/** The `gardener:` section of config.yml as written (no defaults), or null when the file has none. Reads the raw text because the loader resets invalid values and drops unknown keys. */
export function readGardenerSection(
  text: string,
): { keys: Map<string, unknown>; maps: Record<string, Map<string, unknown>> } | null {
  const keys = new Map<string, unknown>();
  const maps: Record<string, Map<string, unknown>> = {};
  let inSection = false;
  let found = false;
  let sub: string | null = null;
  for (const raw of text.split('\n')) {
    const line = stripComment(raw).replace(/\s+$/, '');
    if (!line.trim()) continue;
    const m = line.match(/^(\s*)([A-Za-z0-9_.-]+|"[^"]+"|'[^']+'):\s*(.*)$/);
    if (!m) continue;
    const indent = (m[1] as string).length;
    const key = (m[2] as string).replace(/^(["'])(.*)\1$/, '$2');
    const value = m[3] as string;
    if (indent === 0) {
      inSection = key === 'gardener';
      if (inSection) found = true;
      sub = null;
      continue;
    }
    if (!inSection) continue;
    if (indent <= 2 || sub === null) {
      sub = null;
      keys.set(key, parseScalar(value));
      if (value === '' && (key === 'tools' || key === 'forbidden_paths' || key === 'checks' || key === 'coverage')) {
        sub = key;
        maps[key] ??= new Map();
      }
    } else (maps[sub] as Map<string, unknown>).set(key, parseScalar(value));
  }
  return found ? { keys, maps } : null;
}

/** Problems in the gardener settings as written in config.yml: unknown keys, caps below 1, a model or effort that is not known. Empty when the section is absent. */
export function gardenerSettingProblems(text: string): string[] {
  const g = readGardenerSection(text);
  if (!g) return [];
  const bad: string[] = [];
  for (const k of g.keys.keys())
    if (!GARDENER_KEYS.includes(k)) {
      const hint = didYouMean(k, GARDENER_KEYS);
      bad.push(`unknown key gardener.${k}${hint ? ` (did you mean gardener.${hint}?)` : ''}`);
    }
  for (const k of GARDENER_CAPS) {
    if (!g.keys.has(k)) continue;
    const n = g.keys.get(k);
    if (typeof n !== 'number' || !Number.isInteger(n) || n < 1)
      bad.push(`gardener.${k} must be a whole number above zero (got ${n === null ? 'nothing' : String(n)})`);
  }
  const model = g.keys.get('model');
  if (typeof model === 'string' && !(MODEL_ALIAS.test(model) || (model.includes('-') && MODEL_FULL.test(model))))
    bad.push(`gardener.model "${model}" is neither an alias (sonnet, opus, fable, haiku) nor a full model name`);
  const effort = g.keys.get('effort');
  if (typeof effort === 'string' && !EFFORTS.includes(effort))
    bad.push(`gardener.effort "${effort}" is not one of ${EFFORTS.join(', ')}`);
  return bad;
}

/** One warning per configured gardener tool that cannot be run in its repo: a repo folder that is missing, a command not on PATH, or a `./script` that does not exist. */
export function checkGardenerTools(
  text: string,
  reposDir: string,
  hasTool: (cmd: string) => boolean,
  exists: (p: string) => boolean = fs.existsSync,
): Check[] {
  const g = readGardenerSection(text);
  const out: Check[] = [];
  if (!g?.maps.tools) return out;
  for (const [repo, list] of g.maps.tools) {
    if (!Array.isArray(list)) continue;
    const name = `gardener tools (${repo})`;
    const dir = path.join(reposDir, repo);
    if (!exists(dir)) {
      out.push({ name, level: 'warn', message: `repo folder .repos/${repo} does not exist; its tools cannot be run` });
      continue;
    }
    for (const cmd of list) {
      const first = String(cmd).trim().split(/\s+/)[0] ?? '';
      if (!first) continue;
      const local = first.includes('/');
      const ok = local ? exists(path.resolve(dir, first)) : hasTool(first);
      if (!ok)
        out.push({
          name,
          level: 'warn',
          message: `"${cmd}" cannot be run: ${local ? `${first} does not exist in the repo` : `\`${first}\` is not on PATH`}`,
        });
    }
  }
  return out;
}

/** Warnings about the `auditor` settings: model form, effort and positive limits. */
export function checkAuditor(a: NonNullable<DoctorInput['auditor']>): Check {
  const name = 'auditor settings';
  const bad: string[] = [];
  if (a.model !== null && !(MODEL_ALIAS.test(a.model) || (a.model.includes('-') && MODEL_FULL.test(a.model))))
    bad.push(`auditor.model "${a.model}" is neither an alias (sonnet, opus, fable, haiku) nor a full model name`);
  if (a.effort !== null && !EFFORTS.includes(a.effort))
    bad.push(`auditor.effort "${a.effort}" is not one of ${EFFORTS.join(', ')}`);
  for (const k of ['max_minutes', 'max_parallel_auditors'] as const)
    if (!Number.isInteger(a[k]) || a[k] <= 0) bad.push(`auditor.${k} must be a positive whole number (got ${a[k]})`);
  if (bad.length) return { name, level: 'warn', message: bad.join('; ') };
  return {
    name,
    level: 'ok',
    message: `model ${a.model ?? 'default'}, ${a.max_parallel_auditors} parallel, ${a.max_minutes} min`,
  };
}

/** Warns when `merge.protected_paths` no longer holds the agent-configuration paths: a branch could then change what loads into the agents and still be auto-merged. */
export function checkProtectedPaths(paths: readonly string[]): Check {
  const name = 'protected paths';
  const missing = AGENT_CONFIG_PATHS.filter((g) => !paths.includes(g));
  if (missing.length)
    return {
      name,
      level: 'warn',
      message: `merge.protected_paths lacks ${missing.join(', ')}: a PR that changes agent settings, hooks, MCP servers or instructions could be auto-merged; add them`,
    };
  return { name, level: 'ok', message: 'agent configuration paths are protected (reviewers also block on them)' };
}

/** Warns when `ci.required_checks` is empty: a PR is then green with any one check present, even when the others never ran. */
export function checkRequiredChecks(names: readonly string[]): Check {
  const name = 'required CI checks';
  if (!names.length)
    return {
      name,
      level: 'warn',
      message:
        'ci.required_checks is empty: a PR counts as green when any check is present, even if the expected workflows never started; list the checks the project expects (for example [checks])',
    };
  return { name, level: 'ok', message: `PRs wait for ${names.join(', ')}` };
}

export interface ControlSyncFacts {
  mode: string;
  authorName: string | null;
  authorEmail: string | null;
  isRepo: boolean;
  hasOrigin: boolean;
  gitIdentity: boolean;
}

/** Warns about a `control_sync` that cannot work: no commit author, or the factory folder is not a git repo or has no `origin`. Nothing when `mode` is off. */
export function checkControlSync(f: ControlSyncFacts): Check[] {
  const name = 'control sync';
  if (f.mode === 'off') return [{ name, level: 'ok', message: 'off' }];
  const out: Check[] = [];
  const warn = (message: string) =>
    out.push({ name, level: 'warn', message: `control_sync.mode is ${f.mode}: ${message}` });
  if (!(f.authorName && f.authorEmail) && !f.gitIdentity)
    warn(
      'no author (control_sync.author_name and author_email) and git has no user.name/user.email; commits would fail',
    );
  if (!f.isRepo) warn('the factory folder is not a git repository; run `git init` in it');
  else if (!f.hasOrigin) warn('the factory folder has no `origin` remote; add one with `git remote add origin <url>`');
  if (!out.length) out.push({ name, level: 'ok', message: `${f.mode}` });
  return out;
}

/** One warning per audit lens that has no rules file. */
export function checkLensFiles(lenses: readonly string[], pluginRoot: string): Check[] {
  return lenses
    .filter((l) => !fs.existsSync(path.join(pluginRoot, 'rules', 'lenses', `${l}.md`)))
    .map((l) => ({
      name: `audit lens ${l}`,
      level: 'warn' as Level,
      message: `no rules file rules/lenses/${l}.md; an audit with this lens cannot run`,
    }));
}

interface Out {
  status: number | null;
  out: string;
  missing: boolean;
}
function sh(cmd: string, args: string[], cwd?: string): Out {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', timeout: 20000 });
  const missing = (r.error as { code?: string } | undefined)?.code === 'ENOENT';
  return {
    status: r.status,
    out: `${r.stdout ?? ''}\n${r.stderr ?? ''}`.trim(),
    missing,
  };
}

function onPath(cmd: string): boolean {
  const dirs = cmd.includes('/') ? [''] : (process.env.PATH ?? '').split(path.delimiter);
  return dirs.some((d) => {
    try {
      const f = d ? path.join(d, cmd) : cmd;
      return fs.statSync(f).isFile() && (fs.accessSync(f, fs.constants.X_OK), true);
    } catch {
      return false;
    }
  });
}

/** True when the repo holds a Rust project: a Cargo.toml at its root or one folder down. */
export function hasRustProject(dir: string): boolean {
  if (fs.existsSync(path.join(dir, 'Cargo.toml'))) return true;
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .some(
        (e) =>
          e.isDirectory() &&
          !['.git', 'node_modules', 'target'].includes(e.name) &&
          fs.existsSync(path.join(dir, e.name, 'Cargo.toml')),
      );
  } catch {
    return false;
  }
}

/** One warning per missing Rust tool for a repo with a Rust project; nothing when both are present. Never fails. */
export function checkRustToolchain(repo: string, hasRust: boolean, hasTool: (cmd: string) => boolean): Check[] {
  if (!hasRust) return [];
  return ['cargo', 'rustfmt']
    .filter((t) => !hasTool(t))
    .map((t) => ({
      name: `repo ${repo} toolchain`,
      level: 'warn' as Level,
      message: `contains a Rust project but \`${t}\` is not on PATH; update the box image to one with the Rust toolchain`,
    }));
}

// ">=a.b.c" only (what `engines` uses here); anything else is not checked.
export function satisfies(version: string, range: string): boolean | null {
  const m = range.trim().match(/^>=\s*(\d+)(?:\.(\d+))?(?:\.(\d+))?$/);
  if (!m) return null;
  const want = [m[1], m[2] ?? '0', m[3] ?? '0'].map(Number);
  const have = version.split('.').map((x) => Number(x) || 0);
  for (let i = 0; i < 3; i++) {
    if ((have[i] ?? 0) !== want[i]!) return (have[i] ?? 0) > want[i]!;
  }
  return true;
}

export function tokenKind(token: string | null): 'classic' | 'fine-grained' | 'oauth' | 'other' {
  if (!token) return 'other';
  if (token.startsWith('github_pat_')) return 'fine-grained';
  if (token.startsWith('ghp_')) return 'classic';
  if (token.startsWith('gho_') || token.startsWith('ghu_')) return 'oauth';
  return 'other';
}

const RECOMMEND = 'use a fine-grained token limited to the factory repos with contents and pull requests only';

// Env-based auth (GH_TOKEN / GITHUB_TOKEN) is not passed into a human `check:` (minimal environment).
export function envGhAuth(env: NodeJS.ProcessEnv = process.env): string | null {
  return env.GH_TOKEN ? 'GH_TOKEN' : env.GITHUB_TOKEN ? 'GITHUB_TOKEN' : null;
}

// Box size against the worker count: README recommends 8 GB and 4 CPUs for the default parallelism.
export function checkBox(workers: number, memMb: number | null, cpus: number | null): Check {
  const name = 'box size';
  const problems: string[] = [];
  if (memMb != null && memMb < 2048 * Math.max(1, Math.min(workers, 4)))
    problems.push(`${Math.round((memMb / 1024) * 10) / 10} GB memory`);
  if (cpus != null && cpus < Math.max(1, Math.min(workers, 4))) problems.push(`${cpus} CPU(s)`);
  const what = `${memMb != null ? `${Math.round((memMb / 1024) * 10) / 10} GB` : '? GB'}, ${cpus ?? '?'} CPUs for max_parallel_workers ${workers}`;
  if (problems.length)
    return {
      name,
      level: 'warn',
      message: `${what}: low (${problems.join(', ')}); every agent is a Claude Code process, 8 GB and 4 CPUs are recommended`,
    };
  return { name, level: 'ok', message: what };
}

export function checkGhAuth(out: Out): Check {
  const name = 'gh auth';
  if (out.missing) return { name, level: 'fail', message: 'gh is not installed' };
  if (out.status !== 0)
    return {
      name,
      level: 'fail',
      message: 'not logged in (gh auth status failed); run `gh auth login`',
    };
  const account = out.out.match(/account\s+(\S+)/)?.[1] ?? 'unknown account';
  const token = out.out.match(/Token:\s*(\S+)/)?.[1] ?? null;
  const scopes = (out.out.match(/Token scopes:\s*(.*)/)?.[1] ?? '').match(/[\w:.-]+/g) ?? [];
  const kind = tokenKind(token);
  const who = `${account}, ${kind} token`;
  const risky = scopes.filter((s) => s.startsWith('admin:') || s === 'delete_repo');
  if (risky.length)
    return {
      name,
      level: 'warn',
      message: `${who} with scopes ${risky.join(', ')}; ${RECOMMEND}`,
    };
  if (kind === 'classic') return { name, level: 'warn', message: `${who}; ${RECOMMEND}` };
  return { name, level: 'ok', message: who };
}

export function checkGhEnv(envVar: string | null): Check | null {
  if (!envVar) return null;
  return {
    name: 'gh auth env',
    level: 'warn',
    message: `gh auth comes from ${envVar}, which a human task's \`check:\` does not see (minimal environment): a \`check:\` using gh never passes; use file-based auth (\`gh auth login\`) or no gh in checks`,
  };
}

/** True when at least one repo has an `origin` and every `origin` is on a declared Forgejo host. */
function onlyForgejo(workspace: string, forgejo: Record<string, string>): boolean {
  if (!Object.keys(forgejo).length) return false;
  const reposDir = path.join(workspace, '.repos');
  let dirs = [workspace];
  try {
    dirs = dirs.concat(fs.readdirSync(reposDir).map((r) => path.join(reposDir, r)));
  } catch {
    /* no .repos */
  }
  const origins = dirs
    .filter((d) => fs.existsSync(path.join(d, '.git'))) // else git would answer for a repo above
    .map((d) => sh('git', ['-C', d, 'remote', 'get-url', 'origin']))
    .filter((r) => r.status === 0);
  return origins.length > 0 && origins.every((r) => hostForRemote(r.out, forgejo) !== null);
}

const FORGEJO_MIN_VERSION = 17;
const FORGEJO_TIMEOUT_MS = 20000;

/** The answer to `/api/v1/version`: the version, `signIn` when the host wants a login for it, or why there is none. */
async function forgejoVersion(
  apiUrl: string,
  timeoutMs: number,
): Promise<{ version: string } | { signIn: true } | { problem: string }> {
  try {
    const res = await fetch(`${apiUrl}/api/v1/version`, {
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
      headers: { accept: 'application/json' },
    });
    const text = await res.text();
    if (res.status === 401 || res.status === 403) return { signIn: true };
    if (!res.ok) return { problem: `answered HTTP ${res.status}` };
    const version: unknown = JSON.parse(text)?.version;
    return typeof version === 'string' ? { version } : { problem: 'answered without a version' };
  } catch (e) {
    const err = e as Error & { cause?: { message?: string } };
    if (err.name === 'TimeoutError') return { problem: `no answer within ${timeoutMs / 1000} s` };
    if (err.name === 'SyntaxError') return { problem: 'the answer is not JSON' };
    return { problem: err.cause?.message || err.message };
  }
}

/** One host: a line per problem, else one `ok` line; plain HTTP adds a warning. */
async function checkForgejoHost(
  apiUrl: string,
  webUrl: string,
  env: NodeJS.ProcessEnv,
  timeoutMs: number,
): Promise<Check[]> {
  const name = `forgejo ${apiUrl}`;
  const out: Check[] = [];
  const fail = (message: string) => out.push({ name, level: 'fail', message });
  const relogin = `store a new token with: fj --host ${apiUrl} auth add-token`;
  const unreachable = (why: string) =>
    fail(`cannot reach the API (${why}); check that the host is up and the address under forge.forgejo in config.yml`);

  let api: ForgejoApi | null = null;
  let noLogin: string | null = null;
  try {
    api = forgejoApi({ apiUrl, webUrl }, env);
  } catch (e) {
    noLogin = (e as Error).message;
  }

  let found = await forgejoVersion(apiUrl, timeoutMs);
  let rejected: number | undefined;
  if ('signIn' in found && api) {
    try {
      const version: unknown = (await api.call('GET', '/version')).data?.version;
      found = typeof version === 'string' ? { version } : { problem: 'answered without a version' };
    } catch (e) {
      const status = (e as ForgejoError).status;
      if (status === 401 || status === 403) rejected = status;
      else found = { problem: (e as Error).message };
    }
  }

  let version = '';
  if ('problem' in found) unreachable(found.problem);
  else if ('version' in found) {
    version = found.version;
    if (!(parseInt(version, 10) >= FORGEJO_MIN_VERSION))
      fail(`version ${version} is too old; upgrade the host to Forgejo ${FORGEJO_MIN_VERSION} or later`);
  }

  let login = '';
  if (noLogin) fail(noLogin);
  else if (api && !('problem' in found)) {
    if (rejected === undefined)
      try {
        login = String((await api.call('GET', '/user')).data?.login ?? 'unknown account');
      } catch (e) {
        const status = (e as ForgejoError).status;
        if (status === 401 || status === 403) rejected = status;
        else fail(`cannot check the login (${(e as Error).message}); look at the host's log and run doctor again`);
      }
    if (rejected !== undefined) fail(`the stored login was rejected (HTTP ${rejected}); ${relogin}`);
  }

  if (!out.length) out.push({ name, level: 'ok', message: `version ${version}, logged in as ${login}` });
  if (apiUrl.startsWith('http:'))
    out.push({
      name,
      level: 'warn',
      message: 'plain HTTP sends the token unencrypted; use an https address if the host has one',
    });
  return out;
}

/** The checks of every declared Forgejo host; none declared, no lines. */
export async function checkForgejo(
  forgejo: Record<string, string>,
  env: NodeJS.ProcessEnv = process.env,
  timeoutMs = FORGEJO_TIMEOUT_MS,
): Promise<Check[]> {
  const hosts = Object.entries(forgejo).map(([api, web]) => checkForgejoHost(api, web, env, timeoutMs));
  return (await Promise.all(hosts)).flat();
}

export function doctor(i: DoctorInput): Check[] {
  const checks: Check[] = [];
  const add = (name: string, level: Level, message: string) => checks.push({ name, level, message });

  // node
  const sat = i.engines ? satisfies(i.nodeVersion, i.engines) : null;
  if (sat === false) add('node', 'fail', `v${i.nodeVersion} does not satisfy engines ${i.engines}`);
  else add('node', 'ok', `v${i.nodeVersion}${i.engines ? ` (engines ${i.engines})` : ''}`);

  // tools: a tool that exists but fails `--version` is a failure too
  const tool = (label: string, cmd: string, args: string[]) => {
    const r = sh(cmd, args);
    if (r.missing) add(label, 'fail', 'not found on PATH');
    else if (r.status !== 0) add(label, 'fail', `\`${cmd} ${args.join(' ')}\` exited ${r.status}`);
    else add(label, 'ok', r.out.split('\n')[0] || 'present');
    return r;
  };
  tool('git', 'git', ['--version']);
  tool('pnpm', 'pnpm', ['--version']);
  // claude_command is only looked up, not run: it may be any wrapper that does not understand --version
  const claudeLabel = `claude_command (${i.claudeCommand})`;
  if (onPath(i.claudeCommand)) add(claudeLabel, 'ok', 'found');
  else add(claudeLabel, 'fail', 'not found on PATH');
  const gh = tool('gh', 'gh', ['--version']);
  if (!gh.missing && gh.status === 0) {
    checks.push(checkGhAuth(sh('gh', ['auth', 'status'])));
    const e = checkGhEnv(envGhAuth());
    if (e) checks.push(e);
  }
  if (onlyForgejo(i.workspace, i.forgejo ?? {}))
    for (const c of checks)
      if ((c.name === 'gh' || c.name === 'gh auth') && c.level === 'fail') {
        c.level = 'ok';
        c.message += ' (not needed: every repository is on Forgejo)';
      }

  // git identity
  const name = sh('git', ['config', 'user.name']);
  const email = sh('git', ['config', 'user.email']);
  const n = name.status === 0 ? name.out.trim() : '';
  const e = email.status === 0 ? email.out.trim() : '';
  if (!n || !e)
    add('git identity', 'fail', `${[!n && 'user.name', !e && 'user.email'].filter(Boolean).join(' and ')} not set`);
  else add('git identity', 'ok', `${n} <${e}>`);

  // factory format version
  try {
    const found = readFormatVersion(i.control);
    if (found > FORMAT_VERSION)
      throw new Error(
        `version ${found} is newer than this plugin supports (version ${FORMAT_VERSION}): update the plugin`,
      );
    const plan = planMigration(i.control);
    if (plan.changes.length || plan.from !== plan.to)
      add(
        'factory format',
        'warn',
        `version ${plan.from}, current ${plan.to}; run /sf:factory:migrate (${plan.changes.length} file(s) change)`,
      );
    else add('factory format', 'ok', `version ${plan.from} is current`);
  } catch (err) {
    add('factory format', 'fail', err instanceof Error ? err.message : String(err));
  }

  // config
  if (i.configError) add('config.yml', 'fail', i.configError);
  else if (i.configWarnings.length) add('config.yml', 'warn', i.configWarnings.join('; '));
  else add('config.yml', 'ok', 'parses with no warnings');
  if (!i.configError) {
    try {
      const added = missingConfigKeys(fs.readFileSync(path.join(i.control, 'config.yml'), 'utf8'));
      if (added.length)
        add(
          'config keys',
          'warn',
          `config.yml lacks ${added.length} key(s) of config.example.yml (defaults apply): ${added.join(', ')}; run \`migrate --add-missing-keys\``,
        );
    } catch {
      /* no config.yml: the config check above covers it */
    }
  }
  let gardenerText = '';
  if (!i.configError)
    try {
      gardenerText = fs.readFileSync(path.join(i.control, 'config.yml'), 'utf8');
    } catch {
      /* no config.yml */
    }
  const gardenerBad = gardenerSettingProblems(gardenerText);
  if (gardenerBad.length) add('gardener settings', 'warn', gardenerBad.join('; '));
  checks.push(...checkGardenerTools(gardenerText, path.join(i.workspace, '.repos'), i.hasTool ?? onPath));
  if (i.maxParallelWorkers != null) checks.push(checkBox(i.maxParallelWorkers, i.memTotalMb ?? null, i.cpus ?? null));

  if (i.protectedPaths) checks.push(checkProtectedPaths(i.protectedPaths));
  if (i.controlSync && i.controlSync.mode !== 'off') {
    const g = (...a: string[]) => sh('git', ['-C', i.control, ...a]);
    const top = g('rev-parse', '--show-toplevel');
    // the folder itself must be the repo root, not a folder inside another repo
    const isRepo = top.status === 0 && path.resolve(top.out.trim()) === path.resolve(i.control);
    checks.push(
      ...checkControlSync({
        mode: i.controlSync.mode,
        authorName: i.controlSync.author_name,
        authorEmail: i.controlSync.author_email,
        isRepo,
        hasOrigin: isRepo && g('remote', 'get-url', 'origin').status === 0,
        gitIdentity: !!n && !!e,
      }),
    );
  }
  if (i.requiredChecks) checks.push(checkRequiredChecks(i.requiredChecks));
  if (i.auditor) checks.push(checkAuditor(i.auditor));
  if (i.auditLenses && i.pluginRoot) checks.push(...checkLensFiles(i.auditLenses, i.pluginRoot));

  // dispatcher
  const d = i.dispatcher;
  add('dispatcher', 'ok', d.running ? `running (pid ${d.pid})` : 'not running');
  if (!d.running && d.lockFile)
    add('dispatcher lock', 'warn', 'stale lock file of a dead dispatcher; /sf:dispatcher:start clears it');
  if (d.passError) add('dispatcher error', 'fail', d.passError);
  if (d.restartFailure) add('dispatcher restart', 'fail', d.restartFailure[0] ?? 'self-update restart failed');
  else if (d.restartFile)
    add('dispatcher restart', 'warn', 'a restart marker is present (restart in progress or unconfirmed)');

  // repos
  const reposDir = path.join(i.workspace, '.repos');
  let repos: string[] = [];
  try {
    repos = fs.readdirSync(reposDir).sort();
  } catch {
    /* no .repos */
  }
  for (const r of repos) {
    const dir = path.join(reposDir, r);
    checks.push(...checkRustToolchain(r, hasRustProject(dir), i.hasTool ?? onPath));
    if (!fs.existsSync(path.join(dir, '.githooks'))) continue;
    const hp = sh('git', ['-C', dir, 'config', '--get', 'core.hooksPath']);
    const val = hp.status === 0 ? hp.out.trim() : '';
    if (val === '.githooks') add(`repo ${r}`, 'ok', 'core.hooksPath is .githooks');
    else
      add(
        `repo ${r}`,
        'warn',
        `has .githooks but core.hooksPath is ${val || 'unset'}; run \`git -C ${dir} config core.hooksPath .githooks\``,
      );
  }
  return checks;
}

export function formatChecks(checks: Check[]): string {
  return checks.map((c) => `${c.level.padEnd(4)}  ${c.name}: ${c.message}`).join('\n');
}
export const exitCode = (checks: Check[]): number => (checks.some((c) => c.level === 'fail') ? 1 : 0);
export function engineRange(pluginRoot: string): string | null {
  try {
    return JSON.parse(fs.readFileSync(path.join(pluginRoot, 'package.json'), 'utf8')).engines?.node ?? null;
  } catch {
    return null;
  }
}
