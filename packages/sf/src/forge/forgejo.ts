// The Forgejo forge: pull requests from publishing to merging or closing. CI logs, re-runs, reviews and comments say
// they are not supported (the callers log that and go on).

import { forgejoPulls, type ForgejoRepo } from './forgejo-pulls.ts';
import type { Forge } from './types.ts';

export function forgejoForge(repo: ForgejoRepo): Forge {
  const unsupported = (what: string) => async (): Promise<never> => {
    throw new Error(`${what} is not supported on Forgejo yet`);
  };
  return {
    tool: 'forgejo',
    ...forgejoPulls(repo),
    rerunFailed: async () => 0,
    failureLog: async () => ({ step: '', log: '' }),
    readFeedback: unsupported('reading feedback'),
    inlineComments: unsupported('reading comments'),
    comment: unsupported('commenting'),
    canWrite: unsupported('reading permissions'),
    threads: null,
    healing: false,
    codeScanningAlerts: null,
  };
}
