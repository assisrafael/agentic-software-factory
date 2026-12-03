---
status: todo
repo: .
depends_on: []
touches: [packages/sf/src/dispatch.ts, packages/sf/src/metrics.ts, packages/sf/src/prune.ts, packages/core/src/config/, packages/sf/config.example.yml, packages/sf/README.md, packages/sf/test/]
---

# Agent logs and events are rotated

## Goal
Gap 11 of docs/GUARDRAILS.md: `.dispatcher/` does not grow without limit.

## Details
- New `retention:` section: `logs_days` (default 30), `events_max_mb` (default 20).
- `dispatch prune [--dry-run]` removes `.dispatcher/logs/*` older than `logs_days` for finished tasks and archives `events.jsonl` to `events-<date>.jsonl.gz` when it exceeds the limit (metrics reads the archives too, or says what it skipped).
- The dispatcher runs the prune once a day.

## Acceptance criteria
- Tests: old logs of done tasks are removed and live ones are kept; the events file rotates and `metrics` still totals correctly.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.
