---
status: todo
repo: .
depends_on: [SFM-0002, SFM-0003]
touches: [packages/meta/src/commands/cost.ts, packages/meta/src/cost/, packages/meta/test/cost/]
---

# Cost and efficiency report (`cost.mjs`)

## Goal
`node packages/meta/dist/cost.mjs [--json]` reports what the factory spends to deliver.

## Details
- Metrics: tokens (input including cache, output) and wall time per task; per merged line and per merged PR; by model and effort; and the share of tokens and time spent on rework, merge conflicts (resolvers) and failed or retried runs.
- Source: usage and `wall_ms` on events from SFM-0003, plus commits, files and lines from the completion events. Only tokens and turns are recorded, not money: report tokens, never invent a cost. When the effort of a run is not recorded, report that split as unavailable with the reason.
- Tasks with no usage (they ran before metrics existed) are counted and named in a note, not treated as zero cost.
- Use the format of SFM-0002; pure functions over the readers' output; do not import or change `packages/sf/src/metrics.ts`.

## Acceptance criteria
- Tests on fixtures (add a separate fixture folder if needed) check per-task, per-line, per-PR and per-model figures and the rework/conflict/failed-run shares against hand-computed values.
- Tasks without usage appear in the note; an empty `events.jsonl` yields unavailable metrics with the reason.
- `--json` and markdown agree; `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test` and `pnpm build:check` pass.
