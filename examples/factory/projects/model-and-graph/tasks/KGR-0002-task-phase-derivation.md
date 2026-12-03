---
status: todo
repo: .
depends_on: [KGR-0001]
touches: [packages/core/src/tasks/, packages/sf/src/dispatch.ts, packages/sf/src/view.ts, packages/sf/src/watch.ts, packages/sf/hooks/register.tsx, docs/TAXONOMY.md, packages/sf/test/]
---

# One function answers "what is this task waiting for?"

## Goal
Taxonomy gap 2: `review` and `todo` are overloaded; the views derive their own answers.

## Details
Add `taskPhase(task, context)` to core, returning one of: `waiting_deps`, `held` (with the task it overlaps), `eligible`, `building`, `awaiting_ci`, `awaiting_review`, `reviewing`, `approved_waiting_merge`, `resolving`, `rework_queued` (with reason), `human_step`, `blocked` (with `blocked_reason`), `done`, `cancelled`. The context is what the pass already reads (agent records, PR state from `pr-state.json`, `ci_state`, footprint holds).

Replace the ad hoc notes in `dispatch status`, `view.ts`, `watch.ts` and the sidebar with it. Document the phases in `docs/TAXONOMY.md`.

## Acceptance criteria
- Table-driven tests: one case per phase; the existing status/view tests keep passing or are updated to the new wording.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.
