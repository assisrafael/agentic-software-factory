// The one place a repository's forge is chosen. GitHub is the only one today.

import { githubForge } from './github.ts';
import type { Forge } from './types.ts';

export type * from './types.ts';

let choose: (repo: string | undefined) => Forge = githubForge;

export const forgeFor = (repo: string | undefined): Forge => choose(repo);

/** For tests: every repository gets the forge `f` returns; no argument restores the real choice. */
export const useForge = (f: (repo: string | undefined) => Forge = githubForge): void => {
  choose = f;
};
