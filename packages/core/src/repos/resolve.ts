import fs from 'node:fs';
import path from 'node:path';
import { hostForRemote } from '../config/forge.ts';

export interface ResolvedRepo {
  /** The reference as written. */
  ref: string;
  /** Local path the reference maps to (absolute). */
  path: string;
  /** The path exists (as a directory). */
  exists: boolean;
  /** The path is a git repo (has a `.git` entry). */
  isGit: boolean;
  /** True when the repo is usable: it exists and is a git repo. */
  ok: boolean;
  /** What to do, set when `ok` is false. */
  error?: string;
}

const GITHUB_URL =
  /^(?:https?:\/\/(?:www\.)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([^/\s]+)\/([^/\s]+?)(?:\.git)?\/*$/i;

/**
 * The repository an address on a declared Forgejo host names, or null. `url` is the address the engine uses: built
 * on the host's API address (the web address may be out of the engine's reach), so it carries no user. An address
 * with a password, a query or a fragment is refused: a token must not end up in a remote address.
 */
function forgejoRepo(value: string, forgejo: Record<string, string>): { name: string; url: string } | null {
  const host = hostForRemote(value, forgejo);
  if (!host) return null;
  const u = new URL(value);
  if (u.password || u.search || u.hash) return null;
  const address = `${u.protocol}//${u.host}${u.pathname}`;
  // the longest of the host's two addresses that matches, as in hostForRemote
  const base = [host.apiUrl, host.webUrl]
    .filter((b) => address.startsWith(`${b}/`))
    .sort((a, b) => b.length - a.length)[0] as string;
  const m = /^([^/]+)\/([^/]+?)(?:\.git)?\/*$/.exec(address.slice(base.length + 1));
  const [, owner, name] = m ?? [];
  if (!owner || !name || name === '.' || name === '..') return null;
  return { name, url: `${host.apiUrl}/${owner}/${name}.git` };
}

/** Maps a `repo:` value to a local path without touching the disk. Returns null for an empty or invalid reference. */
export function repoPathFor(
  ref: string,
  workspaceRoot: string,
  forgejo: Record<string, string> = {},
): { path: string; kind: 'name' | 'url' | 'path'; name?: string; url?: string } | null {
  const value = ref.trim();
  if (!value) return null;
  const gh = GITHUB_URL.exec(value);
  if (gh) {
    const name = gh[2];
    if (!name || name === '.' || name === '..') return null;
    return { path: path.join(workspaceRoot, '.repos', name), kind: 'url', name, url: value };
  }
  const fj = forgejoRepo(value, forgejo);
  if (fj) return { path: path.join(workspaceRoot, '.repos', fj.name), kind: 'url', name: fj.name, url: fj.url };
  if (value === '.') return { path: path.resolve(workspaceRoot), kind: 'path' }; // the workspace root itself (a monorepo)
  if (path.isAbsolute(value)) return { path: path.resolve(value), kind: 'path' };
  if (/^[A-Za-z0-9._-]+\/*$/.test(value)) {
    const name = value.replace(/\/+$/, '');
    if (name === '.' || name === '..') return null;
    return { path: path.join(workspaceRoot, '.repos', name), kind: 'name', name };
  }
  return null;
}

/**
 * Resolves a task's `repo:` reference to a local path: a bare name is
 * `<workspaceRoot>/.repos/<name>`, `.` is the workspace root, a GitHub URL or an address
 * on a declared Forgejo host maps to `.repos/<name>`, an absolute path is used as is. Never clones; says what to do when the repo is missing.
 */
export function resolveRepo(ref: string, workspaceRoot: string, forgejo: Record<string, string> = {}): ResolvedRepo {
  const mapped = repoPathFor(ref, workspaceRoot, forgejo);
  if (!mapped) {
    return {
      ref,
      path: '',
      exists: false,
      isGit: false,
      ok: false,
      error: `invalid repo reference "${ref}": use a repo name, a GitHub URL, an address on a declared Forgejo host or an absolute path`,
    };
  }
  const exists = isDir(mapped.path);
  const isGit = exists && fs.existsSync(path.join(mapped.path, '.git'));
  const base = { ref, path: mapped.path, exists, isGit };
  if (exists && isGit) return { ...base, ok: true };
  let error: string;
  if (!exists) {
    if (mapped.kind === 'path') error = `repo path ${mapped.path} does not exist: fix the path in repo:`;
    else {
      const clone = mapped.url ? `git clone ${mapped.url} ${mapped.path}` : `git clone <url> ${mapped.path}`;
      error = `repo "${mapped.name}" is not cloned at ${mapped.path}: clone it (${clone}) or fix the name in repo:`;
    }
  } else error = `${mapped.path} exists but is not a git repo: clone the repo there or fix repo:`;
  return { ...base, ok: false, error };
}

function isDir(p: string): boolean {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}
