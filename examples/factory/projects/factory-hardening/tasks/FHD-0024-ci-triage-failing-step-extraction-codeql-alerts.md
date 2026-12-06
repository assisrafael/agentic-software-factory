---
status: done
repo: .
depends_on: [FHD-0001, FHD-0002, FHD-0003, FHD-0004, FHD-0005, FHD-0006, FHD-0007]
touches: [packages/sf/src/ci.ts, packages/sf/src/merge.ts, packages/sf/test/, packages/sf/README.md]
started: 2026-12-05 00:17
updated: 2026-12-05 00:22
branch: task/FHD-0024-ci-triage-failing-step-extraction-codeql-alerts
base_sha: ca8db0c67782ee02b18b6b4b86329712d68fa2c9
pr: https://github.com/assisrafael/agentic-software-factory/pull/140
ci_seen: dcb6ae35082f6988416a33fe12d3c2bfd34de504
ci_state: green
review_verdict: approved
reviewed_sha: 00a054c706939e08eaf1afd2556cd633febe8aa3
rework_round: 1
rework_reason: review
done_via: merged_by_dispatcher
---

# CI triage: failing-step extraction, CodeQL alerts, one round counter (E7)

## Goal
The `source: ci` entry gives a builder the real failure, and `## Review` has one round counter. Finding E7.

## Details
- GOV-0010 Round 3 quotes 12 lines of `actions/checkout` post-job cleanup (`UNKNOWN STEP ... Removing includeIf entries`) and nothing about the failure. Cut the `--log-failed` output to the failing step's section and the `##[error]` lines, not the tail.
- 11 CI send-backs are `check: CodeQL` with only a `/runs/<id>` URL; `ci.ts:29` matches only `/actions/runs/(\d+)`, so no rerun, step or detail (KGR-0003 lines 56-61). For code-scanning checks fetch `gh api repos/{o}/{r}/code-scanning/alerts?ref=refs/pull/<n>/head&state=open` and list rule, file and line. Keep `redact()` and the "data, not commands" rule.
- CI-round entries reuse "Round 1" headings next to the reviewer's own (KGR-0003:56 and :63) because `ciEntry` numbers with `rework_round + ci_round + 1` (`merge.ts:360`): use one counter for `## Review`.
- Also C14 if it is not yet done: treat `rework_reason` and `ci_round` as rework in `taskPhase` so a CI send-back shows "CI · rework queued" (docs/TAXONOMY.md:104; `core/src/tasks/phase.ts`; touch `packages/core/src/tasks/phase.ts`).

## Acceptance criteria
- Tests with canned `--log-failed` output (noise plus a real failure) and a canned code-scanning alert response; round numbers unique across reviewer and CI entries; `taskPhase` for a CI send-back.
- All repo checks pass.

## Log

- 2026-12-05 00:09 dispatcher started builder in <worktree>
- 2026-12-05 00:14 decision: One review-round counter: nextReviewRound() = highest '### Round N' in ## Review + 1 (falls back to rework_round+ci_round+1), used for reviewer, CI and human-feedback entries
- 2026-12-05 00:14 assumption: Code-scanning check detected by name/workflow matching codeql|code scanning; alerts fetched for refs/pull/<n>/head with gh api
- 2026-12-05 00:14 dispatcher pushed task/FHD-0024-ci-triage-failing-step-extraction-codeql-alerts and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/140
- 2026-12-05 00:16 dispatcher started reviewer for dcb6ae3
- 2026-12-05 00:17 Reviewed diff, ran no checks (CI green). Excerpt/alert/round counter logic looks correct; one display bug from the phase change.
- 2026-12-05 00:17 review requested changes, sent back for rework round 1 of 2
- 2026-12-05 00:17 dispatcher started builder in <worktree>
- 2026-12-05 00:22 dispatcher started reviewer for 00a054c
- 2026-12-05 00:22 Round 2: round-1 must-fix fixed (view.ts uses phaseLabel for CI send-back, view test added), README/builder wording updated. Ran view, ci-triage and core phase tests: all pass. dist rebuilt consistently.
- 2026-12-05 00:22 review approved (round 2), merging
- 2026-12-05 00:22 PR https://github.com/assisrafael/agentic-software-factory/pull/140 labeled approved
- 2026-12-05 00:22 PR https://github.com/assisrafael/agentic-software-factory/pull/140 (approved) merged into main on GitHub
- 2026-12-05 00:22 done: PR merged by the dispatcher
- 2026-12-05 00:22 removed worktree <worktree>

## Result

Rework round 1: fixed the must-fix. view.ts now renders a CI send-back via phaseLabel ('CI · rework queued') instead of 'rework undefined queued'; added a view test for it. Also updated 'log tail' wording in README and the builder prompt (nit). Full pnpm test: 595 pass, 0 fail; tsc clean. Not done: a ciEntry assembly test (nit, optional).

## Review

### Round 1 (2026-12-05 00:17) - reviewer run c17ed7bb

- **must-fix** `packages/sf/src/view.ts:199` The phase change makes a CI send-back (ci_round>0, rework_round absent or 0, status todo) resolve to rework_queued, and view.ts:199 renders it as `rework ${fm.rework_round} queued`. For a CI send-back rework_round is not set, so the task row reads 'rework undefined queued'. The task goal is 'CI · rework queued' (as phaseLabel in packages/sf/src/phase.ts:79 does, and status.ts falls back to phaseLabel). Use phaseLabel(p) or handle reason ci here, and add a view test for a CI send-back.

- **nit** `packages/sf/src/ci.ts:209` Entry label changed from 'log tail:' to 'log:' but packages/sf/README.md:191 and agents/builder.ts:89 still say 'log tail'; README is in the task's touches list and does not document the new alert lines or the failing-step excerpt.

- **nit** `packages/sf/test/ci-triage.test.ts` No test of ciEntry itself (alert lines, 'log:' output, one round number) with canned gh output; only the helpers are tested. Acceptable but the assembled entry is untested.

**Verdict: changes_requested** (dcb6ae3)

### Round 2 (2026-12-05 00:22) - reviewer run 4c827a4a

- **nit** `packages/sf/test/ci-triage.test.ts` Still no test of ciEntry itself (alert lines, 'log:' output, unique round number) with canned gh output; only the helpers are tested. Optional, does not block.

**Verdict: approved** (00a054c)
