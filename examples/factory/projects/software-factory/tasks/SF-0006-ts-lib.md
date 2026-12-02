---
status: todo
repo: /root/workspace
depends_on: [SF-0005]
touches: [packages/sf/src/lib.mjs, packages/sf/src/lib.ts]
---

# Convert lib.mjs to TypeScript

## Goal
What remains in `lib.mjs` (paths, events, git helpers, records, `finish`, state migration) is TypeScript.

## Details
Rename and type `lib.mjs` to `lib.ts` and fix the importers' specifiers. Keep exports and behavior. Add focused unit tests for the pure or filesystem-light helpers (event log append, records, `agentBudget`, `baseBranch` against a temp git repo). Convert only this module.

## Acceptance criteria
- `pnpm typecheck` strict passes for `lib.ts`; `pnpm test` and `pnpm build` pass; `dist/` committed.
- `dry-run` of the built dispatcher is unchanged.
