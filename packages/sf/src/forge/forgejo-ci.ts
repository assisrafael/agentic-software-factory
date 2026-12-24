// Forgejo CI: the commit statuses of a head commit (as the status entries `classifyChecks` reads), and the re-run and
// log of a failed Actions job.

import type { ForgejoApi } from './forgejo-api.ts';
import type { ForgejoRepo } from './forgejo-pulls.ts';
import type { Failure } from './types.ts';

// only `success` is green and `failure` or `error` red; anything else, known or not, is still waiting
const STATES: Record<string, string> = { success: 'SUCCESS', failure: 'FAILURE', error: 'FAILURE' };

// Actions names a status `<workflow> / <job> (<event>)`; other statuses keep their context as the name.
const ACTIONS = /^(.+?) \/ (.+?)(?: \([a-z_]+\))?$/;

const repoRoute = (repo: ForgejoRepo): string =>
  `/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.name)}`;

/** The latest status of each context: every earlier one (before a re-run, say) stays listed. */
export async function commitChecks(api: ForgejoApi, repo: ForgejoRepo, sha: string): Promise<any[]> {
  const path = repoRoute(repo);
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
      headSha: sha,
      ...(name ? { name, workflowName } : {}),
      state: STATES[String(s.status)] ?? 'PENDING',
      targetUrl: job ? `${repo.host.webUrl}/${repo.owner}/${repo.name}/actions/runs/${job[1]}/jobs/${job[2]}` : '',
    };
  });
}

/**
 * The Actions job behind a failed check, or null when it has none. A status link names the run by its number in the
 * repository and the job by its position, while the API takes ids.
 */
async function jobOf(api: ForgejoApi, repo: ForgejoRepo, f: Failure): Promise<number | null> {
  const link = /\/actions\/runs\/(\d+)\/jobs\/(\d+)$/.exec(f.url);
  if (!link || !f.headSha) return null;
  const actions = `${repoRoute(repo)}/actions`;
  const { data } = await api.call('GET', `${actions}/runs?head_sha=${encodeURIComponent(f.headSha)}&limit=50`);
  const run = (data?.workflow_runs ?? []).find((r: any) => r.index_in_repo === Number(link[1]));
  if (!Number.isInteger(run?.id)) return null;
  const jobs = (await api.call('GET', `${actions}/runs/${run.id}/jobs`)).data;
  if (!Array.isArray(jobs)) return null;
  // two jobs of a run may share a name: the one at the link's position wins
  const at = jobs[Number(link[2])];
  const job = at?.name === f.name ? at : (jobs.find((j: any) => j.name === f.name) ?? at);
  return Number.isInteger(job?.id) ? (job.id as number) : null;
}

/** Forgejo re-runs one job at a time. Returns how many started; one that cannot be started is skipped. */
export async function rerunJobs(api: ForgejoApi, repo: ForgejoRepo, failed: Failure[]): Promise<number> {
  const done = new Set<number>();
  let started = 0;
  for (const f of failed) {
    try {
      const id = await jobOf(api, repo, f);
      if (id === null || done.has(id)) continue;
      done.add(id);
      await api.call('POST', `${repoRoute(repo)}/actions/jobs/${id}/rerun`, { long: true });
      started++;
    } catch {
      /* still running, too old or no permission: the failure counts */
    }
  }
  return started;
}

/** The failing step's name and the log of the job's latest attempt; each is empty when it cannot be read. */
export async function jobFailureLog(
  api: ForgejoApi,
  repo: ForgejoRepo,
  f: Failure,
): Promise<{ step: string; log: string }> {
  let step = '';
  let log = '';
  try {
    const id = await jobOf(api, repo, f);
    if (id === null) return { step, log };
    const route = `${repoRoute(repo)}/actions/jobs/${id}`;
    try {
      const steps: any[] = (await api.call('GET', route)).data?.steps ?? [];
      const bad = steps.find((s) => s.status === 'failure');
      step = String(bad?.name ?? '').replace(/\s+/g, ' ');
    } catch {
      /* no step name */
    }
    log = (await api.call('GET', `${route}/logs`, { long: true })).text;
  } catch {
    /* no log */
  }
  return { step, log };
}

// terminal colour codes, and the time Forgejo puts in front of every line
const ANSI = /\u001b\[[0-9;]*[A-Za-z]/g;
const STAMP = /^\d{4}-\d\d-\d\dT[\d:.]+Z /;

/**
 * The end of a job's log. It has no step columns, so the steps cannot be told apart; the cleanup that runs after all
 * steps is cut off, unless the failing step is one of those.
 */
export function jobLogExcerpt(log: string, step: string, maxLines = 40, maxChars = 4000): string {
  let lines = log
    .split(/[\r\n]+/)
    .map((l) => l.replace(ANSI, '').replace(STAMP, ''))
    .filter((l) => l.trim());
  const cleanup = step.startsWith('Post ') ? -1 : lines.findIndex((l) => l.trim().startsWith('Post job cleanup'));
  if (cleanup > 0) lines = lines.slice(0, cleanup);
  return lines.slice(-maxLines).join('\n').slice(-maxChars);
}
