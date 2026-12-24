// The Forgejo REST API client. It calls only the configured API address, never one the instance returns, and follows
// no redirect. The token comes from the login `fj` stored and is removed from everything that leaves this module.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { hostForRemote, redact, type ForgejoHost } from '@software-factory/core';
import { loadConfig } from '../lib-config.ts';
import { commandTimeoutMs, run, timed } from '../lib-run.ts';

const PAGE = 50;
const MAX_PAGES = 100;

/** The declared Forgejo host of the checkout's `origin`, or null: not declared (GitHub) or no `origin`. */
export async function forgejoHostOf(repo: string, forgejo = loadConfig().forge.forgejo): Promise<ForgejoHost | null> {
  if (!Object.keys(forgejo).length) return null; // nothing declared: no git call
  try {
    return hostForRemote(await run('git', ['remote', 'get-url', 'origin'], { cwd: repo, stderr: 'ignore' }), forgejo);
  } catch {
    return null;
  }
}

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

/** A failed API call; `status` is the HTTP status, undefined when no answer arrived. */
export class ForgejoError extends Error {
  readonly status: number | undefined;
  constructor(message: string, status?: number) {
    super(message);
    this.name = 'ForgejoError';
    this.status = status;
  }
}

/** `long`: the longer time limit, as for CI logs. */
export type CallOpts = { body?: unknown; long?: boolean };

export interface ForgejoApi {
  /**
   * One call to `<api address>/api/v1<route>`. Throws ForgejoError unless 2xx. `data` is the parsed JSON, or null,
   * with only the login's token removed; `text` is also redacted by pattern, for logs and messages (not for parsing).
   */
  call(method: string, route: string, opts?: CallOpts): Promise<{ status: number; text: string; data: any }>;
  /** Every item of a list endpoint, page by page. */
  list(route: string): Promise<any[]>;
}

export function forgejoApi(host: ForgejoHost, env: NodeJS.ProcessEnv = process.env): ForgejoApi {
  const token = readToken(host.apiUrl, env);
  const strip = (text: string): string =>
    text.split(token).join('[redacted]').split(encodeURIComponent(token)).join('[redacted]');
  const scrub = (text: string): string => redact(strip(text));

  async function request(method: string, route: string, { body, long }: CallOpts = {}) {
    if (!route.startsWith('/')) throw new ForgejoError(`forgejo: not an API route: ${scrub(route)}`);
    const what = `forgejo ${host.apiUrl}: ${method} ${scrub(route)}`;
    const limit = commandTimeoutMs(long);
    return timed(`forgejo ${method}`, async () => {
      let res: Response;
      let raw: string;
      try {
        res = await fetch(`${host.apiUrl}/api/v1${route}`, {
          method,
          redirect: 'manual',
          signal: AbortSignal.timeout(limit), // covers reading the body too
          headers: {
            authorization: `token ${token}`,
            accept: 'application/json',
            ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          },
          body: body === undefined ? null : JSON.stringify(body),
        });
        // not redact(): its patterns match ordinary text in a comment or body and would break the JSON
        raw = strip(await res.text());
      } catch (e) {
        // the original error is not kept: its message or cause can quote the request headers
        const err = e as Error & { cause?: { message?: string } };
        const why =
          err.name === 'TimeoutError'
            ? `no answer within ${limit / 1000} s`
            : scrub(`${err.message}${err.cause?.message ? ` (${err.cause.message})` : ''}`);
        throw new ForgejoError(`${what} failed: ${why}`);
      }
      const text = redact(raw);
      if (!res.ok) {
        const shown = text.replace(/\s+/g, ' ').trim().slice(0, 300);
        throw new ForgejoError(`${what} answered HTTP ${res.status}${shown ? `: ${shown}` : ''}`, res.status);
      }
      let data: any = null;
      try {
        data = JSON.parse(raw);
      } catch {
        /* a log or an empty body */
      }
      return { status: res.status, text, data, total: res.headers.get('x-total-count') };
    });
  }

  return {
    call: request,
    list: async (route) => {
      const all: any[] = [];
      const join = route.includes('?') ? '&' : '?';
      for (let page = 1; page <= MAX_PAGES; page++) {
        const { data, total } = await request('GET', `${route}${join}limit=${PAGE}&page=${page}`);
        if (!Array.isArray(data)) throw new ForgejoError(`forgejo ${host.apiUrl}: GET ${scrub(route)} is not a list`);
        all.push(...data);
        // the instance may cap a page below `limit`, so a short page does not mean the last one
        if (!data.length || (total !== null && all.length >= Number(total))) return all;
      }
      throw new ForgejoError(`forgejo ${host.apiUrl}: GET ${scrub(route)} has more than ${MAX_PAGES} pages`);
    },
  };
}
