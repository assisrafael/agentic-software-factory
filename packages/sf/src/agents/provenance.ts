// Safety net for the provenance trailers (gap 10 of docs/GUARDRAILS.md): when a builder or resolver has ended,
// every new commit on its branch is checked with the CI rule (scripts/provenance-trailers.mjs, one shared parser).
// A commit whose trailers are split across blocks, or that lacks `Factory-Task`, is rewritten (message only,
// same tree) when it is not on GitHub yet; a pushed one is never rewritten.

import { git, gitOk, run } from '../lib.ts';
// @ts-expect-error plain ESM script without types
import { normaliseTrailers, taskTrailers } from '../../../../scripts/provenance-trailers.mjs';

export type ProvenanceFix = { rewritten: string[]; pushedBad: string[] };

const taskOk = (message: string, task: string): boolean => {
  const found = (taskTrailers as (m: string) => string[])(message);
  return found.length > 0 && found.every((v) => v === task);
};

/**
 * Fix the unpushed commits of `branch` (since `base`) in `repo`. Rewrites them in place with plumbing, so the
 * worktree that has the branch checked out stays valid (trees are unchanged). Returns the short shas it
 * rewrote and those of pushed commits that fail the rule and were left alone.
 */
export function fixBranchProvenance(
  repo: string,
  branch: string,
  base: string,
  task: string,
  baseBranch?: string,
): ProvenanceFix {
  const out: ProvenanceFix = { rewritten: [], pushedBad: [] };
  if (!gitOk(repo, 'rev-parse', '--verify', `refs/heads/${branch}`)) return out;
  // commits merged in from the base branch are not the task's own: exclude whatever the base branch has
  const not = baseBranch
    ? [baseBranch, `origin/${baseBranch}`].filter((r) => gitOk(repo, 'rev-parse', '--verify', `${r}^{commit}`))
    : [];
  const range = [
    'rev-list',
    '--reverse',
    '--topo-order',
    `${base}..${branch}`,
    ...(not.length ? ['--not', ...not] : []),
  ];
  const shas = git(repo, ...range)
    .split('\n')
    .filter(Boolean);
  const map = new Map<string, string>();
  const pushed = (sha: string): boolean => git(repo, 'branch', '-r', '--contains', sha) !== '';
  for (const sha of shas) {
    const parents = git(repo, 'rev-list', '--parents', '-n', '1', sha).split(' ').slice(1);
    const newParents = parents.map((p) => map.get(p) ?? p);
    const isMerge = parents.length > 1;
    const message = git(repo, 'log', '-1', '--format=%B', sha);
    let next = message;
    if (!isMerge && !taskOk(message, task)) {
      if (pushed(sha)) {
        out.pushedBad.push(sha.slice(0, 7));
      } else {
        const fixed = (normaliseTrailers as (m: string, t: string) => { message: string; changed: boolean })(
          message,
          task,
        );
        if (fixed.changed && taskOk(fixed.message, task)) next = fixed.message;
      }
    }
    if (next === message && newParents.every((p, i) => p === parents[i])) continue;
    const fmt = (f: string) => git(repo, 'log', '-1', `--format=${f}`, sha);
    const env = {
      ...process.env,
      GIT_AUTHOR_NAME: fmt('%an'),
      GIT_AUTHOR_EMAIL: fmt('%ae'),
      GIT_AUTHOR_DATE: fmt('%aI'),
      GIT_COMMITTER_NAME: fmt('%cn'),
      GIT_COMMITTER_EMAIL: fmt('%ce'),
      GIT_COMMITTER_DATE: fmt('%cI'),
    };
    const tree = git(repo, 'rev-parse', `${sha}^{tree}`);
    const args = ['-C', repo, 'commit-tree', tree, ...newParents.flatMap((p) => ['-p', p])];
    const created = commitTree(args, next, env);
    map.set(sha, created);
    if (next !== message) out.rewritten.push(sha.slice(0, 7));
  }
  const tip = git(repo, 'rev-parse', branch);
  const newTip = map.get(tip);
  if (newTip) git(repo, 'update-ref', `refs/heads/${branch}`, newTip, tip);
  return out;
}

function commitTree(args: string[], message: string, env: NodeJS.ProcessEnv): string {
  return run('git', args, { input: message, env }).trim();
}
