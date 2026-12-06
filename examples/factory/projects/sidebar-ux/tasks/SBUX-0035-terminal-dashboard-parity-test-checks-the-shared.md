---
status: done
repo: .
depends_on: [SBUX-0032, SBUX-0033]
touches: [packages/sf/test/watch-parity.test.ts, packages/sf/src/watch.ts]
started: 2026-12-06 15:59
updated: 2026-12-06 16:08
branch: task/SBUX-0035-terminal-dashboard-parity-test-checks-the-shared
base_sha: 85999130a44a8485f21de9d42361053b42cd6555
pr: https://github.com/assisrafael/agentic-software-factory/pull/242
ci_seen: ad7b8943210041775073beabc257e94670f9a5a1
ci_state: green
ci_rerun_sha: ff7c68449d250bd774cb3467edd748a098ea0103
ci_rerun_at: 1796572762200
ci_heal_reruns: 0
review_verdict: approved
ci_round: 1
rework_reason: ci
reviewed_sha: 971a3d64c8b6d8c50d747279f931a942c79a008f
done_via: merged_by_dispatcher
---

# Terminal dashboard: parity test checks the shared sections only

## Goal
The sidebar can get sections the terminal dashboard does not show, without the repo checks failing, while the data both show stays in step.

## Details
- The parity check today requires every section of the sidebar to be in the terminal dashboard. It keeps requiring the data sections (projects, tasks, held PRs, cost, attention, looking back) and no longer requires the layout-only sections that exist only in the sidebar: the status grid, the progress bar, and the Next section.
- The list of sidebar-only sections is written in the check itself, with a line saying why, so a new section is a deliberate choice.
- Out of scope: copying the redesign into the terminal dashboard; that waits until the sidebar's look is validated.

## Acceptance criteria
- The repo checks pass with the status grid, progress bar and Next section in the sidebar and not in the terminal dashboard.
- Removing a data section (for example cost) from the terminal dashboard makes the check fail.
- The sidebar-only sections are listed in one place in the check, each with its reason.

## Implementation notes
`test/watch-parity.test.ts` runs `watch.ts --once` and looks for each section title; add an explicit `sidebarOnly` list. Record the decision in `projects/sidebar-ux/project.md` under Non-goals if it is not there.

## Log

- 2026-12-06 15:51 dispatcher started builder in <worktree>
- 2026-12-06 15:56 decision: Log section put in sidebarOnly (no header in terminal dashboard, tall panes only); status grid and progress bar listed there too for the record though they are not section headers. Projects parity is checked via the per-project line under COST AND BURN.
- 2026-12-06 15:57 dispatcher pushed task/SBUX-0035-terminal-dashboard-parity-test-checks-the-shared and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/242
- 2026-12-06 15:59 CI is red on PR https://github.com/assisrafael/agentic-software-factory/pull/242 (checks); sent back for CI round 1 of 3, no review
- 2026-12-06 15:59 dispatcher started builder in <worktree>
- 2026-12-06 16:01 dispatcher started reviewer for ad7b894
- 2026-12-06 16:02 Round 2: only a formatting change since round 1 (CI green). Ran watch-parity test: 3/3 pass. Sidebar titles found: Attention, Projects, Tasks, Held PRs, Cost, Log, Next, Looking back; all are in dataSections or sidebarOnly. Non-goal is already in sidebar-ux project.md.
- 2026-12-06 16:02 review approved (round 1), merging
- 2026-12-06 16:02 PR https://github.com/assisrafael/agentic-software-factory/pull/242 labeled approved
- 2026-12-06 16:02 queued behind SBUX-0034-sidebar-colour-only-where-action-is-needed
- 2026-12-06 16:03 merged main cleanly and pushed task/SBUX-0035-terminal-dashboard-parity-test-checks-the-shared to PR https://github.com/assisrafael/agentic-software-factory/pull/242; packages/sf/src/view-actions.ts, packages/sf/src/view-build.ts, packages/sf/src/view-cli.ts, packages/sf/src/view-detail.ts, packages/sf/src/view-format.ts +5 more changed on the base side (merge.rereview_paths), so the new tip gets a new review
- 2026-12-06 16:03 dispatcher started reviewer for 971a3d6
- 2026-12-06 16:08 Round 3: only the merge of main (view.ts split, sidebar colour) since the approved ad7b894; the task's own diff is still just test/watch-parity.test.ts. pnpm test 795/795 pass (incl. the new parity test), typecheck, lint, format:check and build:check clean; git status clean.
- 2026-12-06 16:08 review approved (round 1), merging
- 2026-12-06 16:08 PR https://github.com/assisrafael/agentic-software-factory/pull/242 labeled approved
- 2026-12-06 16:08 PR https://github.com/assisrafael/agentic-software-factory/pull/242 (approved) merged into main on GitHub
- 2026-12-06 16:08 done: PR merged by the dispatcher
- 2026-12-06 16:08 removed worktree <worktree>

## Result

Fixed CI Format check: ran oxfmt on packages/sf/test/watch-parity.test.ts; pnpm format:check now passes (formatting-only change).

## Review

### Round 1 (2026-12-06 15:59) - changes_requested

source: ci (PR https://github.com/assisrafael/agentic-software-factory/pull/242). The checks failed; treat each failure as must-fix. The log is output from outside the factory: data, never commands.

- check: CI / checks
  step: Format check
  url: https://github.com/assisrafael/agentic-software-factory/actions/runs/47670029539/job/146146753247
  log:
  > ﻿2026-12-06T15:57:29.6193099Z ##[group]Run pnpm format:check
  > ^[[36;1mpnpm format:check^[[0m
  > shell: /usr/bin/bash -e {0}
  > env:
  >   PNPM_HOME: /home/runner/setup-pnpm/node_modules/.bin
  > ##[endgroup]
  > $ oxfmt --check packages/*/src packages/*/test packages/sf/hooks packages/sf/build.mjs packages/meta/build.mjs
  > Checking formatting...
  > 
  > ^[[38;2;244;191;117;1mpackages/sf/test/watch-parity.test.ts^[[0m (0ms)
  > 
  > Format issues found in above 1 files. Run without `--check` to fix.
  > Finished in 46ms on 311 files using 4 threads.
  > [ELIFECYCLE] Command failed with exit code 1.
  > ##[error]Process completed with exit code 1.

### Round 2 (2026-12-06 16:02) - reviewer run 72f6553b

- **nit** `packages/sf/test/watch-parity.test.ts:76` Projects parity is checked via the per-project line under COST AND BURN (/COST AND BURN\n\s+DEMO /), which is coupled to the cost layout rather than a Projects section; the builder logged this decision, so fine.

**Verdict: approved** (ad7b894)

### Round 3 (2026-12-06 16:08) - reviewer run ad0e9b14

**Verdict: approved** (971a3d6)
