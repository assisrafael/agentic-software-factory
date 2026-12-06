---
status: done
repo: .
depends_on: [MOD-0001]
touches: [packages/sf/src/merge.ts, packages/sf/dist/]
started: 2026-12-06 12:22
updated: 2026-12-06 12:40
branch: task/MOD-0002-split-merge-ts-into-cohesive-modules-behind-a-re
base_sha: 75950456e9873df8dfe0304cbc25eb01f05b2f49
pr: https://github.com/assisrafael/agentic-software-factory/pull/233
ci_seen: 456a4d93200f1d76d53ca8b775f04137d0e86bfa
ci_state: green
review_verdict: approved
reviewed_sha: 456a4d93200f1d76d53ca8b775f04137d0e86bfa
done_via: merged_by_dispatcher
---

# Split merge.ts into cohesive modules behind a re-export barrel

## Goal
The large merge file of the engine is split into smaller modules, each with one clear responsibility, so tasks touching one merge concern no longer block tasks touching another.

## Details
The code moves into separate modules of at most about 500 lines each: conflict resolution, the landing and syncing paths (including their non-blocking versions), CI verdict handling and send-back, and the merge queue with releases and the idle guard. The old file stays and only re-exports everything, so every existing import keeps working. Behaviour does not change: no renamed or removed exports, no changes to existing tests or importers. Out of scope: other large files, a size lint rule. The new modules must not import each other in a cycle.

## Acceptance criteria
- No resulting module is longer than about 500 lines and each has one clear responsibility.
- The old file contains only re-exports and every name it exported before is still exported.
- All existing tests pass unchanged; build check and smoke test are clean and the built output is rebuilt and committed.
- A circular import check over the new modules finds no cycle.

## Implementation notes
Source: packages/sf/src/merge.ts (non-blocking twin sections start around landPrAsync/syncPrAsync and the guards/merge entry point). Suggested modules: merge-conflicts.ts, merge-land.ts (landPrAsync, syncPrAsync), merge-ci.ts, merge-queue.ts (queue, releases, idle guard). Use `export * from` in merge.ts; import helpers from the new lib modules or lib.ts. Run: pnpm lint, format:check, typecheck, test, build:check, smoke.

## Log

- 2026-12-06 12:22 dispatcher started builder in <worktree>
- 2026-12-06 12:37 decision: Split into merge-util/-conflicts/-land/-ci/-signals/-queue (six modules, all under 300 lines) instead of four, so no module mixes PR-pass signals with the queue; merge.ts uses explicit named re-exports. Task text names landPrAsync/syncPrAsync, but the file has landPr/syncPr (already async).
- 2026-12-06 12:37 dispatcher pushed task/MOD-0002-split-merge-ts-into-cohesive-modules-behind-a-re and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/233
- 2026-12-06 12:39 dispatcher started reviewer for 456a4d9
- 2026-12-06 12:39 Verified: merge.ts re-exports all 17 prior exports; moved code is line-identical apart from export keywords and imports; import graph acyclic (util <- conflicts <- land; util <- ci; ci,land <- signals; all <- queue); all modules <=270 lines; no mode changes, no files outside packages/sf; no new blocking commands.
- 2026-12-06 12:39 review approved (round 1), merging
- 2026-12-06 12:39 PR https://github.com/assisrafael/agentic-software-factory/pull/233 labeled approved
- 2026-12-06 12:40 PR https://github.com/assisrafael/agentic-software-factory/pull/233 (approved) merged into main on GitHub
- 2026-12-06 12:40 done: PR merged by the dispatcher
- 2026-12-06 12:40 removed worktree <worktree>

## Result

merge.ts (1012 lines) split into merge-util, merge-conflicts, merge-land, merge-ci, merge-signals, merge-queue (each <=270 lines); merge.ts now only re-exports every previously exported name. Import graph is acyclic (util <- conflicts <- land; util <- ci; ci,land <- signals; all <- queue). typecheck, lint, format:check, test (791 pass, unchanged tests), smoke clean; dist rebuilt and committed, build:check clean after commit.

## Review

### Round 1 (2026-12-06 12:39) - reviewer run 157f9299

- **nit** `packages/sf/src/merge-util.ts:1` Task named four modules; builder split into six and logged a decision: line. Fine, but the task text's landPrAsync/syncPrAsync do not exist (landPr/syncPr), as the log notes.

**Verdict: approved** (456a4d9)
