---
status: done
repo: .
depends_on: [SBUX-0016]
touches: [packages/sf/src/view.ts, packages/sf/hooks/register.tsx, packages/sf/hooks/register.test.tsx, packages/sf/test/view-detail.test.ts]
started: 2026-12-06 01:12
updated: 2026-12-06 01:36
branch: task/SBUX-0017-overlay-facts-last-review-findings-and-cost-and
base_sha: 74d845a27d72dbf95eba61b91b6d3f41e809f5e1
pr: https://github.com/assisrafael/agentic-software-factory/pull/200
ci_state: green
review_verdict: approved
reviewed_sha: bcb17d9f5e87eed7d1b385f501b4f3c2cbeea102
done_via: merged_by_dispatcher
---

# Overlay facts: last review findings and cost and tokens per run

## Goal
A task overlay shows the last review's findings and the cost and tokens per run.

## Details
Add the findings from the last Review section (use the structured parser) and a per-run list of cost and tokens to factsOf and render them. Read-only.

## Acceptance criteria
view-detail.test.ts: findings and per-run cost and tokens for a fixture; register.test.tsx renders them; missing data degrades quietly.

## Log

- 2026-12-06 01:12 dispatcher started builder in <worktree>
- 2026-12-06 01:27 assumption: register.test.tsx needs the claude-code/testing runner, not available here; it is typechecked and linted but not run. A full pnpm test run hit an unrelated selfupdate.test.ts sha assertion failure and timed out.
- 2026-12-06 01:32 dispatcher pushed task/SBUX-0017-overlay-facts-last-review-findings-and-cost-and and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/200
- 2026-12-06 01:34 dispatcher started reviewer for bfa3e5d
- 2026-12-06 01:34 Acceptance met: view-detail tests cover findings (last round only) and per-run tokens/cost; register.test.tsx covers rendering and missing data (not run here, per builder; typechecked/linted, CI green). Missing data returns null/[] and renders nothing. Read-only, in scope.
- 2026-12-06 01:34 review approved (round 1), merging
- 2026-12-06 01:34 PR https://github.com/assisrafael/agentic-software-factory/pull/200 labeled approved
- 2026-12-06 01:34 PR https://github.com/assisrafael/agentic-software-factory/pull/200 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-06 01:34 merged origin/main and pushed task/SBUX-0017-overlay-facts-last-review-findings-and-cost-and to PR https://github.com/assisrafael/agentic-software-factory/pull/200; the conflict in packages/sf/dist/.src-hash (generated files only) was resolved by taking the base version and rebuilding; packages/core/src/tasks/fields.ts, packages/sf/src/ci-heal.ts, packages/sf/src/merge.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-06 01:34 dispatcher started reviewer for bcb17d9
- 2026-12-06 01:35 Round 2: tip bcb17d9 = bfa3e5d plus a clean merge of origin/main; diff vs origin/main is only the task's 7 files. typecheck, lint, format:check, build:check pass; view-detail/view-actions tests 27/27 pass. register.test.tsx not run (needs claude-code/testing runner), as in round 1.
- 2026-12-06 01:35 review approved (round 1), merging
- 2026-12-06 01:35 PR https://github.com/assisrafael/agentic-software-factory/pull/200 labeled approved
- 2026-12-06 01:35 queued behind ASY-0016-non-blocking-human-task-checks-and-the-self-upda
- 2026-12-06 01:36 PR https://github.com/assisrafael/agentic-software-factory/pull/200 (approved) merged into main on GitHub
- 2026-12-06 01:36 done: PR merged by the dispatcher
- 2026-12-06 01:36 removed worktree <worktree>

## Result

factsOf now returns review (last Review round via parseReview: round, verdict, findings with severity/location/text) and runs (tokens and cost per *_finished event, last 20); overlay renders 'Last review' and 'Runs' sections, absent data renders nothing. Added view-detail tests (pass, 27/27 in view-detail/view-actions) and register.test.tsx cases (not run). typecheck, lint, format, build pass; dist committed.

## Review

### Round 1 (2026-12-06 01:34) - reviewer run e59b61a0

- **nit** `packages/sf/src/view.ts:820` runsOf re-reads and JSON-parses the whole events.jsonl on every overlay open. Fine at current sizes (taskshow.ts/trace.ts do the same), but taskshow.ts already builds the same role/tokens/cost list from *_finished events; reusing it would avoid a third copy of the worker->builder mapping.

**Verdict: approved** (bfa3e5d)

### Round 2 (2026-12-06 01:35) - reviewer run 89eb9761

**Verdict: approved** (bcb17d9)
