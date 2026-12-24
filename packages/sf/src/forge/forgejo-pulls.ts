// Forgejo pull requests: find, create, update, label and read them. Links are built on the host's web address and the number
// is read from the stored link; no address the instance returns is followed or recorded.

import { run } from '../lib-run.ts';
import { forgejoApi, type ForgejoApi } from './forgejo-api.ts';
import { commitChecks } from './forgejo-ci.ts';
import type { ForgejoHost } from '@software-factory/core';
import type { NewPr, PrBranches, PrLabel, PrView } from './types.ts';

export type ForgejoRepo = { host: ForgejoHost; owner: string; name: string; dir: string };

// what the instance names is checked before git gets it: a commit id, and a branch name that cannot read as an option
const SHA = /^[0-9a-f]{40,64}$/;
const BRANCH = /^[\p{L}\p{N}_][\p{L}\p{N}_./@+#=,%-]*$/u;

const WIP = /^\s*(\[WIP\]|WIP:)/i;
const draftTitle = (title: string, draft: boolean): string => (draft && !WIP.test(title) ? `WIP: ${title}` : title);
// every marker in front, as one left over would still make it a draft
const readyTitle = (title: string): string => title.replace(/^(\s*(\[WIP\]|WIP:))+\s*/i, '');

export function forgejoPulls(repo: ForgejoRepo, api: () => ForgejoApi = () => forgejoApi(repo.host)) {
  const base = `/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.name)}`;
  const web = `${repo.host.webUrl}/${repo.owner}/${repo.name}/pulls/`;

  /** The number in a stored link (or a bare number); a link to anywhere else is refused. */
  const numberOf = (pr: string): number => {
    const rest = pr.toLowerCase().startsWith(web.toLowerCase()) ? pr.slice(web.length) : pr;
    if (!/^\d+$/.test(rest)) throw new Error(`${pr} is not a pull request of ${repo.owner}/${repo.name}`);
    return Number(rest);
  };
  const get = async (pr: string): Promise<any> => (await api().call('GET', `${base}/pulls/${numberOf(pr)}`)).data;
  const link = (n: unknown): string => {
    if (!Number.isInteger(n)) throw new Error('forgejo: the answer names no pull request number');
    return `${web}${n as number}`;
  };
  const crossRepo = (p: any): boolean => !p?.head?.repo || p.head.repo.full_name !== p.base?.repo?.full_name;
  const state = (p: any): string => (p.merged ? 'MERGED' : p.state === 'closed' ? 'CLOSED' : 'OPEN');

  // `mergeable: false` does not mean a conflict (the API check saw it for drafts, failing required checks and outdated
  // branches too), so git decides: a trial merge of the head into the base as it is on the remote now.
  const mergeable = async (p: any): Promise<string> => {
    if (p.mergeable === true) return 'MERGEABLE';
    const sha = String(p.head?.sha ?? '');
    const target = String(p.base?.ref ?? '');
    const head = String(p.head?.ref ?? '');
    if (!SHA.test(sha) || !BRANCH.test(target) || !BRANCH.test(head)) return 'UNKNOWN';
    const git = (...args: string[]) => run('git', ['-C', repo.dir, ...args], { stderr: 'ignore' });
    try {
      await git('fetch', '-q', 'origin', `+refs/heads/${target}:refs/remotes/origin/${target}`);
      try {
        await git('cat-file', '-e', `${sha}^{commit}`);
      } catch {
        await git('fetch', '-q', 'origin', `refs/heads/${head}`);
      }
    } catch {
      return 'UNKNOWN'; // git fetch exits 1 too (a locked ref), which must not read as a conflict
    }
    try {
      await git('merge-tree', '--write-tree', '--no-messages', `refs/remotes/origin/${target}`, sha);
      return 'MERGEABLE';
    } catch (e) {
      // merge-tree exits 1 for a conflict; anything else (no such commit, no answer) says nothing
      const { status } = e as { status?: number };
      return status === 1 ? 'CONFLICTING' : 'UNKNOWN';
    }
  };

  /** The repository's label of that name, created when there is none; labels are referenced by id. */
  const labelId = async ({ name, color, description }: PrLabel): Promise<number> => {
    let found = (await api().list(`${base}/labels`)).find((l) => l.name === name);
    found ??= (await api().call('POST', `${base}/labels`, { body: { name, color: `#${color}`, description } })).data;
    if (!Number.isInteger(found?.id)) throw new Error(`forgejo: the answer names no id for the label ${name}`);
    return found.id as number;
  };
  const labelsOf = async (pr: string, name: string): Promise<any[]> =>
    ((await get(pr)).labels ?? []).filter((l: any) => l.name === name);

  return {
    /** Writes nothing when the pull request has the label. */
    addLabel: async (pr: string, label: PrLabel): Promise<void> => {
      if ((await labelsOf(pr, label.name)).length) return;
      const id = await labelId(label);
      await api().call('POST', `${base}/issues/${numberOf(pr)}/labels`, { body: { labels: [id] } });
    },
    removeLabel: async (pr: string, name: string): Promise<void> => {
      for (const { id } of await labelsOf(pr, name))
        await api().call('DELETE', `${base}/issues/${numberOf(pr)}/labels/${Number(id)}`);
    },
    /** Forgejo has no draft field to set: a "WIP:" title is what makes a draft. */
    setDraft: async (pr: string, draft: boolean): Promise<void> => {
      const current = String((await get(pr)).title ?? '');
      const title = draft ? draftTitle(current, true) : readyTitle(current);
      if (title !== current) await api().call('PATCH', `${base}/pulls/${numberOf(pr)}`, { body: { title } });
    },
    /** The open pull request of a branch of this repository (one from a fork with the same branch name is not ours). */
    findPr: async (branch: string): Promise<string> => {
      const found = (await api().list(`${base}/pulls?state=open`)).find((p) => p.head?.ref === branch && !crossRepo(p));
      if (!found) throw new Error(`no open pull request for ${branch}`);
      return link(found.number);
    },
    readBranches: async (pr: string): Promise<PrBranches> => {
      const p = await get(pr);
      return { headRefName: p.head?.ref, baseRefName: p.base?.ref, isCrossRepository: crossRepo(p) };
    },
    createPr: async ({ head, base: target, title, body, draft }: NewPr): Promise<string> => {
      const res = await api().call('POST', `${base}/pulls`, {
        body: { head, base: target, title: draftTitle(title, draft), body },
      });
      return link(res.data?.number);
    },
    /** Keeps a draft a draft: the "WIP:" title is what makes it one. */
    updatePr: async (pr: string, { title, body }: { title: string; body: string }): Promise<void> => {
      const current = await get(pr);
      await api().call('PATCH', `${base}/pulls/${numberOf(pr)}`, {
        body: { title: draftTitle(title, current.draft === true), body },
      });
    },
    state: async (pr: string): Promise<string> => state(await get(pr)),
    view: async (pr: string): Promise<PrView> => {
      const p = await get(pr);
      const open = state(p) === 'OPEN';
      const sha = String(p.head?.sha ?? '');
      return {
        state: state(p),
        ...(open ? { mergeable: await mergeable(p) } : {}),
        isDraft: p.draft === true,
        labels: (p.labels ?? []).map((l: any) => ({ name: String(l.name) })),
        headRefOid: sha,
        statusCheckRollup: open && sha ? await commitChecks(api(), repo, sha) : [],
        // reviews and comments are not read yet
        reviews: [],
        comments: [],
      };
    },
  };
}
