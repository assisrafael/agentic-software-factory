// The one place a repository's forge is chosen: Forgejo when the checkout's `origin` is on a declared host, else GitHub.

import fs from 'node:fs';
import path from 'node:path';
import { hostForRemote } from '@software-factory/core';
import { runSync } from '../cli-sync.ts';
import { loadConfig } from '../lib-config.ts';
import { forgejoForge } from './forgejo.ts';
import type { ForgejoRepo } from './forgejo-pulls.ts';
import { githubForge } from './github.ts';
import type { Forge } from './types.ts';

export type * from './types.ts';

// `origin` rarely changes and the forge is asked for often: it is read again only when the git settings file changes.
const origins = new Map<string, { key: string; url: string }>();
function originOf(repo: string): string {
  let key = '';
  try {
    const st = fs.statSync(path.join(repo, '.git', 'config'));
    key = `${st.mtimeMs}:${st.size}`;
  } catch {
    /* not a plain checkout: read every time */
  }
  const hit = origins.get(repo);
  if (key && hit?.key === key) return hit.url;
  let url = '';
  try {
    url = runSync('git', ['remote', 'get-url', 'origin'], { cwd: repo, stderr: 'ignore' }).trim();
  } catch {
    /* no origin */
  }
  origins.set(repo, { key, url });
  return url;
}

function forgejoRepoOf(dir: string): ForgejoRepo | null {
  const forgejo = loadConfig().forge.forgejo;
  if (!Object.keys(forgejo).length) return null; // nothing declared: no git call
  const url = originOf(dir);
  const host = hostForRemote(url, forgejo);
  if (!host) return null;
  const u = new URL(url);
  const address = `${u.protocol}//${u.host}${u.pathname}`;
  const bases = [host.apiUrl, host.webUrl].filter((b) => address.startsWith(`${b}/`));
  const prefix = bases.sort((a, b) => b.length - a.length)[0] as string;
  const m = /^([^/]+)\/([^/]+?)(?:\.git)?\/*$/.exec(address.slice(prefix.length + 1));
  return m ? { host, owner: m[1] as string, name: m[2] as string, dir } : null;
}

const real = (repo: string | undefined): Forge => {
  const forgejo = repo ? forgejoRepoOf(repo) : null;
  return forgejo ? forgejoForge(forgejo) : githubForge(repo);
};

let choose = real;

export const forgeFor = (repo: string | undefined): Forge => choose(repo);

/** The forge's name, for messages a person reads. */
export const forgeName = (repo: string | undefined): string => (forgeFor(repo).tool === 'gh' ? 'GitHub' : 'Forgejo');

/** For tests: every repository gets the forge `f` returns; no argument restores the real choice. */
export const useForge = (f: (repo: string | undefined) => Forge = real): void => {
  choose = f;
};
