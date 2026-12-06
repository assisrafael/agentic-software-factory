---
status: done
repo: .
depends_on: [SBUX-0003]
touches: [packages/sf/src/view.ts, packages/sf/test/view.test.ts]
started: 2026-12-05 20:18
updated: 2026-12-05 20:43
branch: task/SBUX-0020-weekly-summary-and-cost-per-project-trend-data
base_sha: 85ff6505252d60c89047cb98ea3972d87b2af1c2
pr: https://github.com/assisrafael/agentic-software-factory/pull/187
ci_seen: afea71a6dd422ea3f3bd40330be87d895e0cb576
ci_state: green
review_verdict: approved
reviewed_sha: 93b63e3b081dee179c67c5ea9a32d867b80b93f3
done_via: merged_by_dispatcher
---

# Weekly summary and cost-per-project trend data

## Goal
view.ts exposes a weekly summary of what shipped and the cost per project over time.

## Details
From the events and cost data: per week tasks done, PRs merged, cost, first-pass approval rate, and cost per project per week. Read-only.

## Acceptance criteria
view.test.ts: summary and trend from fixture events and costs; empty weeks yield zeros.

## Log

- 2026-12-05 20:18 dispatcher started builder in <worktree>
- 2026-12-05 20:31 decision: Weeks are UTC Mondays, last 12 weeks ending at the current one; PRs merged = done events with via merged_by_dispatcher/merged_by_person; first pass = done task never sent back except for conflicts (rate 0 when no task done); output is buildView().weekly {weeks, costPerProject} from weeklySummary()
- 2026-12-05 20:37 dispatcher pushed task/SBUX-0020-weekly-summary-and-cost-per-project-trend-data and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/187
- 2026-12-05 20:39 dispatcher started reviewer for afea71a
- 2026-12-05 20:40 review approved (round 1), merging
- 2026-12-05 20:40 PR https://github.com/assisrafael/agentic-software-factory/pull/187 labeled approved
- 2026-12-05 20:40 merged main cleanly and pushed task/SBUX-0020-weekly-summary-and-cost-per-project-trend-data to PR https://github.com/assisrafael/agentic-software-factory/pull/187; no file changed on both sides, so the approval carries over
- 2026-12-05 20:41 head of the landing queue (2 approved)
- 2026-12-05 20:43 PR https://github.com/assisrafael/agentic-software-factory/pull/187 (approved) merged into main on GitHub
- 2026-12-05 20:43 done: PR merged by the dispatcher
- 2026-12-05 20:43 removed worktree <worktree>

## Result

buildView now returns weekly: weeklySummary() gives per UTC week (last 12) done, merged, usd, firstPass, firstPassRate, plus costPerProject (usd per week per project id, aligned to weeks). It reads events.jsonl only, and empty weeks are zeros. view.test.ts covers the summary and trend from fixture events and the zero case. typecheck, lint, format, the full test run (after the final build), and build:check were run. dist was rebuilt and committed.

## Review

### Round 1 (2026-12-05 20:40) - reviewer run 730ee0c8

- **nit** `packages/sf/src/view.ts:518` The owner map (task name -> project id, projects overriding) repeats the one built in budget.ts spendByDay(), and readEventLines() is parsed again here on top of the other event reads in buildView. Fine for now; a shared helper would avoid the drift later. `typeof now === 'number' ? now : Date.now()` is redundant, since now is already typed number with a default.

- **nit** `packages/sf/test/view.test.ts:295` The buildView test only asserts weekly.weeks.length === 12. It does not exercise the events -> weeklySummary wiring (owner map, parseEvents), so a regression there would go unnoticed. weeklySummary itself is well covered.

- **info** Checked against the task: per week done, merged (done via merged_by_dispatcher/merged_by_person), usd, first-pass rate (same rework rule as metrics.ts: sent_back except reason conflict) and cost per project per week are exposed under buildView().weekly. Read-only. Empty weeks are zeros and the test covers it. Scope is limited to view.ts, view.test.ts and the rebuilt dist. No new blocking calls, and git diff --summary shows no mode changes.

**Verdict: approved** (afea71a)
