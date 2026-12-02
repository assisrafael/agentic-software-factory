---
status: review
repo: /root/workspace
depends_on: [SF-0006]
touches: [packages/sf/src/overlap.mjs, packages/sf/src/metrics.mjs, packages/sf/src/overlap.ts, packages/sf/src/metrics.ts]
started: 2026-12-02 10:46
updated: 2026-12-02 10:47
pr: https://github.com/assisrafael/agentic-software-factory/pull/11
branch: task/SF-0008-ts-overlap-metrics
worktree: /root/.worktrees/SF-0008-ts-overlap-metrics
base_sha: 5d65043cce4c6b74097fb717c49e639785063881
review_verdict: pending
---

# Convert overlap and metrics to TypeScript

## Goal
`overlap` and `metrics` are TypeScript with unit tests.

## Details
Convert both modules. Tests: glob, directory and file overlap in `entriesOverlap`/`firstOverlap`, `footprint` with and without `touches`; metrics aggregation from a fixture `events.jsonl` (lead time, rework counts, first-pass rate).

## Acceptance criteria
- `pnpm typecheck`, `pnpm test`, `pnpm build` pass; `dist/` committed.
- `node packages/sf/dist/metrics.mjs` output is unchanged for the same events.

## Log

- 2026-12-02 10:46 dispatcher started builder in /root/.worktrees/SF-0008-ts-overlap-metrics
- 2026-12-02 11:10 assumption: README metrics command now points at dist/metrics.mjs (no .mjs source remains); footprint tests cover the no-git case only
- 2026-12-02 11:10 PR opened: https://github.com/assisrafael/agentic-software-factory/pull/11; typecheck, test (31 pass), build:check clean; metrics output identical before/after
- 2026-12-02 10:47 dispatcher started reviewer for f4b448f

## Result
overlap and metrics converted to TypeScript with unit tests; dist rebuilt and committed.
