---
status: todo
repo: /root/workspace
depends_on: [SF-0007]
touches: [packages/sf/src/agents/builder.mjs, packages/sf/src/agents/reviewer.mjs, packages/sf/src/agents/resolver.mjs, packages/sf/src/agents/builder.ts, packages/sf/src/agents/reviewer.ts, packages/sf/src/agents/resolver.ts]
---

# Convert the builder, reviewer and resolver agents to TypeScript

## Goal
The remaining three agents are TypeScript.

## Details
Convert the three modules, keep behavior and prompts. Unit-test the pure parts (worktree path and branch naming, review verdict handling, retry decisions) against temp git repos where needed.

## Acceptance criteria
- `pnpm typecheck`, `pnpm test`, `pnpm build` pass; `dist/` committed.
