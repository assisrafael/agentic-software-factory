---
status: todo
repo: .
depends_on: []
touches: [packages/sf/src/lib.ts, packages/sf/src/pass.ts, packages/sf/src/merge.ts, packages/sf/src/human.ts, packages/sf/src/dispatch.ts, docs/TAXONOMY.md, packages/sf/test/]
---

# Why a task is done is recorded, and its history is one command

## Goal
Taxonomy gap 3 and ontology gap 5: `done` means merged or delivered, and current-state-only fields lose history.

## Details
- `done_via` (`merged_by_dispatcher`, `merged_by_person`, `delivered` for non-repo tasks, `check_passed`, `done_by_hand`) set by `finish()` and the human-task paths; documented in `docs/TAXONOMY.md`. `merged_by_person` when the PR was merged on GitHub by someone else than the dispatcher (the dispatcher knows its own merges).
- `dispatch history <task>`: a timeline from `events.jsonl` (status changes, runs with their models and tokens, conflicts, CI rounds, sent-back reasons) merged with the task's Log lines, oldest first.

## Acceptance criteria
- Tests: each `done_via` value, and a history of a fixture task with events and Log lines in the right order.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.
