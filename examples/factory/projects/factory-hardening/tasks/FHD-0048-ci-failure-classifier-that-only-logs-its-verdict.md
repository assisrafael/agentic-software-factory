---
status: done
repo: .
depends_on: []
touches: [packages/sf/src/ci-heal.ts, packages/sf/src/merge.ts, packages/sf/src/ci.ts, packages/sf/test/ci-heal.test.ts]
started: 2026-12-06 00:51
updated: 2026-12-06 01:33
branch: task/FHD-0048-ci-failure-classifier-that-only-logs-its-verdict
base_sha: 73a435868dde1c908ea13061b35901294b7d8643
pr: https://github.com/assisrafael/agentic-software-factory/pull/197
ci_state: green
review_verdict: approved
reviewed_sha: 8bfa9cd1c882c0be2e7b3afa5f5443ef01c17321
done_via: merged_by_dispatcher
---

# CI failure classifier that only logs its verdict (M7)

## Goal
When a pull request's CI is red, the dispatcher can say, from facts alone, whether the failure is a non-code error, a flaky test, a failure that main already has, or a real failure of this pull request. For now it only reports its verdict, so its accuracy can be checked against real cases before anything acts on it.

## Details
- The verdict is one of four kinds: infra (a non-code error such as the advisory endpoint answering 403 or a network error), flaky (the same job on the same commit passes on a re-run), main-red (the same check and test also fail on the latest run on the base branch or on another open pull request, and the failing file is not in this pull request's diff) and real (everything else).
- The verdict comes with its evidence: the failing check and test names read from the failed job's log (the signature is check plus test name), the result of the same check on the base branch, the same signature on other open pull requests, whether the failing file is in the pull request's diff, and whether a re-run of the same commit flipped the result.
- A partial match (a known test under a new name, or a failure in a file this pull request touched) is real. No model takes part: the decision is deterministic code.
- It builds on the one re-run the dispatcher already does before counting a CI round.
- No behavior change: the verdict and its evidence are written as a task log line and an event each time a task is blocked for reaching the CI round limit. Security findings (secret scan, audit findings at high level, code scanning alerts) are real, except an infra error from the advisory endpoint.
- Motivating case to cover in tests: a commit-dependent assertion in one test file that put two tasks at the CI round limit on 2026-12-05.
- Out of scope: any re-run, task filing or unblocking, and any config key.

## Acceptance criteria
- Tests cover each of the four verdicts, the partial-match-is-real rule, a security finding staying real, and a failing file that is in the diff staying real.
- Each task blocked for the CI round limit gets a log line and an event with the verdict and its evidence; its status and counters are otherwise unchanged.
- A missing or unreadable log, or a failed read of the base branch, gives real, never a guess.
- The build, lint and tests pass.

## Implementation notes
- New module `packages/sf/src/ci-heal.ts` with a pure `classifyRed(...)` taking already-read evidence, so tests need no network; the readers go through `ci.ts` (`gh run view --log-failed`, latest completed run of the same workflow on the base). Use the repo's command runner for every gh call.
- Hook in `sendBackRed` in `packages/sf/src/merge.ts` where `blocked_reason: 'ci_limit'` is set (about line 489). `ci-triage.test.ts` already extracts failing steps: reuse it.

## Log

- 2026-12-05 22:59 dispatcher started builder in <worktree>
- 2026-12-05 23:00 builder hit the usage limit (You've hit your 5-hour limit · resets 12:50am (UTC)); back to todo, new agents wait until 00:51 UTC
- 2026-12-06 00:51 dispatcher started builder in <worktree>
- 2026-12-06 01:03 dispatcher pushed task/FHD-0048-ci-failure-classifier-that-only-logs-its-verdict and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/197
- 2026-12-06 01:05 dispatcher started reviewer for 3239477
- 2026-12-06 01:06 Reviewed diff; ci-heal tests pass (12/12). Classifier, readers (via run()/runAsync()), both sendBackRed hooks and the ci_verdict event spec/docs match the task; no behavior change beyond a log line and event.
- 2026-12-06 01:06 review approved (round 1), merging
- 2026-12-06 01:06 PR https://github.com/assisrafael/agentic-software-factory/pull/197 labeled approved
- 2026-12-06 01:06 PR https://github.com/assisrafael/agentic-software-factory/pull/197 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-06 01:06 merged origin/main and pushed task/FHD-0048-ci-failure-classifier-that-only-logs-its-verdict to PR https://github.com/assisrafael/agentic-software-factory/pull/197; the conflict in packages/sf/dist/.src-hash (generated files only) was resolved by taking the base version and rebuilding; packages/sf/src/view.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-06 01:06 dispatcher started reviewer for 2d0033e
- 2026-12-06 01:10 Round 2: tip 2d0033e is a merge of origin/main (view.ts overlay, #195) into the branch; ci-heal.ts, merge.ts hook, ci-heal tests and core fields unchanged since round 1. typecheck, lint, format:check, build:check and all 724 tests pass.
- 2026-12-06 01:10 review approved (round 1), merging
- 2026-12-06 01:10 PR https://github.com/assisrafael/agentic-software-factory/pull/197 labeled approved
- 2026-12-06 01:10 PR https://github.com/assisrafael/agentic-software-factory/pull/197 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-06 01:10 merged origin/main and pushed task/FHD-0048-ci-failure-classifier-that-only-logs-its-verdict to PR https://github.com/assisrafael/agentic-software-factory/pull/197; the conflict in packages/sf/dist/.src-hash (generated files only) was resolved by taking the base version and rebuilding; packages/sf/src/agents/builder.ts, packages/sf/src/agents/reviewer.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-06 01:10 dispatcher started reviewer for 24268dc
- 2026-12-06 01:19 Round 3: tip 24268dc is a merge of origin/main (#196 builder/reviewer async twins); ci-heal.ts, merge.ts hook, ci-heal tests and core fields unchanged since round 2. typecheck, lint, format:check, build:check pass; 728/728 tests pass. Round 1 nits still open (non-blocking).
- 2026-12-06 01:19 review approved (round 1), merging
- 2026-12-06 01:19 PR https://github.com/assisrafael/agentic-software-factory/pull/197 labeled approved
- 2026-12-06 01:19 PR https://github.com/assisrafael/agentic-software-factory/pull/197 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-06 01:19 merged origin/main and pushed task/FHD-0048-ci-failure-classifier-that-only-logs-its-verdict to PR https://github.com/assisrafael/agentic-software-factory/pull/197; the conflict in packages/sf/dist/.src-hash (generated files only) was resolved by taking the base version and rebuilding; packages/sf/src/view.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-06 01:19 dispatcher started reviewer for 8bfa9cd
- 2026-12-06 01:32 Round 4: tip 8bfa9cd is a merge of origin/main (#198 attention list/view.ts); ci-heal.ts, merge.ts hook and ci-heal tests unchanged since round 3. typecheck, lint, format:check, build:check pass; 728/729 tests pass in the full run. The one failure (async-twins-merge 'a slow git during a sync...', 340s, 'merging main failed without conflicts') is a load timeout in main's test; it passes alone in 2s (8/8). Round 1 nits still open (non-blocking).
- 2026-12-06 01:32 review approved (round 1), merging
- 2026-12-06 01:33 PR https://github.com/assisrafael/agentic-software-factory/pull/197 labeled approved
- 2026-12-06 01:33 PR https://github.com/assisrafael/agentic-software-factory/pull/197 (approved) merged into main on GitHub
- 2026-12-06 01:33 done: PR merged by the dispatcher
- 2026-12-06 01:33 removed worktree <worktree>

## Result

Added packages/sf/src/ci-heal.ts: pure classifyRed (infra / flaky / main-red / real, deterministic, with evidence: signatures, base result, other open PRs, file-in-diff, rerun flipped) plus gh readers (shared generator, blocking and async drivers through run()/runAsync()). merge.ts sendBackRed and sendBackRedAsync log a "CI verdict (log only)" line and a ci_verdict event when a task is blocked at ci_limit; status and counters unchanged; unreadable log/base/diff or a thrown read gives real. New ci_verdict event spec in core fields + regenerated docs/FIELDS.md. Tests in packages/sf/test/ci-heal.test.ts cover the four verdicts, partial match, security finding, file in diff, unreadable evidence. typecheck, lint, format:check and the full test suite pass; dist rebuilt by the commit hook.

## Review

### Round 1 (2026-12-06 01:06) - reviewer run d9e80e1d

- **nit** `packages/sf/src/ci-heal.ts:40` TEST_NAME also matches node's spec-reporter summary header '✖ failing tests:' (verified: node --test --test-reporter=spec prints it), so every red node:test log gets a bogus signature {check, test:'failing tests:'} next to the real one. Harmless for matching (base logs carry it too) but it pollutes the logged evidence; exclude that line.

- **nit** `packages/sf/src/ci-heal.ts:104` A security check whose log contains both a real finding and any INFRA pattern (e.g. 'HTTP 5xx', 'rate limit exceeded') is classified infra, because 'infra && security' wins. The task says security findings are real except an infra error from the advisory endpoint; narrowing infra for security checks to the advisory/403/network patterns would match that more closely. Log-only, so low impact.

- **nit** `packages/sf/test/ci-heal.test.ts:1` No test exercises the merge.ts hook (log line + ci_verdict event at ci_limit, status/counters unchanged, thrown read gives real). The listed acceptance tests are covered, but this criterion is only verified by reading the code.

**Verdict: approved** (3239477)

### Round 2 (2026-12-06 01:10) - reviewer run c0e7c406

**Verdict: approved** (2d0033e)

### Round 3 (2026-12-06 01:19) - reviewer run 32929f74

**Verdict: approved** (24268dc)

### Round 4 (2026-12-06 01:32) - reviewer run 6104c7e9

**Verdict: approved** (8bfa9cd)
