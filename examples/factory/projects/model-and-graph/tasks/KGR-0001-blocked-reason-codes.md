---
status: todo
repo: .
depends_on: []
touches: [packages/sf/src/pass.ts, packages/sf/src/merge.ts, packages/sf/src/agents/, packages/sf/src/projects.ts, packages/sf/src/view.ts, packages/sf/src/watch.ts, docs/TAXONOMY.md, packages/sf/test/]
---

# `blocked` carries a reason code

## Goal
Taxonomy gap 1: tooling and people can tell why a task is blocked without reading the Log.

## Details
- Add `blocked_reason` to the vocabulary: `dep_cancelled`, `builder_failed`, `builder_timeout`, `no_commits`, `branch_gone`, `pr_closed`, `conflict_limit`, `merge_attempts`, `rework_limit`, `ci_limit`, `repo_unusable`, `start_failed`, `needs_human`.
- Write it everywhere the engine sets `status: blocked` (they are in `pass.ts`, `merge.ts`, `agents/*.ts`, `projects.ts`); clear it when the task leaves `blocked`.
- `status`, the sidebar and the watch view show it next to blocked tasks; `docs/TAXONOMY.md` lists the values.

## Acceptance criteria
- A test per code asserts the field after the triggering situation; leaving `blocked` clears it.
- Every `status: blocked` write in `packages/sf/src` sets a reason (a test greps for writes without one).
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.
