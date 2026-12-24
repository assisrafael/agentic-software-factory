// Forgejo reviews, mapped to what `selectFeedback` reads (GitHub's state names), and who may write to the repository.

import type { ForgejoApi } from './forgejo-api.ts';
import type { ForgejoRepo } from './forgejo-pulls.ts';
import type { Forge, PrInline, PrReview } from './types.ts';

const STATES: Record<string, string> = { REQUEST_CHANGES: 'CHANGES_REQUESTED', COMMENT: 'COMMENTED' };
const WRITERS = ['write', 'admin', 'owner'];

const iso = (when: unknown): string => {
  const t = Date.parse(String(when ?? ''));
  return Number.isFinite(t) ? new Date(t).toISOString() : '';
};

export function forgejoReviews(
  repo: ForgejoRepo,
  api: () => ForgejoApi,
  numberOf: (pr: string) => number,
): Pick<Forge, 'readFeedback' | 'inlineComments' | 'canWrite'> {
  const base = `/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.name)}`;

  const read = async (pr: string): Promise<{ reviews: PrReview[]; inline: PrInline[] }> => {
    const route = `${base}/pulls/${numberOf(pr)}/reviews`;
    const reviews: PrReview[] = [];
    const inline: PrInline[] = [];
    for (const r of await api().list(route)) {
      // a draft, or a request for someone's review: nothing was said yet
      if (r.state === 'PENDING' || r.state === 'REQUEST_REVIEW') continue;
      // `submitted_at` is when the draft was started; submitting it sets `updated_at` (marking it stale does not).
      // A stale review still counts, as a review of an older commit does on GitHub.
      const submittedAt = iso(r.updated_at || r.submitted_at);
      reviews.push({
        id: r.id,
        author: r.user,
        body: r.body,
        state: r.dismissed ? 'DISMISSED' : (STATES[r.state] ?? String(r.state)),
        submittedAt,
      });
      if (r.comments_count === 0) continue;
      // this endpoint has no pages
      const { data } = await api().call('GET', `${route}/${Number(r.id)}/comments`);
      if (!Array.isArray(data)) throw new Error('forgejo: the review comments are not a list');
      for (const c of data) {
        const comment: PrInline = {
          id: c.id,
          user: c.user,
          body: c.body,
          path: c.path,
          line: c.position || null,
          original_line: c.original_position || null,
          created_at: iso(c.created_at),
          pull_request_review_id: r.id,
        };
        // Forgejo files a reply to a thread under the thread's first review, whose time does not change. A comment
        // newer than its review is therefore such a reply: a comment review of its own, as on GitHub.
        if (Date.parse(comment.created_at as string) > Date.parse(submittedAt)) {
          const id = `${r.id}-reply-${c.id}`;
          reviews.push({ id, author: c.user, body: '', state: 'COMMENTED', submittedAt: comment.created_at as string });
          comment.pull_request_review_id = id;
        }
        inline.push(comment);
      }
    }
    return { reviews, inline };
  };

  return {
    readFeedback: async (pr) => {
      const { data } = await api().call('GET', `${base}/pulls/${numberOf(pr)}`);
      return { ...(await read(pr)), createdAt: iso(data?.created_at) };
    },
    inlineComments: async (pr) => (await read(pr)).inline,
    // Forgejo answers this only to a repository or site admin, or about the token's own user; a refusal throws
    canWrite: async (login) => {
      const { data } = await api().call('GET', `${base}/collaborators/${encodeURIComponent(login)}/permission`);
      return WRITERS.includes(String(data?.permission));
    },
  };
}
