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
  /** What the last attempt could not do (null = it went through); persisted for `status` and the sidebar. */
  problem: string | null;
  /** When the last attempt went through (ms), 0 = never. */
  ok: number;
  /** Attempts made (not counting skips). */
  tries: number;
}
const states = new Map<string, SyncState>();
const stateOf = (dir: string): SyncState => {
  let s = states.get(dir);
  if (!s) states.set(dir, (s = { last: 0, logged: new Set(), conflictAt: null, problem: null, ok: 0, tries: 0 }));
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

/** What `status` and the sidebar show: written by the dispatcher after each attempt, read by the view process. */
export interface ControlSyncStatus {
  mode: string;
  /** ISO time of the last attempt that went through, or null. */
  last_ok: string | null;
  /** ISO time of the last attempt. */
  last_attempt: string;
  /** Why the last attempt did not go through (a conflict, a failed push or commit), or null. */
  problem: string | null;
}
export const controlSyncFile = (dir: string): string => path.join(dir, '.dispatcher', 'control-sync.json');

export function readControlSync(dir: string): ControlSyncStatus | null {
  try {
    const v = JSON.parse(fs.readFileSync(controlSyncFile(dir), 'utf8'));
    return v && typeof v.last_attempt === 'string' ? (v as ControlSyncStatus) : null;
  } catch {
    return null;
  }
}

/** The line `status` and the sidebar show for the sync state; `needsYou` is true for a problem. */
export function controlSyncLine(s: ControlSyncStatus): { text: string; needsYou: boolean } {
  const when = s.last_ok ? `last synced ${s.last_ok.slice(0, 16).replace('T', ' ')}` : 'never synced yet';
  if (s.problem) return { text: `factory folder not synced (${when}): ${s.problem}`, needsYou: true };
  return { text: `factory folder ${when}`, needsYou: false };
}

/** One sync attempt of the folder `dir`; returns the lines to report. `now` is in ms. */
export async function syncControl(dir: string, cfg: ControlSyncSettings, now = Date.now()): Promise<string[]> {
  if (cfg.mode !== 'commit' && cfg.mode !== 'push') return [];
  const st = stateOf(dir);
  const before = st.tries;
  const out = await attempt(dir, cfg, now);
  if (st.tries !== before) {
    try {
      const status: ControlSyncStatus = {
        mode: cfg.mode,
        last_ok: st.ok ? new Date(st.ok).toISOString() : null,
        last_attempt: new Date(now).toISOString(),
        problem: st.problem,
      };
      fs.mkdirSync(path.dirname(controlSyncFile(dir)), { recursive: true });
      fs.writeFileSync(controlSyncFile(dir), JSON.stringify(status));
    } catch {
      /* the state file is only for display */
    }
  }
  return out;
}

async function attempt(dir: string, cfg: ControlSyncSettings, now: number): Promise<string[]> {
  const out: string[] = [];
  if (cfg.mode !== 'commit' && cfg.mode !== 'push') return out;
  const st = stateOf(dir);
  if (st.last && now - st.last < cfg.interval_minutes * 60_000) return out;
  const once = (msg: string) => {
    st.problem = msg;
    if (!st.logged.has(msg)) {
      st.logged.add(msg);
      out.push(`control sync: ${msg}`);
    }
  };
  const id: string[] = [];
  if (cfg.author_name) id.push('-c', `user.name=${cfg.author_name}`);
  if (cfg.author_email) id.push('-c', `user.email=${cfg.author_email}`);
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
    const keep = st.problem;
    once(`skipped, ${busy} present`);
    st.problem = keep; // a git operation in progress is not a sync problem
    return out;
  }
  for (const f of ['rebase-merge', 'rebase-apply', 'MERGE_HEAD', 'index.lock'])
    st.logged.delete(`skipped, ${f} present`);
  st.last = now;
  st.tries++;
  st.problem = null;

  try {
    const paths = cfg.paths.filter((p) => fs.existsSync(path.join(dir, p)));
    if (paths.length) {
      const changed = (await git(['status', '--porcelain', '--', ...paths])).trim();
      if (changed) {
        await git(['add', '--', ...paths]);
        await git([...id, 'commit', '-m', SYNC_MESSAGE, '--', ...paths]);
        out.push('control sync: committed factory files');
      }
    }
  } catch (e) {
    once(`commit failed: ${errText(e)}`);
    return out;
  }
  if (cfg.mode !== 'push') {
    st.ok = now;
    return out;
  }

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
    if (remote !== null && st.conflictAt === remote) {
      // origin has not moved since the conflict
      st.problem = `rebase onto ${ref} conflicts, local commits kept; resolve by hand`;
      return out;
    }
    if (remote !== null) {
      const [behind, ahead] = (await git(['rev-list', '--left-right', '--count', `${ref}...HEAD`]))
        .trim()
        .split(/\s+/)
        .map(Number);
      if (!behind && !ahead) {
        st.ok = now;
        return out;
      }
      if (behind) {
        try {
          await git([...id, 'rebase', ref]);
        } catch (e) {
          await git(['rebase', '--abort']).catch(() => undefined);
          st.conflictAt = remote;
          once(`rebase onto ${ref} failed, aborted, local commits kept: ${errText(e)}`);
          st.problem = `rebase onto ${ref} conflicts, local commits kept; resolve by hand`;
          return out;
        }
      }
      st.conflictAt = null;
      if (!(await git(['rev-list', '--count', `${ref}..HEAD`])).trim().replace(/^0$/, '')) {
        st.ok = now;
        return out;
      }
    }
    await git(['push', 'origin', `HEAD:refs/heads/${branch}`]);
    out.push(`control sync: pushed ${branch}`);
    st.logged.clear();
    st.ok = now;
  } catch (e) {
    once(`push failed: ${errText(e)}`);
  }
  return out;
}
