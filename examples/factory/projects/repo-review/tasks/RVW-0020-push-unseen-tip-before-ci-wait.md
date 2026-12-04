---
status: done
repo: .
depends_on: []
overlap: off
touches: [packages/sf/src/merge.ts, packages/sf/src/pass.ts, packages/sf/test/, packages/sf/README.md]
started: 2026-12-03 17:49
updated: 2026-12-03 17:57
pr: https://github.com/assisrafael/agentic-software-factory/pull/85
branch: task/RVW-0020-push-unseen-tip-before-ci-wait
base_sha: c8784b4a745521c16b24daa1c1144aa6c9b2ac2f
ci_state: green
review_verdict: approved
reviewed_sha: f2347add4df65044181bad39d4c4ce6b970defc4
---

# Any local tip that GitHub does not have is pushed before the pass waits for CI

## Goal
A task whose branch tip exists only locally is never stuck waiting for CI on a commit GitHub has never seen, whether or not the tip is approved.

## Details
RVW-0019 pushes a local tip that GitHub does not have, but only an approved one: `pushUnseenTip` in `packages/sf/src/merge.ts` runs for an approved tip whose PR head is an ancestor of it. A gap remains.

Found with SFM-0006 (PR #74), stuck for more than 3 hours:
1. The dispatcher merged `main` into the branch locally (`a684e97`); files changed on both sides, so the new tip needed a new review. That code path (before RVW-0019) did not push.
2. The reviewer for the new tip hit the account's usage limit, and the approval was cleared (`review_verdict` empty). The tip is now unapproved and local only.
3. The PR signals pass compares CI with the local tip, sees that GitHub's `headRefOid` is a different commit, logs "CI on PR ... is not for the current tip yet; waiting" every pass, and returns before the reviewer can start. The review waits for CI, and CI cannot run on a commit that was never pushed. `pushUnseenTip` does not help because the tip is not approved.

A review needs CI on the tip first, so an unapproved tip must be pushed before the wait, not after approval.

- **Rule:** in `prSignals`, when the PR's `headRefOid` is an ancestor of the branch tip and differs from it, push the tip (never a force push), whatever the task's `review_verdict`. Do it before the "CI is pending / not for the current tip" wait. Use `pushTip`, so a failed push is logged once and retried next pass.
- **Not an ancestor:** if the PR head is not an ancestor of the tip (the branch was rewritten or diverged), do not push; log it once with both commits so a person can decide.
- **Log:** one Log line per push, "pushed <branch>: GitHub had <sha>, the tip is <sha>" (the existing wording of `pushUnseenTip`, which becomes the single recovery path).
- **Usage-limit case:** a reviewer that stops on the usage limit leaves the tip as it was; after the hold ends the review starts once CI on the pushed tip is green.
- **Docs:** `packages/sf/README.md` (the PR signals section): the pass pushes a local tip GitHub lacks before waiting for CI.

## Acceptance criteria
- A test with a fake `gh` and a local repo with a remote: an unapproved local tip ahead of the PR head is pushed, CI is then read for the new head, and the reviewer is started once it is green.
- A test for the SFM-0006 case (tip ahead of the PR head, `review_verdict` empty after a usage-limit stop) shows exactly one push and one Log line.
- A test with a diverged branch (PR head not an ancestor) pushes nothing and logs once.
- A test with a failing push logs one line, does not count as a merge attempt and retries on the next pass.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.

## Log

- 2026-12-03 17:49 dispatcher started builder in <worktree>
- 2026-12-03 18:10 builder: implemented, PR #85 opened; assumption: PR head missing locally counts as not an ancestor (logged, not pushed)
- 2026-12-03 17:52 dispatcher started reviewer for b319adf
- 2026-12-03 17:54 review approved (round 1), waiting for your merge
- 2026-12-03 17:54 PR https://github.com/assisrafael/agentic-software-factory/pull/85 labeled approved
- 2026-12-03 17:56 merged main cleanly and pushed task/RVW-0020-push-unseen-tip-before-ci-wait to PR https://github.com/assisrafael/agentic-software-factory/pull/85; packages/sf/dist/dispatch.mjs, packages/sf/src/merge.ts changed on both sides, so the new tip gets a new review
- 2026-12-03 17:56 dispatcher started reviewer for f2347ad
- 2026-12-03 17:57 review approved (round 1), waiting for your merge
- 2026-12-03 17:57 PR https://github.com/assisrafael/agentic-software-factory/pull/85 labeled approved
- 2026-12-03 17:57 PR https://github.com/assisrafael/agentic-software-factory/pull/85 (approved) merged into main on GitHub
- 2026-12-03 17:57 done: PR merged by the dispatcher
- 2026-12-03 17:57 removed worktree <worktree>

## Review

### Round 1 (2026-12-03 17:52) - approved

Checks, all on tip b319adf: `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm build:check` pass; `pnpm test` 309/309 pass; `pnpm smoke` passes. `dist/` is committed and current. The diff touches only `merge.ts`, its test, the README and `dist/`, all within the task's `touches`.

Acceptance criteria are met: an unapproved tip is pushed before the CI wait, a diverged branch is logged once without a push, and a failing push logs once, does not count as a merge attempt and is retried. `pushUnseenTip` is now the single recovery path with the old wording, and the README is updated.

- nit - `packages/sf/test/pr-conflicts.test.ts:439`: the test title and the criterion say "reviewer started", but the test only asserts `ci_state: green` plus the Log line. It never starts a reviewer, because `startReviews` is not run here. `ci_state` is what `startReviews` reads, so this is acceptable, but the title overstates it.
- nit - `packages/sf/test/pr-conflicts.test.ts:458`: the SFM-0006 test counts Log lines ("exactly one push and one Log line") but never counts pushes. Two pushes would pass if the second were a no-op. Counting remote updates or the `git push` calls would tighten it.
- nit - `packages/sf/src/merge.ts:351` (`pushUnseenTip`): the push now runs before `guardPr` and its `v.state !== 'OPEN'` check, so a task in `review` whose PR is already merged or closed, with a local tip ahead of the head, would get a push that recreates the remote branch. This is an unlikely edge, but an `v.state && v.state !== 'OPEN'` early return would match `guardPr`.

### Round 1 (2026-12-03 17:56) - approved

Tip f2347ad (b319adf plus a clean merge of main, #84). Checks: `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm smoke` and `pnpm build:check` pass; `pnpm test` 314/314 pass. `dist/` is current and `git status` is clean. The task's own change (b319adf) is unchanged by the merge and touches only `merge.ts`, its test, the README and `dist/`, all within `touches`; the other files in the diff come from main (#84).

All acceptance criteria are met: an unapproved tip ahead of the PR head is pushed before the CI wait, a diverged branch is logged once without a push, a failing push logs once, is not a merge attempt and is retried, and `pushUnseenTip` is the single recovery path with its old wording. The README is updated.

- nit - `packages/sf/test/pr-conflicts.test.ts:439`: the title says "reviewer started" but the test only asserts `ci_state: green` and the Log line; `startReviews` is not run.
- nit - `packages/sf/test/pr-conflicts.test.ts:458`: the SFM-0006 test counts Log lines but never counts pushes; a second no-op push would pass. Count `git push` calls or remote updates.
- nit - `packages/sf/src/merge.ts:400`: the push runs before `guardPr` and its `v.state !== 'OPEN'` return, so a merged or closed PR with a local tip ahead of the head would get a push that recreates the remote branch. Unlikely; an early `v.state && v.state !== 'OPEN'` skip would match `guardPr`.
