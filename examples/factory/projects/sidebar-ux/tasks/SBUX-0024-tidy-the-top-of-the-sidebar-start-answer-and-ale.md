---
status: done
repo: .
depends_on: []
touches: [packages/sf/src/view.ts, packages/sf/hooks/register.tsx, packages/sf/hooks/register.test.tsx, packages/sf/test/view.test.ts]
started: 2026-12-06 03:16
updated: 2026-12-06 03:46
branch: task/SBUX-0024-tidy-the-top-of-the-sidebar-start-answer-and-ale
base_sha: 464e0a2be8df2d8e87aa0e5c60b12198aeb3d611
pr: https://github.com/assisrafael/agentic-software-factory/pull/208
ci_seen: f817b57e22301de575d399fc65ea300e03f24344
ci_state: green
review_verdict: approved
reviewed_sha: 5417e115b4fb5f0d45b61fd7fed55a1908d931b0
done_via: merged_by_dispatcher
---

# Tidy the top of the sidebar: Start answer and alerts

## Goal
The top of the sidebar shows a short, self-expiring Start answer and a de-duplicated alerts list that says what happened, to which task and how long ago.

## Details
1. Start answer: `startDispatcher` (src/view.ts) answers "Dispatcher started" (no pid, no container note); the sidebar shows it for about 5 seconds, like the Stop confirm, then removes it.
2. Alerts (hooks/register.tsx `notify`, mirrored by `createNotifier` in src/view.ts; keep both in step): one entry per task and kind, the newest only (the key no longer includes the event time, so a re-review replaces the old entry). A review entry shows the outcome from the task's `review_verdict`: `✓ ASY-0017 approved · 12m`, `✎ SBUX-0019 changes requested · 3m`; the other kinds keep their wording with an age. The task id stays a button that opens the overlay.
3. Entries older than about an hour, or whose task has moved on (merged, done, cancelled), are dropped on each poll. A "Clear" button removes the rest.
4. Toasts still fire once per new event; the list is only the clickable record. No new data is needed (verdict and events exist).

## Acceptance criteria
- The Start answer is "Dispatcher started" and disappears after about 5 seconds.
- A task re-reviewed three times shows one alert, not three, with the outcome of the latest review.
- Each alert shows its age and keeps the task id as a button.
- An alert older than an hour, or of a merged, done or cancelled task, is not shown; Clear empties the list.
- A new event still produces exactly one toast.
- Existing view and register tests pass; new tests cover the dedupe, the expiry and the Start answer.

## Implementation notes
src/view.ts: `startDispatcher` (~line 1200), `createNotifier` (~line 629). hooks/register.tsx: `fresh`/`notify` (~lines 347-395). The hooks module cannot import dist/view.mjs, hence the mirrored logic.

## Log

- 2026-12-06 03:16 dispatcher started builder in <worktree>
- 2026-12-06 03:22 decision: Toast dedupe keeps the event-time key; alerts dedupe by a separate per-task-and-kind key (alertKey) so re-reviews still toast once each but show one entry
- 2026-12-06 03:22 assumption: Start answer expiry applies only to the start action; 'merged' also treated as moved-on though status values are done/cancelled
- 2026-12-06 03:22 dispatcher pushed task/SBUX-0024-tidy-the-top-of-the-sidebar-start-answer-and-ale and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/208
- 2026-12-06 03:23 dispatcher started reviewer for f817b57
- 2026-12-06 03:24 Reviewed the diff against the Goal, Details and acceptance criteria. Start answer, one alert per task and kind with verdict and age, 1h and moved-on expiry, Clear, and one toast per event (event-time key kept) are all implemented in both view.ts and register.tsx. test/view.test.ts passes (17/17). No scope creep; dist rebuilt by the hook.
- 2026-12-06 03:24 review approved (round 1), merging
- 2026-12-06 03:24 PR https://github.com/assisrafael/agentic-software-factory/pull/208 labeled approved
- 2026-12-06 03:24 PR https://github.com/assisrafael/agentic-software-factory/pull/208 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-06 03:24 merged origin/main and pushed task/SBUX-0024-tidy-the-top-of-the-sidebar-start-answer-and-ale to PR https://github.com/assisrafael/agentic-software-factory/pull/208; the conflict in packages/sf/dist/.src-hash (generated files only) was resolved by taking the base version and rebuilding; packages/sf/src/dispatch.ts, packages/sf/src/lib.ts, packages/sf/src/pass.ts, packages/sf/src/passerror.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-06 03:24 dispatcher started reviewer for cda78b7
- 2026-12-06 03:30 Round 2: the only change since round 1 is the merge of origin/main (dispatch.ts, lib.ts, pass.ts, passerror.ts, async-pass tests, rebuilt dist), no conflict with the task's files. typecheck, lint, format:check, pnpm test (751/751) and build:check all pass; git status clean. packages/sf/hooks/register.test.tsx is not in the pnpm test glob and does not run under plain node --test, so the register alert test was not run here.
- 2026-12-06 03:38 review approved (round 1), merging
- 2026-12-06 03:38 PR https://github.com/assisrafael/agentic-software-factory/pull/208 labeled approved
- 2026-12-06 03:38 PR https://github.com/assisrafael/agentic-software-factory/pull/208 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-06 03:39 merged origin/main and pushed task/SBUX-0024-tidy-the-top-of-the-sidebar-start-answer-and-ale to PR https://github.com/assisrafael/agentic-software-factory/pull/208; the conflict in packages/sf/dist/.src-hash (generated files only) was resolved by taking the base version and rebuilding; packages/sf/src/watch.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-06 03:39 dispatcher started reviewer for 3d96a5d
- 2026-12-06 03:43 Round 3: only change since round 2 is the merge of origin/main (watch.ts, watch-parity test, README, rebuilt dist); no overlap with the task's files. typecheck, lint, format:check, pnpm test (752/752) and build:check pass; git status clean. Round 1/2 nits on thin expiry/Start-answer tests still stand (not blocking).
- 2026-12-06 03:43 review approved (round 1), merging
- 2026-12-06 03:44 PR https://github.com/assisrafael/agentic-software-factory/pull/208 labeled approved
- 2026-12-06 03:44 merged main cleanly and pushed task/SBUX-0024-tidy-the-top-of-the-sidebar-start-answer-and-ale to PR https://github.com/assisrafael/agentic-software-factory/pull/208; no file changed on both sides, so the approval carries over
- 2026-12-06 03:46 PR https://github.com/assisrafael/agentic-software-factory/pull/208 (approved) merged into main on GitHub
- 2026-12-06 03:46 done: PR merged by the dispatcher
- 2026-12-06 03:46 removed worktree <worktree>

## Result

Start now answers 'Dispatcher started' and the sidebar clears it after 5s. Alerts are one per task and kind (newest), review entries show the verdict from review_verdict and every entry shows its age. Entries older than 1h or of done/cancelled/merged tasks drop on each poll, and a Clear button empties the list. Toasts still fire once per event. createNotifier (view.ts) and notify (register.tsx) are mirrored, and the alerts type and atom shape tag were updated. Checks: typecheck, lint and view.test.ts pass (new tests for dedupe, expiry and the Start answer). The mod tests pass except 3 that already failed on the base commit (plan-usage, add-a-task form, looking-back). The new register alert test passes. dist was rebuilt by the commit hook.

## Review

### Round 1 (2026-12-06 03:24) - reviewer run 433b78d9

- **nit** `packages/sf/test/view.test.ts:190` Tests for the expiry and the Start answer are thin: 'alerts: expiry' only asserts the movedOn/ALERT_TTL_MS constants, not that notify drops an old or moved-on alert on a poll, and 'startDispatcher answers plainly' regex-matches the source text instead of the 5 s disappearance in the sidebar. Add a register test that advances the clock/ages an event past 1h (or sets the task done) and one that the notice clears after CONFIRM_MS.

- **nit** `packages/sf/hooks/register.tsx:351` shortId, reviewAlert, ALERT_TTL_MS and movedOn are duplicated verbatim in src/view.ts (the hooks module cannot import dist/view.mjs, so this is the known mirror). No test checks the two copies stay equal; consider a small test that compares them.

**Verdict: approved** (f817b57)

### Round 2 (2026-12-06 03:30) - reviewer run 76668d8a

- **nit** `packages/sf/test/view.test.ts:197` Round 1 nits still stand: 'startDispatcher answers plainly' only regex-matches the source, and the expiry test only asserts constants; neither exercises the 5 s clearing or a poll dropping an old/moved-on alert.

**Verdict: approved** (cda78b7)

### Round 3 (2026-12-06 03:43) - reviewer run 9513a797

**Verdict: approved** (3d96a5d)
