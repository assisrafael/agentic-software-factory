---
status: todo
repo: .
depends_on: [SFM-0001]
touches: [packages/meta/src/data/factory/, packages/meta/test/data/factory/, packages/meta/test/fixtures/factory/]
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
