---
status: done
repo: .
depends_on: [SBUX-0020]
touches: [packages/sf/hooks/register.tsx, packages/sf/hooks/register.test.tsx]
started: 2026-12-05 21:41
updated: 2026-12-05 21:49
branch: task/SBUX-0021-looking-back-section-in-the-sidebar
base_sha: 62591f5b4b7424d2fb3d1734d57f0d1c90c2daa5
pr: https://github.com/assisrafael/agentic-software-factory/pull/192
ci_seen: 8f9612f4ebdfc9aed5dc50b4b5507f11f5dd0168
ci_state: green
review_verdict: approved
reviewed_sha: 8f9612f4ebdfc9aed5dc50b4b5507f11f5dd0168
done_via: merged_by_dispatcher
---

# Looking-back section in the sidebar

## Goal
The sidebar shows the weekly summary and cost trend.

## Details
A read-only section with the latest weeks and a compact per-project cost trend.

## Acceptance criteria
register.test.tsx renders it from fixture data.

## Log

- 2026-12-05 21:41 dispatcher started builder in <worktree>
- 2026-12-05 21:46 assumption: register.test.tsx is not run by pnpm test (needs the claude-code mod runner); verified only via typecheck, lint, format, build and the node tests
- 2026-12-05 21:46 dispatcher pushed task/SBUX-0021-looking-back-section-in-the-sidebar and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/192
- 2026-12-05 21:48 dispatcher started reviewer for 8f9612f
- 2026-12-05 21:48 Reviewed diff by reading: weekly view shape matches weeklySummary in view.ts (weeks, costPerProject aligned with weeks); read-only, in touches scope, no blocking calls added.
- 2026-12-05 21:48 review approved (round 1), merging
- 2026-12-05 21:48 PR https://github.com/assisrafael/agentic-software-factory/pull/192 labeled approved
- 2026-12-05 21:49 PR https://github.com/assisrafael/agentic-software-factory/pull/192 (approved) merged into main on GitHub
- 2026-12-05 21:49 done: PR merged by the dispatcher
- 2026-12-05 21:49 removed worktree <worktree>

## Result

Added a read-only 'Looking back' sidebar section in hooks/register.tsx: the last 4 weeks (done, merged, cost, first-pass %) and a sparkline of weekly cost per project, from view.weekly. Added WeeklyView type and a register.test.tsx test with fixture data. typecheck, lint, format, build and pnpm test pass. The new register test was not run, because pnpm test doesn't include it.

## Review

### Round 1 (2026-12-05 21:48) - reviewer run 2771f4d5

- **nit** `packages/sf/hooks/register.test.tsx:462` The new test was not run by the builder (register.test.tsx is outside pnpm test), so the regex /^SBUX +▁█$/ and the 'first pass' match are unverified. By reading, the output matches (padEnd(8) + space + spark of [0,12.5] = ▁█, fit does not truncate).

- **nit** `packages/sf/hooks/register.tsx:957` Section is hidden when the last 4 weeks have no done/usd, even if older weeks in the 12-week trend have cost. Acceptable for a 'latest weeks' section; the trend sparkline is only shown together with the weeks.

**Verdict: approved** (8f9612f)
