// A directory the gardener has finished with is stored with its current hash, so it is not proposed again until
// its code changes: when a run ends with nothing to fix, and when its pull request is merged or closed without
// merging. Gardener pull requests are reviewed by the independent reviewer like any other task; a rejected change
// ends as a closed pull request and so is not proposed again either.
import type { GardenerOutcome } from './agents/gardener.ts';
import { loadState, saveState, treeHash } from './gardener-state.ts';
import { run } from './lib.ts';

/** Stores `hash` for the directory in the gardener's state file. Returns false when there is no hash. */
export function markDirectoryDone(gardenerDir: string, directory: string, hash: string | null | undefined): boolean {
  if (!hash) return false;
  const state = loadState(gardenerDir);
  state.hashes[directory] = hash;
  saveState(gardenerDir, state);
  return true;
}

type HashFn = (repo: string, directory: string) => Promise<string | null>;

/** A run that ended with nothing to fix stores the directory's current hash; any other outcome stores nothing. */
export async function recordRunEnd(o: {
  outcome: GardenerOutcome;
  repo: string;
  directory: string;
  gardenerDir: string;
  hash?: HashFn;
}): Promise<boolean> {
  if (o.outcome.kind !== 'nothing') return false;
  return markDirectoryDone(o.gardenerDir, o.directory, await (o.hash ?? treeHash)(o.repo, o.directory));
}

export type PrState = 'open' | 'merged' | 'closed';

const ghState = async (pr: string, repo: string): Promise<PrState> => {
  const s = (await run('gh', ['pr', 'view', pr, '--json', 'state', '--jq', '.state'], { cwd: repo })).trim();
  return s === 'MERGED' ? 'merged' : s === 'CLOSED' ? 'closed' : 'open';
};

/**
 * A gardener pull request that is merged, or closed without merging, stores its directory's current hash
 * (the post-merge hash for a merged one; `dirHash` of the record when the current one cannot be read).
 * An open pull request stores nothing. Returns the state seen.
 */
export async function recordPrEnd(o: {
  pr: string;
  repo: string;
  directory: string;
  dirHash?: string;
  gardenerDir: string;
  state?: (pr: string, repo: string) => Promise<PrState>;
  hash?: HashFn;
}): Promise<PrState> {
  const st = await (o.state ?? ghState)(o.pr, o.repo);
  if (st === 'open') return st;
  const h = (await (o.hash ?? treeHash)(o.repo, o.directory)) ?? o.dirHash ?? null;
  markDirectoryDone(o.gardenerDir, o.directory, h);
  return st;
}
