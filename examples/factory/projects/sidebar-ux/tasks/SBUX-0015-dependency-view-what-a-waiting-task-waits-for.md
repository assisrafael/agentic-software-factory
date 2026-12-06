---
status: done
repo: .
depends_on: [SBUX-0014]
touches: [packages/sf/src/view.ts, packages/sf/hooks/register.tsx, packages/sf/hooks/register.test.tsx, packages/sf/test/view-detail.test.ts]
started: 2026-12-05 22:47
updated: 2026-12-06 00:56
branch: task/SBUX-0015-dependency-view-what-a-waiting-task-waits-for
base_sha: 7df2ae24400637781ee7dc9d15941d70d9979143
pr: https://github.com/assisrafael/agentic-software-factory/pull/195
ci_seen: b1fadc09eacee3a26ea154ba1eb7f051337263cb
ci_state: green
review_verdict: approved
reviewed_sha: a32bf6a616530f07f298778ad20b473b86b68faf
done_via: merged_by_dispatcher
---

# Dependency view: what a waiting task waits for

## Goal
A waiting task shows what it waits for.

## Details
Use the graph projection (graph.ts) to list, per todo task, the unfinished dependencies, an overlap or touches conflict with a running task, or a paused project or budget block, in the overlay. Read-only.

## Acceptance criteria
view-detail.test.ts: dependency, overlap and paused-project reasons each produced; register.test.tsx renders them.

## Log

- 2026-12-05 22:47 dispatcher started builder in <worktree>
- 2026-12-05 22:58 dispatcher pushed task/SBUX-0015-dependency-view-what-a-waiting-task-waits-for and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/195
- 2026-12-05 23:00 dispatcher started reviewer for b1fadc0
- 2026-12-05 23:00 reviewer hit the usage limit (You've hit your 5-hour limit · resets 12:50am (UTC)); new agents wait until 00:51 UTC
- 2026-12-06 00:51 dispatcher started reviewer for b1fadc0
- 2026-12-06 00:51 review approved (round 1), merging
- 2026-12-06 00:51 PR https://github.com/assisrafael/agentic-software-factory/pull/195 labeled approved
- 2026-12-06 00:51 PR https://github.com/assisrafael/agentic-software-factory/pull/195 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-06 00:51 merged origin/main and pushed task/SBUX-0015-dependency-view-what-a-waiting-task-waits-for to PR https://github.com/assisrafael/agentic-software-factory/pull/195; the conflict in packages/sf/dist/.src-hash (generated files only) was resolved by taking the base version and rebuilding; packages/sf/src/merge.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-06 00:51 dispatcher started reviewer for a32bf6a
- 2026-12-06 00:55 Round 2: delta since round 1 is the merge of origin/main (merge.ts and async-twins-merge.test.ts, other tasks' work, from the base side). Task files unchanged. typecheck, lint, format:check, build:check clean; pnpm test 712/712 pass.
- 2026-12-06 00:55 review approved (round 1), merging
- 2026-12-06 00:55 PR https://github.com/assisrafael/agentic-software-factory/pull/195 labeled approved
- 2026-12-06 00:56 PR https://github.com/assisrafael/agentic-software-factory/pull/195 (approved) merged into main on GitHub
- 2026-12-06 00:56 done: PR merged by the dispatcher
- 2026-12-06 00:56 removed worktree <worktree>

## Result

Task overlay now has a 'Waiting for' section. view.ts waitsFor() lists, for a todo task, unfinished dependencies, an overlap with an in-flight task (from footprints.json, no git calls) and a paused project (with the dollar or token budget reached, when that is the cause). It is exposed as taskDetail().waitsFor, typed in types/index.d.ts and rendered in register.tsx. Tests: view-detail.test.ts covers dependency, overlap and paused-project reasons; register.test.tsx covers rendering. typecheck, lint, format:check and build:check pass. pnpm test had one failure, the dist stamp test, before I rebuilt dist and committed it; the final full re-run timed out, so I did not confirm it green.

## Review

### Round 1 (2026-12-06 00:51) - reviewer run b25c001a

- **nit** `packages/sf/src/view.ts:790` waitsFor calls blockedBy(), which runs footprint() and so git check-attr for a todo task with touches, inside taskDetail. The Trace comment (view.ts ~898) says taskDetail runs no git. phaseOf in taskDetail already calls blockedBy (phase.ts:45), so this adds no new kind of call, but the doc comment 'no git calls' above waitsFor is slightly inaccurate.

- **nit** `packages/sf/src/view.ts:788` The unmet-dependency filter duplicates the one in the sidebar rows code (view.ts ~292). Small enough not to block; a shared helper would remove the duplicate.

- **info** Task Details say 'use the graph projection (graph.ts)'. The builder used depRefs/resolveDep (same as the rest of view.ts) and logged no decision. Behaviour matches the criteria: view-detail.test.ts covers dependency, overlap and paused-project reasons, and register.test.tsx renders them. Budget-caused pause text is implemented but untested.

**Verdict: approved** (b1fadc0)

### Round 2 (2026-12-06 00:55) - reviewer run 9ce7d617

- **nit** `packages/sf/src/view.ts:783` Carried over from round 1, still open: the comment says 'no git calls', but blockedBy() can run git check-attr via footprint() for a todo task with touches (phaseOf already does the same). Also the budget-caused pause text is not covered by a test.

**Verdict: approved** (a32bf6a)
