---
status: todo
repo: .
depends_on: []
touches: [packages/sf/src/human.ts, packages/sf/src/pass.ts, packages/sf/src/view.ts, packages/sf/README.md, packages/sf/test/]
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
