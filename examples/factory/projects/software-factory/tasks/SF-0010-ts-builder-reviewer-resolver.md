---
status: doing
repo: /root/workspace
depends_on: [SF-0007]
touches: [packages/sf/src/agents/builder.mjs, packages/sf/src/agents/reviewer.mjs, packages/sf/src/agents/resolver.mjs, packages/sf/src/agents/builder.ts, packages/sf/src/agents/reviewer.ts, packages/sf/src/agents/resolver.ts]
started: 2026-12-02 10:51
updated: 2026-12-02 10:51
branch: task/SF-0010-ts-builder-reviewer-resolver
worktree: /root/.worktrees/SF-0010-ts-builder-reviewer-resolver
base_sha: c0757963bea9add1662398f0f0c6df4e0a7b16d7
---

# Convert the builder, reviewer and resolver agents to TypeScript

## Goal
The remaining three agents are TypeScript.

## Details
Convert the three modules, keep behavior and prompts. Unit-test the pure parts (worktree path and branch naming, review verdict handling, retry decisions) against temp git repos where needed.

## Acceptance criteria
- `pnpm typecheck`, `pnpm test`, `pnpm build` pass; `dist/` committed.

## Log

- 2026-12-02 10:51 dispatcher started builder in /root/.worktrees/SF-0010-ts-builder-reviewer-resolver
