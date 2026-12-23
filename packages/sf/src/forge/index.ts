// The one place a repository's forge is chosen. GitHub is the only one today.

import { githubForge } from './github.ts';
import type { Forge } from './types.ts';

export type * from './types.ts';

export const forgeFor = (repo: string | undefined): Forge => githubForge(repo);
