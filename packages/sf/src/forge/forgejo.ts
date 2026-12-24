// The Forgejo forge: pull requests from publishing to merging or closing, and the re-run and log of failed jobs. Reviews
// and comments say they are not supported (the callers log that and go on).

import { forgejoApi } from './forgejo-api.ts';
import { jobFailureLog, jobLogExcerpt, rerunJobs } from './forgejo-ci.ts';
import { forgejoPulls, type ForgejoRepo } from './forgejo-pulls.ts';
import type { Forge } from './types.ts';

export function forgejoForge(repo: ForgejoRepo): Forge {
  const unsupported = (what: string) => async (): Promise<never> => {
    throw new Error(`${what} is not supported on Forgejo yet`);
  };
  return {
    tool: 'forgejo',
    ...forgejoPulls(repo),
    rerunFailed: async (failed) => rerunJobs(forgejoApi(repo.host), repo, failed),
    failureLog: async (failure) => jobFailureLog(forgejoApi(repo.host), repo, failure),
    logExcerpt: jobLogExcerpt,
    readFeedback: unsupported('reading feedback'),
    inlineComments: unsupported('reading comments'),
    comment: unsupported('commenting'),
    canWrite: unsupported('reading permissions'),
    threads: null,
    healing: false,
    codeScanningAlerts: null,
  };
}
