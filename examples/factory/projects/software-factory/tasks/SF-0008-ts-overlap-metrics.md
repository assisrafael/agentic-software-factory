---
status: todo
repo: /root/workspace
depends_on: [SF-0006]
touches: [packages/sf/src/overlap.mjs, packages/sf/src/metrics.mjs, packages/sf/src/overlap.ts, packages/sf/src/metrics.ts]
---

# Convert overlap and metrics to TypeScript

## Goal
`overlap` and `metrics` are TypeScript with unit tests.

## Details
Convert both modules. Tests: glob, directory and file overlap in `entriesOverlap`/`firstOverlap`, `footprint` with and without `touches`; metrics aggregation from a fixture `events.jsonl` (lead time, rework counts, first-pass rate).

## Acceptance criteria
- `pnpm typecheck`, `pnpm test`, `pnpm build` pass; `dist/` committed.
- `node packages/sf/dist/metrics.mjs` output is unchanged for the same events.
