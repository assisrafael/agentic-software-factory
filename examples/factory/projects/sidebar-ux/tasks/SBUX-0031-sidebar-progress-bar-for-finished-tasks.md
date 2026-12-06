---
status: done
repo: .
depends_on: [SBUX-0028]
touches: [packages/sf/hooks/OverviewTab.tsx, packages/sf/hooks/shared.ts, packages/sf/hooks/register.test.tsx]
started: 2026-12-06 15:34
updated: 2026-12-06 15:43
branch: task/SBUX-0031-sidebar-progress-bar-for-finished-tasks
base_sha: 431afd15e4853b8215fee0a95f19a316a9d5f1c8
pr: https://github.com/assisrafael/agentic-software-factory/pull/237
ci_seen: e5b9cb5faf2ddd22432315dc5b31562fb0a1b286
ci_state: green
review_verdict: approved
reviewed_sha: ec1ab6f483e633ea78d70d24588e404cff181a56
done_via: merged_by_dispatcher
---

# Sidebar: progress bar for finished tasks

## Goal
A person sees how far the factory has got without counting rows: one bar for finished tasks out of all tasks.

## Details
- A full-width bar at the top of the Overview tab, filled in proportion to the tasks that are `done`, with the percentage at the right end (`41% done`).
- Cancelled tasks do not count in either number. With no tasks the bar is empty and shows `0% done`.
- Out of scope: per-project bars (the Projects tab already has them).

## Acceptance criteria
- The Overview tab shows a bar whose filled part matches done divided by all non-cancelled tasks, with the rounded percentage beside it.
- Finishing a task moves the bar at the next refresh.
- With no tasks the bar is empty and reads `0% done`, not an error.

## Implementation notes
Use the host's `Progress` element if it fits the pane, else a bar drawn with block characters like the one in `ProjectsTab.tsx`. Counts are in the view's `counts`. Run the mod's tests with `claude plugin test` on a copy holding only `.claude-plugin`, `hooks` and `types` (the host runs every test file under a folder; see the Sidebar mod tests step in `.github/workflows/ci.yml`). A render that the host rejects shows as an empty sidebar and in that run as `ui.render hook was skipped`: `Button` takes `plain` only as `true` or absent, the text field is `Input` (`onInput`), and command names allow letters, digits, `_` and `-` only.

## Log

- 2026-12-06 15:34 dispatcher started builder in <worktree>
- 2026-12-06 15:35 dispatcher pushed task/SBUX-0031-sidebar-progress-bar-for-finished-tasks and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/237
- 2026-12-06 15:37 dispatcher started reviewer for e5b9cb5
- 2026-12-06 15:37 Reviewed the diff against the criteria. Overview shows a block bar with a rounded percent (done/counts.total, cancelled excluded), and 0% done with no tasks. The diff touches only the hooks and their test, and adds no blocking command. CI is green on this tip, so I did not re-run the checks.
- 2026-12-06 15:38 review approved (round 1), merging
- 2026-12-06 15:38 PR https://github.com/assisrafael/agentic-software-factory/pull/237 labeled approved
- 2026-12-06 15:38 merged main cleanly and pushed task/SBUX-0031-sidebar-progress-bar-for-finished-tasks to PR https://github.com/assisrafael/agentic-software-factory/pull/237; packages/sf/src/agents/reviewer.ts changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-06 15:38 dispatcher started reviewer for ec1ab6f
- 2026-12-06 15:43 Round 2: tip ec1ab6f is round 1's e5b9cb5 plus a merge of main (reviewer.ts harvest change and its test come from the base, not this task). The task's own diff is unchanged: OverviewTab.tsx bar and two register tests. Ran lint, format:check, typecheck, pnpm test (794 pass, 0 fail), build:check and the mod tests on a copy (33 pass, 0 fail); all green, git status clean.
- 2026-12-06 15:43 review approved (round 1), merging
- 2026-12-06 15:43 PR https://github.com/assisrafael/agentic-software-factory/pull/237 labeled approved
- 2026-12-06 15:43 PR https://github.com/assisrafael/agentic-software-factory/pull/237 (approved) merged into main on GitHub
- 2026-12-06 15:43 done: PR merged by the dispatcher
- 2026-12-06 15:43 removed worktree <worktree>

## Result

Added a full-width bar at the top of the Overview tab (OverviewTab.tsx): green filled part = done / counts.total (which already excludes cancelled), label '41% done' at the right; no tasks -> empty bar and '0% done'. Drawn with block characters (not the host Progress element, to keep the label inline and match ProjectsTab). Kept the existing stage bar below. Two tests added in register.test.tsx; mod tests via claude plugin test on a copy: 33 pass, 0 fail.

## Review

### Round 1 (2026-12-06 15:37) - reviewer run 82b329fa

- **nit** `packages/sf/hooks/OverviewTab.tsx:52` The Overview tab now has two bars: the new green 'N% done' bar and the existing stage bar with 'done/total' just below it. They say overlapping things. Not wrong, and the task asks only for the new bar, but the existing one could be folded in later.

- **info** `packages/sf/hooks/OverviewTab.tsx:34` The percentage uses the view's counts, which cover only open work (tasks of active, paused, draft or planning projects, plus ad hoc tasks). Tasks of closed projects are not in the number. That is the existing definition the notes point to and fits 'non-cancelled' for what the sidebar shows, so no change is needed.

- **info** `packages/sf/hooks/register.test.tsx:185` Both new tests only check the label text (33% done, 0% done), not the filled width. Enough for the criteria, since the block-character fill is a simple function of the same ratio.

**Verdict: approved** (e5b9cb5)

### Round 2 (2026-12-06 15:43) - reviewer run 0f2ca5bd

**Verdict: approved** (ec1ab6f)
