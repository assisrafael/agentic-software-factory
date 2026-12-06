---
status: done
repo: .
depends_on: [SBUX-0022]
touches: [packages/sf/README.md]
started: 2026-12-06 03:37
updated: 2026-12-06 03:40
branch: task/SBUX-0023-readme-and-overlay-documentation
base_sha: b29dc82eddaf15e19da1a605a52214a2beb002ea
pr: https://github.com/assisrafael/agentic-software-factory/pull/210
ci_state: green
review_verdict: approved
reviewed_sha: e70d09bf0d953b58d077692589c59018db184806
rework_round: 1
rework_reason: review
ci_seen: e70d09bf0d953b58d077692589c59018db184806
done_via: merged_by_dispatcher
---

# README and overlay documentation

## Goal
The docs match the sidebar.

## Details
Document project actions, MERGE and task merge, the add form, toasts, cost and burn, timeline, dependency view, attention groups, field controls, looking back and the watch.mjs equivalents.

## Acceptance criteria
README describes each feature and command; pnpm test and build pass.

## Log

- 2026-12-06 03:25 dispatcher started builder in <worktree>
- 2026-12-06 03:34 dispatcher pushed task/SBUX-0023-readme-and-overlay-documentation and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/210
- 2026-12-06 03:37 dispatcher started reviewer for 915ab4c
- 2026-12-06 03:37 Checked the Sidebar section against hooks/register.tsx and src/view.ts: view.mjs commands (merge, add-task, set-field, project-action), the 5 s confirm fallback, attention entries (3 shown, expandable), live-agent refusals, MERGE refusals, the add form and toasts all match. Only the 12 days vs 12 weeks error was found. The diff only touches packages/sf/README.md, so scope is fine and dist/ needs no change.
- 2026-12-06 03:37 review requested changes, sent back for rework round 1 of 2
- 2026-12-06 03:37 dispatcher started builder in <worktree>
- 2026-12-06 03:40 dispatcher started reviewer for e70d09b
- 2026-12-06 03:40 Round 2: the Looking back entry now says last four calendar weeks, hidden when none has activity, and a sparkline of weekly cost over 12 weeks. This matches register.tsx:1097 (slice(-4)) and :1117 (usd.slice(-12)). The diff only touches packages/sf/README.md (21 added lines). CI is green on this tip.
- 2026-12-06 03:40 review approved (round 2), merging
- 2026-12-06 03:40 PR https://github.com/assisrafael/agentic-software-factory/pull/210 labeled approved
- 2026-12-06 03:40 PR https://github.com/assisrafael/agentic-software-factory/pull/210 (approved) merged into main on GitHub
- 2026-12-06 03:40 done: PR merged by the dispatcher
- 2026-12-06 03:40 removed worktree <worktree>

## Result

Rework round 1: fixed README 'Looking back' entry: last four calendar weeks (hidden when none has activity) and sparkline of weekly cost over the last 12 weeks, matching register.tsx. Docs-only change (e70d09b); no src or dist touched.

## Review

### Round 1 (2026-12-06 03:37) - reviewer run 71a342c2

- **must-fix** `packages/sf/README.md:241` The 'Looking back' entry says the sparkline shows cost 'over the last 12 days'. The code uses weekly data: register.tsx plots spark(p.usd.slice(-12)) from weeklySummary(), where usd has one value per week and count defaults to 12. So it is the last 12 weeks. The Goal is that the docs match the sidebar. Change 'days' to 'weeks'. The wording 'the last four weeks with activity' is also slightly off: it shows the last 4 calendar weeks (slice(-4)), and the block is hidden when none of them has activity.

**Verdict: changes_requested** (915ab4c)

### Round 2 (2026-12-06 03:40) - reviewer run fb7e2d10

**Verdict: approved** (e70d09b)
