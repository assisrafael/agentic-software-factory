// Forgejo pull requests: find, create, update, label, read, merge and close them. Links are built on the host's web address and the number
// is read from the stored link; no address the instance returns is followed or recorded.

import { run } from '../lib-run.ts';
import { forgejoApi, ForgejoError, type ForgejoApi } from './forgejo-api.ts';
import { commitChecks } from './forgejo-ci.ts';
import { forgejoReviews } from './forgejo-reviews.ts';
import type { ForgejoHost } from '@software-factory/core';
import type { NewPr, PrBranches, PrLabel, PrMergeInfo, PrView } from './types.ts';

// waits before asking again for a merge refused with no visible reason: Forgejo works out mergeability after a push
const MERGE_RETRY_MS = [1000, 3000];
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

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

  // A refused merge answers 405 or 409 with a message that does not tell the causes apart, so the reason is read from
  // the pull request and its checks. `wait`: it may pass on its own. null: it is merged after all.
  const refusal = async (pr: string, head: string | undefined): Promise<{ why: string; wait?: boolean } | null> => {
    const p = await get(pr);
    if (p.merged) return null;
    if (state(p) !== 'OPEN') return { why: 'the pull request is closed' };
    if (p.draft === true) return { why: 'the pull request is a draft ("WIP:" title)' };
    const sha = String(p.head?.sha ?? '');
    if (head && sha !== head)
      return { why: `its head is ${sha.slice(0, 7)}, not the approved ${head.slice(0, 7)}`, wait: true };
    if ((await mergeable(p)) === 'CONFLICTING') return { why: `it conflicts with ${String(p.base?.ref)}` };
    const checks = await commitChecks(api(), repo, sha);
    const named = (wanted: string) => checks.filter((c) => c.state === wanted).map((c) => String(c.context));
    const failed = named('FAILURE');
    if (failed.length) return { why: `failing checks: ${failed.join(', ')}` };
    const pending = named('PENDING');
    if (pending.length) return { why: `checks not finished: ${pending.join(', ')}` };
    return { why: 'no cause visible (a branch rule, or mergeability not worked out yet)', wait: true };
  };

  return {
    ...forgejoReviews(repo, api, numberOf),
    merge: async (pr: string, method: string, head?: string): Promise<void> => {
      const route = `${base}/pulls/${numberOf(pr)}/merge`;
      for (let attempt = 0; ; attempt++) {
        try {
          await api().call('POST', route, {
            body: { Do: method, ...(head ? { head_commit_id: head } : {}) },
            long: true,
          });
          return;
        } catch (e) {
          if (!(e instanceof ForgejoError) || (e.status !== 405 && e.status !== 409)) throw e;
          const r = await refusal(pr, head);
          if (!r) return;
          const delay = r.wait ? MERGE_RETRY_MS[attempt] : undefined;
          if (delay === undefined) throw new Error(`Forgejo refused the merge (HTTP ${e.status}): ${r.why}`);
          await pause(delay);
        }
      }
    },
    comment: async (pr: string, body: string): Promise<void> => {
      await api().call('POST', `${base}/issues/${numberOf(pr)}/comments`, { body: { body } });
    },
    /** A pull request already closed only loses its branch; a merged one is refused. A fork's branch is left alone. */
    close: async (pr: string, comment: string): Promise<void> => {
      const p = await get(pr);
      if (p.merged) throw new Error(`${pr} is already merged`);
      if (state(p) === 'OPEN') {
        await api().call('POST', `${base}/issues/${numberOf(pr)}/comments`, { body: { body: comment } });
        await api().call('PATCH', `${base}/pulls/${numberOf(pr)}`, { body: { state: 'closed' } });
      }
      const branch = String(p.head?.ref ?? '');
      // `BRANCH` also keeps "." and ".." path segments out of the route
      if (crossRepo(p) || branch === p.base?.ref || !BRANCH.test(branch) || branch.includes('..')) return;
      try {
        await api().call('DELETE', `${base}/branches/${branch.split('/').map(encodeURIComponent).join('/')}`);
      } catch (e) {
        if (!(e instanceof ForgejoError) || e.status !== 404) throw e; // 404: deleted already
      }
    },
    mergeInfo: async (pr: string): Promise<PrMergeInfo | null> => {
      try {
        const p = await get(pr);
        return {
          state: state(p),
          mergeCommit: p.merged && p.merge_commit_sha ? { oid: String(p.merge_commit_sha) } : null,
          mergedBy: p.merged && p.merged_by?.login ? { login: String(p.merged_by.login) } : null,
        };
      } catch {
        return null;
      }
    },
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
        // not read here: null makes the PR pass ask `readFeedback`
        reviews: null,
        comments: [],
      };
    },
  };
}
