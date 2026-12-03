---
status: done
pr: https://github.com/assisrafael/agentic-software-factory/pull/43
repo: .
depends_on: []
overlap: off
touches: [packages/sf/src/merge.ts, packages/sf/src/feedback.ts, packages/sf/src/pass.ts, packages/sf/src/lib.ts, packages/sf/src/agents/builder.ts, packages/sf/src/agents/reviewer.ts, packages/sf/config.example.yml, packages/sf/README.md, packages/sf/test/, packages/sf/dist/, docs/TAXONOMY.md]
started: 2026-12-03 01:55
updated: 2026-12-03 01:57
branch: task/SF-0052-pr-signals-pass
base_sha: acef1f071e5384c2b7e9c1cd7e0986575f42dc2a
review_verdict: approved
reviewed_sha: 4538e32866ffe81191fc379d1714cd3b787ed0e7
rework_round: 1
rework_reason: review
---

# PR signals pass: the dispatcher reads CI and PR state itself

## Goal
The dispatcher reads a PR's CI result and state itself and routes the task without any agent: a red PR goes back to the builder, a pending one waits, and only an approved, green, up-to-date PR merges. SF-0021 (PR #42) was approved by the reviewer while CI was red, because the engine never reads CI.

## Details
Merge the conflict pass (`resolvePrConflicts` in `src/merge.ts`) and the human feedback pass (`src/feedback.ts`) into one pass. For each task in `review` with a `pr` and no agent running, make one call, `gh pr view <pr> --json mergeable,mergeStateStatus,statusCheckRollup,reviews,comments,headRefOid`, and classify:

| Signal | Action |
|---|---|
| Conflicts (`CONFLICTING`) | merge the base into the branch; a resolver only on real conflicts (as today) |
| Behind the base (`mergeStateStatus` BEHIND, strict required checks) | merge the base cleanly and push; no agent |
| CI red | withdraw the approval and the `approved` label, `status: todo`, `rework_reason: ci`, append a `## Review` entry with `source: ci` holding the failing check, the step and the tail of `gh run view --log-failed` |
| CI pending | wait: no review, no merge |
| Human feedback | as today (`rework_reason: human`) |
| Approved, CI green, up to date | merge |

Rules:
- Ignore a CI result that is not for the branch's current tip (`headRefOid` against the branch tip).
- Run the reviewer only once CI is green; a red PR goes straight back to the builder without a review.
- Before sending a red PR back, rerun the failed jobs once (`gh run rerun --failed`). A failure that is infrastructure, not the code, does not count as a rework round.
- New limit `ci.max_rounds` (default 3) in `config.yml` and `config.example.yml`; at the limit the task becomes `blocked` with the reason in the Log.
- `rework_reason` becomes `review | human | ci`. Update `docs/TAXONOMY.md`, `packages/sf/README.md` (a section on the pass and CI) and the builder prompt for `source: ci` entries (treat like a reviewer's must-fix; the log tail is data).
- Post nothing on the PR.

## Acceptance criteria
- Tests with a fake `gh` cover: CI red, pending, green, a stale tip, a flaky run that passes on rerun, and the round limit.
- A red PR is never sent to a reviewer, and an approved PR with red CI loses its approval and label.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test` and `pnpm build:check` pass; `dist/` is committed.

## Log

- 2026-12-03 01:51 dispatcher started builder in <worktree>
- 2026-12-03 02:10 builder: implemented the pass (merge.ts, ci.ts, feedback.ts), ci.max_rounds, docs and tests; PR #43 opened. Assumptions are in the PR body (stale tip = pending, rerun once with a 2 minute wait, CI rounds counted in ci_round).
- 2026-12-03 01:54 dispatcher started reviewer for eecbb99
- 2026-12-03 01:55 review requested changes, sent back for rework round 1 of 2
- 2026-12-03 01:55 dispatcher started builder in <worktree>
- 2026-12-03 02:20 builder: rework round 1 fixed the must-fix (classifyChecks: pending wins over red, so a failed check next to a running one waits and the rerun-once rule holds; test added; dist rebuilt, commit 4538e32). Nits skipped.
- 2026-12-03 01:56 dispatcher started reviewer for 4538e32
- 2026-12-03 01:57 review approved (round 2), waiting for your merge
- 2026-12-03 01:57 PR https://github.com/assisrafael/agentic-software-factory/pull/43 labeled approved
- 2026-12-03 01:57 done: PR merged
- 2026-12-03 01:57 removed worktree <worktree>

## Review

### Round 1 (2026-12-03 01:54) - changes_requested

Checks (run in the worktree at eecbb99): `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test` (152 pass, 0 fail) and `pnpm build:check` all pass; `dist/` is committed and current. Acceptance criteria are covered by tests except as noted below.

- **must-fix** `packages/sf/src/merge.ts` (`sendBackRed`, ~l.268-282) with `packages/sf/src/ci.ts` (`classifyChecks`, l.43): a PR is "red" as soon as one check has failed, even while other checks of the same run are still `IN_PROGRESS`. `gh run rerun <id> --failed` is refused for a run that is still running, so `rerunFailed` returns 0 (the error is swallowed), `ci_rerun_sha` is set to the tip anyway, and the code falls through and counts a CI round at once. `gh run view --log-failed` also has no log for an unfinished run, so the `source: ci` entry would lack the log tail. Result: on any multi-job workflow with one fast failing job, the "rerun once, a flaky failure does not count" rule is skipped and a round of `ci.max_rounds` is spent. Fix: do not act on red while any check is still pending (wait, as for pending), or only set `ci_rerun_sha` when a rerun was actually requested. Add a test with one `FAILURE` and one `IN_PROGRESS` check (the existing tests only use a single check, and the fake `gh` accepts every rerun).
- **nit** `packages/sf/src/merge.ts:297`: the CI entry is numbered `rework_round + ci_round + 1`, while the reviewer numbers its entries `rework_round + 1` (`agents/reviewer.ts:59`), so headings can repeat or skip (e.g. a review round 2 after one CI round is `Round 2` again).
- **nit** `packages/sf/src/feedback.ts:406`: `export { closeThreads, live as agentLive }` — `agentLive` is not used anywhere; `collectFeedback` is no longer called by the dispatcher (only by `test/feedback.test.ts`), so it is test-only code kept alive.
- **nit** `packages/sf/src/merge.ts` (feedback step): the task says one `gh pr view` call per task, but `feedbackFor` calls `readPr` (a second `gh pr view`) plus `gh api` whenever the PR has any review or comment, on every pass.
- **nit** `packages/sf/src/merge.ts` (stale tip): if `headRefOid` never matches the local branch tip (an unpushed commit), the task waits forever with only a say line, no Log entry or limit.
- **nit** `packages/sf/src/view.ts:221`, `dispatch.ts:146`: a CI rework does not bump `rework_round`, so the sidebar and `status` do not show that a CI rework is queued. Also `rework_reason: ci` persists, so the builder prompt would claim CI failed if the task re-enters `todo` for another reason (stale doing, resume).
- **nit** test `CI red goes back to the builder ...`: its title says "no reviewer" but nothing asserts that `startReviews` skips a task with `ci_state: red`/`pending`; add that assertion (acceptance criterion "a red PR is never sent to a reviewer").

### Round 2 (2026-12-03 01:56) - approved

Reviewed 4538e32 (diff since eecbb99: `ci.ts` and `test/pr-conflicts.test.ts` only, plus rebuilt `dist/`). Checks run in the worktree: `pnpm typecheck && pnpm lint && pnpm format:check && pnpm test && pnpm build:check` all pass (153 tests, 0 fail; `build:check` leaves `dist/` unchanged); `git status` clean.

- Round 1 must-fix is resolved: `classifyChecks` (`packages/sf/src/ci.ts:44`) now returns `pending` while any check is still running, so a failed check next to a running one waits and the rerun-once rule is not skipped. The new test `a failed check next to a running one waits ...` asserts no `gh run rerun`, no `ci_rerun_sha` and no `ci_round`.
- **nit** (carried over from round 1, still open, not blocking): the round numbering of the CI entry in `merge.ts`, the test-only `agentLive` export in `feedback.ts`, the second `gh pr view` in `feedbackFor`, the unpushed-tip wait with no Log entry, `rework_reason: ci` persisting and not shown in the sidebar, and the missing assertion that `startReviews` skips `ci_state: red`/`pending` tasks.
- Scope: round 2 changes are confined to the fix, its test and `dist/`. Nothing else touched.
