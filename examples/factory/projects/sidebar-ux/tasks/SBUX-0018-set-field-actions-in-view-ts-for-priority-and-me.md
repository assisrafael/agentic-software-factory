---
status: done
repo: .
depends_on: [SBUX-0017]
touches: [packages/sf/src/view.ts, packages/sf/test/view-actions.test.ts]
started: 2026-12-06 02:35
updated: 2026-12-06 02:47
branch: task/SBUX-0018-set-field-actions-in-view-ts-for-priority-and-me
base_sha: 6f24ade67fd07fda00f625595888b6c9514740d3
retries: 0
retry_after: 1796524483525
pr: https://github.com/assisrafael/agentic-software-factory/pull/201
ci_seen: 5dace66c3e11f89c50a91e715d21da8b60756bb7
ci_state: green
review_verdict: approved
reviewed_sha: 62569a883e25ab461296d9f631a2504f4e4a1824
done_via: merged_by_dispatcher
---

# Set-field actions in view.ts for priority and merge mode

## Goal
view.ts changes a task's or project's priority or merge mode through task set, not a text edit.

## Details
Add setField for tasks (task set, FHD-0010) and projects (its project counterpart), limited to priority and merge. Refuse a task with a live agent and pass CLI refusals through. No free-text editing.

## Acceptance criteria
Tests: valid and invalid values, live-agent refusal, the exact CLI command run.

## Log

- 2026-12-06 01:36 dispatcher started builder in <worktree>
- 2026-12-06 02:24 builder ended on a crash failure (no output); back to todo, retry 1 of 3
- 2026-12-06 02:35 dispatcher started builder in <worktree>
- 2026-12-06 02:39 dispatcher pushed task/SBUX-0018-set-field-actions-in-view-ts-for-priority-and-me and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/201
- 2026-12-06 02:42 dispatcher started reviewer for 5dace66
- 2026-12-06 02:42 Ran test/view-set-field.test.ts: 5 pass. setField calls the engine function behind 'task set' (setTaskFields) in-process, as taskAction does for the other actions, so 'the exact CLI command run' is the same call, not a spawned process. The project path reuses fieldSpec for validation.
- 2026-12-06 02:42 review approved (round 1), merging
- 2026-12-06 02:42 PR https://github.com/assisrafael/agentic-software-factory/pull/201 labeled approved
- 2026-12-06 02:42 PR https://github.com/assisrafael/agentic-software-factory/pull/201 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-06 02:42 merged origin/main and pushed task/SBUX-0018-set-field-actions-in-view-ts-for-priority-and-me to PR https://github.com/assisrafael/agentic-software-factory/pull/201; the conflict in packages/sf/dist/.src-hash (generated files only) was resolved by taking the base version and rebuilding; packages/sf/src/human.ts, packages/sf/src/lib.ts, packages/sf/src/selfupdate.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-06 02:42 dispatcher started reviewer for 62569a8
- 2026-12-06 02:47 Round 2: tip is round-1 commit 5dace66 plus a merge of origin/main (human.ts, lib.ts, selfupdate.ts changed on the base side, none by this task). typecheck, lint, format:check, build:check clean; pnpm test 740 pass, 0 fail. The setField diff is unchanged from round 1; round-1 nits still apply (setField not wired into the view.mjs CLI, touches lists test/view-actions.test.ts).
- 2026-12-06 02:47 review approved (round 1), merging
- 2026-12-06 02:47 PR https://github.com/assisrafael/agentic-software-factory/pull/201 labeled approved
- 2026-12-06 02:47 PR https://github.com/assisrafael/agentic-software-factory/pull/201 (approved) merged into main on GitHub
- 2026-12-06 02:47 done: PR merged by the dispatcher
- 2026-12-06 02:47 removed worktree <worktree>

## Result

Added exported setField(kind, ref, field, value) to view.ts: only priority/merge; tasks go through setTaskFields (same engine function as 'task set'), projects validate via fieldSpec and write project.md; refuses a task/project with a live agent; CLI refusals pass through as the returned text. Tests in test/view-set-field.test.ts (valid/invalid values, live-agent refusal, written result). Full suite 736 pass, typecheck/lint/format clean.

## Review

### Round 1 (2026-12-06 02:42) - reviewer run 39f4bc9d

- **nit** `packages/sf/src/view.ts:1243` setField is exported but not wired into the view.mjs command line (no 'set-field' verb in the main block or the usage text), unlike taskAction, projectAction and addTask. Nothing outside tests can call it yet, and SBUX-0022 expects every action to be reachable through view.mjs. Fine if SBUX-0019 wires it, but a one-line verb here would make the action usable.

- **nit** `packages/sf/test/view-set-field.test.ts:1` The task's touches lists test/view-actions.test.ts but the tests are in a new file test/view-set-field.test.ts. Harmless (no overlap), but touches is out of date.

- **nit** `packages/sf/src/view.ts:1243` The new block sits after the 'if (process.argv[1] === ...)' CLI entry at the end of the file. Placing setField next to taskAction/projectAction would match the file's layout and make it easy to add to the CLI.

**Verdict: approved** (5dace66)

### Round 2 (2026-12-06 02:47) - reviewer run 6b8b9c6b

**Verdict: approved** (62569a8)
