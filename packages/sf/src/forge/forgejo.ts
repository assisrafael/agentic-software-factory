// The Forgejo forge: pull requests from publishing to merging or closing, the re-run and log of failed jobs, reading
// reviews and posting plain comments. It has no way to reply to or resolve a review thread.

import { forgejoApi } from './forgejo-api.ts';
import { jobFailureLog, jobLogExcerpt, rerunJobs } from './forgejo-ci.ts';
import { forgejoPulls, type ForgejoRepo } from './forgejo-pulls.ts';
import type { Forge } from './types.ts';

export function forgejoForge(repo: ForgejoRepo): Forge {
  return {
    tool: 'forgejo',
    ...forgejoPulls(repo),
    rerunFailed: async (failed) => rerunJobs(forgejoApi(repo.host), repo, failed),
    failureLog: async (failure) => jobFailureLog(forgejoApi(repo.host), repo, failure),
    logExcerpt: jobLogExcerpt,
    threads: null,
    healing: false,
    codeScanningAlerts: null,
  };
}
