---
status: done
priority: medium
repo: .
depends_on: []
overlap: off
touches: [packages/sf/src/view.ts, packages/sf/hooks/register.tsx, packages/sf/hooks/register.test.tsx, packages/sf/test/]
started: 2026-12-05 10:42
updated: 2026-12-05 15:02
branch: task/T00001-sidebar-overall-progress-bar-ignores-closed-proj
base_sha: 8d666de12fba54d2da0ff9a2dee080fe408ad6a3
pr: https://github.com/assisrafael/agentic-software-factory/pull/162
ci_seen: 8d19c0ccbf324b1093a2fe83a476152d2b2e74e9
ci_state: green
review_verdict: approved
reviewed_sha: 36eff8c5cb61c706a7d774940829339114a8f27d
conflict_round: 3
done_via: merged_by_dispatcher
---

# Sidebar overall progress bar ignores closed projects

## Goal
The bar at the top of the sidebar (and `watch.mjs`) counts only open work: tasks of projects that are not `done` or `cancelled`, plus ad hoc tasks. Today it counts every task ever created (about 200 of 207 done), so it sits near 100% and barely moves.

## Details
`v.counts` is built in `packages/sf/src/view.ts` and drawn at `packages/sf/hooks/register.tsx:488-498` and `:545-550`; the counts line below it (`doing`, `review`, `blocked`, `todo`) uses the same figures.
- Compute the bar's counts from tasks whose project status is `active`, `paused`, `draft` or `planning`, plus ad hoc tasks. Tasks of a `done` or `cancelled` project are left out, including their finished tasks.
- Keep the ad hoc tasks that are done in the figure, as the projects table does for a project with unfinished work. Once nothing is open, the bar shows the empty state ("0/0", no bar), not 100%.
- The counts line under the bar uses the same open-work figures. The `done/total` label shows them.
- The projects table is unchanged. Apply the same rule in `watch.mjs` (the dashboard reads `view.mjs json`).
- Document the rule in the README where the bar is described.

## Acceptance criteria
- Tests: with a done project, an active project and ad hoc tasks, the counts include only the active project and the ad hoc tasks; with only closed projects, the counts are empty.
- The sidebar bar for this factory no longer shows 200 done from closed projects. All repo checks pass and `dist/` is rebuilt.

## Log

- 2026-12-05 10:42 dispatcher started builder in <worktree>
- 2026-12-05 11:02 dispatcher pushed task/T00001-sidebar-overall-progress-bar-ignores-closed-proj and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/162
- 2026-12-05 11:04 dispatcher started reviewer for c103881
- 2026-12-05 11:04 Reviewed diff: view.ts open-work filter (active/paused/draft/planning + ad hoc), builders kept on all rows (running agents), 0/0 empty state in register.tsx and watch.ts, README updated, dist rebuilt, projects table unchanged. New test test/view-open-counts.test.ts passes (2/2) and covers both acceptance cases. No stray files.
- 2026-12-05 11:05 review approved (round 1), merging
- 2026-12-05 11:05 PR https://github.com/assisrafael/agentic-software-factory/pull/162 labeled approved
- 2026-12-05 11:05 PR https://github.com/assisrafael/agentic-software-factory/pull/162 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-05 11:05 merging the base branch conflicted in packages/sf/dist/.src-hash; started a resolver (round 1 of 5)
- 2026-12-05 11:14 Only conflict was generated packages/sf/dist/.src-hash: took ours, regenerated with pnpm build, added dist. Typecheck, lint, 639 tests and build:check pass.
- 2026-12-05 11:24 conflicts resolved at ca10635; the new tip gets a new review
- 2026-12-05 11:24 pushed task/T00001-sidebar-overall-progress-bar-ignores-closed-proj to PR https://github.com/assisrafael/agentic-software-factory/pull/162
- 2026-12-05 11:24 pushed task/T00001-sidebar-overall-progress-bar-ignores-closed-proj: GitHub had c103881, the tip is ca10635
- 2026-12-05 11:33 dispatcher started reviewer for ca10635
- 2026-12-05 11:33 Round 2: the only change since the round 1 approval is the merge of origin/main (ca10635), whose one conflict was the generated dist/.src-hash. The task diff (view.ts, register.tsx, watch.ts, README, test/view-open-counts.test.ts, dist) is unchanged. Both acceptance cases are covered by the test, and the merged-in changes are other tasks' commits. CI is green.
- 2026-12-05 11:33 review approved (round 1), merging
- 2026-12-05 11:33 PR https://github.com/assisrafael/agentic-software-factory/pull/162 labeled approved
- 2026-12-05 11:33 PR https://github.com/assisrafael/agentic-software-factory/pull/162 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-05 11:33 merging the base branch conflicted in packages/sf/dist/.src-hash; started a resolver (round 2 of 5)
- 2026-12-05 11:45 Only conflict was generated packages/sf/dist/.src-hash: took ours, ran pnpm build, added dist. Typecheck, lint and tests (639) pass.
- 2026-12-05 11:52 conflicts resolved at 8d19c0c; the new tip gets a new review
- 2026-12-05 11:52 pushed task/T00001-sidebar-overall-progress-bar-ignores-closed-proj to PR https://github.com/assisrafael/agentic-software-factory/pull/162
- 2026-12-05 11:52 pushed task/T00001-sidebar-overall-progress-bar-ignores-closed-proj: GitHub had ca10635, the tip is 8d19c0c
- 2026-12-05 14:51 dispatcher started reviewer for 8d19c0c
- 2026-12-05 14:51 Round 3: the task's own files (view.ts, register.tsx, watch.ts, README bar paragraph, test/view-open-counts.test.ts) are identical to the round 1 and 2 approvals (diff c103881..HEAD empty for them); the tip only merges origin/main (other tasks' changes) and regenerates dist. Both acceptance cases are covered by the test. CI is green on this tip.
- 2026-12-05 14:51 review approved (round 1), merging
- 2026-12-05 14:51 PR https://github.com/assisrafael/agentic-software-factory/pull/162 labeled approved
- 2026-12-05 14:51 PR https://github.com/assisrafael/agentic-software-factory/pull/162 is conflicting (GitHub says so); merging origin/main into the branch
- 2026-12-05 14:51 merging the base branch conflicted in packages/sf/dist/.src-hash; started a resolver (round 3 of 5)
- 2026-12-05 14:59 Only conflict was generated packages/sf/dist/.src-hash: took ours, ran pnpm build to regenerate dist, added it. Typecheck, lint and tests (640) pass; merge committed.
- 2026-12-05 14:59 conflicts resolved at 36eff8c; the new tip gets a new review
- 2026-12-05 14:59 pushed task/T00001-sidebar-overall-progress-bar-ignores-closed-proj to PR https://github.com/assisrafael/agentic-software-factory/pull/162
- 2026-12-05 14:59 pushed task/T00001-sidebar-overall-progress-bar-ignores-closed-proj: GitHub had 8d19c0c, the tip is 36eff8c
- 2026-12-05 15:01 dispatcher started reviewer for 36eff8c
- 2026-12-05 15:01 Round 4: the task's own files (view.ts, register.tsx, watch.ts, README bar paragraph, test/view-open-counts.test.ts) are unchanged since the earlier approvals; the tip only merges origin/main (other tasks' changes) and regenerates dist. Both acceptance cases are covered by the test. CI is green on this tip.
- 2026-12-05 15:01 review approved (round 1), merging
- 2026-12-05 15:01 PR https://github.com/assisrafael/agentic-software-factory/pull/162 labeled approved
- 2026-12-05 15:02 PR https://github.com/assisrafael/agentic-software-factory/pull/162 (approved) merged into main on GitHub
- 2026-12-05 15:02 done: PR merged by the dispatcher
- 2026-12-05 15:02 removed worktree <worktree>

## Result

Overall bar/counts in view.ts now count only tasks of active/paused/draft/planning projects plus ad hoc tasks (done ones included); closed projects' tasks are left out. With nothing open, sidebar and watch show 0/0 with no bar. Projects table unchanged. README updated, dist rebuilt, new test test/view-open-counts.test.ts. typecheck, lint, format:check, test (637 pass), build:check and smoke pass.

## Review

### Round 1 (2026-12-05 11:04) - reviewer run 30771887

- **nit** `packages/sf/hooks/register.tsx:719` The collapsed finished-tasks line ('done N · took X', also watch.ts:172) now takes N from the open-only c.done, but v.doneSeconds (view.ts:470) still sums all done rows, and pressing 'd' lists done tasks of closed projects too. The N and the time can disagree, and the line disappears when only closed projects have finished tasks, although 'd' would show them. Consider counting that line from all rows (or restricting doneSeconds to open rows) so the line matches the list it collapses. Not blocking: the task only requires the bar, label and counts line to use open-work figures.

**Verdict: approved** (c103881)

### Round 2 (2026-12-05 11:33) - reviewer run 1362a8c6

- **nit** `packages/sf/hooks/register.tsx:719` Carried over from round 1, still open: the collapsed finished-tasks line ('done N · took X', also watch.ts) takes N from the open-only c.done, while v.doneSeconds and the 'd' list still cover finished tasks of closed projects. N and the time can disagree, and the line disappears when only closed projects have finished tasks. Not blocking: the task only requires the bar, label and counts line to use open-work figures.

**Verdict: approved** (ca10635)

### Round 3 (2026-12-05 14:51) - reviewer run 9bd4727a

- **nit** `packages/sf/hooks/register.tsx:719` Carried over from rounds 1 and 2, still open: the collapsed finished-tasks line ('done N · took X', also in watch.ts) takes N from the open-only c.done, while v.doneSeconds and the 'd' list still cover finished tasks of closed projects, so N and the time can disagree and the line disappears when only closed projects have finished tasks. Not blocking: the task only requires the bar, label and counts line to use open-work figures.

**Verdict: approved** (8d19c0c)

### Round 4 (2026-12-05 15:01) - reviewer run 87ef68e6

- **nit** `packages/sf/hooks/register.tsx:719` Carried over from rounds 1-3, still open: the collapsed finished-tasks line ('done N · took X', also in watch.ts) takes N from the open-only c.done, while v.doneSeconds and the 'd' list still cover finished tasks of closed projects, so N and the time can disagree. Not blocking: the task only requires the bar, label and counts line to use open-work figures.

**Verdict: approved** (36eff8c)
