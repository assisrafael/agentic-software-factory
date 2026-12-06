---
status: done
repo: .
depends_on: []
touches: [packages/sf/rules/common.md, packages/sf/rules/builder.md, packages/sf/rules/reviewer.md, packages/sf/README.md]
overlap: off
started: 2026-12-05 16:44
updated: 2026-12-05 16:56
branch: task/FHD-0047-builders-and-reviewers-keep-the-dispatcher-s-mai
base_sha: b2c52645c89394abe56edf7188460bfb0d9c4005
pr: https://github.com/assisrafael/agentic-software-factory/pull/172
ci_state: green
review_verdict: approved
reviewed_sha: a10bb7fda77c6b266d7d6f173d0f5fdc25fd579d
done_via: merged_by_dispatcher
---

# Builders and reviewers keep the dispatcher's main thread free of blocking calls

## Goal
New engine code does not add commands that block the dispatcher while they run, so the later move to non-blocking commands has one place to change and nothing new to undo.

## Details
- The rules state: every external command the dispatcher runs (git, gh, setup commands, builds) goes through the one runner in the engine, and no new call to run a command and wait for it is added outside that runner.
- The builder rules tell a builder to use the runner for any new command, and to say in the task log when it cannot.
- The reviewer rules tell a reviewer to flag a new blocking command outside the runner as must-fix, and to leave existing ones alone (they are converted by the async-dispatcher project, not by each task).
- The README states the rule next to where the dispatcher's design is described, with the reason: the heartbeat, stop requests, agent completions and the sidebar must be served while commands run.
- Out of scope: converting existing call sites, and any change to engine code.

## Acceptance criteria
- The builder, reviewer and common rules each contain the rule, in plain words, and the README mentions it.
- A review of a change that adds a blocking command outside the runner reports it as must-fix.
- No engine code changes, and all repo checks pass.

## Implementation notes
The runner is `run()` in `packages/sf/src/lib.ts`. The call sites that bypass it today are in `agents/repocmds.ts`, `human.ts`, `agents/builder.ts` and `selfupdate.ts` (listed in `projects/async-dispatcher/measurements.md`, "Also synchronous"). The decision is recorded in `projects/async-dispatcher/project.md`, under Decisions (2026-12-05).

## Log

- 2026-12-05 16:44 dispatcher started builder in <worktree>
- 2026-12-05 16:49 dispatcher pushed task/FHD-0047-builders-and-reviewers-keep-the-dispatcher-s-mai and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/172
- 2026-12-05 16:50 dispatcher started reviewer for 453e695
- 2026-12-05 16:50 Rule present in common, builder, reviewer and README; no engine code changed; scope clean; CI green on this tip.
- 2026-12-05 16:50 review approved (round 1), merging
- 2026-12-05 16:50 PR https://github.com/assisrafael/agentic-software-factory/pull/172 labeled approved
- 2026-12-05 16:50 merged main cleanly and pushed task/FHD-0047-builders-and-reviewers-keep-the-dispatcher-s-mai to PR https://github.com/assisrafael/agentic-software-factory/pull/172; packages/meta/src/waits/compute.ts, packages/sf/src/lib.ts, packages/sf/src/pass.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-05 16:50 dispatcher started reviewer for a10bb7f
- 2026-12-05 16:56 Round 2: tip is round-1 commit plus a clean merge of main. The task's own diff is unchanged (rules/common.md, builder.md, reviewer.md, README.md). Typecheck, lint, build:check pass; 652/652 tests pass.
- 2026-12-05 16:56 review approved (round 1), merging
- 2026-12-05 16:56 PR https://github.com/assisrafael/agentic-software-factory/pull/172 labeled approved
- 2026-12-05 16:56 PR https://github.com/assisrafael/agentic-software-factory/pull/172 (approved) merged into main on GitHub
- 2026-12-05 16:56 done: PR merged by the dispatcher
- 2026-12-05 16:56 removed worktree <worktree>

## Result

Added the no-new-blocking-commands rule to rules/common.md, builder.md (use run(), log when impossible), reviewer.md (new blocking call outside run() is must-fix; existing ones left alone) and the README next to the runner description, with the reason. No engine code changed; tests pass (650/650).

## Review

### Round 1 (2026-12-05 16:50) - reviewer run 874caf8f

**Verdict: approved** (453e695)

### Round 2 (2026-12-05 16:56) - reviewer run 9b98d1bf

**Verdict: approved** (a10bb7f)
