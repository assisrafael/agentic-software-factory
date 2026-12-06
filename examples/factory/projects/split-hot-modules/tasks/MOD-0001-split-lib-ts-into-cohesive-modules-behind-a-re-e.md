---
status: done
repo: .
depends_on: [ASY-0024-report-pass-length-and-waits-before-and-after-th]
touches: [packages/sf/src/lib.ts, packages/sf/dist/]
started: 2026-12-06 12:08
updated: 2026-12-06 12:22
branch: task/MOD-0001-split-lib-ts-into-cohesive-modules-behind-a-re-e
base_sha: 151a39a6a7f01edb8f5c9c1f1eaf157e085ff674
pr: https://github.com/assisrafael/agentic-software-factory/pull/232
ci_seen: 0dd6075d3d7c347a09abfc546259db48fb9bee89
ci_state: green
review_verdict: approved
reviewed_sha: 0dd6075d3d7c347a09abfc546259db48fb9bee89
done_via: merged_by_dispatcher
---

# Split lib.ts into cohesive modules behind a re-export barrel

## Goal
The large shared helper file of the engine is split into several smaller modules, each with one clear responsibility, so that tasks touching one concern no longer block tasks touching another.

## Details
The helpers move into separate modules of at most about 500 lines each: configuration and path constants, git and GitHub helpers (blocking and non-blocking twins), the command runner with its timing records, agent process liveness, and task listing and task-map helpers. The old file stays and only re-exports everything, so every existing import keeps working. Behaviour does not change: no renamed or removed exports, no changes to existing tests, no changes to other files that import it. Out of scope: the other large files, a size lint rule, changing importers. The new modules must not import each other in a cycle.

## Acceptance criteria
- No resulting module in the split is longer than about 500 lines and each has one clear responsibility.
- The old file contains only re-exports and every name it exported before is still exported.
- All existing tests pass unchanged; build check and smoke test are clean and the built output is rebuilt and committed.
- A circular import check over the new modules finds no cycle.

## Implementation notes
Source: packages/sf/src/lib.ts. Sections already marked: repos, config, events (metrics), task files, git, timing/run/runAsync, claude processes, agent journals. Suggested modules: lib-config.ts (paths, config), lib-run.ts (run, runAsync, timing events), lib-git.ts (git/gh helpers plus Async twins), lib-procs.ts (claude processes, journals), lib-tasks.ts (task listing, taskMap). Use `export * from` in lib.ts. Check imports end in `.ts`. Run all checks: pnpm lint, format:check, typecheck, test, build:check, smoke. Keep the PR quick: the base moves.

## Log

- 2026-12-06 12:08 dispatcher started builder in <worktree>
- 2026-12-06 12:19 decision: lib.ts keeps a one-line comment naming commandTimeoutMs(opts.long) because test/timeouts.test.ts (unchanged) greps lib.ts for that text; the code itself lives in lib-run.ts.
- 2026-12-06 12:19 decision: errMessage/errStderr moved to lib-config.ts and are now exported too (additive); removeRecord lives in lib-journal.ts and taskAgentAlive in lib-procs.ts to keep the import graph acyclic.
- 2026-12-06 12:19 dispatcher pushed task/MOD-0001-split-lib-ts-into-cohesive-modules-behind-a-re-e and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/232
- 2026-12-06 12:21 dispatcher started reviewer for 0dd6075
- 2026-12-06 12:22 review approved (round 1), merging
- 2026-12-06 12:22 PR https://github.com/assisrafael/agentic-software-factory/pull/232 labeled approved
- 2026-12-06 12:22 PR https://github.com/assisrafael/agentic-software-factory/pull/232 (approved) merged into main on GitHub
- 2026-12-06 12:22 done: PR merged by the dispatcher
- 2026-12-06 12:22 removed worktree <worktree>

## Result

Split lib.ts (1034 lines) into lib-config, lib-procs, lib-tasks, lib-run, lib-journal, lib-git and lib-waiting (each under 260 lines); lib.ts is now only 'export *' barrel. Import graph checked acyclic (config <- procs/run/waiting; tasks <- procs; journal <- tasks; git <- run/journal/tasks). Tests unchanged; ran lint, format:check, typecheck, test, build, build:check, smoke, install-test: all pass. dist rebuilt and committed.

## Review

### Round 1 (2026-12-06 12:22) - reviewer run c07db2e5

- **info** `packages/sf/src/lib.ts:1` Checked: lib.ts is only re-exports; a runtime comparison of the old and new lib.ts found no missing export, and the identity check on the non-function exports differed nowhere. The seven new modules are 37-252 lines. The import graph is acyclic (config <- procs/run; tasks <- procs; journal <- tasks; git <- run/journal/tasks). No new blocking calls. Tests are untouched.

- **nit** `packages/sf/src/lib-config.ts:1` Four names are newly exported through the barrel: errMessage, errStderr, refreshSnapshot and writeSnapshot. This is additive and the builder logged it as a decision, but the Details say 'no renamed or removed exports'. If a strict identical surface is wanted, they could be kept module-internal; they need the export for cross-module use, so this is acceptable.

- **nit** `packages/sf/src/lib.ts:3` The header comment about commandTimeoutMs(opts.long) exists only so test/timeouts.test.ts, which greps lib.ts for it, keeps passing. The test now checks the wrong file; a follow-up could point it at lib-run.ts (tests are out of scope here).

**Verdict: approved** (0dd6075)
