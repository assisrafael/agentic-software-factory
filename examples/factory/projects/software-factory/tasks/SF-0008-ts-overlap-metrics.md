---
status: review
repo: /root/workspace
depends_on: [SF-0006]
touches: [packages/sf/src/overlap.mjs, packages/sf/src/metrics.mjs, packages/sf/src/overlap.ts, packages/sf/src/metrics.ts]
started: 2026-12-02 10:46
updated: 2026-12-02 10:48
pr: https://github.com/assisrafael/agentic-software-factory/pull/11
branch: task/SF-0008-ts-overlap-metrics
worktree: /root/.worktrees/SF-0008-ts-overlap-metrics
base_sha: 5d65043cce4c6b74097fb717c49e639785063881
review_verdict: approved
reviewed_sha: f4b448f427ed54d472e1f9ca2bcb3142245a3679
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
- 2026-12-02 10:48 review approved (round 1), waiting for your merge
- 2026-12-02 10:48 PR https://github.com/assisrafael/agentic-software-factory/pull/11 labeled approved

## Result
overlap and metrics converted to TypeScript with unit tests; dist rebuilt and committed.

### Round 1 (2026-12-02 10:47) - approved

Checks at f4b448f: `pnpm typecheck` exit 0; `pnpm test` 31 pass, 0 fail; `pnpm build:check` exit 0 (dist matches sources, committed). No mode changes, no stray files. Scope is clean (pass.mjs import and README/comment paths only).

- nit: `packages/sf/src/metrics.ts:3-5` header comment still says `node src/metrics.mjs ...`; the README now says `node dist/metrics.mjs`.
- nit: `packages/sf/src/view.mjs:29` and `packages/sf/src/agents/scout.mjs:2` still mention `metrics.mjs` / `overlap.mjs` in comments.
- nit: `footprint` tests cover only the no-git case (changed files from a branch are untested), as the builder noted in the Log.
