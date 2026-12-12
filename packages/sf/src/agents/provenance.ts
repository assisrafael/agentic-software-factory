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

/** Rewrites the branch's own commits whose trailers are wrong (unpushed ones only), keeping merges from the base. */
export async function fixBranchProvenance(
  repo: string,
  branch: string,
  base: string,
  task: string,
  baseBranch?: string,
): Promise<ProvenanceFix> {
  const out: ProvenanceFix = { rewritten: [], pushedBad: [] };
  if (!(await gitOk(repo, 'rev-parse', '--verify', `refs/heads/${branch}`))) return out;
  const not: string[] = [];
  if (baseBranch)
    for (const r of [baseBranch, `origin/${baseBranch}`])
      if (await gitOk(repo, 'rev-parse', '--verify', `${r}^{commit}`)) not.push(r);
  const range = [
    'rev-list',
    '--reverse',
    '--topo-order',
    `${base}..${branch}`,
    ...(not.length ? ['--not', ...not] : []),
  ];
  const shas = (await git(repo, ...range)).split('\n').filter(Boolean);
  const map = new Map<string, string>();
  for (const sha of shas) {
    const parents = (await git(repo, 'rev-list', '--parents', '-n', '1', sha)).split(' ').slice(1);
    const newParents = parents.map((p) => map.get(p) ?? p);
    const isMerge = parents.length > 1;
    const message = await git(repo, 'log', '-1', '--format=%B', sha);
    let next = message;
    if (!isMerge && !taskOk(message, task)) {
      if ((await git(repo, 'branch', '-r', '--contains', sha)) !== '') {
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
      GIT_AUTHOR_NAME: await fmt('%an'),
      GIT_AUTHOR_EMAIL: await fmt('%ae'),
      GIT_AUTHOR_DATE: await fmt('%aI'),
      GIT_COMMITTER_NAME: await fmt('%cn'),
      GIT_COMMITTER_EMAIL: await fmt('%ce'),
      GIT_COMMITTER_DATE: await fmt('%cI'),
    };
    const tree = await git(repo, 'rev-parse', `${sha}^{tree}`);
    const args = ['-C', repo, 'commit-tree', tree, ...newParents.flatMap((p) => ['-p', p])];
    const created = (await run('git', args, { input: next, env })).trim();
    map.set(sha, created);
    if (next !== message) out.rewritten.push(sha.slice(0, 7));
  }
  const tip = await git(repo, 'rev-parse', branch);
  const newTip = map.get(tip);
  if (newTip) await git(repo, 'update-ref', `refs/heads/${branch}`, newTip, tip);
  return out;
}
