---
status: todo
repo: .
depends_on: [SFM-0001]
touches: [packages/meta/src/report/, packages/meta/test/report/]
---

# Shared report and --json format with unavailable metrics

## Goal
One small library in `packages/meta/src/report/` that every report command uses to print a markdown report in the terminal and the same numbers with `--json`, marking metrics it could not compute.

## Details
- A metric is a name, a value (number, string or null), an optional unit, and, when the value is null, an `unavailable` reason that says why (for example "events.jsonl has no `merged` events", "gh not installed"). Reports are made of titled sections holding metrics and tables, plus notes (such as the window used or a heuristic's false-positive caveat).
- Renderers: markdown (headings, tables, an "Unavailable" section listing every metric with its reason, so none is silently dropped) and JSON (same data, stable key order, unavailable metrics present with `value: null` and the reason).
- A tiny argument parser shared by the commands: `--json`, `--help`, `--factory <dir>` (default: the factory folder resolved through `@software-factory/core`, `$FACTORY_CONTROL` first), plus a way for a command to declare its own flags (for example `--window-days`, `--repo`).
- Reports are read-only: nothing here writes to the factory folder, the repo or GitHub.
- Own only new files; no barrel file shared with other tasks.

## Acceptance criteria
- Unit tests cover markdown and JSON rendering of a report with computed and unavailable metrics, notes, tables, and the argument parser (including an unknown flag error).
- A metric with an `unavailable` reason appears in both outputs with that reason.
- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test` and `pnpm build:check` pass.
