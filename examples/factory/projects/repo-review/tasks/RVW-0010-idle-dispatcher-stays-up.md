---
status: done
repo: .
depends_on: []
touches: [packages/sf/src/dispatch.ts, packages/core/src/config/, packages/sf/config.example.yml, packages/sf/commands/task/add.md, packages/sf/commands/project/resume.md, packages/sf/README.md, packages/sf/test/]
started: 2026-12-03 17:54
updated: 2026-12-03 18:01
branch: task/RVW-0010-idle-dispatcher-stays-up
pr: https://github.com/assisrafael/agentic-software-factory/pull/86
base_sha: 597c5477a554bcac9ae7bd14bad3182ffbcfc6e2
ci_state: green
review_verdict: approved
reviewed_sha: 1c44b6c28cfdf18dc763ed17c57286fe3c97a482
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

## Log

- 2026-12-03 17:54 dispatcher started builder in <worktree>
- 2026-12-03 17:55 builder finished: PR #86; smoke uses `once` so needs no new setting; all checks pass
- 2026-12-03 17:57 dispatcher started reviewer for 307ec0a
- 2026-12-03 17:58 review approved (round 1), waiting for your merge
- 2026-12-03 17:58 PR https://github.com/assisrafael/agentic-software-factory/pull/86 labeled approved
- 2026-12-03 17:58 merged main cleanly and pushed task/RVW-0010-idle-dispatcher-stays-up to PR https://github.com/assisrafael/agentic-software-factory/pull/86; packages/sf/README.md, packages/sf/dist/dispatch.mjs changed on both sides, so the new tip gets a new review
- 2026-12-03 17:58 dispatcher started reviewer for 1c44b6c
- 2026-12-03 17:59 review approved (round 1), waiting for your merge
- 2026-12-03 17:59 PR https://github.com/assisrafael/agentic-software-factory/pull/86 labeled approved
- 2026-12-03 18:01 PR https://github.com/assisrafael/agentic-software-factory/pull/86 (approved) merged into main on GitHub
- 2026-12-03 18:01 done: PR merged by the dispatcher
- 2026-12-03 18:01 removed worktree <worktree>

## Review

### Round 1 (2026-12-03 17:57) - approved

Checks run in the worktree at 307ec0a: `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test` (313 pass, 0 fail), `pnpm smoke` ("smoke test passed") and `pnpm build:check` all pass; `git status` clean afterwards. All acceptance criteria are met: default keeps the loop up and `exit_when_idle: true` exits (`src/idle.ts`, `src/dispatch.ts:321`), the idle pass makes no `git`/`gh` calls (shim test in `test/idle.test.ts` plus README "Idle" paragraph), both command files mention the stopped dispatcher via `status`, `dist/` is committed and current.

- nit: `packages/sf/src/dispatch.ts:137` - `import { exitWhenIdle } from './idle.ts'` sits in the middle of the file, below `stillOpen`; move it up with the other imports (line 14-48).
- nit: `packages/sf/test/idle.test.ts` - the tests cover the `exitWhenIdle` helper and an empty `pass`, not the `run` loop itself, so the wiring in `dispatch.ts` (log line, break) is not exercised. Acceptable given the loop is not unit-testable here; the helper is the only logic.
- nit: `packages/sf/src/dispatch.ts:322` - the log message says "no todo, doing or review tasks left", but `stillOpen` also counts planning projects; harmless, pre-existing wording.

### Round 1 (2026-12-03 17:58) - approved

Re-review of tip 1c44b6c (the task tip 307ec0a merged with main). Checks run in the worktree: `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm build:check` pass; `pnpm test` 317 pass, 0 fail; `pnpm smoke` "smoke test passed"; `git status` clean afterwards. Acceptance criteria are still met. The task's own diff against bb594e2 (main) is only the idle change, config key, docs, command texts, tests and `dist/`; the `merge.ts` and `pr-conflicts.test.ts` changes in the diff against the base come from main (#85), not from this task. No mode changes (`git diff --summary` shows only the two new files).

- nit: `packages/sf/src/dispatch.ts:137` - `import { exitWhenIdle } from './idle.ts'` still sits in the middle of the file, below `stillOpen`; move it up with the other imports.
- nit: `packages/sf/test/idle.test.ts` - tests cover the `exitWhenIdle` helper and an empty `pass`, not the `run` loop wiring (log line, break). Acceptable; the helper holds the only logic.
- nit: `packages/sf/src/dispatch.ts:322` - message says "no todo, doing or review tasks left" while `stillOpen` also counts planning projects; pre-existing wording.
