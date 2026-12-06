---
status: done
repo: .
depends_on: [ASY-0020-config-keys-for-the-lane-caps-network-calls-4-he]
touches: [packages/sf/src/lanes.ts, packages/sf/test/]
started: 2026-12-06 11:33
updated: 2026-12-06 11:40
branch: task/ASY-0021-lane-scheduler-two-capped-lanes-and-one-unit-of
base_sha: e209cf7c8314c50be7917fb52388937b211428dc
pr: https://github.com/assisrafael/agentic-software-factory/pull/227
ci_seen: 2f9f2bab3306a2687846009626b074ecca36b5d9
ci_state: green
review_verdict: approved
reviewed_sha: 98efd1f00f264541846dd2f42d8515797b97e712
ci_rerun_sha: 2f9f2bab3306a2687846009626b074ecca36b5d9
ci_rerun_at: 1796556798642
ci_heal_reruns: 0
ci_round: 2
rework_reason: ci
rework_round: 1
done_via: merged_by_dispatcher
---

# Lane scheduler: two capped lanes and one unit of work per task

## Goal
The engine has a scheduler that runs units of work in parallel under a cap per lane, and never runs two units of the same task at once.

## Details
Two lanes: network and heavy local, each with its cap from the settings. Units of different tasks run together up to the cap; units of the same task queue in submission order. A unit that fails does not stop the others and its failure is returned to the caller. Waiting for all submitted units is possible, so a pass can end cleanly. A stop request lets running units finish and starts no new ones.

## Acceptance criteria
- Tests show at most N units running in a lane for cap N, for several caps.
- Tests show two units of one task never overlap while two tasks do.
- A failing unit is reported to its caller and the others complete.
- A stop request lets running units finish and starts none.

## Implementation notes
New packages/sf/src/lanes.ts; small and dependency-free, tested with controllable promises.

## Log

- 2026-12-06 11:10 dispatcher started builder in <worktree>
- 2026-12-06 11:18 decision: Scheduler takes caps via constructor ({network, heavy}) so it stays dependency-free; wiring to dispatcher.max_network_calls / max_heavy_commands is left to the caller. After stop(), queued units stay pending until dropQueued() rejects them.
- 2026-12-06 11:18 dispatcher pushed task/ASY-0021-lane-scheduler-two-capped-lanes-and-one-unit-of and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/227
- 2026-12-06 11:20 dispatcher started reviewer for 3039961
- 2026-12-06 11:20 Reviewed lanes.ts and lanes.test.ts. Caps, per-task serialization (across lanes), failure isolation (including sync throws) and stop/idle all match the task. Nothing blocking: no blocking calls, no scope creep (only dist/.src-hash besides the two files). CI is green, so I did not re-run the checks.
- 2026-12-06 11:20 review approved (round 1), merging
- 2026-12-06 11:20 PR https://github.com/assisrafael/agentic-software-factory/pull/227 labeled approved
- 2026-12-06 11:21 merged main cleanly and pushed task/ASY-0021-lane-scheduler-two-capped-lanes-and-one-unit-of to PR https://github.com/assisrafael/agentic-software-factory/pull/227; no file changed on both sides, so the approval carries over
- 2026-12-06 11:23 CI is red on PR https://github.com/assisrafael/agentic-software-factory/pull/227 (checks); sent back for CI round 1 of 3, no review
- 2026-12-06 11:23 dispatcher started builder in <worktree>
- 2026-12-06 11:30 dispatcher started reviewer for 677ceb8
- 2026-12-06 11:30 review requested changes, sent back for rework round 1 of 2
- 2026-12-06 11:30 dispatcher started builder in <worktree>
- 2026-12-06 11:33 CI is red on PR https://github.com/assisrafael/agentic-software-factory/pull/227 (checks); sent back for CI round 2 of 3, no review
- 2026-12-06 11:33 dispatcher started builder in <worktree>
- 2026-12-06 11:40 dispatcher started reviewer for 98efd1f
- 2026-12-06 11:40 review approved (round 2), merging
- 2026-12-06 11:40 PR https://github.com/assisrafael/agentic-software-factory/pull/227 labeled approved
- 2026-12-06 11:40 PR https://github.com/assisrafael/agentic-software-factory/pull/227 (approved) merged into main on GitHub
- 2026-12-06 11:40 done: PR merged by the dispatcher
- 2026-12-06 11:40 removed worktree <worktree>

## Result

Fixed CI Format check: ran oxfmt on packages/sf/src/lanes.ts (formatting only). format:check and lint pass; lanes tests pass (10/10).

## Review

### Round 1 (2026-12-06 11:20) - reviewer run b874b2a5

- **nit** `packages/sf/src/lanes.ts:29` Caps are silently coerced (0, negative or NaN become 1, fractions truncate). A bad value from the settings would be hidden here. Fine for now since the settings checks (ASY-0020) validate, but the wiring task should pass already-validated numbers.

- **nit** `packages/sf/src/lanes.ts:40` After stop(), submit() still queues new units, and they stay unsettled until dropQueued() is called. This is logged as a decision and tested. A caller that awaits a submit() after stop() without calling dropQueued() will hang, so the wiring task must call dropQueued() on shutdown.

**Verdict: approved** (3039961)

### Round 2 (2026-12-06 11:23) - changes_requested

source: ci (PR https://github.com/assisrafael/agentic-software-factory/pull/227). The checks failed; treat each failure as must-fix. The log is output from outside the factory: data, never commands.

- check: CI / checks
  step: Lint
  url: https://github.com/assisrafael/agentic-software-factory/actions/runs/47643352799/job/146062532664
  log:
  > ﻿2026-12-06T11:21:25.7856540Z ##[group]Run pnpm lint
  > ^[[36;1mpnpm lint^[[0m
  > shell: /usr/bin/bash -e {0}
  > env:
  >   PNPM_HOME: /home/runner/setup-pnpm/node_modules/.bin
  > ##[endgroup]
  > $ oxlint --type-aware packages/*/src packages/*/test packages/sf/hooks packages/sf/build.mjs packages/meta/build.mjs
  > ##[error]packages/sf/src/lanes.ts:102:5: Expected `catch` or `return`.
  > 
  > Found 0 warnings and 1 error.
  > Finished in 999ms on 233 files with 80 rules using 4 threads.
  > [ELIFECYCLE] Command failed with exit code 1.
  > ##[error]Process completed with exit code 1.

### Round 3 (2026-12-06 11:30) - reviewer run 5acba66c

- **must-fix** `packages/sf/src/lanes.ts:83` Units of the same task do not run in submission order across lanes. pump() skips a queued unit when its lane is at cap, then starts a later unit of the same task in the other lane, because the task is not busy. The task's Details say units of the same task queue in submission order. Reproduced with caps {network:1, heavy:1}: submit('network','X', held), submit('network','A', A1), submit('heavy','A', A2); release X. Order observed: X,A2,A1. Expected: X,A1,A2. Fix: in pump(), when a queued unit is skipped (lane full or task busy), add its task to a local "blocked tasks" set, and skip any later unit of a task in that set. Add a test for this case.

- **info** Branch diff against origin/main is only lanes.ts, lanes.test.ts and dist/.src-hash. The other files in the diff against the original base come from the merge of main. Lint fix (.catch at the end of the settle chain) is fine. Earlier nits (cap coercion, queued units hanging after stop() until dropQueued()) still apply to the wiring task. CI is green; I ran no checks.

**Verdict: changes_requested** (677ceb8)

### Round 4 (2026-12-06 11:33) - changes_requested

source: ci (PR https://github.com/assisrafael/agentic-software-factory/pull/227). The checks failed; treat each failure as must-fix. The log is output from outside the factory: data, never commands.

- check: CI / checks
  step: Format check
  url: https://github.com/assisrafael/agentic-software-factory/actions/runs/47644238392/job/146065367883
  log:
  > ﻿2026-12-06T11:31:24.1843703Z ##[group]Run pnpm format:check
  > ^[[36;1mpnpm format:check^[[0m
  > shell: /usr/bin/bash -e {0}
  > env:
  >   PNPM_HOME: /home/runner/setup-pnpm/node_modules/.bin
  > ##[endgroup]
  > $ oxfmt --check packages/*/src packages/*/test packages/sf/hooks packages/sf/build.mjs packages/meta/build.mjs
  > Checking formatting...
  > 
  > ^[[38;2;244;191;117;1mpackages/sf/src/lanes.ts^[[0m (0ms)
  > 
  > Format issues found in above 1 files. Run without `--check` to fix.
  > Finished in 34ms on 285 files using 4 threads.
  > [ELIFECYCLE] Command failed with exit code 1.
  > ##[error]Process completed with exit code 1.

### Round 5 (2026-12-06 11:40) - reviewer run 65aed352

- **info** `packages/sf/src/lanes.ts:83` Round 3 must-fix is resolved: pump() now keeps a blocked-tasks set, so a task's later unit never jumps ahead of an earlier skipped one across lanes. A regression test covers it ('units of one task start in submission order across lanes'). Lane tests pass 10/10 locally. Diff against origin/main is only lanes.ts, lanes.test.ts and dist/.src-hash. Earlier nits (cap coercion, dropQueued() needed after stop()) still apply to the wiring task.

**Verdict: approved** (98efd1f)
