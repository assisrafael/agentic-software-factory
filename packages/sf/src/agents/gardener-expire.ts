// An ignored gardener pull request must not stop the gardener for good: one still open after
// `gardener.pr_timeout_days` is closed with a comment, its record is cancelled, and its directory is marked as
// handled with the directory's current hash, so the gardener moves on and proposes it again only after the
// directory changes. The clock, the close call and the hash lookup are injectable.

import path from 'node:path';
import type { Config, TaskStore } from '@software-factory/core';
import { run, event, ts, taskStore } from '../lib.ts';
import { loadState, saveState, treeHash } from '../gardener-state.ts';

export interface OpenGardenerPr {
  /** The gardener record's file. */
  file: string;
  /** Pull request number or URL. */
  pr: string;
  /** Repository checkout (its folder name is the `repo:` of the record). */
  repo: string;
  /** Directory the pull request tidies, relative to the repo root. */
  directory: string;
  /** Hash recorded on the gardener record, used only when the current hash cannot be read. */
  dirHash?: string;
  /** When the pull request was opened (ms since the epoch). */
  openedAt: number;
}

export interface ExpireOptions {
  cfg: Config;
  prs: OpenGardenerPr[];
  /** Folder holding the gardener's state file. */
  gardenerDir: string;
  now?: () => number;
  store?: TaskStore;
  /** Closes the pull request with the comment; default `gh pr close`. */
  close?: (pr: OpenGardenerPr, comment: string) => Promise<void>;
  /** Current hash of a directory; default the git tree hash at HEAD. */
  hash?: (repo: string, directory: string) => Promise<string | null>;
}

export interface ExpireResult {
  closed: string[];
  kept: string[];
  failed: { file: string; error: string }[];
}

const DAY = 24 * 3600e3;

/** The directory a gardener record tidies, read from its title ("Tidy <dir>: N findings"). */
export const directoryOfTitle = (title: string): string | null =>
  /^Tidy (.+?): \d+ findings?$/.exec(title)?.[1] ?? null;

const ghClose = async (p: OpenGardenerPr, comment: string): Promise<void> => {
  await run('gh', ['pr', 'close', p.pr, '--delete-branch', '--comment', comment], { cwd: p.repo });
};

/** Closes every gardener pull request older than the timeout and marks its directory as done. */
export async function expireGardenerPrs(o: ExpireOptions): Promise<ExpireResult> {
  const now = (o.now ?? Date.now)();
  const days = o.cfg.gardener.pr_timeout_days;
  const store = o.store ?? taskStore;
  const res: ExpireResult = { closed: [], kept: [], failed: [] };
  for (const p of o.prs) {
    if (now - p.openedAt < days * DAY) {
      res.kept.push(p.file);
      continue;
    }
    try {
      const comment = `The gardener closed this pull request: it was still open after ${days} days. The directory ${p.directory} is marked as handled and will be proposed again only after it changes.`;
      await (o.close ?? ghClose)(p, comment);
      const h = (await (o.hash ?? treeHash)(p.repo, p.directory)) ?? p.dirHash ?? null;
      if (h) {
        const state = loadState(o.gardenerDir);
        state.hashes[p.directory] = h;
        saveState(o.gardenerDir, state);
      }
      store.update(p.file, [
        { set: { status: 'cancelled', updated: ts() } },
        { log: `gardener pull request closed after ${days} days without a decision` },
      ]);
      event('gardener_pr_expired', path.basename(p.file, '.md'), { pr: p.pr, directory: p.directory });
      res.closed.push(p.file);
    } catch (e) {
      res.failed.push({ file: p.file, error: String((e as Error).message).split('\n')[0] ?? 'error' });
    }
  }
  return res;
}
