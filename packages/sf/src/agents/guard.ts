// What an agent may not do to the control folder, decided before the fact: the deny rules every `claude -p`
// run starts with (`--disallowedTools`). Rules are best effort: they stop the file tools (Edit, Write,
// NotebookEdit) and the Bash commands they name, not every way a shell can write a file. The task-file lock
// (lockTask in lib.ts) and the snapshot-and-revert backstop (restoreAgentEdits) cover what these rules cannot;
// docs/GUARDRAILS.md lists the three layers and the gaps.

import path from 'node:path';
import { ROLES } from '../journal.ts';
import { ROOT } from '../lib.ts';
import type { Role } from '../journal.ts';

/** Control-folder entries an agent never writes, relative to the factory folder. */
export const CONTROL_PATHS = ['projects', 'tasks', 'config.yml', '.dispatcher'];

// `//` marks an absolute path in a permission rule.
const abs = (p: string): string => `/${path.resolve(p)}`;

// Commands that publish or change the remote or the pull request: the engine does these, no role needs them.
const PUBLISH = [
  'git push',
  'git -C * push',
  'git remote add',
  'git remote set-url',
  'gh pr merge',
  'gh pr review',
  'gh pr comment',
  'gh pr edit',
  'gh pr create',
  'gh pr close',
  'gh pr reopen',
  'gh pr ready',
  'gh api',
  'gh auth',
  'gh secret',
  'gh release',
  'gh issue',
  'gh workflow',
  'gh run rerun',
  'gh run cancel',
];

// What a read-only role (reviewer, auditor, planner, scout) may not run on top: anything that writes to the
// repository. Reading (`git diff`, `git log`, `git show`, `gh pr view`) stays open.
const GIT_WRITE = [
  'add',
  'commit',
  'reset',
  'checkout',
  'switch',
  'restore',
  'merge',
  'rebase',
  'cherry-pick',
  'revert',
  'apply',
  'am',
  'clean',
  'rm',
  'mv',
  'stash',
  'tag',
  'pull',
  'branch -d',
  'branch -D',
  'branch -m',
  'branch -M',
  'branch -f',
  'branch -c',
  'branch -C',
  'worktree',
];
const GH_WRITE = [
  'repo',
  'pr checkout',
  'run delete',
  'cache',
  'label',
  'ssh-key',
  'gpg-key',
  'extension',
  'alias',
  'config',
];

/** The roles with read-only `git` and `gh`; a null role (the scout) is read-only too. */
export const READ_ONLY_ROLES: readonly (Role | null)[] = ['reviewer', 'auditor', 'planner', null];

// A command prefix as the two rule forms the existing rules use.
const bash = (cmd: string): string[] => [`Bash(${cmd})`, `Bash(${cmd}:*)`, `Bash(${cmd} *)`];

/**
 * The `git`, `gh` and `fj` limits of one role, as deny rules. Deny rules, not an allow-list: in permission mode `auto`
 * an allow rule only pre-approves the commands it names and does not block the others (the classifier still
 * decides them), so a list of allowed commands would limit nothing. Best effort: a shell has other ways to reach
 * the same commands (`git -c x=y push`, a script, `env git push`).
 */
export function commandRules(role: Role | null): string[] {
  // The Forgejo CLI, every subcommand, for every role: it would use a login stored for the dispatcher.
  const rules: string[] = bash('fj');
  for (const c of PUBLISH) rules.push(...bash(c));
  if (READ_ONLY_ROLES.includes(role)) {
    for (const c of GIT_WRITE) rules.push(...bash(`git ${c}`));
    for (const c of GH_WRITE) rules.push(...bash(`gh ${c}`));
  } else {
    // builder and resolver: local git only, no `gh` at all
    rules.push(...bash('gh'));
  }
  return rules;
}

/**
 * The deny rules for an agent of `role` (null for a read-only scout, which has no CLI at all): writing under
 * the control folder, running the engine, and running the CLI of any other role.
 */
export function denyRules(control: string, role: Role | null): string[] {
  const rules: string[] = [];
  // Only Edit rules are valid for files: claude rejects Write(...) and NotebookEdit(...) deny rules ("only
  // Edit(path) rules are") and one Edit rule covers every file-editing tool (verified with claude -p).
  for (const p of CONTROL_PATHS) {
    const target = abs(path.join(control, p));
    rules.push(`Edit(${target})`, `Edit(${target}/**)`);
  }
  // Running the engine, not mentioning its files: `git add packages/sf/dist/dispatch.mjs` or `cat` stay allowed.
  rules.push('Bash(node *dispatch.mjs*)', `Bash(node ${path.resolve(ROOT)}/dist/*)`);
  for (const r of ROLES) if (r !== role) rules.push(`Bash(sf-${r}:*)`, `Bash(sf-${r} *)`);
  rules.push(...commandRules(role));
  return rules;
}

// Variables an agent keeps from the dispatcher's environment: what the shell, the toolchain, git and `claude`
// itself need. Token variables (GH_TOKEN, GITHUB_TOKEN, NPM_TOKEN, cloud keys) are not inherited.
const ENV_KEEP = [
  'PATH', 'HOME', 'LANG', 'LANGUAGE', 'LC_ALL', 'TZ', 'USER', 'LOGNAME', 'SHELL', 'TERM', 'TMPDIR', 'PWD', 'COLORTERM',
  'NODE_OPTIONS', 'NODE_EXTRA_CA_CERTS', 'SSL_CERT_FILE', 'SSL_CERT_DIR', 'PNPM_HOME', 'CI', 'EDITOR',
  'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'http_proxy', 'https_proxy', 'no_proxy',
]; // prettier-ignore
const ENV_KEEP_PREFIX = [
  'LC_',
  'XDG_',
  'CLAUDE_',
  'ANTHROPIC_',
  'GIT_AUTHOR_',
  'GIT_COMMITTER_',
  'COREPACK_',
  'NVM_',
  'VOLTA_',
];
// A kept prefix never lets a credential through: `CLAUDE_CODE_OAUTH_TOKEN` and `ANTHROPIC_API_KEY` are the
// agent's own login and stay, every other name that looks like a secret goes.
const ENV_OWN_LOGIN = /^(CLAUDE_CODE_OAUTH_TOKEN|ANTHROPIC_API_KEY|ANTHROPIC_AUTH_TOKEN)$/;
const SECRET_NAME = /(TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL|API_?KEY|PRIVATE_KEY)/i;

/** The dispatcher's environment without its token variables. */
export function agentEnv(src: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(src)) {
    if (v == null) continue;
    if (ENV_OWN_LOGIN.test(k) || ENV_KEEP.includes(k)) env[k] = v;
    else if (ENV_KEEP_PREFIX.some((p) => k.startsWith(p)) && !SECRET_NAME.test(k)) env[k] = v;
  }
  return env;
}
