---
status: todo
repo: .
depends_on: [KGR-0007, KGR-0009]
touches: [packages/sf/src/dispatch.ts, packages/sf/src/trace.ts, packages/sf/src/view.ts, packages/sf/test/]
---

# `dispatch trace <task>` assembles the chain from requirement to merge

## Goal
Guardrails gap 9: traceability from the goal and acceptance criteria to the PR, the reviews and the merge.

## Details
Print for a task: project and goal, acceptance criteria, repo and branch, PR URL, CI state and rounds, each review round (source, verdict, must-fix count), commits (with their `Factory-Task` trailers when present), the merge commit, the models used and the tokens per run (from `events.jsonl`), and the people who acted (project approval, hand merges, `task done`). Use the graph and the review parser. `--json` for tools; the sidebar overlay gets a "Trace" section from the same data.

## Acceptance criteria
- Tests on a fixture task with all parts; a task with a missing part prints what is known and says what is missing.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.
