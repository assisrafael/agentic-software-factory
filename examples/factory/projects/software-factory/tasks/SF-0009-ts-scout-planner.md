---
status: review
repo: /root/workspace
depends_on: [SF-0007]
touches: [packages/sf/src/agents/scout.mjs, packages/sf/src/agents/planner.mjs, packages/sf/src/agents/scout.ts, packages/sf/src/agents/planner.ts]
started: 2026-12-02 10:50
updated: 2026-12-02 10:52
pr: https://github.com/assisrafael/agentic-software-factory/pull/12
branch: task/SF-0009-ts-scout-planner
worktree: /root/.worktrees/SF-0009-ts-scout-planner
base_sha: f7b822c0ce87ebbfb72424d3b2a0e69952b370a8
review_verdict: approved
reviewed_sha: ad55a42e87bbf5748275f9780d1c033a37245fed
---

# Convert the scout and planner agents to TypeScript

## Goal
`agents/scout` and `agents/planner` are TypeScript.

## Details
Convert both. Keep behavior; the planner prompt is unchanged. Unit-test the pure parts (parsing a scout's JSON answer, deciding whether a task needs a scout, building the planner's allowed directories).

## Acceptance criteria
- `pnpm typecheck`, `pnpm test`, `pnpm build` pass; `dist/` committed.

## Log

- 2026-12-02 10:50 dispatcher started builder in /root/.worktrees/SF-0009-ts-scout-planner
- 2026-12-02 11:10 converted scout and planner to TypeScript, added tests, rebuilt dist (dist/watch.mjs also changed: it was stale vs src); PR opened, typecheck/test/build pass
- 2026-12-02 10:51 dispatcher started reviewer for ad55a42
- 2026-12-02 10:52 review approved (round 1), waiting for your merge
- 2026-12-02 10:52 PR https://github.com/assisrafael/agentic-software-factory/pull/12 labeled approved
- 2026-12-02 conflict resolver: merged main; packages/sf/build.mjs combined (main's entries map with extensions plus this task's tsAgents set for scout/planner); dist rebuilt, typecheck and tests pass.

## Review

### Round 1 (2026-12-02 10:51) - approved
- Checks: `pnpm typecheck` passes; `pnpm test` 45 pass, 0 fail; `pnpm build:check` passes (dist matches the sources, no diff).
- Acceptance met: scout and planner are `.ts`, pure parts are unit-tested (`parseTouches`, `answerOf`, `needsScout`, `isPlanning`, `plannerRepos`/`plannerAddDirs`, `badTaskFiles`), planner prompt unchanged, `dist/` committed, importers and README paths updated.
- nit: `packages/sf/dist/watch.mjs` (582-line diff) is unrelated to this task. The builder's log says it was stale against src, and `build:check` requires it to match, so keep it.
- nit: `packages/sf/src/agents/scout.ts:~13`: the unused `depsOf` helper was dropped (fine, dead code). `answerOf` uses `outPath as string`, so an undefined path is caught by the try/catch only by accident; a small guard would be clearer.
