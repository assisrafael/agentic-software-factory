---
status: todo
repo: .
depends_on: [RVW-0014]
touches: [packages/sf/src/agents/planner.ts, packages/sf/src/agent-cli.ts, packages/sf/build.mjs, packages/core/src/tasks/, packages/sf/README.md, packages/sf/test/]
---

# Planner CLI: tasks are created through a validated `task add`

## Goal
The planner creates task files only through `sf-planner task add`, which checks every task against the rules and writes only inside the planner's own project.

## Details
Today the planner writes task files directly with its file tools; the dispatcher validates them afterwards (wrong name, status other than `todo`) and the prompt only states that existing tasks must not be edited. This moves the rules into a command (library of RVW-0014).

- **Verbs:** `task add` (title, optional `repo`, `depends_on`, `touches`, and the Goal, Details and Acceptance criteria text from flags or stdin) and `log`.
- **Checks:** the file name is built by the CLI (`<ID>-NNNN-<slug>.md`, numbering continues from the project's highest number, also for a `## Change` section); `status` is always `todo`; `repo` is a name under `.repos/` or `.`, never an absolute path; every `depends_on` entry resolves to an existing or already added task of this project (or another project's task by name) and does not create a cycle; the three sections are present and not empty; no `## Log`, `## Result` or `## Review`.
- **Scope:** the project comes from `FACTORY_TASK`/the run's project binding, not from an argument; the CLI cannot create a file elsewhere, and it has no verb that edits or deletes an existing task or `project.md`.
- **Dispatcher:** the post-run check counts the files the CLI added (from the journal or the folder) and keeps its current rules as a backstop; the prompt is rewritten to use the CLI and drops the file-format paragraph that the CLI now enforces.
- **Reuse:** the checks live in core as a function (`validateNewTask`), so `/sf:task:add` and a later `lint` command (KGR-0004) use the same code.

## Acceptance criteria
- Tests: a valid task is written with the next number; a bad `depends_on`, a cycle, an absolute `repo`, an empty section, a status other than `todo` and a path outside the project are each refused with a clear message and no file written; a planner run with a fake CLI produces a project's tasks the same way as before; a `## Change` run continues the numbering and cannot touch existing tasks.
- `/sf:task:add` still produces the same files (it shares `validateNewTask`).
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.
