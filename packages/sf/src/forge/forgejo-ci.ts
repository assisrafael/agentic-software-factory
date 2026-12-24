// Forgejo check results: the commit statuses of a head commit, as the status entries `classifyChecks` reads.

import type { ForgejoApi } from './forgejo-api.ts';
import type { ForgejoRepo } from './forgejo-pulls.ts';

// only `success` is green and `failure` or `error` red; anything else, known or not, is still waiting
const STATES: Record<string, string> = { success: 'SUCCESS', failure: 'FAILURE', error: 'FAILURE' };

// Actions names a status `<workflow> / <job> (<event>)`; other statuses keep their context as the name.
const ACTIONS = /^(.+?) \/ (.+?)(?: \([a-z_]+\))?$/;

/** The latest status of each context: every earlier one (before a re-run, say) stays listed. */
export async function commitChecks(api: ForgejoApi, repo: ForgejoRepo, sha: string): Promise<any[]> {
  const path = `/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.name)}`;
  const latest = new Map<string, any>();
  for (const s of await api.list(`${path}/commits/${encodeURIComponent(sha)}/statuses`)) {
    const context = String(s.context ?? '');
    if (!latest.has(context) || Number(s.id) > Number(latest.get(context).id)) latest.set(context, s);
  }
  return [...latest].map(([context, s]) => {
    const [, workflowName, name] = ACTIONS.exec(context) ?? [];
    // the link is rebuilt on the web address from the run and job numbers
    const job = /\/actions\/runs\/(\d+)\/jobs\/(\d+)$/.exec(String(s.target_url ?? ''));
    return {
      __typename: 'StatusContext',
      context,
      ...(name ? { name, workflowName } : {}),
      state: STATES[String(s.status)] ?? 'PENDING',
      targetUrl: job ? `${repo.host.webUrl}/${repo.owner}/${repo.name}/actions/runs/${job[1]}/jobs/${job[2]}` : '',
    };
  });
}
