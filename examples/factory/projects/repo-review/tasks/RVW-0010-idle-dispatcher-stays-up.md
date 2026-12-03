---
status: todo
repo: .
depends_on: []
touches: [packages/sf/src/dispatch.ts, packages/core/src/config/, packages/sf/config.example.yml, packages/sf/commands/task/add.md, packages/sf/commands/project/resume.md, packages/sf/README.md, packages/sf/test/]
---

# The dispatcher stays up when nothing is left to do

## Goal
Adding a task later starts it without someone restarting the dispatcher: an idle dispatcher keeps running until it is stopped.

## Details
Review finding: `run` exits as soon as no task is `todo`, `doing` or `review` ("no todo, doing or review tasks left; exiting"). After that `/sf:task:add` and `/sf:project:resume` print that the task starts at once, but nothing is running. An idle dispatcher costs no tokens (only agents spend tokens; a pass is deterministic and does almost nothing without open tasks, and the sleep is event-driven), so there is no reason to exit by default.

- **Default:** the loop keeps running with no open task, sleeping event-driven, until `stop` or the stop file. Remove the "exiting" message for the idle case.
- **Opt-in for one-shot runs:** new setting `dispatcher.exit_when_idle` (default `false`) in config and `config.example.yml`; with `true` the dispatcher exits when nothing is left, as it does today (for smoke tests and CI).
- **Idle cost check:** with no open task a pass makes no `git` or `gh` calls; add a test or a note in the README that shows it.
- **Commands:** `/sf:task:add` and `/sf:project:resume` (and their command files) say when the dispatcher is not running, and suggest `/sf:dispatcher:start`.
- **Docs:** `packages/sf/README.md` (the dispatcher section) states that it stays up when idle.

## Acceptance criteria
- A test shows the loop stays alive with no open task by default, and exits when `exit_when_idle: true`.
- A test or the README confirms that an idle pass makes no `git` or `gh` calls.
- The two commands' texts mention the stopped dispatcher.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.
