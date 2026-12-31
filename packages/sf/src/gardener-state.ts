// The gardener's memory, kept in one file in the gardener folder: the git tree hash of every directory it has
// handled, where it stopped inside a large directory, and the day of its last run. A hash that is missing or
// differs means the directory is due. A change of the tool set or its settings clears the whole map.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { run } from './lib.ts';

export interface GardenerState {
  /** Fingerprint of the tool set and its settings the hashes were recorded under. */
  config: string;
  /** Directory (repo-relative) to the git tree hash it had when last handled. */
  hashes: Record<string, string>;
  /** Where the work inside a directory still being worked on stopped, or null. */
  position: { dir: string; cursor: string } | null;
  /** Day of the last run (YYYY-MM-DD), or null. */
  lastRun: string | null;
}

export const STATE_FILE = 'state.json';

export const emptyState = (config = ''): GardenerState => ({ config, hashes: {}, position: null, lastRun: null });

/** Stable fingerprint of the tool set and its settings (key order does not matter). */
export function configFingerprint(settings: unknown): string {
  const canon = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(canon)
      : v && typeof v === 'object'
        ? Object.fromEntries(
            Object.entries(v as Record<string, unknown>)
              .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
              .map(([k, x]) => [k, canon(x)]),
          )
        : v;
  return createHash('sha256')
    .update(JSON.stringify(canon(settings)) ?? 'null')
    .digest('hex');
}

const isStrMap = (v: unknown): v is Record<string, string> =>
  !!v && typeof v === 'object' && !Array.isArray(v) && Object.values(v).every((x) => typeof x === 'string');

/** Reads the state; a missing, unreadable or damaged file gives an empty state (every directory due). */
export function loadState(dir: string): GardenerState {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(dir, STATE_FILE), 'utf8')) as Record<string, unknown>;
    if (!j || typeof j !== 'object' || typeof j.config !== 'string' || !isStrMap(j.hashes)) return emptyState();
    const p = j.position as { dir?: unknown; cursor?: unknown } | null | undefined;
    const position =
      p && typeof p.dir === 'string' && typeof p.cursor === 'string' ? { dir: p.dir, cursor: p.cursor } : null;
    const lastRun = typeof j.lastRun === 'string' ? j.lastRun : null;
    return { config: j.config, hashes: { ...j.hashes }, position, lastRun };
  } catch {
    return emptyState();
  }
}

/** Writes the state atomically (temp file, then rename). */
export function saveState(dir: string, state: GardenerState): void {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, STATE_FILE);
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(state, null, 2)}\n`);
  fs.renameSync(tmp, file);
}

/** The state to use with this configuration: the stored one, or an empty one when the fingerprint changed. */
export function stateFor(dir: string, settings: unknown): GardenerState {
  const config = configFingerprint(settings);
  const s = loadState(dir);
  return s.config === config ? s : emptyState(config);
}

/** A directory is due when it has no stored hash or the stored one differs from the current one. */
export function isDue(state: GardenerState, directory: string, hash: string | null): boolean {
  if (!hash) return true;
  return state.hashes[directory] !== hash;
}

/** The git tree hash of a directory at HEAD of the repo, or null when it cannot be read. */
export async function treeHash(repoDir: string, directory: string): Promise<string | null> {
  try {
    const out = await run('git', ['rev-parse', `HEAD:${directory}`], { cwd: repoDir });
    return out.trim() || null;
  } catch {
    return null;
  }
}
