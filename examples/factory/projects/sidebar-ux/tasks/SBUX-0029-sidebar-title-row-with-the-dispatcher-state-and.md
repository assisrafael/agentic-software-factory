---
status: done
repo: .
depends_on: []
touches: [packages/sf/hooks/register.tsx, packages/sf/hooks/register.test.tsx]
started: 2026-12-06 15:31
updated: 2026-12-06 15:34
branch: task/SBUX-0029-sidebar-title-row-with-the-dispatcher-state-and
base_sha: 03583b3c0f9c6d43c4aac6aa355a201e7658a50c
pr: https://github.com/assisrafael/agentic-software-factory/pull/236
ci_state: green
review_verdict: approved
reviewed_sha: 3d3adb39410f366af33a8260d423129acf24b33a
done_via: merged_by_dispatcher
---

# Sidebar: title row with the dispatcher state and a hide button

## Goal
The top of the sidebar says in one line which factory it shows and whether the dispatcher is running, and a person can hide the sidebar from there.

## Details
- One title row: the factory name, the dispatcher state with its colour dot (running, paused, stopped) and how long ago it last reported, and a `[ hide ]` button at the right edge.
- `[ hide ]` closes the sidebar. The `/sf-dispatcher-sidebar` command opens it again.
- Out of scope: the Start, Pause and Stop buttons, which keep working as they do today.

## Acceptance criteria
- The first row of the sidebar shows the factory name, the state with its dot and the time since the last report, and `[ hide ]` at the right edge.
- Clicking `[ hide ]` closes the sidebar; `/sf-dispatcher-sidebar` brings it back with the same tab selected.
- The state and the time update at the sidebar's normal refresh.

## Implementation notes
The top of the Pane render in `hooks/register.tsx` (the `factory ● running hb Ns` line). Closing is `$.ui.close({ id: PANE })` and must clear the open flag the toggle command uses. Run the mod's tests with `claude plugin test` on a copy holding only `.claude-plugin`, `hooks` and `types` (the host runs every test file under a folder; see the Sidebar mod tests step in `.github/workflows/ci.yml`). A render that the host rejects shows as an empty sidebar and in that run as `ui.render hook was skipped`: `Button` takes `plain` only as `true` or absent, the text field is `Input` (`onInput`), and command names allow letters, digits, `_` and `-` only.

## Log

- 2026-12-06 15:31 dispatcher started builder in <worktree>
- 2026-12-06 15:31 dispatcher pushed task/SBUX-0029-sidebar-title-row-with-the-dispatcher-state-and and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/236
- 2026-12-06 15:34 dispatcher started reviewer for 3d3adb3
- 2026-12-06 15:34 Reviewed the diff (2 files). Title row, state dot, heartbeat age and plain [ hide ] button are present; hidePane clears paneOpen so the toggle reopens the pane. The tab lives in the view atom, so it persists. CI green; no checks re-run.
- 2026-12-06 15:34 review approved (round 1), merging
- 2026-12-06 15:34 PR https://github.com/assisrafael/agentic-software-factory/pull/236 labeled approved
- 2026-12-06 15:34 PR https://github.com/assisrafael/agentic-software-factory/pull/236 (approved) merged into main on GitHub
- 2026-12-06 15:34 done: PR merged by the dispatcher
- 2026-12-06 15:34 removed worktree <worktree>

## Result

Sidebar first row is now: factory folder name, state dot (running/paused/stopped), 'hb Ns', and a plain '[ hide ]' button at the right edge. [ hide ] closes the pane and clears the open flag, so /sf-dispatcher-sidebar reopens it (tab lives in the view atom, so it persists). Added a mod test for it. Checks: typecheck, lint, format:check, build:check, claude plugin test on a trimmed copy (31 pass). dist unchanged (hooks aren't bundled).

## Review

### Round 1 (2026-12-06 15:34) - reviewer run b05453ec

- **nit** `packages/sf/hooks/register.test.tsx:185` The new test checks the close but not the reopen: the second half of the acceptance criterion (/sf-dispatcher-sidebar reopens it) is untested. Optional follow-up: run the command after the press and assert an open.

- **nit** `packages/sf/hooks/register.tsx:506` The toggle command still has its own inline close (paneOpen=false + ui.close). It could call the new hidePane() helper to avoid the duplicate.

**Verdict: approved** (3d3adb3)
