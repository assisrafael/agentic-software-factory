---
status: done
repo: .
depends_on: [SBUX-0003]
touches: [packages/sf/src/view.ts, packages/sf/test/view-actions.test.ts]
started: 2026-12-05 17:26
updated: 2026-12-05 17:36
branch: task/SBUX-0008-add-task-action-in-view-ts-calling-task-add
base_sha: aae22ee1a977684d9a919578de56c4bfafd22d42
pr: https://github.com/assisrafael/agentic-software-factory/pull/178
ci_state: green
review_verdict: approved
reviewed_sha: 7dd38f7b16e9d90632dbfb936a10267356062cfe
done_via: merged_by_dispatcher
---

# Add-task action in view.ts calling task add

## Goal
view.ts can add a task by running the same task add command a person would type.

## Details
Add an addTask action taking title, description, project or ad hoc, overlap, merge and priority as supported by task add (FHD-0038 made it accept overlap and merge and refuse unknown keys). Pass the CLI refusal through. Validate input so it cannot inject flags. No LLM call.

## Acceptance criteria
Tests: a minimal and a full call build the expected task add arguments; an unknown project or empty title is refused with the command's message; values starting with -- are passed as values, not flags.

## Log

- 2026-12-05 17:26 dispatcher started builder in <worktree>
- 2026-12-05 17:33 dispatcher pushed task/SBUX-0008-add-task-action-in-view-ts-calling-task-add and recorded the pull request https://github.com/assisrafael/agentic-software-factory/pull/178
- 2026-12-05 17:35 dispatcher started reviewer for 7dd38f7
- 2026-12-05 17:36 Reviewed diff: addTask/addTaskArgs call the existing taskAdd (no new blocking command, no LLM); every value is one --key=value arg and only fixed keys are emitted, so values starting with -- and unknown keys cannot become flags. Tests cover minimal/full args, unknown project, empty title and -- values. dist/ changes are the expected hook rebuild. No mode changes, no scope creep.
- 2026-12-05 17:36 review approved (round 1), merging
- 2026-12-05 17:36 PR https://github.com/assisrafael/agentic-software-factory/pull/178 labeled approved
- 2026-12-05 17:36 PR https://github.com/assisrafael/agentic-software-factory/pull/178 (approved) merged into main on GitHub
- 2026-12-05 17:36 done: PR merged by the dispatcher
- 2026-12-05 17:36 removed worktree <worktree>

## Result

Added addTask(input) and addTaskArgs in packages/sf/src/view.ts, plus a 'view add-task <json>' CLI command. It calls the existing taskAdd (no LLM). Each value is passed as one --key=value argument, so a value starting with -- is read as a value and never as a flag. Project or ad hoc, overlap, merge and priority are supported. Refusals such as 'no project "x"' or 'title is empty' are returned as the message. Tests in test/view-actions.test.ts cover minimal and full argument building, unknown project, empty title and -- values. typecheck, lint and tests pass; the earlier stamp test failure was stale dist, rebuilt and committed.

## Review

### Round 1 (2026-12-05 17:36) - reviewer run c84aa0ff

- **nit** `packages/sf/src/view.ts:889` CLI 'view add-task' with invalid JSON falls back to {} and answers an unrelated refusal (empty title) instead of saying the JSON is invalid; the '/* refused below */' comment is misleading. Return an explicit 'add-task needs a JSON object' message instead.

**Verdict: approved** (7dd38f7)
