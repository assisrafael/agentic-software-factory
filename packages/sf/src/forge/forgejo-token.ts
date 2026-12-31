// The token of the login `fj` stored. Apart from the API client so that the command runner can use it for git.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Where `fj` keeps its logins: the XDG data folder, or Application Support on macOS. */
function keyFiles(env: NodeJS.ProcessEnv): string[] {
  const home = env.HOME || os.homedir();
  return [
    path.join(env.XDG_DATA_HOME || path.join(home, '.local/share'), 'forgejo-cli/keys.json'),
    path.join(home, 'Library/Application Support/forgejo-cli.forgejo-cli/keys.json'),
  ];
}

/** The token `fj` stored for the API address. Its host keys are `host[:port][/path]`. */
export function readToken(apiUrl: string, env: NodeJS.ProcessEnv = process.env): string {
  const hint = `Store one with: fj --host ${apiUrl} auth add-token`;
  const files = keyFiles(env);
  const file = files.find((f) => fs.existsSync(f));
  if (!file) throw new Error(`no Forgejo login for ${apiUrl}: there is no ${files[0]}. ${hint}`);
  let keys: any;
  try {
    keys = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    // the parser's message quotes the file, which holds tokens
    throw new Error(`no Forgejo login for ${apiUrl}: cannot read ${file} as JSON. ${hint}`);
  }
  const url = new URL(apiUrl);
  const name = `${url.host}${url.pathname}`.replace(/\/$/, '');
  const token: unknown = (keys?.hosts?.[name] ?? keys?.hosts?.[keys?.aliases?.[name]])?.token;
  if (typeof token !== 'string' || !token.trim()) throw new Error(`no Forgejo login for ${apiUrl} in ${file}. ${hint}`);
  return token.trim();
}
