---
status: done
repo: .
depends_on: []
overlap: off
touches: [packages/sf/src/merge.ts, packages/sf/src/lib.ts, packages/sf/test/, packages/sf/README.md]
started: 2026-12-03 14:05
updated: 2026-12-03 14:08
branch: task/RVW-0003-pr-landing-without-clean-checkout
pr: https://github.com/assisrafael/agentic-software-factory/pull/71
base_sha: 3482105a6bcc4d03b76890d27f62ff749f698dde
review_verdict: approved
reviewed_sha: 3f4a9454b3e9049a8f7a73d766854106401241af
ci_state: green
---

# Landing a PR does not depend on the main checkout being clean

## Goal
An approved PR is merged on GitHub even while the main checkout has uncommitted files (the dispatcher's own task files make it dirty all the time).

## Details
Review finding: `mergeApproved` in `src/merge.ts` requires the repo to be on the base branch with a clean `git status` (and waits up to 3 x 2 s per task with `sleepSync`) before it does anything, including for tasks with a PR, whose merge happens on GitHub with `gh pr merge`. A shared checkout is almost always dirty, so an approved PR can wait with no log line (see the SF-0045 stall).

- For a task with a `pr`, skip the "on the base branch" and "clean checkout" conditions; keep them for tasks without a PR (local fast-forward).
- After `gh pr merge`, the local sync (`syncBaseFromRemote`) stays best-effort and logs once when it cannot update; it never blocks `done`.
- Remove the `sleepSync` retries from the pass; a dirty checkout is reported with one `say` line per pass.

## Acceptance criteria
- A test with a dirty main checkout lands an approved PR (fake `gh`) and marks the task `done`, with a Log line that the local base was not updated.
- A task without a PR still waits for a clean checkout on the base branch.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.

## Log

- 2026-12-03 14:05 dispatcher started builder in <worktree>
- 2026-12-03 14:06 builder: PR 71 opened; PR tasks skip the base-branch/clean checks, sleepSync removed, test and README added, all checks pass
- 2026-12-03 14:06 dispatcher started reviewer for 3f4a945
- 2026-12-03 14:07 review approved (round 1), waiting for your merge
- 2026-12-03 14:08 PR https://github.com/assisrafael/agentic-software-factory/pull/71 labeled approved
- 2026-12-03 14:08 done: PR merged
- 2026-12-03 14:08 removed worktree <worktree>

## Review

### Round 1 (2026-12-03 14:06) - approved

Checks run on tip 3f4a945: `pnpm lint`, `pnpm format:check`, `pnpm typecheck` exit 0; `pnpm test` 237 pass, 0 fail; `pnpm build:check` clean (dist is current and committed); `pnpm smoke` passed. No mode changes, no untracked files left behind.

Acceptance criteria: all met. A task with a `pr` skips the base-branch and clean-checkout checks (`packages/sf/src/merge.ts:447-467`). `sleepSync` is gone and a dirty checkout gets one `say` line per pass. The new test (`packages/sf/test/pr-conflicts.test.ts:276`) runs a dirty checkout on another branch with a fake `gh`. It asserts `pr merge` was called, the task is `done`, there is no "waiting to merge" line, and the Log says the local main could not be updated. The existing `merge.test.ts:216` still covers the no-PR task waiting for a clean checkout on the base branch. The README is updated. Changes stay within the declared `touches`.

- nit: `packages/sf/src/lib.ts:267` (`syncBaseFromRemote`) only fast-forwards the local base when the repo is checked out on it. When the checkout is on another branch, the local base is left behind origin after each PR merge. This is the best-effort behavior the task asks for and is logged; a later `git fetch origin base:base` would be a separate improvement.
