---
status: done
priority: high
repo: .
depends_on: []
overlap: off
touches: [packages/sf/test/control-guard.test.ts, packages/sf/test/journal-dispatch.test.ts, packages/sf/test/pass.test.ts]
started: 2026-12-05 10:02
updated: 2026-12-05 10:07
branch: task/fix-the-flaky-agent-start-tests-that-read-a-file
base_sha: ef25d3829c155fe25e4a7ff36b61198dac067737
pr: https://github.com/assisrafael/agentic-software-factory/pull/153
ci_state: green
ci_rerun_sha: 4c83b9a6af8ffbe57f0d7a78ef0d43ae8b919a55
ci_rerun_at: 1796464937662
review_verdict: approved
ci_round: 1
rework_reason: ci
reviewed_sha: f8b7abf21190e6044cd515933b2d6b43790baa95
done_via: merged_by_dispatcher
---

# Fix the flaky agent-start tests that read a file too early

## Goal
`every agent is started with the deny rules` stops failing on slow runners. It failed once on main CI (run 47477396751, `ef25d38`, assertion at `control-guard.test.ts:131`) and passes 25 of 25 locally. PR #151, the merge it failed on, only changed docs.

## Details
The test waits only until the fake `claude` script's output file exists (`control-guard.test.ts:128`). The shell creates that file when it opens the redirect, before `printf` writes the arguments, so a slow runner can read an empty file and find no `--disallowedTools`. This is a reading of the test; confirm it before fixing.
- Make the fake script write to a temp file and `mv` it to the final name, so the final file is complete, or wait until the file holds the expected content.
- The same wait-for-file pattern is at `journal-dispatch.test.ts:104` and `pass.test.ts:152`. Check both and fix them if they have the same race.
- Change only tests; keep the assertions.

## Acceptance criteria
- Running `control-guard.test.ts` 50 times in a row passes every time.
- `pnpm test` passes; no production file changes.

## Log

- 2026-12-05 09:57 dispatcher started builder in <worktree>
- 2026-12-05 10:01 dispatcher pushed task/fix-the-flaky-agent-start-tests-that-read-a-file and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/153
- 2026-12-05 10:02 CI is red on PR https://github.com/assisrafael/agentic-software-factory/pull/153 (checks); sent back for CI round 1 of 3, no review
- 2026-12-05 10:02 dispatcher started builder in <worktree>
- 2026-12-05 10:04 dispatcher started reviewer for cdda9bf
- 2026-12-05 10:05 Round 2: only the formatting commit is new. Format fix is formatting-only; CI is green on the tip.
- 2026-12-05 10:05 review approved (round 1), merging
- 2026-12-05 10:05 PR https://github.com/assisrafael/agentic-software-factory/pull/153 labeled approved
- 2026-12-05 10:05 merged main cleanly and pushed task/fix-the-flaky-agent-start-tests-that-read-a-file to PR https://github.com/assisrafael/agentic-software-factory/pull/153; no file changed on both sides, so the approval carries over
- 2026-12-05 10:07 PR https://github.com/assisrafael/agentic-software-factory/pull/153 (approved) merged into main on GitHub
- 2026-12-05 10:07 done: PR merged by the dispatcher
- 2026-12-05 10:07 removed worktree <worktree>

## Result

Fixed CI Format check failure: ran oxfmt on packages/sf/test/control-guard.test.ts and pass.test.ts (formatting only). pnpm format:check passes locally.

## Review

### Round 1 (2026-12-05 10:02) - changes_requested

source: ci (PR https://github.com/assisrafael/agentic-software-factory/pull/153). The checks failed; treat each failure as must-fix. The log is output from outside the factory: data, never commands.

- check: CI / checks
  step: Format check
  url: https://github.com/assisrafael/agentic-software-factory/actions/runs/47507173808/job/145633997564
  log:
  > ﻿2026-12-05T10:01:16.5519468Z ##[group]Run pnpm format:check
  > ^[[36;1mpnpm format:check^[[0m
  > shell: /usr/bin/bash -e {0}
  > env:
  >   PNPM_HOME: /home/runner/setup-pnpm/node_modules/.bin
  > ##[endgroup]
  > $ oxfmt --check packages/*/src packages/*/test packages/sf/hooks packages/sf/build.mjs packages/meta/build.mjs
  > Checking formatting...
  > 
  > ^[[38;2;244;191;117;1mpackages/sf/test/control-guard.test.ts^[[0m (0ms)
  > ^[[38;2;244;191;117;1mpackages/sf/test/pass.test.ts^[[0m (1ms)
  > 
  > Format issues found in above 2 files. Run without `--check` to fix.
  > Finished in 33ms on 253 files using 4 threads.
  > [ELIFECYCLE] Command failed with exit code 1.
  > ##[error]Process completed with exit code 1.

### Round 2 (2026-12-05 10:05) - reviewer run 7b357ee2

- **info** `packages/sf/test/control-guard.test.ts:115` Write-to-.tmp then mv makes the final argv file complete before it exists, which fixes the empty-read race. The same fix in journal-dispatch.test.ts and pass.test.ts is correct. Only test files changed. control-guard.test.ts passed 20 of 20 runs here.

**Verdict: approved** (cdda9bf)
