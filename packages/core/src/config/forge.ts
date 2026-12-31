import { redact } from '../redact.ts';
import type { Config } from './types.ts';

export interface ForgejoHost {
  /** The address the engine calls, without a trailing slash. */
  apiUrl: string;
  /** The address used in links shown to people. */
  webUrl: string;
}

/** An http(s) address with no user, password, query or fragment, without a trailing slash; else null. */
function address(value: unknown): string | null {
  if (typeof value !== 'string' || !/^https?:\/\/[^/]/i.test(value)) return null;
  let u: URL;
  try {
    u = new URL(value);
  } catch {
    return null;
  }
  if (u.username || u.password || u.search || u.hash) return null;
  return u.href.replace(/\/+$/, '');
}

/** Validates `forge.forgejo` in place: a wrong entry gets a warning and is removed. */
export function checkForge(cfg: Config, warnings: string[]): void {
  const forge = cfg.forge as unknown as Record<string, unknown>;
  for (const k of Object.keys(forge))
    if (k !== 'forgejo') {
      warnings.push(`config: unknown key forge.${redact(k)} (expected forgejo); ignoring it`);
      delete forge[k];
    }
  let map = forge.forgejo;
  if (map === null || map === '{}') map = {};
  if (typeof map !== 'object' || Array.isArray(map)) {
    warnings.push('config: forge.forgejo must be a map of API address to web address; ignoring it');
    map = {};
  }
  const hosts: Record<string, string> = {};
  const taken = new Set<string>();
  for (const [key, value] of Object.entries(map as Record<string, unknown>)) {
    const api = address(key);
    const web = value === null ? api : address(value);
    const ignore = (why: string) => warnings.push(`config: forge.forgejo entry "${redact(key)}" ${why}; ignoring it`);
    if (!api) ignore('must start with a quoted http(s) address without a user, password or query');
    else if (!web) ignore('has a web address that is not an http(s) address without a user, password or query');
    else if (taken.has(api) || taken.has(web)) ignore('repeats an address of another host');
    else {
      hosts[api] = web;
      taken.add(api).add(web);
    }
  }
  forge.forgejo = hosts;
}

/**
 * The declared host a remote address belongs to, or null (GitHub). Scheme, host, port and sub-path must match either
 * the API or the web address; a user in the remote is ignored. SSH remotes written `user@host:path` never match.
 */
export function hostForRemote(remote: string, forgejo: Record<string, string>): ForgejoHost | null {
  let u: URL;
  try {
    u = new URL(remote.trim());
  } catch {
    return null;
  }
  const url = `${u.protocol}//${u.host}${u.pathname}`;
  let found: ForgejoHost | null = null;
  let length = 0;
  // the longest matching address wins, so a host on a sub-path is preferred to one at the root
  for (const [apiUrl, webUrl] of Object.entries(forgejo))
    for (const base of [apiUrl, webUrl])
      if (url.startsWith(`${base}/`) && base.length > length) {
        found = { apiUrl, webUrl };
        length = base.length;
      }
  return found;
}
