---
status: done
repo: .
depends_on: []
touches: [packages/sf/src/merge.ts, packages/sf/src/agents/run.ts, packages/sf/src/view.ts, packages/sf/src/pass.ts, packages/sf/test/]
started: 2026-12-04 19:03
updated: 2026-12-04 20:04
branch: task/FHD-0006-dry-run-and-view-are-side-effect-free-e15
base_sha: 89ead23223602ab8a4b3826c9b0f6035f8458575
pr: https://github.com/assisrafael/agentic-software-factory/pull/121
ci_state: green
review_verdict: approved
reviewed_sha: 9f90bb90b30f9978ec4981de29defbda8c3bac8a
done_via: merged_by_dispatcher
---

# dry-run and view are side-effect free (E15)

## Goal
`dispatch.mjs dry-run` and every `view.mjs` read (sidebar poll) write nothing. Finding E15, first bullet.

## Details
- `prSignals` calls `recordPrState` without an `act.dry` guard (`merge.ts:429`).
- `activeHold` -> `breakerHold` rewrites `breaker.json` on expiry (`agents/run.ts:362`), from `dry-run` and from every sidebar poll (`view.ts:339`).
Guard both (and look for any other write reachable from `dry-run` or `view`). Add a test that snapshots the factory folder (task files, `.dispatcher/`) before and after `dry-run` and a `view json` call with an expired breaker and a PR task, and asserts no change.

## Acceptance criteria
- The new test passes and fails on the old code.
- All repo checks pass.

## Log

- 2026-12-04 19:03 dispatcher started builder in <worktree>
- 2026-12-04 19:09 decision: Half-open transition of an expired breaker moved from breakerHold (read) into breakerFailure; expired limit file is ignored, not deleted
- 2026-12-04 19:09 PR is https://github.com/assisrafael/agentic-software-factory/pull/121 (earlier result line carried a garbled pr value)
- 2026-12-04 20:02 dispatcher started reviewer for 9f90bb9
- 2026-12-04 20:04 review approved (round 1), waiting for your merge
- 2026-12-04 20:04 PR https://github.com/assisrafael/agentic-software-factory/pull/121 labeled approved
- 2026-12-04 20:04 PR https://github.com/assisrafael/agentic-software-factory/pull/121 (approved) merged into main on GitHub
- 2026-12-04 20:04 done: PR merged by the dispatcher
- 2026-12-04 20:04 removed worktree <worktree>

## Result

Guarded recordPrState on dry-run; made breaker/limit holds read-only (half-open moves to breakerFailure). New dry-readonly test snapshots the control folder around dry pass + buildView and fails on old code. typecheck, lint, format, test (521), build:check, smoke pass.

PR:   - Event subscriptions are in preview and may not be enabled for your account.

## Review

### Round 1 (2026-12-04 20:04) - reviewer run fa425af0

- **nit** `packages/sf/src/agents/run.ts:381` breakerHold keeps an unused `_cfg` parameter only to preserve the call signature (activeHold passes it). Harmless; dropping it would be a small follow-up cleanup.

- **info** Verified: with src/agents/run.ts and src/merge.ts reverted to 89ead23, the new 'dry-run and view write nothing' test fails (breaker.json rewritten, limit file deleted, pr-state.json written); on the branch it passes. typecheck, lint, format:check, test (521 pass), build:check, smoke and install-test all pass; git status clean after checks.

- **info** Behaviour change is sound: half-open transition moved from breakerHold (read) into breakerFailure, and the second test covers that one failure still reopens an expired breaker. An expired limit file is now left on disk and ignored; no other reader of LIMIT_FILE or breaker.json exists. Other dry-reachable writes in prSignals/guardPr/holdForHuman are already guarded by act.dry. Scope is limited to the task's touches.

**Verdict: approved** (9f90bb9)
