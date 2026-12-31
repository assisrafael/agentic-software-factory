// Git's login on the declared Forgejo hosts: the token of the `fj` login as an HTTP header, handed to git through
// GIT_CONFIG_* variables, so it is in no remote address, git settings file or argument list. Only the engine's own
// network commands get it; agents do not (agentEnv does not keep these variables).

import { loadConfig } from '../lib-config.ts';
import { readToken } from './forgejo-token.ts';

/** The git commands that talk to a remote. Others (and their hooks) get no token. */
const NETWORK = new Set(['clone', 'fetch', 'ls-remote', 'pull', 'push']);

/**
 * `env` plus, for each declared host with a stored login, the header for both of its addresses. git applies it only
 * to addresses under them. Redirects are not followed there, so the header never leaves the host. A host without a
 * login is skipped: a public repository or another credential still works. Undefined when there is nothing to add.
 */
export function forgejoGitEnv(
  env: NodeJS.ProcessEnv = process.env,
  forgejo: Record<string, string> = loadConfig().forge.forgejo,
): NodeJS.ProcessEnv | undefined {
  const config: [string, string][] = [];
  for (const [apiUrl, webUrl] of Object.entries(forgejo)) {
    let token: string;
    try {
      token = readToken(apiUrl, env);
    } catch {
      continue;
    }
    // git over HTTP takes a token as the password of basic authentication; Forgejo ignores the user name
    const header = `Authorization: Basic ${Buffer.from(`oauth2:${token}`).toString('base64')}`;
    for (const base of new Set([apiUrl, webUrl]))
      config.push([`http.${base}/.extraHeader`, header], [`http.${base}/.followRedirects`, 'false']);
  }
  if (!config.length) return undefined;
  const first = Number(env.GIT_CONFIG_COUNT) || 0;
  const out: NodeJS.ProcessEnv = { ...env, GIT_CONFIG_COUNT: String(first + config.length) };
  config.forEach(([key, value], i) => {
    out[`GIT_CONFIG_KEY_${first + i}`] = key;
    out[`GIT_CONFIG_VALUE_${first + i}`] = value;
  });
  return out;
}

/** The environment for a command the engine runs: with the login for a git network command, else `env` as given. */
export function commandEnv(cmd: string, args: string[], env?: NodeJS.ProcessEnv): NodeJS.ProcessEnv | undefined {
  if (cmd !== 'git' || !NETWORK.has((args[0] === '-C' ? args[2] : args[0]) ?? '')) return env;
  return forgejoGitEnv(env) ?? env;
}
