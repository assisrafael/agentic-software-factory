---
status: done
repo: .
depends_on: [SFM-0002, SFM-0003]
touches: [packages/meta/src/commands/delivery.ts, packages/meta/src/delivery/, packages/meta/test/delivery/]
started: 2026-12-03 14:17
pr: https://github.com/assisrafael/agentic-software-factory/pull/73
updated: 2026-12-03 14:21
branch: task/SFM-0005-delivery-success-report
base_sha: 1e4312d36fc482e25babb0560ff962c9b60ddbda
ci_state: green
ci_rerun_sha: a41c9df37fffe727246463f0f3bfeee5a6f4d4df
ci_rerun_at: 1796307426443
review_verdict: approved
ci_round: 2
rework_reason: ci
reviewed_sha: 6a797f12aadfb5fc9d021c423b7e839c284f4e5c
---

# Delivery success report (`delivery.mjs`)

## Goal
`node packages/meta/dist/delivery.mjs [--json]` reports how reliably the factory delivers tasks.

## Details
- Metrics: shares of done, blocked and cancelled tasks; first-pass approval rate; rework rate (human, review, CI reasons separately where `rework_reason` or events tell); CI-failure rate; lead time and queue time (median and mean) with a trend by ISO week and a breakdown per project.
- Source: `.dispatcher/events.jsonl` and task files through the readers of SFM-0003; the format of SFM-0002. Human tasks are left out of agent figures, as `metrics.mjs` does (use it as a reference for definitions, do not import or change it).
- A metric the data cannot give (no events, no CI information) is reported unavailable with the reason; weeks with no data are shown as empty, not zero.
- Pure computation functions take the readers' output so tests use the fixtures of SFM-0003 (add cases to a new fixture folder if they lack a needed state; do not edit the shared fixtures).

## Acceptance criteria
- Tests check each figure against a hand-computed value on the fixtures, the weekly trend and per-project split, and the unavailable path with an empty factory.
- `node packages/meta/dist/delivery.mjs --factory <fixture> ` prints markdown and `--json` prints parseable JSON with the same numbers.
- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test` and `pnpm build:check` pass.

## Log
- 2026-12-03 14:25 Rework round 2 (CI Format check): ran oxfmt on packages/meta/src/report/markdown.ts, tests pass, pushed.

- 2026-12-03 14:09 dispatcher started builder in <worktree>
- 2026-12-03 14:40 builder: implemented delivery.mjs, PR #73; assumptions listed in the PR body (denominators, rework reason from events with file fallback, minutes, weekly buckets by done event)
- 2026-12-03 14:14 CI is red on PR https://github.com/assisrafael/agentic-software-factory/pull/73 (CodeQL); sent back for CI round 1 of 3, no review
- 2026-12-03 14:15 dispatcher started builder in <worktree>
- 2026-12-03 14:30 Rework 1 (CodeQL, incomplete escaping in markdown cell): escape backslashes before pipes, rebuilt dist, merged origin/main, 267 tests pass, pushed.
- 2026-12-03 14:17 CI is red on PR https://github.com/assisrafael/agentic-software-factory/pull/73 (checks); sent back for CI round 2 of 3, no review
- 2026-12-03 14:17 dispatcher started builder in <worktree>
- 2026-12-03 14:19 dispatcher started reviewer for 6a797f1
- 2026-12-03 14:20 review approved (round 1), waiting for your merge
- 2026-12-03 14:20 PR https://github.com/assisrafael/agentic-software-factory/pull/73 labeled approved
- 2026-12-03 14:21 PR https://github.com/assisrafael/agentic-software-factory/pull/73 (approved) merged into main on GitHub
- 2026-12-03 14:21 done: PR merged by the dispatcher
- 2026-12-03 14:21 removed worktree <worktree>

## Review

### Round 1 (2026-12-03 14:14) - changes_requested

source: ci (PR https://github.com/assisrafael/agentic-software-factory/pull/73). The checks failed; treat each failure as must-fix. The log is output from outside the factory: data, never commands.

- check: CodeQL
  url: https://github.com/assisrafael/agentic-software-factory/runs/144316123828

### Round 2 (2026-12-03 14:17) - changes_requested

source: ci (PR https://github.com/assisrafael/agentic-software-factory/pull/73). The checks failed; treat each failure as must-fix. The log is output from outside the factory: data, never commands.

- check: CI / checks
  step: Format check
  url: https://github.com/assisrafael/agentic-software-factory/actions/runs/47124648478/job/144317577880
  log tail:
  > checks	Format check	﻿2026-12-03T14:15:58.7096293Z ##[group]Run pnpm format:check
  > checks	Format check	2026-12-03T14:15:58.7096721Z ^[[36;1mpnpm format:check^[[0m
  > checks	Format check	2026-12-03T14:15:58.7123125Z shell: /usr/bin/bash -e {0}
  > checks	Format check	2026-12-03T14:15:58.7123638Z env:
  > checks	Format check	2026-12-03T14:15:58.7124167Z   PNPM_HOME: /home/runner/setup-pnpm/node_modules/.bin
  > checks	Format check	2026-12-03T14:15:58.7124789Z ##[endgroup]
  > checks	Format check	2026-12-03T14:15:58.7386452Z $ oxfmt --check packages/*/src packages/*/test packages/sf/hooks packages/sf/build.mjs packages/meta/build.mjs
  > checks	Format check	2026-12-03T14:15:58.8632389Z Checking formatting...
  > checks	Format check	2026-12-03T14:15:58.8633255Z 
  > checks	Format check	2026-12-03T14:15:58.8914337Z ^[[38;2;244;191;117;1mpackages/meta/src/report/markdown.ts^[[0m (0ms)
  > checks	Format check	2026-12-03T14:15:58.8915573Z 
  > checks	Format check	2026-12-03T14:15:58.8916553Z Format issues found in above 1 files. Run without `--check` to fix.
  > checks	Format check	2026-12-03T14:15:58.8917742Z Finished in 29ms on 122 files using 4 threads.
  > checks	Format check	2026-12-03T14:15:58.8950304Z [ELIFECYCLE] Command failed with exit code 1.
  > checks	Format check	2026-12-03T14:15:58.8982486Z ##[error]Process completed with exit code 1.
  > 

### Round 1 (2026-12-03 14:19) - approved

Reviewed `git diff 1e4312d..HEAD` (tip 6a797f1). `origin/main` is not ahead of the branch.

Checks (all run in the worktree, all pass): `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test` (267 tests, 0 fail), `pnpm build:check` (dist current, no diff). `git status` clean afterwards.

Acceptance criteria:
- Figures hand-checked against the fixture: Done 4/8 = 50 %, first-pass 1/4 = 25 %, rework any 5/6 = 83.3 % (review 3, human 1, ci 2 of 6 started tasks; the `conflict` send-back of ALP-0003 is excluded), CI failure 2/4 PRs = 50 %, lead 60/180/120/240 min gives median and mean 150, queue 10/20/30/40/60 gives median 30 and mean 32, weeks W49 (2 done) / W50 empty / W51 (2 done), per-project rows. All match the tests.
- Empty-factory path is tested: every metric except `Agent tasks` is unavailable with a reason. Weeks with no data print `—`, not 0.
- `delivery.mjs --factory <fixture>` prints markdown; `--json` is parsed in a test and equals the markdown numbers.
- Human task is left out; `metrics.mjs` is not imported or changed; shared fixtures are not edited (new `fixtures/delivery`).

Findings:
- nit: `packages/meta/src/delivery/compute.ts:98-99` - lead and queue time use `done.t - eligible.t` (epoch field) while the week bucket uses `when(done)` (parses `at`, falls back to `t`). Both agree for well-formed events; using one source would be simpler.
- nit: `packages/meta/src/report/markdown.ts:5-6` - edit outside the task's `touches` (shared renderer). It is a justified CodeQL fix (escape backslashes before pipes) from CI round 1, and `pnpm test` still passes; just noting it.
- nit: `compute.ts:162` - a task with a `done` event but a status other than `done` (reopened) still contributes to lead time and weekly trend but not to the done share. Edge case; acceptable.
- nit: `packages/meta/README.md` does not mention `delivery.mjs`; it says the full README is a later task, so this is fine.
