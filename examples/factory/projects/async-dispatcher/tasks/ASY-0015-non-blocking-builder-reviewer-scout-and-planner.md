---
status: done
repo: .
depends_on: [ASY-0014-non-blocking-guards-signals-and-the-merge-entry]
touches: [packages/sf/src/agents/builder.ts, packages/sf/src/agents/reviewer.ts, packages/sf/src/agents/scout.ts, packages/sf/src/agents/planner.ts, packages/sf/test/]
started: 2026-12-06 00:51
updated: 2026-12-06 01:07
branch: task/ASY-0015-non-blocking-builder-reviewer-scout-and-planner
base_sha: 73a435868dde1c908ea13061b35901294b7d8643
pr: https://github.com/assisrafael/agentic-software-factory/pull/196
ci_seen: 1035cb5a881ef2f507056122de28dd4bb2765a21
ci_state: green
review_verdict: approved
reviewed_sha: 9381b2d2e2552551b45477185fcddff602e27b9d
done_via: merged_by_dispatcher
---

# Non-blocking builder, reviewer, scout and planner stages

## Goal
Starting and collecting builders, reviewers, scouts and planners no longer blocks the dispatcher on git, gh or setup commands, with the same behaviour and order.

## Details
Agent start stays atomic and exclusive; completions are collected the same way. Out of scope: the number of agents that run at once and their scheduling.

## Acceptance criteria
- The recorded-order test passes unchanged.
- A slow fake setup command while a builder starts does not stop a timer from firing.
- Existing agent tests pass with the stage entry points awaited.

## Implementation notes
builder.ts: startBuilder, checkProvenance, collectBuilders, recoverFailures; reviewer.ts: passedChecks, startReviewer, collectReviews, startReviews; scout.ts and planner.ts where they call git or setup commands.

## Log

- 2026-12-05 22:59 dispatcher started builder in <worktree>
- 2026-12-05 23:00 builder hit the usage limit (You've hit your 5-hour limit · resets 12:50am (UTC)); back to todo, new agents wait until 00:51 UTC
- 2026-12-06 00:51 dispatcher started builder in <worktree>
- 2026-12-06 01:00 decision: Scout and planner call no git or setup commands (only spawnClaude and local files), so they got no async twin; builder and reviewer got twins (startBuilderAsync, checkProvenanceAsync, collectBuildersAsync, recoverFailuresAsync, passedChecksAsync, collectReviewsAsync, startReviewsAsync) next to the blocking originals, which stay unchanged.
- 2026-12-06 01:00 dispatcher pushed task/ASY-0015-non-blocking-builder-reviewer-scout-and-planner and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/196
- 2026-12-06 01:02 dispatcher started reviewer for 1035cb5
- 2026-12-06 01:02 review approved (round 1), merging
- 2026-12-06 01:02 PR https://github.com/assisrafael/agentic-software-factory/pull/196 labeled approved
- 2026-12-06 01:03 PR https://github.com/assisrafael/agentic-software-factory/pull/196 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-06 01:03 merged origin/main and pushed task/ASY-0015-non-blocking-builder-reviewer-scout-and-planner to PR https://github.com/assisrafael/agentic-software-factory/pull/196; the conflict in packages/sf/dist/.src-hash (generated files only) was resolved by taking the base version and rebuilding; packages/sf/src/view.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-06 01:03 dispatcher started reviewer for 9381b2d
- 2026-12-06 01:07 review approved (round 1), merging
- 2026-12-06 01:07 PR https://github.com/assisrafael/agentic-software-factory/pull/196 labeled approved
- 2026-12-06 01:07 PR https://github.com/assisrafael/agentic-software-factory/pull/196 (approved) merged into main on GitHub
- 2026-12-06 01:07 done: PR merged by the dispatcher
- 2026-12-06 01:07 removed worktree <worktree>

## Result

Added non-blocking twins in builder.ts (startBuilderAsync, checkProvenanceAsync, collectBuildersAsync, recoverFailuresAsync) and reviewer.ts (passedChecksAsync, startReviewerAsync, collectReviewsAsync, startReviewsAsync). They use the existing gitAsync/runSetupAsync/publishTaskAsync/setApprovedLabelAsync/readViewAsync helpers, with the same commands in the same order. The blocking originals are untouched. scout.ts and planner.ts run no git or setup commands, so they got no twin. New test packages/sf/test/async-twins-stages.test.ts checks:
- recorded git order matches for startBuilder and startReviews;
- a slow setup (sleep 2) doesn't stop a 50ms timer;
- a failing setup undoes the worktree and branch.
typecheck, lint and format are clean. The full suite passes (715 tests); its one failure (the dist stamp test) was a stale dist, which the commit hook rebuilt, and it passes after that.

## Review

### Round 1 (2026-12-06 01:02) - reviewer run 6c4e37b0

- **nit** `packages/sf/test/async-twins-stages.test.ts:694` The assertion `b.t.fm.branch === \`task/${b.name}\`.replace(b.name, b.name)` has a no-op `.replace`; simplify to `task/${b.name}`.

- **nit** `packages/sf/src/agents/builder.ts:295` recoverFailuresAsync is a pure async wrapper over the blocking recoverFailures (no I/O to convert). Harmless and keeps the entry-point set uniform, but it adds no non-blocking behaviour; a one-line comment is already there, so fine.

- **info** Twins are not wired into the dispatcher yet (same pattern as ASY-0014); the logged decision that scout.ts/planner.ts need no twin holds: they only call spawnClaude and local file I/O, no git/gh/setup. I diffed startBuilderAsync, startReviewerAsync, collectBuildersAsync, collectReviewsAsync, startReviewsAsync against the originals: same commands, same order, same records. The new test file passes (4/4); blocking originals unchanged.

**Verdict: approved** (1035cb5)

### Round 2 (2026-12-06 01:07) - reviewer run 3f1e1348

- **info** Round 2 re-review of the merge of origin/main into the branch. Branch-only changes vs origin/main are the same as round 1 (builder.ts, reviewer.ts, async-twins-stages.test.ts, dist). Checks all pass: typecheck, lint, format:check, build:check, tests 716/716. The only blocking calls in the new test file are execFileSync in test fixtures (real git lookup), not engine code.

**Verdict: approved** (9381b2d)
