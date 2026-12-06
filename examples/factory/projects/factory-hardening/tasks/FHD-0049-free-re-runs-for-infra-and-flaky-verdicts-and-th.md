---
status: done
repo: .
depends_on: [FHD-0048]
touches: [packages/sf/src/merge.ts, packages/sf/src/ci-heal.ts, packages/core/src/config/defaults.ts, packages/core/src/config/types.ts, packages/sf/config.example.yml, packages/sf/README.md]
started: 2026-12-06 02:35
updated: 2026-12-06 03:02
branch: task/FHD-0049-free-re-runs-for-infra-and-flaky-verdicts-and-th
base_sha: 2dc0703e09838277d03cc9322ebc8c85192576ae
retries: 0
retry_after: 1796524483409
pr: https://github.com/assisrafael/agentic-software-factory/pull/203
ci_seen: 12221b0f5844d48453aefd0dbda0fdaf2b5190c2
ci_state: green
review_verdict: approved
reviewed_sha: 6b410c53aa1890b346f9cad4e09f85b18f9e5244
done_via: merged_by_dispatcher
---

# Free re-runs for infra and flaky verdicts and the ci_heal config (M8)

## Goal
A red pull request whose failure is infra or flaky is re-run without costing a CI round, up to a small cap, so a registry hiccup or a flaky test no longer pushes a task toward blocked.

## Details
- A new `recovery.ci_heal` setting group exists with `enabled` (default on), `mode` (`propose` or `auto`, default `propose`), `daily_limit` (default 3) and `max_reruns` (default 2). It is in the config defaults, the types, the example config and the README's config table.
- With healing enabled, an infra or flaky verdict re-runs the failed jobs and does not count a CI round; the number of free re-runs per commit is capped by `max_reruns`. After the cap the failure counts as before.
- A real or main-red verdict behaves exactly as today in this task; main-red is acted on by the next task.
- With healing disabled, behavior is exactly as before.
- Every free re-run is a task log line and an event naming the verdict.
- Security findings are never re-run unless the verdict is infra.
- Out of scope: filing tasks, unblocking, the diff scan.

## Acceptance criteria
- Tests show that an infra and a flaky verdict re-run without raising the CI round, stop at `max_reruns`, and then count normally.
- A real verdict and `enabled: false` leave the existing behavior unchanged (existing tests still pass).
- The config key validation accepts the new group and rejects a bad `mode`; `sf:doctor` and `sf:lint` stay clean on the example config.
- The build, lint and tests pass.

## Implementation notes
- Config: `packages/core/src/config/defaults.ts` and `types.ts` next to `breaker_minutes`, plus `packages/sf/config.example.yml`. The factory's own `examples/factory/config.yml` is not edited by this task.
- Logic in `sendBackRed` (`packages/sf/src/merge.ts`) before the round is counted; `ci_rerun_sha` already tracks the re-run per commit.

## Log

- 2026-12-06 01:33 dispatcher started builder in <worktree>
- 2026-12-06 01:34 reading config loader and merge.ts sendBackRed; plan: heal check before counting a round
- 2026-12-06 01:34 registering the ci_heal_rerun event, then running tests and checks
- 2026-12-06 02:24 builder ended on a crash failure (no output); back to todo, retry 1 of 3
- 2026-12-06 02:35 dispatcher started builder in <worktree>
- 2026-12-06 02:55 decision: Classify red CI in sendBackRed (sync and async) before counting a round; ci_heal_reruns counter per tip resets on the tip's first rerun. mode and daily_limit are config only for now. Re-recorded ci-red-sent-back command order since the verdict reads now precede the send-back.
- 2026-12-06 02:55 dispatcher pushed task/FHD-0049-free-re-runs-for-infra-and-flaky-verdicts-and-th and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/203
- 2026-12-06 02:56 dispatcher started reviewer for 12221b0
- 2026-12-06 02:57 Checked: acceptance criteria met. Config group is in defaults, types, loader (with validation), example config, README and FIELDS. Free re-runs are capped per commit by ci_heal_reruns, which resets on the tip's first rerun. Real, main-red, unreadable-log and enabled:false paths fall through unchanged. Security is infra-only via the classifier. Tests cover infra and flaky up to the cap, then counting; real; disabled; config accept/reject. Doctor's missing-key scan is clean on config.example.yml. No new blocking commands outside run(). The dist/ changes are build output.
- 2026-12-06 02:57 review approved (round 1), merging
- 2026-12-06 02:57 PR https://github.com/assisrafael/agentic-software-factory/pull/203 labeled approved
- 2026-12-06 02:57 PR https://github.com/assisrafael/agentic-software-factory/pull/203 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-06 02:57 merged origin/main and pushed task/FHD-0049-free-re-runs-for-infra-and-flaky-verdicts-and-th to PR https://github.com/assisrafael/agentic-software-factory/pull/203; the conflict in packages/sf/dist/.src-hash (generated files only) was resolved by taking the base version and rebuilding; packages/sf/src/human.ts, packages/sf/src/lib.ts, packages/sf/src/selfupdate.ts, packages/sf/src/view.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-06 02:57 dispatcher started reviewer for 6b410c5
- 2026-12-06 03:02 Round 2: tip 6b410c5 is round-1 code plus a merge of origin/main (human.ts, selfupdate.ts, view.ts, lib.ts, hooks); the merge brought in no conflict in the task's files and the dist/ rebuild is current. Re-ran typecheck, lint, format:check, build:check (all clean) and the full test run (744 pass, 0 fail). Round-1 nits (stale ci-heal.ts header, double evidence read, migrate JSON one-liner for ci_heal) are unchanged and still non-blocking.
- 2026-12-06 03:02 review approved (round 1), merging
- 2026-12-06 03:02 PR https://github.com/assisrafael/agentic-software-factory/pull/203 labeled approved
- 2026-12-06 03:02 PR https://github.com/assisrafael/agentic-software-factory/pull/203 (approved) merged into main on GitHub
- 2026-12-06 03:02 done: PR merged by the dispatcher
- 2026-12-06 03:02 removed worktree <worktree>

## Result

Added recovery.ci_heal (enabled, mode, daily_limit, max_reruns) to defaults, types, loader (nested group parsing, validation warns on bad mode or counts), example config, README, FIELDS. sendBackRed and its async twin classify the red PR; an infra or flaky verdict re-runs failed jobs without counting a CI round, capped by max_reruns per commit (ci_heal_reruns), logging a line and a ci_heal_rerun event. Real or main-red verdicts, an unreadable log, and enabled:false behave as before. The classifier never gives flaky to security checks, so they re-run only on infra. Added tests in pr-conflicts.test.ts and re-recorded the ci-red-sent-back command order. Checked: build, typecheck, lint, format:check, and the full test run (733 pass).

## Review

### Round 1 (2026-12-06 02:57) - reviewer run 239d31bf

- **nit** `packages/sf/src/ci-heal.ts:1` Header comment still says the classifier 'for now only reports' and is used only when a task is blocked at the CI round limit. sendBackRed now acts on the verdict (free re-run), so the comment is stale. The task lists ci-heal.ts in touches.

- **nit** `packages/sf/src/merge.ts:557` Every red result after the first rerun now reads the evidence (log, attempt, base run, open PRs, diff: about 7 gh calls) before counting a round, and the block path (logVerdict) reads it again. The same evidence is fetched twice on the round that blocks. It is acceptable but could be passed through. The order change is recorded in ci-red-sent-back.txt.

- **nit** `packages/core/src/config/load.ts:66` migrate --add-missing-keys renders the missing nested default as a JSON one-liner (# ci_heal: {...}). The nested group is not an addMissingConfigKeys case. If a user uncomments that line, the loader stores a string in recovery.ci_heal, and heal.mode = 'propose' (strict mode) throws a TypeError at load. The live examples/factory/config.yml already hits the doctor warning 'recovery.ci_heal' missing. A guard (reset ci_heal to the default when it is not an object) would be cheap.

**Verdict: approved** (12221b0)

### Round 2 (2026-12-06 03:02) - reviewer run a11b1a4c

**Verdict: approved** (6b410c5)
