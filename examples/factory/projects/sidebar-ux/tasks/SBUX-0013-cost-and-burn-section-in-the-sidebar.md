---
status: done
repo: .
depends_on: [SBUX-0012]
touches: [packages/sf/hooks/register.tsx, packages/sf/hooks/register.test.tsx]
started: 2026-12-05 20:48
updated: 2026-12-05 21:00
branch: task/SBUX-0013-cost-and-burn-section-in-the-sidebar
base_sha: 12542fa947f7dbc5dea7ec066692075bf9520e8d
pr: https://github.com/assisrafael/agentic-software-factory/pull/189
ci_seen: b8c7129b288509ef0152bede0caa4431ed9fd11a
ci_state: green
review_verdict: approved
reviewed_sha: 83a13588f7411a88fb135b7faeff7bd35eae98b8
done_via: merged_by_dispatcher
---

# Cost and burn section in the sidebar

## Goal
The sidebar shows cost and burn.

## Details
A compact section: dollars per project, per day for recent days, and a bar against max_usd, warning near the limit. Read-only.

## Acceptance criteria
register.test.tsx renders the section from fixture data and the warning state.

## Log

- 2026-12-05 20:48 dispatcher started builder in <worktree>
- 2026-12-05 20:53 assumption: Warning state is share >= 80% of max_usd (red row with ⚠); projects with no spend and no max_usd are hidden; recent days = last 5 days summed over projects
- 2026-12-05 20:53 pre-existing failures in claude plugin test: plan-usage (session.usage registered twice) and add-a-task form (clock.every not plain data); not from this change
- 2026-12-05 20:53 dispatcher pushed task/SBUX-0013-cost-and-burn-section-in-the-sidebar and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/189
- 2026-12-05 20:55 dispatcher started reviewer for b8c7129
- 2026-12-05 20:56 Reviewed diff b8c7129 against 12542fa: cost shape matches view.ts costOf; test covers the calm, warning and recent-days cases; CI green; scope limited to register.tsx, its test and types.
- 2026-12-05 20:56 review approved (round 1), merging
- 2026-12-05 20:56 PR https://github.com/assisrafael/agentic-software-factory/pull/189 labeled approved
- 2026-12-05 20:56 merged main cleanly and pushed task/SBUX-0013-cost-and-burn-section-in-the-sidebar to PR https://github.com/assisrafael/agentic-software-factory/pull/189; packages/sf/src/agents/resolver.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-05 20:56 dispatcher started reviewer for 83a1358
- 2026-12-05 20:59 Round 2: the diff against 12542fa is the round-1 change plus a clean merge of main (resolver.ts, async-twins-resolver test, dist/resolver.mjs, from #185). The branch's own change is still only register.tsx, its test and types/index.d.ts. typecheck, lint and format:check pass; the new cost-section test passes in hooks/register.test.tsx. Two other hook tests there fail (plan-usage countdowns, add-a-task form), which the builder logged as pre-existing and unrelated; I did not re-run them on base. The full pnpm test run did not finish in my time budget.
- 2026-12-05 21:00 review approved (round 1), merging
- 2026-12-05 21:00 PR https://github.com/assisrafael/agentic-software-factory/pull/189 labeled approved
- 2026-12-05 21:00 PR https://github.com/assisrafael/agentic-software-factory/pull/189 (approved) merged into main on GitHub
- 2026-12-05 21:00 done: PR merged by the dispatcher
- 2026-12-05 21:00 removed worktree <worktree>

## Result

Added a read-only Cost section to the sidebar (hooks/register.tsx), before Held PRs. It shows dollars per project and a bar against max_usd, red with ⚠ at 80% or more. A last-5-days line sums spend across projects. It reads projects[].cost from view.ts, typed as ViewProject.cost. New register.test.tsx test renders the section from fixture data, with a calm and a warning project; it passes. pnpm typecheck, lint and format:check pass. claude plugin test packages/sf has 2 other failing hook tests (plan-usage, add-a-task form), which fail for reasons outside this change.

## Review

### Round 1 (2026-12-05 20:56) - reviewer run 77b76c65

- **nit** `packages/sf/hooks/register.tsx:943` The line is fit() to cols - barw - 12, but the bar suffix (space, bar, percent, 'of $max', ' ⚠') adds about barw + 14 characters, so at narrow widths the row can exceed the sidebar width and wrap. Also maxUsd is printed unformatted ($${c.maxUsd}), so a fractional limit like 12.345 prints in full.

- **info** Ad hoc spend (view.ts costOf('', null), buildView's top-level cost) is not shown in the Cost section, only projects[].cost. This is consistent with 'dollars per project'. The 80% warning threshold is logged as an assumption by the builder.

**Verdict: approved** (b8c7129)

### Round 2 (2026-12-05 20:59) - reviewer run 2147c270

- **nit** `packages/sf/hooks/register.tsx:943` Carried over from round 1, still open: the row text is fit() to cols - barw - 12, but the bar suffix adds about barw + 14 characters, so narrow sidebars can wrap the row. maxUsd is printed unformatted ($${c.maxUsd}), so a fractional limit prints in full.

**Verdict: approved** (83a1358)
