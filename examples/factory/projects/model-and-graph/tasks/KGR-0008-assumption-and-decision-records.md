---
status: todo
repo: .
depends_on: []
touches: [packages/core/src/tasks/, packages/sf/src/view.ts, packages/sf/src/metrics.ts, packages/sf/src/agents/builder.ts, packages/sf/src/agents/planner.ts, packages/sf/README.md, packages/sf/test/]
---

# Assumptions and decisions are listed, not buried in Logs

## Goal
Ontology gap 1: what the agents assumed and decided can be reviewed in one place.

## Details
- Standardize the Log prefixes `assumption:` and `decision:` (the builder and planner prompts already ask for assumptions; make the format exact and say so in the README).
- Core `logRecords(task)` returns them with their timestamps; `view` exposes them; the sidebar overlay lists a task's assumptions; `metrics` counts them per task.
- The planner writes decisions it takes into `project.md` `## Decisions`.

## Acceptance criteria
- Tests for the parser and for the view output; the prompts contain the exact prefixes.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.
