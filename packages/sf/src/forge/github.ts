// The GitHub forge: pull request, check and review operations through the `gh` command line tool, run in the repository folder.

import { run } from '../lib-run.ts';
import { runSync } from '../cli-sync.ts';
import type { Alert, Forge, PrInline, PrReview } from './types.ts';

const VIEW_FIELDS = 'mergeable,mergeStateStatus,statusCheckRollup,reviews,comments,headRefOid,isDraft,labels,state';

const BIG = 64 * 1024 * 1024;

// Open code-scanning alerts of the PR head (ref refs/pull/<n>/head): rule, file and line.
export function parseAlerts(json: string): Alert[] {
  const data = JSON.parse(json);
  if (!Array.isArray(data)) return [];
  return data.map((a: any) => ({
    rule: String(a?.rule?.id ?? a?.rule?.name ?? 'alert'),
    path: String(a?.most_recent_instance?.location?.path ?? ''),
    line: a?.most_recent_instance?.location?.start_line ?? null,
    message: String(a?.most_recent_instance?.message?.text ?? a?.rule?.description ?? ''),
  }));
}

const prNumber = (pr: string): string => pr.replace(/^.*\//, '');

// `--paginate --slurp` wraps the pages in one outer array; flatten it into a single list.
const pages = (out: string): any[] => {
  const v = JSON.parse(out);
  return Array.isArray(v) ? v.flat() : [];
};

/** `repo` undefined: no checkout to run in (only meaningful when `pr` is a URL). */
export function githubForge(repo: string | undefined): Forge {
  const gh = async (args: string[], opts: { long?: boolean; maxBuffer?: number } = {}) =>
    (await run('gh', args, { cwd: repo, ...opts })).trim();
  const closeArgs = (pr: string, comment: string) => ['pr', 'close', pr, '--delete-branch', '--comment', comment];

  const apiList = async (path: string) => pages(await gh(['api', path, '--paginate', '--slurp']));
  // Reviews and inline comments both come from the REST API, so `pull_request_review_id` and a review's `id` are the same
  // numeric id (`gh pr view --json reviews` gives GraphQL node ids that never match).
  const inlineComments = (pr: string): Promise<PrInline[]> =>
    apiList(`repos/{owner}/{repo}/pulls/${prNumber(pr)}/comments`);

  return {
    tool: 'gh',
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
    view: async (pr) => JSON.parse(await gh(['pr', 'view', pr, '--json', VIEW_FIELDS], { maxBuffer: BIG })),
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

    rerunFailed: async (failed) => {
      let n = 0;
      for (const id of new Set(failed.map((f) => f.runId).filter(Boolean))) {
        try {
          await gh(['run', 'rerun', id, '--failed'], { long: true, maxBuffer: BIG });
          n++;
        } catch {
          /* cannot rerun (too old, no permission): the failure counts */
        }
      }
      return n;
    },
    failureLog: async (f) => {
      const view = (...a: string[]) => gh(['run', 'view', f.runId, ...a], { long: true, maxBuffer: BIG });
      let step = '';
      let log = '';
      try {
        const jobs: any[] = JSON.parse(await view('--json', 'jobs')).jobs ?? [];
        const job =
          jobs.find((j) => j.name === f.name) ?? jobs.find((j) => String(j.conclusion).toLowerCase() === 'failure');
        step = String(
          (job?.steps ?? []).find((s: any) => String(s.conclusion).toLowerCase() === 'failure')?.name ?? '',
        );
      } catch {
        /* no step name */
      }
      try {
        log = await view('--log-failed');
      } catch {
        /* no log */
      }
      return { step, log };
    },

    readFeedback: async (pr) => {
      const view = JSON.parse(await gh(['pr', 'view', pr, '--json', 'createdAt']));
      const reviews: PrReview[] = (await apiList(`repos/{owner}/{repo}/pulls/${prNumber(pr)}/reviews`)).map((r) => ({
        id: r.id,
        author: r.user,
        body: r.body,
        state: r.state,
        submittedAt: r.submitted_at,
      }));
      return { reviews, inline: await inlineComments(pr), createdAt: String(view.createdAt ?? '') };
    },
    inlineComments,
    comment: async (pr, body) => {
      await gh(['pr', 'comment', prNumber(pr), '--body', body]);
    },
    canWrite: async (login) => {
      const path = `repos/{owner}/{repo}/collaborators/${encodeURIComponent(login)}/permission`;
      return ['write', 'maintain', 'admin'].includes(await gh(['api', path, '--jq', '.permission']));
    },

    threads: {
      reply: async (pr, commentId, body) => {
        const path = `repos/{owner}/{repo}/pulls/${prNumber(pr)}/comments/${commentId}/replies`;
        await gh(['api', '-X', 'POST', path, '-f', `body=${body}`]);
      },
      list: async (pr) => {
        const nwo = (await gh(['repo', 'view', '--json', 'nameWithOwner', '--jq', '.nameWithOwner'])).split('/');
        const q =
          'query($o:String!,$r:String!,$n:Int!){repository(owner:$o,name:$r){pullRequest(number:$n){reviewThreads(first:100){nodes{id isResolved comments(first:1){nodes{databaseId}}}}}}}';
        const res = JSON.parse(
          await gh([
            'api',
            'graphql',
            '-f',
            `query=${q}`,
            '-f',
            `o=${nwo[0]}`,
            '-f',
            `r=${nwo[1]}`,
            '-F',
            `n=${prNumber(pr)}`,
          ]),
        );
        return (res.data?.repository?.pullRequest?.reviewThreads?.nodes ?? []).map((x: any) => ({
          id: String(x.id),
          resolved: !!x.isResolved,
          first: String(x.comments?.nodes?.[0]?.databaseId ?? ''),
        }));
      },
      resolve: async (threadId) => {
        const q = 'mutation($t:ID!){resolveReviewThread(input:{threadId:$t}){thread{isResolved}}}';
        await gh(['api', 'graphql', '-f', `query=${q}`, '-f', `t=${threadId}`]);
      },
    },
    healing: true,
    codeScanningAlerts: async (pr) => {
      const n = pr.match(/(\d+)\s*$/)?.[1] ?? pr;
      const path = `repos/{owner}/{repo}/code-scanning/alerts?ref=refs/pull/${n}/head&state=open&per_page=30`;
      return parseAlerts(await gh(['api', path], { maxBuffer: BIG }));
    },
  };
}
