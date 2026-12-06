---
status: done
repo: .
depends_on: [ASY-0016-non-blocking-human-task-checks-and-the-self-upda]
touches: [packages/sf/src/pass.ts, packages/sf/src/dispatch.ts, packages/sf/src/lib.ts, packages/sf/test/]
started: 2026-12-06 02:52
updated: 2026-12-06 03:17
branch: task/ASY-0017-async-pass-and-dispatcher-loop-stop-requests-and
base_sha: be0465638cad10d1ef7e5229f58f45c645c717fa
pr: https://github.com/assisrafael/agentic-software-factory/pull/202
ci_seen: 6c4ed3099e824fbf1a5ef1b6425c96c6b053e686
ci_state: green
review_verdict: approved
reviewed_sha: 230e7366d04b1559d5d2173965b4a28d81bcb8ff
rework_round: 1
rework_reason: review
done_via: merged_by_dispatcher
---

# Async pass and dispatcher loop: stop requests and completions served during commands

## Goal
The dispatcher's pass is awaited from its loop, so while a command takes minutes the heartbeat, a stop request and finished agents are served within seconds, and a stop ends the pass at a safe point.

## Details
Tasks are still handled one at a time, in the same order, with the same results. The heartbeat is written by a timer in the dispatcher itself. A stop request is seen during the pass; the pass ends after the current unit of work: never between a task's field update and its log line, nor between a merge that left a merge in progress and the start of the resolver. A dry run and the other commands that call the pass keep working. Out of scope: running anything in parallel.

## Acceptance criteria
- The recorded-order test passes unchanged against the async pass.
- With a fake command that takes about a minute, the heartbeat file is never older than a few seconds and a stop request ends the pass within seconds after the current unit completes.
- A finished agent is picked up during a slow command.
- A test shows a stop is never honoured between a field update and its log line, nor between a merge in progress and the resolver start.

## Implementation notes
pass.ts: pass, passBody; dispatch.ts: the main loop, guardedPass and the dry-run path (await). Replace the beat calls around commands with a setInterval started at dispatcher start (enableHeartbeat); put the stop check between units in passBody.

## Log

- 2026-12-06 02:31 dispatcher started builder in <worktree>
- 2026-12-06 02:49 decision: Stage order and results unchanged: pass is async and uses the existing async twins; scouts, planners and collectResolvers stay synchronous (no twins yet). The stop check (shouldStop, the .dispatcher/stop file) runs only between stages and between tasks of the review and todo loops, never inside a unit (merge with its resolver start, field update with log line); dry runs ignore it. Heartbeat is a unref'd 10 s setInterval started by enableHeartbeat; the sync-call helper process stays for the remaining blocking calls.
- 2026-12-06 02:49 dispatcher pushed task/ASY-0017-async-pass-and-dispatcher-loop-stop-requests-and and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/202
- 2026-12-06 02:51 dispatcher started reviewer for 76fdf6c
- 2026-12-06 02:52 Checked the diff only; CI is green, so I did not re-run the suite. The recorded-order test changed only by adding await. The async twins are used consistently. The act() to if(!dry) changes in the MERGED and startBuilder paths behave the same as before. No new blocking calls.
- 2026-12-06 02:52 review requested changes, sent back for rework round 1 of 2
- 2026-12-06 02:52 dispatcher started builder in <worktree>
- 2026-12-06 02:59 dispatcher started reviewer for 6c4ed30
- 2026-12-06 03:01 Round 2: checked the added test and re-ran it with async-pass and recorded-order tests; all pass. No new blocking calls, no scope creep.
- 2026-12-06 03:01 review approved (round 2), merging
- 2026-12-06 03:01 PR https://github.com/assisrafael/agentic-software-factory/pull/202 labeled approved
- 2026-12-06 03:01 PR https://github.com/assisrafael/agentic-software-factory/pull/202 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-06 03:01 merged origin/main and pushed task/ASY-0017-async-pass-and-dispatcher-loop-stop-requests-and to PR https://github.com/assisrafael/agentic-software-factory/pull/202; the conflict in packages/sf/dist/.src-hash (generated files only) was resolved by taking the base version and rebuilding; packages/sf/src/view.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-06 03:01 dispatcher started reviewer for c895993
- 2026-12-06 03:07 review approved (round 2), merging
- 2026-12-06 03:07 PR https://github.com/assisrafael/agentic-software-factory/pull/202 labeled approved
- 2026-12-06 03:07 PR https://github.com/assisrafael/agentic-software-factory/pull/202 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-06 03:07 merged origin/main and pushed task/ASY-0017-async-pass-and-dispatcher-loop-stop-requests-and to PR https://github.com/assisrafael/agentic-software-factory/pull/202; the conflict in packages/sf/dist/.src-hash, packages/sf/dist/dispatch.mjs (generated files only) was resolved by taking the base version and rebuilding; packages/sf/README.md changed on both sides; packages/core/src/config/defaults.ts, packages/core/src/config/load.ts, packages/core/src/config/types.ts, packages/core/src/tasks/fields.ts, packages/sf/src/merge.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-06 03:07 dispatcher started reviewer for b60537e
- 2026-12-06 03:12 review approved (round 2), merging
- 2026-12-06 03:12 PR https://github.com/assisrafael/agentic-software-factory/pull/202 labeled approved
- 2026-12-06 03:12 PR https://github.com/assisrafael/agentic-software-factory/pull/202 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-06 03:12 merged origin/main and pushed task/ASY-0017-async-pass-and-dispatcher-loop-stop-requests-and to PR https://github.com/assisrafael/agentic-software-factory/pull/202; the conflict in packages/sf/dist/.src-hash (generated files only) was resolved by taking the base version and rebuilding; packages/sf/src/view.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-06 03:12 dispatcher started reviewer for 230e736
- 2026-12-06 03:17 review approved (round 2), merging
- 2026-12-06 03:17 PR https://github.com/assisrafael/agentic-software-factory/pull/202 labeled approved
- 2026-12-06 03:17 PR https://github.com/assisrafael/agentic-software-factory/pull/202 (approved) merged into main on GitHub
- 2026-12-06 03:17 done: PR merged by the dispatcher
- 2026-12-06 03:17 removed worktree <worktree>

## Result

Rework round 1: added test/async-pass-merge-stop.test.ts. A stop lands when the merge command starts for an approved task with a conflict; the pass still leaves the merge in progress, starts the resolver (logged), and only then ends with 'stop requested'. Covers acceptance criterion 4's second half. Nits (per-task stop inside mergeApprovedAsync, heartbeat sampling) left as is. Tests (739), lint, typecheck and format pass.

## Review

### Round 1 (2026-12-06 02:52) - reviewer run 284f5131

- **must-fix** `packages/sf/test/async-pass.test.ts:54` Acceptance criterion 4 is only half covered. The test shows a stop is not honoured between a field update and its log line (review loop, MERGED path). Nothing tests that a stop is not honoured between a merge left in progress and the resolver start. The stop check sits outside mergeApprovedAsync, so no test exercises that path. Add a test where a merge leaves a merge in progress, a stop is requested during it, and the resolver is still started (or show that the check cannot land there).

- **nit** `packages/sf/src/pass.ts:187` Stop granularity is per stage, not per unit, in collectReviewsAsync, mergeApprovedAsync (a loop over all approved tasks, each with git fetch, merge and push), startReviewsAsync and collectBuildersAsync. With several approved tasks and slow git, a stop waits for the whole stage, not just the current unit. The builder logged this as a decision, and the review and todo loops meet the criterion, so this does not block. A shouldStop hook between tasks inside mergeApprovedAsync would fit the Goal better.

- **nit** `packages/sf/test/async-pass.test.ts:88` The heartbeat test uses an 11 s command and checks only that the beat was rewritten once. The criterion says a command of about a minute and a file never older than a few seconds (the timer interval is 10 s). It would be stronger to sample the file age several times during the command.

**Verdict: changes_requested** (76fdf6c)

### Round 2 (2026-12-06 03:01) - reviewer run 31234102

- **nit** `packages/sf/src/pass.ts:231` Stop granularity inside mergeApprovedAsync and the other stage helpers is still per stage, not per task (round 1 nit, logged as a decision, not blocking).

- **info** `packages/sf/test/async-pass-merge-stop.test.ts:60` Round 1 must-fix resolved: the new test starts a stop when the merge command starts, and shows the merge left in progress, the resolver started and logged, and the pass ending with 'stop requested'. It passes (10/10 with async-pass and recorded-order tests). The stop check sits outside mergeApprovedAsync, so the test documents that the merge to resolver unit is not split.

**Verdict: approved** (6c4ed30)

### Round 3 (2026-12-06 03:07) - reviewer run f2e820d0

- **info** Round 3: only change since the approved 6c4ed30 is the merge of origin/main (view.ts setField, #201, plus rebuilt dist). Full suite 744/744 pass, typecheck and lint clean, no untracked files. No new blocking calls, no scope creep.

**Verdict: approved** (c895993)

### Round 4 (2026-12-06 03:12) - reviewer run adbf31ba

- **info** Round 4: only change since the approved c895993 is the merge of origin/main (merge.ts, pr-conflicts test, recorded-order fixture, rebuilt dist); pass.ts, dispatch.ts and the ASY-0017 tests are untouched. Full suite 748/748 pass, typecheck, lint and format:check clean, git status clean. No new blocking calls, no scope creep.

**Verdict: approved** (b60537e)

### Round 5 (2026-12-06 03:17) - reviewer run dcec0530

- **info** Round 5: only change since the approved b60537e is the merge of origin/main (view.ts, hooks/register.tsx and test, types, rebuilt dist). pass.ts, dispatch.ts and the ASY-0017 tests are untouched. Full suite 748/748 pass, typecheck and lint clean, git status clean. No new blocking calls, no scope creep.

**Verdict: approved** (230e736)
