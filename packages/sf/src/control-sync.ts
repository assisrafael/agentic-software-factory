// Keeps the factory folder in git: commits its `paths` and, in `push` mode, rebases onto origin and pushes.
// Never forces, never autostashes. State (last attempt, what was already logged) lives in memory only.

import fs from 'node:fs';
import path from 'node:path';
import { run } from './lib-run.ts';

export interface ControlSyncSettings {
  mode: string;
  interval_minutes: number;
  paths: string[];
  author_name: string | null;
  author_email: string | null;
}

export const SYNC_MESSAGE = 'Sync factory files';

interface SyncState {
  last: number;
  logged: Set<string>;
  /** origin sha at which a rebase conflicted: retried only once origin moves past it. */
  conflictAt: string | null;
}
const states = new Map<string, SyncState>();
const stateOf = (dir: string): SyncState => {
  let s = states.get(dir);
  if (!s) states.set(dir, (s = { last: 0, logged: new Set(), conflictAt: null }));
  return s;
};
/** Forgets the in-memory state (tests). */
export function resetControlSync(): void {
  states.clear();
}

const errText = (e: unknown): string =>
  (e instanceof Error ? e.message : String(e))
    .replace(/^Command failed: /, '')
    .trim()
    .split('\n')
    .slice(0, 4)
    .join(' | ');

/** One sync attempt of the folder `dir`; returns the lines to report. `now` is in ms. */
export async function syncControl(dir: string, cfg: ControlSyncSettings, now = Date.now()): Promise<string[]> {
  const out: string[] = [];
  if (cfg.mode !== 'commit' && cfg.mode !== 'push') return out;
  const st = stateOf(dir);
  if (st.last && now - st.last < cfg.interval_minutes * 60_000) return out;
  const once = (msg: string) => {
    if (!st.logged.has(msg)) {
      st.logged.add(msg);
      out.push(`control sync: ${msg}`);
    }
  };
  const git = (args: string[]) => run('git', ['-C', dir, ...args], { long: true });

  let gitDir: string;
  try {
    gitDir = path.resolve(dir, (await git(['rev-parse', '--git-dir'])).trim());
  } catch (e) {
    once(`not a git repo: ${errText(e)}`);
    return out;
  }
  const busy = ['rebase-merge', 'rebase-apply', 'MERGE_HEAD', 'index.lock'].find((f) =>
    fs.existsSync(path.join(gitDir, f)),
  );
  if (busy) {
    once(`skipped, ${busy} present`);
    return out;
  }
  for (const f of ['rebase-merge', 'rebase-apply', 'MERGE_HEAD', 'index.lock'])
    st.logged.delete(`skipped, ${f} present`);
  st.last = now;

  try {
    const paths = cfg.paths.filter((p) => fs.existsSync(path.join(dir, p)));
    if (paths.length) {
      const changed = (await git(['status', '--porcelain', '--', ...paths])).trim();
      if (changed) {
        await git(['add', '--', ...paths]);
        const id: string[] = [];
        if (cfg.author_name) id.push('-c', `user.name=${cfg.author_name}`);
        if (cfg.author_email) id.push('-c', `user.email=${cfg.author_email}`);
        await git([...id, 'commit', '-m', SYNC_MESSAGE, '--', ...paths]);
        out.push('control sync: committed factory files');
      }
    }
  } catch (e) {
    once(`commit failed: ${errText(e)}`);
    return out;
  }
  if (cfg.mode !== 'push') return out;

  try {
    const branch = (await git(['rev-parse', '--abbrev-ref', 'HEAD'])).trim();
    if (branch === 'HEAD') {
      once('skipped, detached HEAD');
      return out;
    }
    await git(['fetch', 'origin']);
    const ref = `origin/${branch}`;
    const remote = await git(['rev-parse', '--verify', '--quiet', ref]).then(
      (s) => s.trim(),
      () => null,
    );
    if (remote !== null && st.conflictAt === remote) return out; // origin has not moved since the conflict
    if (remote !== null) {
      const [behind, ahead] = (await git(['rev-list', '--left-right', '--count', `${ref}...HEAD`]))
        .trim()
        .split(/\s+/)
        .map(Number);
      if (!behind && !ahead) return out;
      if (behind) {
        try {
          await git(['rebase', ref]);
        } catch (e) {
          await git(['rebase', '--abort']).catch(() => undefined);
          st.conflictAt = remote;
          once(`rebase onto ${ref} failed, aborted, local commits kept: ${errText(e)}`);
          return out;
        }
      }
      st.conflictAt = null;
      if (!(await git(['rev-list', '--count', `${ref}..HEAD`])).trim().replace(/^0$/, '')) return out;
    }
    await git(['push', 'origin', `HEAD:refs/heads/${branch}`]);
    out.push(`control sync: pushed ${branch}`);
    st.logged.clear();
  } catch (e) {
    once(`push failed: ${errText(e)}`);
  }
  return out;
}
