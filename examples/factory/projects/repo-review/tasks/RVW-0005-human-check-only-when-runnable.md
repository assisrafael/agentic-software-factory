---
status: done
repo: .
depends_on: []
touches: [packages/sf/src/human.ts, packages/sf/src/pass.ts, packages/sf/src/view.ts, packages/sf/README.md, packages/sf/test/]
started: 2026-12-03 17:24
updated: 2026-12-03 17:27
pr: https://github.com/assisrafael/agentic-software-factory/pull/79
branch: task/RVW-0005-human-check-only-when-runnable
base_sha: 6924077b345b9a92c4cb507b30bfe2bc386d14ff
ci_state: green
review_verdict: approved
reviewed_sha: f8938ac4259739a914a44d0666a4f9bb935b1940
---

# A human task's check: runs only for a task of an active project

## Goal
No `check:` command written by the planner executes before a person has reviewed the plan.

## Details
Review finding: `collectHumanChecks` in `src/human.ts` runs the `check:` of every `todo` human task whose dependencies are done and never calls `runnable(t)`. The planner (an LLM) writes those commands and leaves the project `paused` precisely so a person reviews the tasks, yet a check with no dependencies runs on the next pass, with `/bin/sh -c`, the dispatcher's `HOME` (so `gh` credentials) and no sandbox.

- Skip a task whose project is not `active` (use `runnable`); log one `say` line saying the check waits for the project.
- Show the command in `status`/the sidebar for a human task (the person approving the project should see it).
- Document in the README ("Human tasks") that a check is shell code that runs unattended and must be read before `project resume`.

## Acceptance criteria
- A test with a paused project: the check does not run and the task stays `todo`; after the project is `active` it runs.
- `status` shows the `check:` command of an open human task.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.

## Log

- 2026-12-03 17:24 dispatcher started builder in <worktree>
- 2026-12-03 17:40 implemented, PR opened; assumption: the check command is shown for any ready human task, paused project included
- 2026-12-03 17:26 dispatcher started reviewer for f8938ac
- 2026-12-03 17:27 review approved (round 1), waiting for your merge
- 2026-12-03 17:27 PR https://github.com/assisrafael/agentic-software-factory/pull/79 labeled approved
- 2026-12-03 17:27 PR https://github.com/assisrafael/agentic-software-factory/pull/79 (approved) merged into main on GitHub
- 2026-12-03 17:27 done: PR merged by the dispatcher
- 2026-12-03 17:27 removed worktree <worktree>

## Review

### Round 1 (2026-12-03 17:26) - approved

Checks run on tip f8938ac: `pnpm lint`, `format:check`, `typecheck`, `test` (299 pass, 0 fail), `build:check` and `smoke` all pass; `dist/` is current and `git status` is clean. No mode changes in `git diff --summary`.

Acceptance criteria met:
- Paused project: `collectHumanChecks` (`packages/sf/src/human.ts:91`) skips the task via `runnable(t)` and logs one `say` line for all waiting tasks. The new test (`packages/sf/test/human.test.ts`) shows the marker is not created and the task stays `todo`. After the project is `active`, the check runs and the task is `done`.
- The `check:` command is shown for an open human task in the attention line (`packages/sf/src/view.ts:254`), which feeds both the sidebar and `status`. `view.test.ts` is updated.
- README "Human tasks" documents that the check is unattended shell code and must be read before `project resume`.

Findings:
- nit: `packages/sf/test/human.test.ts` (new test): the assertion `/P-0040-paused.*active|waits for its project/` accepts either alternative, so it is looser than it needs to be. Match the actual message (`/human check waits for its project to be active: P-0040-paused/`).
- nit: `packages/sf/src/view.ts:254`: the command is shown for any ready human task, including one in a paused project. This is the stated assumption in the Log and is what the task asks for (the person approving should see it). The test covers an active project only; a paused-project view assertion would pin it.
