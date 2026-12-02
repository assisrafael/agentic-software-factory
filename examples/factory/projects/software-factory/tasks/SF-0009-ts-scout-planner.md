---
status: done
repo: /root/workspace
depends_on: [SF-0007]
touches: [packages/sf/src/agents/scout.mjs, packages/sf/src/agents/planner.mjs, packages/sf/src/agents/scout.ts, packages/sf/src/agents/planner.ts]
started: 2026-12-02 10:50
updated: 2026-12-02 11:14
pr: https://github.com/assisrafael/agentic-software-factory/pull/12
branch: task/SF-0009-ts-scout-planner
worktree: /root/.worktrees/SF-0009-ts-scout-planner
base_sha: f7b822c0ce87ebbfb72424d3b2a0e69952b370a8
review_verdict: approved
reviewed_sha: 6f6c37dd8898a9ecb0984e162bab55b62992ca46
conflict_round: 2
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
- 2026-12-02 11:01 PR https://github.com/assisrafael/agentic-software-factory/pull/12 has merge conflicts with main (GitHub says CONFLICTING); merging origin/main into the branch
- 2026-12-02 11:01 merging the base branch conflicted in packages/sf/build.mjs; started a resolver (round 1 of 5)
- 2026-12-02 11:01 conflicts resolved at 9877e4e; the new tip gets a new review
- 2026-12-02 11:01 pushed task/SF-0009-ts-scout-planner to PR https://github.com/assisrafael/agentic-software-factory/pull/12
- 2026-12-02 11:02 dispatcher started reviewer for 9877e4e
- 2026-12-02 11:02 review approved (round 1), waiting for your merge
- 2026-12-02 11:02 PR https://github.com/assisrafael/agentic-software-factory/pull/12 labeled approved
- 2026-12-02 11:12 PR https://github.com/assisrafael/agentic-software-factory/pull/12 has merge conflicts with main (GitHub says CONFLICTING); merging origin/main into the branch
- 2026-12-02 11:12 merging the base branch conflicted in packages/sf/build.mjs, packages/sf/src/pass.mjs; started a resolver (round 2 of 5)
- 2026-12-02 11:15 resolver: build.mjs and pass.mjs combined main's TS builder/reviewer/resolver with this task's scout/planner (all five agents now .ts in tsAgents and pass.mjs imports); typecheck, test, build pass
- 2026-12-02 11:13 conflicts resolved at 6f6c37d; the new tip gets a new review
- 2026-12-02 11:13 pushed task/SF-0009-ts-scout-planner to PR https://github.com/assisrafael/agentic-software-factory/pull/12
- 2026-12-02 11:13 dispatcher started reviewer for 6f6c37d
- 2026-12-02 11:13 review approved (round 1), waiting for your merge
- 2026-12-02 11:13 PR https://github.com/assisrafael/agentic-software-factory/pull/12 labeled approved
- 2026-12-02 11:14 PR merged, but the local base branch could not be updated: Command failed: git -C /root/workspace merge --ff-only origin/main
- 2026-12-02 11:14 done: PR merged
- 2026-12-02 11:14 removed worktree /root/.worktrees/SF-0009-ts-scout-planner

## Review

### Round 1 (2026-12-02 10:51) - approved
- Checks: `pnpm typecheck` passes; `pnpm test` 45 pass, 0 fail; `pnpm build:check` passes (dist matches the sources, no diff).
- Acceptance met: scout and planner are `.ts`, pure parts are unit-tested (`parseTouches`, `answerOf`, `needsScout`, `isPlanning`, `plannerRepos`/`plannerAddDirs`, `badTaskFiles`), planner prompt unchanged, `dist/` committed, importers and README paths updated.
- nit: `packages/sf/dist/watch.mjs` (582-line diff) is unrelated to this task. The builder's log says it was stale against src, and `build:check` requires it to match, so keep it.
- nit: `packages/sf/src/agents/scout.ts:~13`: the unused `depsOf` helper was dropped (fine, dead code). `answerOf` uses `outPath as string`, so an undefined path is caught by the try/catch only by accident; a small guard would be clearer.

### Round 1 (2026-12-02 11:02) - approved
- Checks at 9877e4e: `pnpm typecheck` passes; `pnpm test` pass 61, fail 0; `pnpm build:check` passes (dist matches sources, no diff). `git status` clean.
- Acceptance met: scout and planner are `.ts`, planner prompt unchanged, pure parts unit-tested (`parseTouches`, `needsScout`, `plannerRepos`/`plannerAddDirs`, `badTaskFiles`), `dist/` committed.
- Scope: the diff against the base also contains SF-0008 (overlap/metrics) and PR-conflict work that came in through the merge of origin/main; not part of this task's own changes.
- nit: `packages/sf/src/agents/scout.ts` (`answerOf`): `outPath as string` lets an undefined path reach `readFileSync` and rely on the try/catch; a small guard would be clearer.

### Round 1 (2026-12-02 11:13) - approved
- Checks at 6f6c37d: `pnpm typecheck` passes; `pnpm test` pass 67, fail 0; `pnpm build:check` passes (dist matches sources, no diff); `git status` clean.
- Acceptance met: scout and planner are `.ts` (build.mjs `tsAgents` and pass.mjs imports updated), pure parts unit-tested in `test/scout-planner.test.ts`, `dist/` committed.
- Scope: diff against the base also holds SF-0008/SF-0010-style work (overlap, metrics, builder/reviewer/resolver, PR conflicts) that arrived through merges of origin/main; not this task's own changes.
- nit: `packages/sf/src/agents/scout.ts` (`answerOf`): `outPath as string` lets an undefined path reach `readFileSync` and rely on the try/catch; a small guard would be clearer.
