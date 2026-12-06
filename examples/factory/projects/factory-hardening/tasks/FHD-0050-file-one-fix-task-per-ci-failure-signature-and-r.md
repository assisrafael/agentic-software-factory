---
status: done
repo: .
depends_on: [FHD-0049]
touches: [packages/sf/src/merge.ts, packages/sf/src/ci-heal.ts, packages/sf/src/pass.ts, packages/sf/src/task-add.ts]
started: 2026-12-06 04:53
updated: 2026-12-06 04:56
branch: task/FHD-0050-file-one-fix-task-per-ci-failure-signature-and-r
base_sha: b51fb8c0ec3f1602d1e3e08bd11e2b47d52fde8c
pr: https://github.com/assisrafael/agentic-software-factory/pull/209
ci_state: green
review_verdict: approved
reviewed_sha: f75592dc3fc16fa2926ef2b4c5880ec4c0f86a5a
rework_round: 2
rework_reason: review
ci_seen: f75592dc3fc16fa2926ef2b4c5880ec4c0f86a5a
done_via: merged_by_dispatcher
---

# File one fix task per CI failure signature and retry the waiting pull requests (M9)

## Goal
When CI is red on main or on several pull requests for the same reason, the dispatcher files one fix task for that failure, the affected pull requests wait on it without spending rounds, and they are retried by themselves once it is done.

## Details
- Healing acts only on evidence: a main-red verdict (the same signature on the base branch or on at least 2 open pull requests), or a flaky verdict confirmed by a re-run that flipped the result. One red pull request with nothing else to go on stays with a person.
- The dispatcher files one ad hoc "fix CI" task per signature from a fixed template: the signature, links to the red runs, the relevant log excerpt, and the scope rules (fix only the failure; no skipped, deleted or loosened tests; no change to protected paths, the lockfile, `package.json` or the CI workflows). Priority is critical. There is at most one open fix task per signature.
- In `auto` mode the task is filed `todo`; in `propose` mode it is filed `blocked` for a person to release.
- Caps: `daily_limit` fix tasks per day factory-wide, one automatic retry per blocked task and signature, so nothing can loop.
- The affected pull requests' tasks become blocked on the fix task (the existing dependency block) without counting a CI round. When the fix task is done they are put back to todo once, with the CI rounds reset, at most once per task and signature.
- A task blocked for a real failure behaves exactly as before.
- Per the project decision, this task is built only after the classifier's verdicts have been checked against real cases (the person releases it after looking at the logged verdicts).
- Out of scope: the diff scan, merge mode of fix PRs, docs.

## Acceptance criteria
- Tests show: evidence below the threshold files nothing; evidence at the threshold files exactly one task even over several passes; the daily limit and the one-retry cap hold; the waiting tasks do not spend rounds; they are retried once after the fix task is done; `propose` files it blocked.
- The filed task reads well from the template and passes the same validation as `task add`.
- The build, lint and tests pass.

## Implementation notes
- Reuse `task-add.ts` validation to write the ad hoc task; use `blocked_dep` handling in `packages/sf/src/pass.ts` (around line 263) for the wait, and a retry that mirrors `task retry --reset-rounds`.
- Template text lives as a constant in `ci-heal.ts`.

## Log

- 2026-12-06 03:17 dispatcher started builder in <worktree>
- 2026-12-06 03:30 decision: Fix-task state lives in task fields (ci_signature, ci_heal_filed_at, ci_heal_fix, ci_heal_key, ci_heal_retried) so restarts lose nothing; waiting tasks use blocked_reason dep_ci_fix and blocked_dep, and pass.ts skips the 'no longer depends' unblock for them; they are released by releaseWaiting when the fix task is done.
- 2026-12-06 03:33 dispatcher pushed task/FHD-0050-file-one-fix-task-per-ci-failure-signature-and-r and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/209
- 2026-12-06 03:36 dispatcher started reviewer for 2c827dd
- 2026-12-06 03:37 Checked: main-red threshold (base, or one other open PR plus this one), propose mode, daily limit, one-retry cap, no CI round counted, the template and the task-add validation path (no new blocking exec). Not run: build, lint and test (CI is green); the two must-fix items come from reading the code.
- 2026-12-06 03:37 review requested changes, sent back for rework round 1 of 2
- 2026-12-06 03:37 dispatcher started builder in <worktree>
- 2026-12-06 03:54 builder hit the usage limit (You've hit your 5-hour limit · resets 4:40am (UTC)); back to todo, new agents wait until 04:41 UTC
- 2026-12-06 04:41 dispatcher started builder in <worktree>
- 2026-12-06 04:48 dispatcher started reviewer for 67bc827
- 2026-12-06 04:48 Round 2: read the diff 2c827dd..67bc827 and the sendBackRed wiring. Not run: build, lint, tests (CI is green on this tip).
- 2026-12-06 04:48 review approved (round 2), merging
- 2026-12-06 04:48 PR https://github.com/assisrafael/agentic-software-factory/pull/209 labeled approved
- 2026-12-06 04:48 PR https://github.com/assisrafael/agentic-software-factory/pull/209 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-06 04:48 merged origin/main and pushed task/FHD-0050-file-one-fix-task-per-ci-failure-signature-and-r to PR https://github.com/assisrafael/agentic-software-factory/pull/209; the conflict in packages/sf/dist/.src-hash (generated files only) was resolved by taking the base version and rebuilding; packages/sf/src/view.ts, packages/sf/src/watch.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-06 04:48 dispatcher started reviewer for 74c5356
- 2026-12-06 04:53 Round 3: tip 74c5356 is a merge of origin/main into the branch. Ran typecheck (ok), lint (ok), tests (760 pass, 0 fail), build:check (ok), format:check (fails on pass.ts only). Task logic unchanged since the round 2 approval of 67bc827; view.ts/watch.ts changes come from the base.
- 2026-12-06 04:53 review requested changes, sent back for rework round 2 of 2
- 2026-12-06 04:53 dispatcher started builder in <worktree>
- 2026-12-06 04:56 dispatcher started reviewer for f75592d
- 2026-12-06 04:56 Round 4: f75592d only reformats the one pass.ts condition (oxfmt) and updates dist/.src-hash; no logic change. oxfmt --check on pass.ts passes; no mode changes; git status clean. Not run: full suite (CI green on this tip).
- 2026-12-06 04:56 review approved (round 3), merging
- 2026-12-06 04:56 PR https://github.com/assisrafael/agentic-software-factory/pull/209 labeled approved
- 2026-12-06 04:56 PR https://github.com/assisrafael/agentic-software-factory/pull/209 (approved) merged into main on GitHub
- 2026-12-06 04:56 done: PR merged by the dispatcher
- 2026-12-06 04:56 removed worktree <worktree>

## Result

Round 3 fix: ran pnpm format on packages/sf/src/pass.ts; pnpm format:check now passes. No logic changes.

## Review

### Round 1 (2026-12-06 03:37) - reviewer run cc04cfe1

- **must-fix** `packages/sf/src/ci-heal.ts:458` healWithFixTask has no guard for the fix task itself. If the fix task's own PR is red with the signature it was filed for (a partial or wrong fix while the base is still red), the verdict is main-red with the same key. openFixFor then returns the task itself, and the task is blocked with blocked_dep and ci_heal_fix naming itself. It waits for its own 'done', so it deadlocks with no CI round counted and no human block. Skip healing when t.fm.ci_signature is set (or when the open fix is t), so a failing fix PR goes through the normal CI rounds. Add a test.

- **must-fix** `packages/sf/src/ci-heal.ts:516` releaseWaiting and the pass.ts skip match on status=blocked && ci_heal_fix only, not on blocked_reason=dep_ci_fix. 'task retry' clears blocked_dep and blocked_reason but not ci_heal_fix or ci_heal_key. After a person retries a waiting task, a later block for a real reason (ci_limit, dep_cancelled and so on) still carries ci_heal_fix. When the fix task is done, releaseWaiting puts that task back to todo on its own, and pass.ts no longer unblocks it when depends_on stops naming blocked_dep. That breaks 'a task blocked for a real failure behaves exactly as before'. Also require blocked_reason === 'dep_ci_fix' in both places, and/or clear ci_heal_fix and ci_heal_key in retryTask. Add a test.

- **nit** `packages/sf/src/ci-heal.ts:535` releaseWaiting does not clear retry_after, which retryTask clears. Harmless unless retry_after was set.

- **nit** Tests do not cover the flaky verdict reaching the fix path after the free re-runs are used up (merge.ts gate: num(ci_heal_reruns) < max_reruns || daily_limit > 0), or the sendBackRed wiring. The flaky test only calls healWithFixTask directly.

**Verdict: changes_requested** (2c827dd)

### Round 2 (2026-12-06 04:48) - reviewer run 5329a1c9

- **info** `packages/sf/src/ci-heal.ts:474` Round 1 must-fix 1 resolved: healWithFixTask returns false when t.fm.ci_signature is set, so a fix task's own red PR goes through the normal CI rounds. Test added.

- **info** `packages/sf/src/ci-heal.ts:517` Round 1 must-fix 2 resolved: releaseWaiting and the pass.ts unblock skip both require blocked_reason === 'dep_ci_fix' along with ci_heal_fix. Test added for a ci_limit-blocked task with a stale ci_heal_fix. retry_after is now cleared too.

- **nit** Still no test for the flaky verdict reaching the fix path after the free re-runs are used up (the new daily_limit > 0 gate in merge.ts), or for the sendBackRed wiring. Not blocking.

**Verdict: approved** (67bc827)

### Round 3 (2026-12-06 04:53) - reviewer run ed06b5e6

- **must-fix** `packages/sf/src/pass.ts:294` pnpm format:check fails (CI runs it in .github/workflows/ci.yml): 'packages/sf/src/pass.ts (1ms) / Format issues found in above 1 files.' The base version of the file is formatted; the long 'else if (t.fm.status === blocked && t.fm.blocked_dep && !(t.fm.blocked_reason === dep_ci_fix && t.fm.ci_heal_fix))' line added by this task is not. Run 'pnpm format' (oxfmt --write) on that file and commit.

**Verdict: changes_requested** (74c5356)

### Round 4 (2026-12-06 04:56) - reviewer run 86f546db

**Verdict: approved** (f75592d)
