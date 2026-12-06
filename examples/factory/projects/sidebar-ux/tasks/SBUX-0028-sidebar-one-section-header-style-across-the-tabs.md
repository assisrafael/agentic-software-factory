---
status: done
repo: .
depends_on: [SBUX-0027]
touches: [packages/sf/hooks/shared.ts, packages/sf/hooks/OverviewTab.tsx, packages/sf/hooks/ProjectsTab.tsx, packages/sf/hooks/MetricsTab.tsx, packages/sf/hooks/register.test.tsx]
started: 2026-12-06 15:26
updated: 2026-12-06 15:31
branch: task/SBUX-0028-sidebar-one-section-header-style-across-the-tabs
base_sha: e0d555b2e08ac1f83e14b8e8bd526c2116de1ad4
pr: https://github.com/assisrafael/agentic-software-factory/pull/235
ci_seen: 494711d01ba4a8b7ad7de8c58acdbb3fc6676ce0
ci_state: green
review_verdict: approved
reviewed_sha: 494711d01ba4a8b7ad7de8c58acdbb3fc6676ce0
done_via: merged_by_dispatcher
---

# Sidebar: one section header style across the tabs

## Goal
Every section of the sidebar starts with the same header, so a person can scan the panel and find a section at a glance.

## Details
- Each section header shows a bold, coloured title, a thin line that fills the rest of the row, and the section's count at the right edge (for example `Projects ───── 3`, `Attention ───── 1`). A section with no count shows the title and the line only.
- The same header is used in the Overview, Projects and Metrics tabs, in place of the current mix of heading styles.
- The sidebar's width changes how long the line is, never whether the count is visible.
- Out of scope: new sections, new data, and the terminal dashboard (`watch.mjs`), which keeps its own look for now.

## Acceptance criteria
- Every section in the three tabs has a header with a title, a line and, where the section has a count, the count at the right edge.
- At the narrowest width the sidebar supports, the count is still visible and nothing wraps onto a second line.
- Two sections of different tabs look the same apart from their text.

## Implementation notes
One shared header function in `hooks/shared.ts`, used by `OverviewTab.tsx`, `ProjectsTab.tsx` and `MetricsTab.tsx`; use the pane's column width (`cols`) to size the line. Widths: `fit()` in `shared.ts` already trims text. Run the mod's tests with `claude plugin test` on a copy holding only `.claude-plugin`, `hooks` and `types` (the host runs every test file under a folder; see the Sidebar mod tests step in `.github/workflows/ci.yml`). A render that the host rejects shows as an empty sidebar and in that run as `ui.render hook was skipped`: `Button` takes `plain` only as `true` or absent, the text field is `Input` (`onInput`), and command names allow letters, digits, `_` and `-` only.

## Log

- 2026-12-06 15:26 dispatcher started builder in <worktree>
- 2026-12-06 15:27 decision: sectionHeader lives in new hooks/SectionHeader.tsx (JSX) and the pure sizing in shared.ts (sectionParts), since shared.ts is .ts and cannot hold JSX
- 2026-12-06 15:27 decision: Sections: Overview Attention (replaces NEEDS YOU [n]), Tasks, Held PRs, Log; Projects; Metrics Cost, Looking back (count = rows). Attention colour yellow, others cyan
- 2026-12-06 15:27 dispatcher pushed task/SBUX-0028-sidebar-one-section-header-style-across-the-tabs and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/235
- 2026-12-06 15:30 dispatcher started reviewer for 494711d
- 2026-12-06 15:30 Checked: header width = cols-1 with or without a count (title/line/count sized from cols, min 24 from register.tsx), count never trimmed; same sectionHeader used in Overview (Attention, Tasks, Held PRs, Log), Projects, Metrics (Cost, Looking back); watch.mjs untouched. No new blocking commands.
- 2026-12-06 15:31 review approved (round 1), merging
- 2026-12-06 15:31 PR https://github.com/assisrafael/agentic-software-factory/pull/235 labeled approved
- 2026-12-06 15:31 PR https://github.com/assisrafael/agentic-software-factory/pull/235 (approved) merged into main on GitHub
- 2026-12-06 15:31 done: PR merged by the dispatcher
- 2026-12-06 15:31 removed worktree <worktree>

## Result

Added one section header (bold coloured title, dim line filling the row, bold count at right edge; no count when none) via sectionParts in shared.ts + sectionHeader in SectionHeader.tsx; used in Overview (Attention, Tasks, Held PRs, Log), Projects and Metrics (Cost, Looking back). Line shrinks with cols, count never trimmed, width <= cols so no wrap (min 24). Tests updated plus a width test at 24/30/60; claude plugin test: 30 pass; format:check and lint clean.

## Review

### Round 1 (2026-12-06 15:30) - reviewer run 5e6ddc2d

- **nit** `packages/sf/hooks/shared.ts:25` Unrelated reformatting: object literals expanded to multiple lines in shared.ts (LIMIT_LABEL, logParts), OverviewTab.tsx (setView in the attention button) and ProjectsTab.tsx (PROJECT_ICON fallback). Not part of the task; revert to keep the diff focused.

- **nit** `packages/sf/hooks/OverviewTab.tsx:19` Comment still says 'NEEDS YOU'; the section is now 'Attention'.

**Verdict: approved** (494711d)
