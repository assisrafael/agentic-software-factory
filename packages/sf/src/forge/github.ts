// The GitHub forge: pull request operations through the `gh` command line tool, run in the repository folder.

import { run } from '../lib-run.ts';
import { runSync } from '../cli-sync.ts';
import type { Forge } from './types.ts';

const VIEW_FIELDS = 'mergeable,mergeStateStatus,statusCheckRollup,reviews,comments,headRefOid,isDraft,labels,state';

/** `repo` undefined: no checkout to run in (only meaningful when `pr` is a URL). */
export function githubForge(repo: string | undefined): Forge {
  const gh = async (args: string[], opts: { long?: boolean; maxBuffer?: number } = {}) =>
    (await run('gh', args, { cwd: repo, ...opts })).trim();
  const closeArgs = (pr: string, comment: string) => ['pr', 'close', pr, '--delete-branch', '--comment', comment];

  return {
    findPr: (branch) => gh(['pr', 'view', branch, '--json', 'url', '-q', '.url'], { long: true }),
    readBranches: async (pr) =>
      JSON.parse(await gh(['pr', 'view', pr, '--json', 'headRefName,baseRefName,isCrossRepository'])),
    createPr: async ({ head, base, title, body, draft }) => {
      const out = await gh(
        [
          'pr',
          'create',
          '--head',
          head,
          '--base',
          base,
          '--title',
          title,
          '--body',
          body,
          ...(draft ? ['--draft'] : []),
        ],
        { long: true },
      );
      return out.split('\n').pop() as string;
    },
    updatePr: async (pr, { title, body }) => {
      await gh(['pr', 'edit', pr, '--title', title, '--body', body], { long: true });
    },
    view: async (pr) =>
      JSON.parse(await gh(['pr', 'view', pr, '--json', VIEW_FIELDS], { maxBuffer: 64 * 1024 * 1024 })),
    state: (pr) => gh(['pr', 'view', pr, '--json', 'state', '-q', '.state']),
    addLabel: async (pr, { name, color, description }) => {
      try {
        await gh(['label', 'create', name, '--color', color, '--description', description]);
      } catch {
        /* exists already */
      }
      await gh(['pr', 'edit', pr, '--add-label', name]);
    },
    removeLabel: async (pr, label) => {
      await gh(['pr', 'edit', pr, '--remove-label', label]);
    },
    setDraft: async (pr, draft) => {
      await gh(['pr', 'ready', pr, ...(draft ? ['--undo'] : [])]);
    },
    merge: async (pr, method) => {
      await gh(['pr', 'merge', pr, `--${method}`], { long: true });
    },
    close: async (pr, comment) => {
      await gh(closeArgs(pr, comment));
    },
    closeSync: (pr, comment) => {
      runSync('gh', closeArgs(pr, comment), { cwd: repo });
    },
    mergeInfoSync: (pr) => {
      try {
        return JSON.parse(
          runSync('gh', ['pr', 'view', pr, '--json', 'state,mergeCommit,mergedBy'], { cwd: repo, stderr: 'ignore' }),
        );
      } catch {
        return null;
      }
    },
  };
}
