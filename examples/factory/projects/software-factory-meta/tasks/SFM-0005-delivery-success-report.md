---
status: todo
repo: .
depends_on: [SFM-0002, SFM-0003]
touches: [packages/meta/src/commands/delivery.ts, packages/meta/src/delivery/, packages/meta/test/delivery/]
---

# Delivery success report (`delivery.mjs`)

## Goal
`node packages/meta/dist/delivery.mjs [--json]` reports how reliably the factory delivers tasks.

## Details
- Metrics: shares of done, blocked and cancelled tasks; first-pass approval rate; rework rate (human, review, CI reasons separately where `rework_reason` or events tell); CI-failure rate; lead time and queue time (median and mean) with a trend by ISO week and a breakdown per project.
- Source: `.dispatcher/events.jsonl` and task files through the readers of SFM-0003; the format of SFM-0002. Human tasks are left out of agent figures, as `metrics.mjs` does (use it as a reference for definitions, do not import or change it).
- A metric the data cannot give (no events, no CI information) is reported unavailable with the reason; weeks with no data are shown as empty, not zero.
- Pure computation functions take the readers' output so tests use the fixtures of SFM-0003 (add cases to a new fixture folder if they lack a needed state; do not edit the shared fixtures).

## Acceptance criteria
- Tests check each figure against a hand-computed value on the fixtures, the weekly trend and per-project split, and the unavailable path with an empty factory.
- `node packages/meta/dist/delivery.mjs --factory <fixture> ` prints markdown and `--json` prints parseable JSON with the same numbers.
- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test` and `pnpm build:check` pass.
