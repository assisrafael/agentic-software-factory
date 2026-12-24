import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { repoPathFor } from './resolve.ts';

export interface CloneResult {
  ref: string;
  /** Where the repo lives (absolute). */
  path: string;
  /** True when this call cloned it, false when it was already there. */
  cloned: boolean;
}

export interface CloneOptions {
  /** The declared Forgejo hosts (`forge.forgejo`). */
  forgejo?: Record<string, string>;
  /** Where to declare a host, named when an address is refused. */
  configFile?: string;
  /** The environment git runs with (it carries the Forgejo login); default: this process's. */
  env?: NodeJS.ProcessEnv;
}

/**
 * Clones a GitHub or declared-Forgejo URL into `<workspace>/.repos/<name>`; does nothing when that folder exists.
 * A bare name or an absolute path cannot be cloned (no URL): it must already exist.
 * Only the planner, init and the `repo clone` command call this, never the dispatcher's pass.
 */
export function cloneRepo(ref: string, workspace: string, opts: CloneOptions = {}): CloneResult {
  const mapped = repoPathFor(ref, workspace, opts.forgejo);
  if (!mapped) {
    // an address may carry a password: do not repeat it
    const shown = ref.replace(/\/\/[^/\s]*@/, '//');
    const hint = /^https?:\/\//i.test(ref.trim())
      ? ` (for a Forgejo repository, declare its host under forge.forgejo in ${opts.configFile ?? 'config.yml'})`
      : '';
    throw new Error(`invalid repo reference "${shown}": use a GitHub URL or a repo name${hint}`);
  }
  if (fs.existsSync(mapped.path)) return { ref, path: mapped.path, cloned: false };
  if (!mapped.url) throw new Error(`cannot clone "${ref}": it is not a GitHub URL and ${mapped.path} does not exist`);
  fs.mkdirSync(path.dirname(mapped.path), { recursive: true });
  try {
    execFileSync('git', ['clone', '--', mapped.url, mapped.path], {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...(opts.env ?? process.env), GIT_TERMINAL_PROMPT: '0' },
    });
  } catch (e) {
    fs.rmSync(mapped.path, { recursive: true, force: true });
    const err = (e as { stderr?: Buffer }).stderr?.toString().trim();
    throw new Error(`git clone ${mapped.url} failed: ${err || (e as Error).message}`);
  }
  return { ref, path: mapped.path, cloned: true };
}

/** Clones every `repos:` entry that is a repository address and not yet cloned. Returns the results; throws on the first failure. */
export function cloneMissingRepos(refs: unknown[], workspace: string, opts: CloneOptions = {}): CloneResult[] {
  const out: CloneResult[] = [];
  for (const r of refs) {
    const ref = String(r);
    if (repoPathFor(ref, workspace, opts.forgejo)?.kind !== 'url') continue;
    out.push(cloneRepo(ref, workspace, opts));
  }
  return out;
}
