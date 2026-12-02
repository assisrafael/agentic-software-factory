---
status: doing
repo: /root/workspace
depends_on: [SF-0005]
touches: [packages/sf/src/lib.mjs, packages/sf/src/lib.ts]
started: 2026-12-02 10:42
updated: 2026-12-02 10:42
branch: task/SF-0006-ts-lib
worktree: /root/.worktrees/SF-0006-ts-lib
base_sha: 3488844917b264066040b9d74566d5007e68aaea
---

# Convert lib.mjs to TypeScript

## Goal
What remains in `lib.mjs` (paths, events, git helpers, records, `finish`, state migration) is TypeScript.

## Details
Rename and type `lib.mjs` to `lib.ts` and fix the importers' specifiers. Keep exports and behavior. Add focused unit tests for the pure or filesystem-light helpers (event log append, records, `agentBudget`, `baseBranch` against a temp git repo). Convert only this module.

## Acceptance criteria
- `pnpm typecheck` strict passes for `lib.ts`; `pnpm test` and `pnpm build` pass; `dist/` committed.
- `dry-run` of the built dispatcher is unchanged.

## Log

- 2026-12-02 10:42 dispatcher started builder in /root/.worktrees/SF-0006-ts-lib
