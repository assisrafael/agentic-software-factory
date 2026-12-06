---
status: done
repo: .
depends_on: [SBUX-0028]
touches: [packages/sf/hooks/OverviewTab.tsx, packages/sf/hooks/shared.ts, packages/sf/hooks/register.test.tsx]
started: 2026-12-06 15:43
updated: 2026-12-06 15:46
branch: task/SBUX-0032-sidebar-status-grid-with-one-block-per-task
base_sha: 56ebcae3eda9abefefba68ac81e1c53497940e4b
pr: https://github.com/assisrafael/agentic-software-factory/pull/238
ci_seen: 091a0d1d86381f33d6cf9ff90d888976f9e11815
ci_state: green
review_verdict: approved
reviewed_sha: 091a0d1d86381f33d6cf9ff90d888976f9e11815
done_via: merged_by_dispatcher
---

# Sidebar: status grid with one block per task

## Goal
A person sees the whole factory at a glance and notices a blocked or waiting task without reading a list.

## Details
- A grid in the Overview tab with one small block per task, coloured by status: done (dim green), doing (bright), review (blue), blocked (red), todo (grey). A legend under it shows the count of each status.
- Clicking a block opens the same task overlay as clicking the task in a list.
- The blocks keep a stable order (project, then task number) so a task stays in the same place between refreshes. Cancelled tasks are left out.
- Out of scope: showing task names in the grid; the name appears in the overlay.

## Acceptance criteria
- The Overview tab shows one block per non-cancelled task, coloured by its status, with a legend that gives the count per status.
- A task that becomes blocked changes colour at the next refresh and stays in the same place.
- Clicking a block opens that task's overlay.
- With more tasks than fit in a row, the grid wraps to further rows and never scrolls sideways.

## Implementation notes
Each block is a `Button` keyed `grid:<task>` (`plain` only when true); wrap by the pane's `cols`. Rows are in `v.rows`; keep done tasks collapsed to a block each, the payload already carries them (about 270 rows). Run the mod's tests with `claude plugin test` on a copy holding only `.claude-plugin`, `hooks` and `types` (the host runs every test file under a folder; see the Sidebar mod tests step in `.github/workflows/ci.yml`). A render that the host rejects shows as an empty sidebar and in that run as `ui.render hook was skipped`: `Button` takes `plain` only as `true` or absent, the text field is `Input` (`onInput`), and command names allow letters, digits, `_` and `-` only.

## Log

- 2026-12-06 15:43 dispatcher started builder in <worktree>
- 2026-12-06 15:44 dispatcher pushed task/SBUX-0032-sidebar-status-grid-with-one-block-per-task and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/238
- 2026-12-06 15:46 dispatcher started reviewer for 091a0d1
- 2026-12-06 15:46 Checked the diff against Goal, Details and all four acceptance criteria: one 'grid:<task>' Button per non-cancelled task, sorted by project then name, coloured per status, legend with counts, click calls openItem('task', name), wrapped by cols/2. Scope limited to OverviewTab.tsx and its test (matches 'touches' minus shared.ts, which was not needed). CI is green on this tip; I did not re-run it.
- 2026-12-06 15:46 review approved (round 1), merging
- 2026-12-06 15:46 PR https://github.com/assisrafael/agentic-software-factory/pull/238 labeled approved
- 2026-12-06 15:46 PR https://github.com/assisrafael/agentic-software-factory/pull/238 (approved) merged into main on GitHub
- 2026-12-06 15:46 done: PR merged by the dispatcher
- 2026-12-06 15:46 removed worktree <worktree>

## Result

Overview tab now has a status grid: one Button 'grid:<task>' per non-cancelled task, sorted by project then name, coloured by status (done dim green, doing cyan, review blue, blocked red, todo gray), wrapped into rows of cols/2 blocks so it never scrolls sideways. A legend below shows the count per status. Click opens the task overlay via openItem. Added a test. Checked: mod tests (claude plugin test on copy, 34 pass), typecheck, lint, format:check.

## Review

### Round 1 (2026-12-06 15:46) - reviewer run 0cc9ea1f

- **nit** `packages/sf/hooks/OverviewTab.tsx:80` The grid adds about 270/(cols/2) rows plus a legend line, but 'room' (line 46, rows - 24 - attention) still budgets the task list as before, so on a short pane the Tasks list is pushed down by the grid height. Not an acceptance failure, but consider subtracting the grid's line count from 'room'.

- **nit** `packages/sf/hooks/register.test.tsx:203` The new test does not cover wrapping (acceptance criterion 4: more tasks than fit a row wrap to further rows) or the stable order between refreshes; it only checks presence, cancelled exclusion, the legend and the click. Rows wrap by construction (perRow = floor(cols/2)), so this is a coverage gap only.

- **nit** `packages/sf/hooks/OverviewTab.tsx:99` The legend only counts the five listed statuses, and the unconditional <Text> </Text> after it adds a blank line even when there are no tasks (the grid and legend are then absent). Cosmetic.

**Verdict: approved** (091a0d1)
