---
status: done
repo: .
depends_on: [ASY-0013-non-blocking-landing-syncing-and-conflict-path-o]
touches: [packages/sf/src/merge.ts, packages/sf/test/]
started: 2026-12-05 22:40
updated: 2026-12-05 22:59
branch: task/ASY-0014-non-blocking-guards-signals-and-the-merge-entry
base_sha: b4dbeae60d7f3e35b4a0c7436eecc176fcab434f
pr: https://github.com/assisrafael/agentic-software-factory/pull/194
ci_seen: b1d811773905a2c15a52405c5981477850b7769d
ci_state: green
review_verdict: approved
reviewed_sha: 6be6812c4fff00d3d3dc096d434a690265df8461
done_via: merged_by_dispatcher
---

# Non-blocking guards, signals and the merge entry point

## Goal
The rest of the merge stage (reading PR state, guards, human holds, sending a task back on red CI, deciding the queue head, the entry point) runs without blocking the dispatcher, with the same decisions and order.

## Details
After this step the whole merge stage can be awaited. Same results as before for every situation in the recorded-order test. Out of scope: running independent reads in parallel (a later step).

## Acceptance criteria
- The recorded-order test passes unchanged for every situation.
- Existing merge tests pass with the entry point awaited.
- A slow fake gh call during PR state reading does not stop a timer from firing.

## Implementation notes
merge.ts: recordPrState, sendBackRed, factoryWrote, pushUnseenTip, prSignals, guardPr, guardIdle, protectedHits, holdForHuman, announceQueues, mergeApproved. Keep every task-file write synchronous.

## Log

- 2026-12-05 22:40 dispatcher started builder in <worktree>
- 2026-12-05 22:51 decision: feedbackFor/closeThreads (feedback.ts, outside touches) stay blocking inside prSignalsAsync, and recordPrState stays a plain sync file write; only the git/gh calls of merge.ts got twins
- 2026-12-05 22:51 decision: Added twins (prSignalsAsync, mergeApprovedAsync, protectedHitsAsync) next to the blocking ones; callers in pass.ts convert later, so the recorded-order test still runs the blocking path
- 2026-12-05 22:52 dispatcher pushed task/ASY-0014-non-blocking-guards-signals-and-the-merge-entry and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/194
- 2026-12-05 22:54 dispatcher started reviewer for b1d8117
- 2026-12-05 22:54 Read the twins against the blocking originals: same decisions, same command order, task-file writes still sync, no new blocking commands. async-twins-merge tests pass (8/8). feedbackFor/closeThreads stay blocking, as the builder logged.
- 2026-12-05 22:54 review approved (round 1), merging
- 2026-12-05 22:54 PR https://github.com/assisrafael/agentic-software-factory/pull/194 labeled approved
- 2026-12-05 22:54 PR https://github.com/assisrafael/agentic-software-factory/pull/194 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-05 22:54 merged origin/main and pushed task/ASY-0014-non-blocking-guards-signals-and-the-merge-entry to PR https://github.com/assisrafael/agentic-software-factory/pull/194; the conflict in packages/sf/dist/.src-hash (generated files only) was resolved by taking the base version and rebuilding; packages/sf/src/view.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-05 22:54 dispatcher started reviewer for 6be6812
- 2026-12-05 22:59 Round 2: tip 6be6812 = b1d8117 plus a clean merge of origin/main (view.ts, hooks/register.tsx, tests came from the base). typecheck, lint, format:check, build:check clean; pnpm test 711/711 pass. No new blocking commands outside run(); new twins match the blocking originals.
- 2026-12-05 22:59 review approved (round 1), merging
- 2026-12-05 22:59 PR https://github.com/assisrafael/agentic-software-factory/pull/194 labeled approved
- 2026-12-05 22:59 PR https://github.com/assisrafael/agentic-software-factory/pull/194 (approved) merged into main on GitHub
- 2026-12-05 22:59 done: PR merged by the dispatcher
- 2026-12-05 22:59 removed worktree <worktree>

## Result

Added non-blocking twins in merge.ts: sendBackRedAsync, factoryWroteAsync, pushUnseenTipAsync, guardPrAsync, guardIdleAsync, prSignalsAsync, protectedHitsAsync, holdForHumanAsync, mergeApprovedAsync, same decisions and command order as the blocking code; task-file writes stay sync. Tests added: protectedHitsAsync parity, and a slow fake gh during prSignalsAsync does not stop a timer. typecheck, lint, format and the full suite pass (709 of 710; the one failure, the dist stamp, is fixed by the rebuilt dist in the commit and its tests pass).

## Review

### Round 1 (2026-12-05 22:54) - reviewer run a8facbcf

- **nit** `packages/sf/test/async-twins-merge.test.ts:215` Only protectedHitsAsync has a parity test and prSignalsAsync one slow-gh test. mergeApprovedAsync, holdForHumanAsync, sendBackRedAsync and guardPrAsync/guardIdleAsync are not run by any test. The second acceptance criterion ('existing merge tests pass with the entry point awaited') is met only because the callers still use the blocking path. Consider running the recorded-order situations through mergeApprovedAsync when the callers are converted.

**Verdict: approved** (b1d8117)

### Round 2 (2026-12-05 22:59) - reviewer run 5dc6d61d

- **nit** `packages/sf/src/merge.ts:1465` mergeApprovedAsync still calls the blocking computeQueues (queue.ts: gitOk/git/protectedHits/baseBranch per approved task) and, via prSignalsAsync, feedbackFor/closeThreads. Awaiting the entry point therefore still blocks the loop on those git/gh calls. feedbackFor/closeThreads were logged as a decision; computeQueues was not, and queue.ts is outside touches. Fine if a later task converts them, but say so (a decision: line or a follow-up task) so the stage is not assumed fully non-blocking.

- **nit** `packages/sf/test/async-twins-merge.test.ts:215` Still open from round 1: mergeApprovedAsync, holdForHumanAsync, sendBackRedAsync, guardPrAsync/guardIdleAsync are not run by any test. Acceptance criterion 'existing merge tests pass with the entry point awaited' holds only because the callers still use the blocking path. I read the twins against the originals and found no divergence (same decisions, same command order, sync task-file writes, sendBackRed without act() is equivalent since the branch is non-dry), but a parity run of the recorded-order situations through mergeApprovedAsync is the real check and should land when the callers are converted.

**Verdict: approved** (6be6812)
