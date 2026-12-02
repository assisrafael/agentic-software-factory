---
status: todo
repo: /root/workspace
depends_on: [SF-0008]
touches: [packages/sf/src/metrics.mjs, packages/sf/src/metrics.ts]
---

# Metrics ignores project.md status events

## Goal
`metrics` no longer lists project names as tasks with status `removed`.

## Details
The per-task table in the metrics report contains rows such as `notes-app-poc | removed`: the status events written for `project.md` files are read as tasks. Skip events whose subject is a project file (the engine already writes them with the project's name and `project.md`'s status), and keep project-level counts in the `By project` table.

## Acceptance criteria
- A fixture `events.jsonl` with project status events produces no `removed` row; task rows and the `By project` table are unchanged.
- `pnpm typecheck`, `pnpm test` and `pnpm build` pass; `dist/` is committed.

<!-- Everything below is written by agents -->

## Log
## Result
## Review
