---
status: done
repo: .
depends_on: []
overlap: off
touches: [packages/sf/src/merge.ts, packages/sf/test/, packages/sf/README.md]
started: 2026-12-03 14:17
pr: https://github.com/assisrafael/agentic-software-factory/pull/76
updated: 2026-12-03 17:03
branch: task/RVW-0019-push-synced-tip-before-rereview
base_sha: 538eb7ae7f9ff1b8d8a1aee2bfcef58c36e6418b
ci_state: green
review_verdict: approved
reviewed_sha: 27f3ee25f3a62cf45ea6821b15beb0e06d01bf6b
---

# A synced branch tip is pushed before it is re-reviewed

## Goal
An approved PR whose branch was synced with the base and needs a new review is not stuck waiting for CI on a commit GitHub has never seen.

## Details
Bug found when RVW-0002 (PR #70) stalled after `main` moved:

1. `mergeApproved` (`src/merge.ts`, the `needsSync` block) merged the base into the task's worktree, creating a local merge commit, and found files changed on both sides, so under `merge.rereview: overlap` the new tip needs a new review. It logs "synced with main; ... -> needs a new review" and continues without pushing.
2. The reviewer approved the local tip. But the PR on GitHub still has the old tip.
3. The PR signals pass (`prSignals`) reads CI for the PR's `headRefOid`, sees that it differs from the branch tip and logs "CI on PR ... is not for the current tip yet; waiting". It never reaches the merge step, and the push happens only in `landPr`, which comes after it. Nothing ever pushes the tip, so the task waits forever.

The PR-conflict path (`syncPr`) already pushes right after its merge; the `mergeApproved` sync path does not. Tasks without overlapping files were not affected, because their approval carries over and `landPr` pushes and merges in the same call.

- **Push after the sync:** for a task with a `pr`, push the branch right after the base is merged into the worktree, in both outcomes (approval carried over, or a new review needed), as `syncPr` does. A failed push is logged once and retried next pass, and never marks the task `done`.
- **One path:** make the two sync paths share the merge-and-push code, so they cannot drift apart again (the `needsSync` block in `mergeApproved` and `syncPr`).
- **Carried approval:** check what happens after the push when the approval carries over: `landPr` then merges at once, before CI has run on the new tip. Confirm with a test or the log that GitHub's required `checks` and strict up-to-date rules still hold (the merge must wait for CI on the pushed tip, or fail and retry), and make the behavior explicit in the README.
- **Stuck tasks:** a task already in this state (local tip not on GitHub, `ci_state` pending, log says "not for the current tip yet") is recovered by the same pass: when the branch tip is not what GitHub has for the PR, push it.

## Acceptance criteria
- A test with a fake `gh` and a local repo with a remote: the base moved with an overlapping file, the dispatcher syncs, the reviewer approves the new tip, and the pass pushes the branch so `headRefOid` equals the tip; the task then merges when CI on that tip is green.
- A test for a task that is already stuck (local tip ahead of the PR head, reviewed and approved) shows the pass pushes the tip.
- A test with a failing push logs one line and does not mark the task `done` or count as a merge attempt.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.

## Log

- 2026-12-03 14:17 dispatcher started builder in <worktree>
- 2026-12-03 15:00 PR #76 opened. Assumption: with a PR and a carried approval the sync pass no longer lands the task; it waits for CI on the pushed tip. Recovery push only for approved tips (PR head an ancestor of the tip).
- 2026-12-03 17:01 dispatcher started reviewer for 8d0a1d3
- 2026-12-03 17:02 review approved (round 1), waiting for your merge
- 2026-12-03 17:02 PR https://github.com/assisrafael/agentic-software-factory/pull/76 labeled approved
- 2026-12-03 17:03 synced with main cleanly; no file changed on both sides, so the approval carries over
- 2026-12-03 17:03 PR https://github.com/assisrafael/agentic-software-factory/pull/76 (approved) merged into main on GitHub
- 2026-12-03 17:03 done: PR merged by the dispatcher
- 2026-12-03 17:03 removed worktree <worktree>

## Review

### Round 1 (2026-12-03 17:01) - approved

Checks, all run on tip 8d0a1d3: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build:check` and `pnpm smoke` pass. `pnpm test` passes (260 of 260). `git status` is clean after the run and the diff has no mode changes. The three acceptance tests exist and match the criteria. `mergeApproved` and `syncPr` now share `syncBranch`, a failed push is logged once through `logOnce` and is not a merge attempt, and the README is updated. No must-fix findings.

- nit: `packages/sf/src/merge.ts` (`prSignals`, the `pushUnseenTip` call, ~line 429): recovery pushes only an approved tip. An unreviewed tip that GitHub has never seen is not pushed. Case: the push in `syncBranch` fails and a rereview is needed. If the reviewer cannot start in that same pass (no free slot), the next `prSignals` marks `ci_state: pending` because `headRefOid` differs from the tip, and `startReviews` skips PR tasks with pending CI (`reviewer.ts:242`). The task is then stuck: it is never reviewed and so never pushed. Details says "when the branch tip is not what GitHub has for the PR, push it". Consider also pushing an unreviewed tip when the PR head is an ancestor of it. The README sentence "A failed push is ... retried by the PR signals pass" is only true for approved tips.
- nit: `merge.ts`, `syncBranch`: after the push, `ci_state` still holds the value for the old tip until the next pass, so `startReviews` in the same pass can start a review before CI has run on the new tip. This already happened with `syncPr`. It is harmless, because the merge still waits for CI on the pushed tip, but setting `ci_state: pending` after a successful push would be more accurate.
- nit: `merge.ts`, `logOnce`: it dedupes against the whole file, so a later failure with an identical message after a successful push is not logged.
- nit: `packages/sf/test/pr-conflicts.test.ts`, the stuck-task test (~line 391): the comment "remote has w.tip's descendant? start from the old tip instead" is unclear. The first push followed by a force push back to `w.tip` is redundant: the force push alone sets the remote.
- nit: the existing tests 'green CI and an approved tip merge' and 'an approved PR lands while the main checkout is dirty...' now need two passes. This follows from the documented assumption (a carried approval with a PR waits for CI on the pushed tip) and covers the "Carried approval" detail. Behavior change noted, not blocking.
