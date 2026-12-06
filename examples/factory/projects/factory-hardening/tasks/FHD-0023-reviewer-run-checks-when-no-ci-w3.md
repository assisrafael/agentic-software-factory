---
status: done
repo: .
depends_on: [FHD-0001, FHD-0002, FHD-0003, FHD-0004, FHD-0005, FHD-0006, FHD-0007]
touches: [packages/sf/src/agents/reviewer.ts, packages/sf/config.example.yml, packages/sf/test/, packages/sf/README.md]
started: 2026-12-04 23:57
updated: 2026-12-05 00:09
branch: task/FHD-0023-reviewer-run-checks-when-no-ci-w3
base_sha: bad06f3b44290996bb375a16d6aec525f248e9fc
pr: https://github.com/assisrafael/agentic-software-factory/pull/139
ci_seen: 3832e0f6219f8760a5b0cfcde35b3d52bde885a5
ci_state: green
review_verdict: approved
reviewed_sha: 3832e0f6219f8760a5b0cfcde35b3d52bde885a5
done_via: merged_by_dispatcher
---

# reviewer.run_checks: when_no_ci (W3)

## Goal
A reviewer on a PR with green CI at the tip does not re-run the suite CI already passed. Finding W3.

## Details
The reviewer re-runs typecheck, lint, test, build:check and smoke (`reviewer.ts:70-72`) although `startReviews` waits for green CI on the same tip (see C5: green is required). Every reviewer Log in GOV-0010 and KGR-0009 lists the full suite. Add `reviewer.run_checks: always | when_no_ci | never` with `when_no_ci` as the new default: with a PR and green CI at the tip, the prompt says which checks passed in CI (name them from the check rollup) and asks only for targeted reproduction when the diff needs it; with no PR or no CI it runs the checks as today. Estimated saving 3-4 of 7.6 reviewer turns and 25-40% of reviewer tokens. Document the key in `config.example.yml` and README.

## Acceptance criteria
- Tests of the prompt for the three modes and the PR/no-PR cases.
- README and `config.example.yml` document it. All repo checks pass.

## Log

- 2026-12-04 23:57 dispatcher started builder in <worktree>
- 2026-12-05 00:04 decision: reviewer.run_checks type/default/loader live in packages/core/src/config (human-only path) because the config schema is there; changed minimally. Legacy booleans still load: true -> when_no_ci, false -> never; invalid value warns and uses when_no_ci.
- 2026-12-05 00:04 decision: when_no_ci skips the suite only if the PR view's headRefOid equals the reviewed tip and the rollup is green with at least one check; otherwise (no PR, stale view, no checks, lookup error) the reviewer runs the checks as before.
- 2026-12-05 00:04 dispatcher pushed task/FHD-0023-reviewer-run-checks-when-no-ci-w3 and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/139
- 2026-12-05 00:07 dispatcher started reviewer for 3832e0f
- 2026-12-05 00:09 Ran typecheck, lint, format:check, test (588 pass), build:check, smoke: all pass; git status clean. Acceptance criteria met: three modes + PR/no-PR prompt tests, README and config.example.yml document the key, default when_no_ci, legacy booleans handled.
- 2026-12-05 00:09 review approved (round 1), merging
- 2026-12-05 00:09 PR https://github.com/assisrafael/agentic-software-factory/pull/139 labeled approved
- 2026-12-05 00:09 PR https://github.com/assisrafael/agentic-software-factory/pull/139 (approved) merged into main on GitHub
- 2026-12-05 00:09 done: PR merged by the dispatcher
- 2026-12-05 00:09 removed worktree <worktree>

## Result

Added reviewer.run_checks: always | when_no_ci | never (default when_no_ci). With a PR whose view matches the reviewed tip and green CI, the reviewer prompt names the CI-passed checks (from the rollup) and asks only for targeted reproduction; with no PR or CI it runs checks as before. Legacy true/false still load (when_no_ci/never); invalid values warn. Documented in config.example.yml and README. Tests: prompt for 3 modes with/without CI, loader modes. Checked: typecheck, lint, format, test (588 pass), build, smoke.

## Review

### Round 1 (2026-12-05 00:09) - reviewer run a80e17ed

- **info** `packages/core/src/config/load.ts:49` Change touches packages/core/src (human-only path per CODEOWNERS) and packages/core/test, not in the task's 'touches'. Needed for the config type/default/loader, and the builder logged the decision; the owner reviews the PR anyway.

- **nit** `packages/sf/src/agents/reviewer.ts:63` passedChecks has no direct test (headRefOid mismatch, empty rollup, non-green, lookup error -> null); only the prompt text is tested. Acceptance only asks for prompt tests, so not blocking. Also, skipped/neutral checks would be listed as 'passed' since the list is every rollup name once classifyChecks is green.

**Verdict: approved** (3832e0f)
