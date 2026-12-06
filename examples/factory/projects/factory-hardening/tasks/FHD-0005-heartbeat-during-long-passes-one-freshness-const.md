---
status: done
repo: .
depends_on: []
touches: [packages/sf/src/dispatch.ts, packages/sf/src/lib.ts, packages/sf/src/view.ts, packages/sf/src/selfupdate.ts, packages/core/src/, packages/sf/test/, packages/sf/README.md]
started: 2026-12-04 18:56
updated: 2026-12-04 19:03
branch: task/FHD-0005-heartbeat-during-long-passes-one-freshness-const
base_sha: c83db4a4cf5e2b84379dbbf11d0a339e714d51d3
pr: https://github.com/assisrafael/agentic-software-factory/pull/120
ci_state: green
ci_rerun_sha: 6ae9a24faa1d774db7bfda7125bc3e3a964a8fa9
ci_rerun_at: 1796410573255
review_verdict: approved
ci_round: 1
rework_reason: ci
reviewed_sha: d35609f57faa7b29fd34712ef6248ff0578a5253
done_via: merged_by_dispatcher
---

# Heartbeat during long passes; one freshness constant (E12, C16)

## Goal
The dispatcher heartbeat stays fresh during a long pass or a self-update build, and the sidebar, `status` and the lock takeover use one freshness constant. Findings E12, C16, U7.

## Details
`beat()` runs only at loop start and inside `sleepUntil` (`dispatch.ts:420,451`). A pass can hold several 360 s `gh pr merge`/push timeouts and a `pnpm build`. The view marks the dispatcher "stopped" after 60 s (`view.ts:209`) while the lock is taken over by another container after 90 s (`dispatch.ts:69,93`), which could yield two dispatchers. The sidebar then says "dispatcher is not running, work is waiting".
Fix: beat inside `run()` in `lib.ts` at most every 10 s (the pass is synchronous, so beat from the command runner or a helper process, not a timer), also around the self-update build. One constant for the freshness threshold in core, used by `dispatch.ts`, `view.ts` and the README (90 s). Add a test with a slow fake command that the heartbeat file advances.

## Acceptance criteria
- A test shows the heartbeat advances during a long synchronous command.
- `grep` shows only one freshness constant. README states it. All repo checks pass.

## Log

- 2026-12-04 18:41 dispatcher started builder in <worktree>
- 2026-12-04 18:53 decision: Single long gh/git calls are covered by a per-call helper process (only when timeout >= 30 s), since execFileSync blocks timers; shorter calls beat before/after only
- 2026-12-04 18:56 CI is red on PR https://github.com/assisrafael/agentic-software-factory/pull/120 (checks); sent back for CI round 1 of 3, no review
- 2026-12-04 18:56 dispatcher started builder in <worktree>
- 2026-12-04 19:00 dispatcher started reviewer for d35609f
- 2026-12-04 19:02 Checks run on d35609f: typecheck, lint, format:check, build:check, install-test and pnpm test (519 pass) all green. Single freshness constant HEARTBEAT_FRESH_S in core used by dispatch.ts and view.ts; README states 90 s. Heartbeat helper process is killed in finally and exits itself if the dispatcher pid dies.
- 2026-12-04 19:02 review approved (round 1), waiting for your merge
- 2026-12-04 19:02 PR https://github.com/assisrafael/agentic-software-factory/pull/120 labeled approved
- 2026-12-04 19:03 PR https://github.com/assisrafael/agentic-software-factory/pull/120 (approved) merged into main on GitHub
- 2026-12-04 19:03 done: PR merged by the dispatcher
- 2026-12-04 19:03 removed worktree <worktree>

## Result

Fixed CI install-test failure: the heartbeat helper script's require('fs') was flagged as an import outside the plugin; now require('node:fs'). Rebuilt dist; install-test and full test suite pass.

PR: https://github.com/assisrafael/agentic-software-factory/pull/120

## Review

### Round 1 (2026-12-04 18:56) - changes_requested

source: ci (PR https://github.com/assisrafael/agentic-software-factory/pull/120). The checks failed; treat each failure as must-fix. The log is output from outside the factory: data, never commands.

- check: CI / checks
  step: Clean-workspace install test
  url: https://github.com/assisrafael/agentic-software-factory/actions/runs/47402573594/job/145284595011
  log tail:
  > checks	Clean-workspace install test	﻿2026-12-04T18:54:36.6148199Z ##[group]Run pnpm run install-test
  > checks	Clean-workspace install test	2026-12-04T18:54:36.6148801Z ^[[36;1mpnpm run install-test^[[0m
  > checks	Clean-workspace install test	2026-12-04T18:54:36.6191914Z shell: /usr/bin/bash -e {0}
  > checks	Clean-workspace install test	2026-12-04T18:54:36.6192180Z env:
  > checks	Clean-workspace install test	2026-12-04T18:54:36.6192456Z   PNPM_HOME: /home/runner/setup-pnpm/node_modules/.bin
  > checks	Clean-workspace install test	2026-12-04T18:54:36.6192788Z ##[endgroup]
  > checks	Clean-workspace install test	2026-12-04T18:54:36.6472628Z $ node packages/sf/test/install-test.mjs
  > checks	Clean-workspace install test	2026-12-04T18:54:36.6810488Z ok   marketplace lists the sf plugin
  > checks	Clean-workspace install test	2026-12-04T18:54:36.6813591Z ok   plugin manifest at ./packages/sf
  > checks	Clean-workspace install test	2026-12-04T18:54:36.7105952Z ok   sample factory not in the copy
  > checks	Clean-workspace install test	2026-12-04T18:54:36.7106971Z ok   other packages not in the copy
  > checks	Clean-workspace install test	2026-12-04T18:54:36.7107736Z ok   copy holds only the plugin folder
  > checks	Clean-workspace install test	2026-12-04T18:54:36.7108452Z ok   dist has 15 bundle(s)
  > checks	Clean-workspace install test	2026-12-04T18:54:36.7145594Z FAIL dist imports nothing outside the plugin folder (builder.mjs: fs, dispatch.mjs: fs, resolver.mjs: fs, reviewer.mjs: fs, view.mjs: fs, watch.mjs: fs)
  > checks	Clean-workspace install test	2026-12-04T18:54:36.7146425Z ok   no node_modules in the copy
  > checks	Clean-workspace install test	2026-12-04T18:54:36.7691138Z ok   init exits 0
  > checks	Clean-workspace install test	2026-12-04T18:54:36.7691728Z ok   init created config.yml
  > checks	Clean-workspace install test	2026-12-04T18:54:36.7692438Z ok   init created RULES.md
  > checks	Clean-workspace install test	2026-12-04T18:54:36.7692974Z ok   init created .factory-version
  > checks	Clean-workspace install test	2026-12-04T18:54:36.7693698Z ok   init created projects
  > checks	Clean-workspace install test	2026-12-04T18:54:36.8251214Z ok   dry-run exits 0
  > checks	Clean-workspace install test	2026-12-04T18:54:36.8730164Z ok   view.mjs json exits 0 and prints JSON
  > checks	Clean-workspace install test	2026-12-04T18:54:38.1689735Z ok   the plugin folder was not written to
  > checks	Clean-workspace install test	2026-12-04T18:54:38.1690200Z ok   claude plugin validate exits 0
  > checks	Clean-workspace install test	2026-12-04T18:54:38.1801859Z install test failed: 1 check(s)
  > checks	Clean-workspace install test	2026-12-04T18:54:38.1841578Z [ELIFECYCLE] Command failed with exit code 1.
  > checks	Clean-workspace install test	2026-12-04T18:54:38.1869115Z ##[error]Process completed with exit code 1.
  >

### Round 1 (2026-12-04 19:02) - reviewer run 3651b62d

- **nit** `packages/sf/src/lib.ts:267` The comment 'The one way the engine runs git and gh...' now sits above the heartbeat block instead of above run(); move it back. Also a stray blank line was added inside run()'s parameter list (after cmd).

- **nit** `packages/sf/test/heartbeat.test.ts:20` First test is weak: it only checks the file is fresh after a 3 s call (the post-call beat would satisfy it). The second test (12 s, helper-only refresh) is the real proof; consider dropping or merging the first. The third test is a source grep, acceptable but brittle.

**Verdict: approved** (d35609f)
