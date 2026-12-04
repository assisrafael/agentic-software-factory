---
status: done
repo: .
depends_on: [SFM-0001]
touches: [packages/meta/src/data/factory/, packages/meta/test/data/factory/, packages/meta/test/fixtures/factory/]
started: 2026-12-03 14:02
updated: 2026-12-03 14:09
pr: https://github.com/assisrafael/agentic-software-factory/pull/69
branch: task/SFM-0003-factory-data-readers
base_sha: 3482105a6bcc4d03b76890d27f62ff749f698dde
ci_state: green
review_verdict: approved
reviewed_sha: a828d5ad08fb13f49dac96deb9021b57adc1d046
---

# Readers for events.jsonl and task files

## Goal
Typed, read-only readers that give the report commands the factory's own history: every event of `.dispatcher/events.jsonl` and every task of every project, with fixtures.

## Details
- Events: parse `.dispatcher/events.jsonl` (one JSON object per line; the shape is `FactoryEvent` in `packages/sf/src/metrics.ts`: `t`, `at`, `type`, `task`, optional `usage` with tokens, turns and models, `wall_ms`, `to`, `reason`, commits, files, added, removed). Skip and count malformed lines instead of failing; a missing file yields an empty result with a reason, not an error. Group by task and expose time ordering.
- Tasks: list tasks and projects through `@software-factory/core` (task parsing, frontmatter, locations), not by re-implementing the format. Expose status, project, repo, pr, branch, review verdict, rework and CI rounds, and the `## Review` text raw (parsing findings is out of scope here).
- Both take the factory folder as a parameter so tests use a temp folder; neither writes anything.
- Fixtures under `packages/meta/test/fixtures/factory/`: a small factory folder with several projects and tasks in different states, and an `events.jsonl` with builder and reviewer runs, rework, conflicts, a blocked task and one malformed line. Later report tasks reuse them; keep them readable.
- Do not change `packages/sf` or `packages/core`.

## Acceptance criteria
- Tests read the fixtures and check counts per type, grouping by task, the malformed-line count, and the empty-result reason when `events.jsonl` is missing.
- Tasks read through core match the fixture files (status, project, pr).
- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test` and `pnpm build:check` pass.

## Log

- 2026-12-03 14:02 dispatcher started builder in <worktree>
- 2026-12-03 14:04 builder: readers and fixtures done, all checks pass; PR #69 opened. Assumptions: malformed = not a JSON object with numeric `t` and string `type`; fixture `.dispatcher/` un-ignored by a nested .gitignore.
- 2026-12-03 14:05 dispatcher started reviewer for 07f928f
- 2026-12-03 14:06 review approved (round 1), waiting for your merge
- 2026-12-03 14:06 PR https://github.com/assisrafael/agentic-software-factory/pull/69 labeled approved
- 2026-12-03 14:09 synced with main cleanly; no file changed on both sides, so the approval carries over
- 2026-12-03 14:09 PR https://github.com/assisrafael/agentic-software-factory/pull/69 (approved) merged into main on GitHub
- 2026-12-03 14:09 done: PR merged by the dispatcher
- 2026-12-03 14:09 removed worktree <worktree>

## Review

### Round 1 (2026-12-03 14:05) - approved

Checks, run in the worktree at 07f928f: `pnpm typecheck`, `pnpm lint`, `pnpm format:check` and `pnpm build:check` exit 0. `pnpm test` passes 242 of 242 (`ℹ pass 242`, `ℹ fail 0`). `git status` is clean afterwards and the diff has no mode changes (all new files are 100644).

Acceptance criteria are met:
- The events tests cover counts per type, grouping by task with time ordering, the malformed-line count (1 in the fixture, plus an inline out-of-order case) and the missing-file reason (`file not found`).
- The tasks tests check name, project, status and pr against the fixture files, and also repo, branch, verdict, the three round counters and the raw `## Review` text.
- The readers go through `listProjects` and `listTasks` from `@software-factory/core` (no format parsing in meta).
- Nothing outside `packages/meta` changed, so `packages/sf` and `packages/core` are untouched. The changes are within the task's `touches`.
- The frontmatter keys `rework_round`, `ci_round` and `conflict_round` match what the engine writes.
- The fixture has several projects and tasks in different states, and an events file with builder and reviewer runs, rework, a conflict, a blocked task and one malformed line.

Findings:
- nit: `packages/meta/src/data/factory/tasks.ts:64` - `toTaskInfo` reads each task file a second time (core's `readTask` already read it) just to get the `## Review` text. This is harmless at the factory's size. Core exposes no body, and changing core is out of scope, so keep it.
- nit: `packages/meta/src/data/factory/events.ts:44` - `isEvent` does not check `task`, `at` or the shape of `usage`. `groupByTask` guards for a missing `task`, but a consumer reading `e.usage.turns` on a malformed `usage` would get a surprise. Fine for now; revisit when the report tasks consume it.
- nit: `packages/meta/test/fixtures/factory/.gitignore` - the nested ignore is a sound way to track the fixture's `.dispatcher/`, and `git ls-files` confirms the file is tracked. The builder's log note covers it.
