---
status: done
repo: .
depends_on: [SBUX-0021, SBUX-0007, SBUX-0009, SBUX-0011, SBUX-0013, SBUX-0019]
touches: [packages/sf/src/watch.ts, packages/sf/test/view.test.ts]
started: 2026-12-06 03:08
updated: 2026-12-06 03:25
branch: task/SBUX-0022-watch-mjs-parity-for-the-new-views-and-actions
base_sha: 464e0a2be8df2d8e87aa0e5c60b12198aeb3d611
pr: https://github.com/assisrafael/agentic-software-factory/pull/207
ci_seen: 6c31c3f5f7789283e0ac85f3cb3ccbc47e1f542b
ci_state: green
review_verdict: approved
reviewed_sha: 2bda6aab1354f63928f15546ced295d0a859b5fc
done_via: merged_by_dispatcher
---

# watch.mjs parity for the new views and actions

## Goal
Where the mod does not load, watch.mjs and the CLI cover the same views and actions.

## Details
Show held PRs, notifications, cost and burn, attention groups and the weekly summary in watch.mjs from the view JSON; every action is reachable through view.mjs or the matching CLI command.

## Acceptance criteria
Test or smoke run shows each section in watch output; a documented command exists for each action.

## Log

- 2026-12-06 03:08 dispatcher started builder in <worktree>
- 2026-12-06 03:18 decision: Rendering lives in watch.ts (sections(), shown at >=30 rows, and in new --once full frame) so the test spawns 'watch.ts --once' in test/watch-parity.test.ts instead of extending view.test.ts; burn = last-7-day spend / 7.
- 2026-12-06 03:18 dispatcher pushed task/SBUX-0022-watch-mjs-parity-for-the-new-views-and-actions and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/207
- 2026-12-06 03:19 dispatcher started reviewer for 6c31c3f
- 2026-12-06 03:19 review approved (round 1), merging
- 2026-12-06 03:19 PR https://github.com/assisrafael/agentic-software-factory/pull/207 labeled approved
- 2026-12-06 03:20 PR https://github.com/assisrafael/agentic-software-factory/pull/207 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-06 03:20 merged origin/main and pushed task/SBUX-0022-watch-mjs-parity-for-the-new-views-and-actions to PR https://github.com/assisrafael/agentic-software-factory/pull/207; the conflict in packages/sf/dist/.src-hash (generated files only) was resolved by taking the base version and rebuilding; packages/sf/README.md changed on both sides; packages/sf/src/dispatch.ts, packages/sf/src/lib.ts, packages/sf/src/pass.ts, packages/sf/src/passerror.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-06 03:20 dispatcher started reviewer for 2bda6aa
- 2026-12-06 03:25 Round 2: tip is the round-1 commit 6c31c3f plus a clean merge of origin/main (async pass, #202). The merge touched no watch/view code; README merge is correct. typecheck, lint, format:check, build:check (dist current) and full test suite (749 pass, incl. watch-parity) all green; no mode changes, no stray files.
- 2026-12-06 03:25 review approved (round 1), merging
- 2026-12-06 03:25 PR https://github.com/assisrafael/agentic-software-factory/pull/207 labeled approved
- 2026-12-06 03:25 PR https://github.com/assisrafael/agentic-software-factory/pull/207 (approved) merged into main on GitHub
- 2026-12-06 03:25 done: PR merged by the dispatcher
- 2026-12-06 03:25 removed worktree <worktree>

## Result

watch.mjs now shows ATTENTION GROUPS, HELD PRS, NOTIFICATIONS, COST AND BURN and WEEKLY SUMMARY from the view JSON (pane >=30 rows; new --once prints a full frame). README documents every action as a view.mjs command plus its /sf: command. New test watch-parity.test.ts runs watch --once and checks each section. typecheck, lint, format and the full test suite pass (selfupdate stamp test needed a rebuilt dist, committed).

## Review

### Round 1 (2026-12-06 03:19) - reviewer run 8c495c81

- **nit** `packages/sf/src/watch.ts:144` NOTIFICATIONS in watch is rebuilt on every redraw with a fresh notifier, so it lists the last events in the whole events file (not only new ones) and re-reads the full file every 3 s. Fine for parity and bounded by the row limit; a note in the README that it shows the latest events rather than new ones would help.

- **info** watch-parity.test.ts spawns 'watch.ts --once' and passes; every section and every documented view.mjs action (pause/resume/start/stop, retry|review|resolve|cancel|merge|pr|lastrun, done, project-action, add-task, set-field) matches the usage in view.ts. New test file instead of view.test.ts was logged as a decision. No mode changes, no stray files.

**Verdict: approved** (6c31c3f)

### Round 2 (2026-12-06 03:25) - reviewer run bba0f9b3

**Verdict: approved** (2bda6aa)
