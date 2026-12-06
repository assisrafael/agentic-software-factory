---
status: done
repo: .
depends_on: [FHD-0001, FHD-0002, FHD-0003, FHD-0004, FHD-0005, FHD-0006, FHD-0007]
touches: [packages/sf/src/dispatch.ts, packages/sf/src/agents/run.ts, packages/sf/src/history.ts, packages/sf/src/trace.ts, packages/sf/test/, packages/sf/README.md]
started: 2026-12-04 20:52
updated: 2026-12-04 20:57
branch: task/FHD-0009-task-show-and-task-logs-with-the-last-run-s-resu
base_sha: 98e77acd0f9de601fd3eb2a0ba93375a97aa3625
pr: https://github.com/assisrafael/agentic-software-factory/pull/125
ci_state: green
review_verdict: approved
reviewed_sha: 030b34440f8e5e3be6ebabfa65ab471c7429e3a8
rework_round: 1
rework_reason: ci
ci_rerun_sha: d4b2a3074fdfe58c173e3c60ec63f86ce99fe5f0
ci_rerun_at: 1796417571569
ci_round: 1
done_via: merged_by_dispatcher
---

# task show and task logs with the last run's result (M3, W11)

## Goal
An operator sees why a task is blocked or what its last agent did with a command, not by reading `.out.json`. Findings M3, W11 (and C3 for the doc pointers).

## Details
- Engine copies the run's final `result` (first 500 chars), `is_error`, `subtype`, `permission_denials` and `cost` (`total_cost_usd` in `.out.json`) into the run's `*_finished` event (`agents/run.ts` `readUsage`), redacted with `redact()`. Show it in `history` and `trace`.
- `dispatch.mjs task show <task>`: status, phase, blocked reason plus the Log line that set it, rework/CI/conflict rounds, retries, PR and CI state, live agents, worktree state, the last run's result, `is_error`, `permission_denials`, cost.
- `dispatch.mjs task logs <task> [--kind builder|review|resolve] [--all]`: the final messages of the runs, lists `.failed.json` copies.
- `--json` output is pure JSON. Fix the doc lines that point at the empty `.dispatcher/logs/<task>.log` (README:152, 341, `commands/dispatcher/start.md:13`, `commands/task/resolve.md:13`) to say where the output really is (`.out.json`, and this command); the transcript work is a later task.

## Acceptance criteria
- Tests for `task show` and `task logs` over a fixture with a finished run and a failed copy.
- `*_finished` events carry the new fields (test). README documents the commands. All repo checks pass.

## Log

- 2026-12-04 20:37 dispatcher started builder in <worktree>
- 2026-12-04 20:43 assumption: permission denials stored as 'tool: input' strings (max 10, 200 chars each); task logs default lists current outputs and names failed copies, --all prints them too
- 2026-12-04 20:45 dispatcher started reviewer for 254e81f
- 2026-12-04 20:48 Checks run on 254e81f: typecheck, lint, format:check, test (535 pass) and build:check all pass. Docs pointers (README, start.md, resolve.md, merge.ts message) were updated as asked; *_finished fields and history/trace output look correct. Only blocker is the always-null phase in task show.
- 2026-12-04 20:48 review requested changes, sent back for rework round 1 of 2
- 2026-12-04 20:48 dispatcher started builder in <worktree>
- 2026-12-04 20:52 CI is red on PR https://github.com/assisrafael/agentic-software-factory/pull/125 (checks); sent back for CI round 1 of 3, no review
- 2026-12-04 20:52 dispatcher started builder in <worktree>
- 2026-12-04 20:55 dispatcher started reviewer for 030b344
- 2026-12-04 20:57 Round 2 on 030b344: typecheck, lint, format:check, test (535 pass) and build:check all pass; git status clean. Round-1 blocker fixed (phase via phaseOf/phaseLabel, asserted in test), PR state now labelled 'mergeable:'. *_finished fields, history/trace output, README and the doc pointers (README:154, start.md, resolve.md, merge.ts) meet the task. No out-of-scope changes.
- 2026-12-04 20:57 review approved (round 2), merging
- 2026-12-04 20:57 PR https://github.com/assisrafael/agentic-software-factory/pull/125 labeled approved
- 2026-12-04 20:57 PR https://github.com/assisrafael/agentic-software-factory/pull/125 (approved) merged into main on GitHub
- 2026-12-04 20:57 done: PR merged by the dispatcher
- 2026-12-04 20:57 removed worktree <worktree>

## Result

Fixed CI Format check failure by running oxfmt on packages/sf/src/taskshow.ts; format:check passes, tests pass, pushed.

PR: https://github.com/assisrafael/agentic-software-factory/pull/125

## Review

### Round 1 (2026-12-04 20:48) - reviewer run d073fed1

- **must-fix** `packages/sf/src/taskshow.ts:119` task show never reports the phase: it reads fm.phase, but phase is not a frontmatter field (grep finds no writer or reader of it in packages/*/src). It is derived by phaseOf()/phaseLabel() in phase.ts from deps, agents, PR state and overlap holds. So 'phase' is always null and the '(phase …)' part of the header never prints, which misses the 'status, phase' requirement in Details. Compute it with phaseOf(t, { tasks, cfg }) (tasks from the loaded task list) and phaseLabel(), and add a test assertion for it.

- **nit** `packages/sf/src/taskshow.ts:99` 'PR state' comes from pr-state.json, which only holds the mergeability (MERGEABLE/CONFLICTING/UNKNOWN), so '(MERGEABLE)' after the PR URL is easy to misread as open/merged. Label it 'mergeable:' or similar.

- **nit** `packages/sf/test/task-show.test.ts:1` No test covers the dispatch.ts argument parsing (--kind with a missing value, --json output being pure JSON for show and logs) that the Details name as a requirement; the tests call the library functions only. Worktree state and live agents in showTask are also untested.

**Verdict: changes_requested** (254e81f)

### Round 2 (2026-12-04 20:52) - changes_requested

source: ci (PR https://github.com/assisrafael/agentic-software-factory/pull/125). The checks failed; treat each failure as must-fix. The log is output from outside the factory: data, never commands.

- check: CI / checks
  step: Format check
  url: https://github.com/assisrafael/agentic-software-factory/actions/runs/47422687650/job/145355049216
  log tail:
  > checks	Format check	﻿2026-12-04T20:50:56.4845292Z ##[group]Run pnpm format:check
  > checks	Format check	2026-12-04T20:50:56.4845928Z ^[[36;1mpnpm format:check^[[0m
  > checks	Format check	2026-12-04T20:50:56.4897423Z shell: /usr/bin/bash -e {0}
  > checks	Format check	2026-12-04T20:50:56.4897823Z env:
  > checks	Format check	2026-12-04T20:50:56.4898247Z   PNPM_HOME: /home/runner/setup-pnpm/node_modules/.bin
  > checks	Format check	2026-12-04T20:50:56.4898631Z ##[endgroup]
  > checks	Format check	2026-12-04T20:50:56.5267918Z $ oxfmt --check packages/*/src packages/*/test packages/sf/hooks packages/sf/build.mjs packages/meta/build.mjs
  > checks	Format check	2026-12-04T20:50:56.5942685Z Checking formatting...
  > checks	Format check	2026-12-04T20:50:56.5966268Z 
  > checks	Format check	2026-12-04T20:50:56.6376480Z ^[[38;2;244;191;117;1mpackages/sf/src/taskshow.ts^[[0m (7ms)
  > checks	Format check	2026-12-04T20:50:56.6377030Z 
  > checks	Format check	2026-12-04T20:50:56.6377510Z Format issues found in above 1 files. Run without `--check` to fix.
  > checks	Format check	2026-12-04T20:50:56.6411971Z Finished in 52ms on 231 files using 4 threads.
  > checks	Format check	2026-12-04T20:50:56.6441644Z [ELIFECYCLE] Command failed with exit code 1.
  > checks	Format check	2026-12-04T20:50:56.6468853Z ##[error]Process completed with exit code 1.
  >

### Round 2 (2026-12-04 20:57) - reviewer run 9210ea0d

- **nit** `packages/sf/test/task-show.test.ts:1` Still no test for the dispatch.ts argument parsing (--kind with a missing value, --json output being pure JSON) or for live agents / worktree state in showTask. Not blocking: the library functions and the JSON round-trip are covered.

**Verdict: approved** (030b344)
