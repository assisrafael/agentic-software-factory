---
status: todo
repo: .
depends_on: []
touches: [packages/sf/src/pass.ts, packages/sf/src/projects.ts, packages/sf/src/metrics.ts, packages/core/src/config/, packages/sf/config.example.yml, packages/sf/README.md, docs/GUARDRAILS.md, packages/sf/test/]
---

# A project can be given a token budget that pauses it

## Goal
Gap 6 of docs/GUARDRAILS.md: spend is bounded, not just time and parallelism.

## Details
Every agent run already records tokens (`events.jsonl`, `metrics`).

- `max_tokens:` in `project.md` (and `budget.default_max_tokens` in `config.yml`, default null = unlimited): the sum of input+output tokens of the project's agent runs (cache reads excluded).
- When the sum reaches the limit the dispatcher pauses the project (running agents finish) with a History line and a NEEDS YOU entry; `project resume` after raising the limit continues.
- `metrics` shows tokens used per project and the share of the budget.

## Acceptance criteria
- Tests: reaching the limit pauses the project once; resuming with a higher limit continues; no limit never pauses.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.
