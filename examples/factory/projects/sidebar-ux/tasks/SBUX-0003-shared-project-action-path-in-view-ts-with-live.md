---
status: done
repo: .
depends_on: [SBUX-0001-dispatcher-buttons-without-keys-and-a-toggle-for, SBUX-0002-compact-log-lines-in-the-sidebar-task-id-time-or]
touches: [packages/sf/src/view.ts, packages/sf/test/view-actions.test.ts]
started: 2026-12-05 17:17
updated: 2026-12-05 17:26
branch: task/SBUX-0003-shared-project-action-path-in-view-ts-with-live
base_sha: c9638b878ee41da4e2a48dd75186156ec2f08902
pr: https://github.com/assisrafael/agentic-software-factory/pull/175
ci_seen: 42c47bec26b9e8826f0a9cae18a700e77fe40f8e
ci_state: green
review_verdict: approved
reviewed_sha: 42c47bec26b9e8826f0a9cae18a700e77fe40f8e
done_via: merged_by_dispatcher
---

# Project actions: which apply to a project, and running them

## Goal
Approve, resume, pause and close are available for a project from the project details overlay, the same way retry and cancel are for a task. This task makes the actions work; SBUX-0004 adds their buttons to the overlay.

## Details
- For each project the sidebar's data says which actions apply to its status: a draft or planning project can be approved, an active one paused or closed, a paused one resumed or closed.
- Running an action does exactly what typing the matching `project` command does, and shows the command's answer. When the command refuses (for example approve with open questions), the refusal is shown as it is. An action is also refused while an agent is working on the project.
- No LLM is involved, and nothing is added to the project row or the projects table.

## Acceptance criteria
- A project in each status offers exactly the actions listed above.
- Running an action changes the project like the command does; a refusal from the command, or a live agent, leaves the project unchanged and is reported.
- All repo checks pass.

## Log

- 2026-12-05 17:17 dispatcher started builder in <worktree>
- 2026-12-05 17:23 decision: Exposed applicable actions as projectActions on projectDetail (not on the project row or table); 'close' runs doneProject; live-agent check covers the project's planner and its tasks' agents.
- 2026-12-05 17:23 dispatcher pushed task/SBUX-0003-shared-project-action-path-in-view-ts-with-live and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/175
- 2026-12-05 17:25 dispatcher started reviewer for 42c47be
- 2026-12-05 17:25 review approved (round 1), merging
- 2026-12-05 17:25 PR https://github.com/assisrafael/agentic-software-factory/pull/175 labeled approved
- 2026-12-05 17:26 PR https://github.com/assisrafael/agentic-software-factory/pull/175 (approved) merged into main on GitHub
- 2026-12-05 17:26 done: PR merged by the dispatcher
- 2026-12-05 17:26 removed worktree <worktree>

## Result

Added projectActionsOf, projectAction (approve/pause/resume/close, same functions as the project commands, refused while a planner or task agent is live, refusals returned as messages) and a 'project-action' CLI verb in view.ts; projectDetail now reports projectActions per status. Tests in view-actions.test.ts. typecheck, lint, and full pnpm test (669) pass.

## Review

### Round 1 (2026-12-05 17:25) - reviewer run d9d16a3a

- **nit** `packages/sf/src/view.ts:531` PROJECT_ACTIONS (and the verb list in projectAction) duplicate the set projectActionsOf can return; fine at this size, but projectAction could also check the action against projectActionsOf(p) to refuse before calling the command. Not needed: the commands refuse themselves, as the Details say.

- **info** Verified: actions per status match the Details (draft/planning: approve; active: pause, close; paused: resume, close; done: none); actions call the same functions as dispatch.ts's project commands ('close' = doneProject); refusals and live-agent refusal return messages and leave the project unchanged; nothing added to project row/table; no new blocking commands; view-actions tests pass (8/8); dist changes are the hook's rebuild.

**Verdict: approved** (42c47be)
