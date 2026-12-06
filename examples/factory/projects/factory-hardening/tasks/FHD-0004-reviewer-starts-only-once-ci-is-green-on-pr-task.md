---
status: done
repo: .
depends_on: [FHD-0001]
touches: [packages/sf/src/agents/reviewer.ts, packages/sf/test/, packages/sf/README.md]
started: 2026-12-04 18:32
updated: 2026-12-04 18:41
branch: task/FHD-0004-reviewer-starts-only-once-ci-is-green-on-pr-task
base_sha: 21ec1d4b00da3aa126a973d6309a7818c5f6a5c0
pr: https://github.com/assisrafael/agentic-software-factory/pull/119
ci_state: green
review_verdict: approved
reviewed_sha: dce8ce5f73c9aba9b4d0ca32aa346017410d622c
done_via: merged_by_dispatcher
---

# Reviewer starts only once CI is green on PR tasks (C5)

## Goal
A task with a `pr` gets a reviewer only when `ci_state === 'green'` for the current tip. Finding C5.

## Details
README says "A reviewer starts only once CI is green" but `agents/reviewer.ts:246` skips only `pending` and `red`: an unset `ci_state` (fresh PR, or the PR pass skipped because the builder was live) starts a review before CI. KGR-0009's reviewer started at 04:11 while CI was pending (04:11-04:12). Require `ci_state === 'green'` (for the branch tip, not a stale one) when the task has `pr`; tasks without a PR are unchanged. Make sure a task whose `ci_state` is unset gets it set by the PR signals pass, so it does not wait forever. Add a test for the unset, pending, red and green cases.

## Acceptance criteria
- Tests show: no reviewer with `pr` and unset/pending/red `ci_state`; reviewer starts with green; no-PR tasks still review.
- README wording matches the behavior. All repo checks pass.

## Log

- 2026-12-04 18:32 dispatcher started builder in <worktree>
- 2026-12-04 18:36 assumption: ci_state is set for the current tip by the PR signals pass each cycle, so no new tip field was added (core/src is human-only)
- 2026-12-04 18:39 dispatcher started reviewer for dce8ce5
- 2026-12-04 18:41 Checks run in the worktree: typecheck, lint, format:check, test (516 pass, 0 fail) and build:check all pass; git status clean. The change is minimal (reviewer.ts condition, README wording, test, dist rebuilt). An unset ci_state is set by prSignals (merge.ts mark(ci.state)), which runs before startReviews in pass.ts, so tasks do not wait forever. No out-of-scope changes.
- 2026-12-04 18:41 review approved (round 1), waiting for your merge
- 2026-12-04 18:41 PR https://github.com/assisrafael/agentic-software-factory/pull/119 labeled approved
- 2026-12-04 18:41 PR https://github.com/assisrafael/agentic-software-factory/pull/119 (approved) merged into main on GitHub
- 2026-12-04 18:41 done: PR merged by the dispatcher
- 2026-12-04 18:41 removed worktree <worktree>

## Result

startReviews now requires ci_state === 'green' for tasks with a PR (unset/pending/red wait); no-PR tasks unchanged. README updated, test added for unset/pending/red/green/no-PR. typecheck, lint, format, build:check and tests (516) pass.

PR: https://github.com/assisrafael/agentic-software-factory/pull/119

## Review

### Round 1 (2026-12-04 18:41) - reviewer run 2d5addc2

- **nit** `packages/sf/src/merge.ts:431` Residual staleness (pre-existing, not introduced here): when readView fails in prSignals (merge.ts ~line 417) the task is skipped and a ci_state='green' left from an older tip survives, so startReviews can start a review for a new, unchecked tip in that cycle. Normal path is fine: prSignals runs (pass.ts:156) before startReviews (pass.ts:180) and re-marks ci_state for the current tip every cycle. Optional follow-up, not blocking.

- **nit** `packages/sf/test/control-guard.test.ts:329` Test covers unset/pending/red/green/no-PR as required, but not 'green for an older tip': the 'for the branch tip, not a stale one' part of the Details relies on prSignals refreshing ci_state each cycle, which is not asserted here.

**Verdict: approved** (dce8ce5)
