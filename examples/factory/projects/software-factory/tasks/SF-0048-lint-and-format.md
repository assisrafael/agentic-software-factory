---
status: review
pr: https://github.com/assisrafael/agentic-software-factory/pull/14
priority: high
repo: /root/workspace
touches: [package.json, pnpm-lock.yaml, biome.json]
started: 2026-12-02 10:53
updated: 2026-12-02 10:55
branch: task/SF-0048-lint-and-format
worktree: /root/.worktrees/SF-0048-lint-and-format
base_sha: 1c65b004227b6fd4b05fcd50895acc3e89561df0
review_verdict: approved
reviewed_sha: 8a903f9b7d2ed9514d1dab417b3cd5e730d1f400
---

# Lint and format tooling

## Goal
`pnpm lint` and `pnpm format:check` exist, pass on the current code and say what to fix when they fail.

## Details
Add Biome (one dev dependency, one `biome.json`) covering `packages/*/src`, `packages/*/test`, `packages/sf/hooks` and the build script; leave `dist/`, `node_modules` and the factory's task and project files out. Root scripts: `lint` (`biome lint`), `format` (`biome format --write`) and `format:check` (`biome format`). Choose rules that match the existing style so the first run needs few changes; apply the formatter once in this task and keep unrelated logic changes out. Document the three scripts in the contributor docs or `packages/sf/README.md`.

## Acceptance criteria
- `pnpm lint` and `pnpm format:check` exit 0 on the repo; each fails on a deliberately bad file (shown in the Result).
- `pnpm typecheck`, `pnpm test` and `pnpm build:check` still pass; the diff of existing files is formatting only.

## Log

- 2026-12-02 10:53 dispatcher started builder in /root/.worktrees/SF-0048-lint-and-format
- 2026-12-02 11:10 Biome added, formatter applied once (dist rebuilt), PR opened. Assumed: style 2 spaces/single quotes/width 120; rules the code already violates turned off to avoid logic changes.
- 2026-12-02 10:54 dispatcher started reviewer for 8a903f9
- 2026-12-02 10:55 review approved (round 1), waiting for your merge
- 2026-12-02 10:55 PR https://github.com/assisrafael/agentic-software-factory/pull/14 labeled approved
- 2026-12-02 11:10 conflicts resolved by resolver: merge.mjs, metrics.ts, overlap.ts, view.mjs took main's content (TS conversion, pr-state conflict display) re-formatted with Biome; dist rebuilt with pnpm build; typecheck, 51 tests, lint and format:check pass

## Result
PR #14. `pnpm lint`, `pnpm format:check`, `typecheck`, `test` (42 pass), `build:check` all exit 0. A deliberately bad file (`var x = 1; if (x == 1) { debugger }`) made `pnpm lint` fail (noDoubleEquals, noDebugger: 2 errors) and `pnpm format:check` fail (1 error with diff).

## Review

### Round 1 (2026-12-02 10:54) - approved
- Checks: `pnpm lint` exit 0, `pnpm format:check` exit 0, `typecheck` ok, `test` 42 pass / 0 fail, `build:check` exit 0. No file-mode changes; worktree clean.
- Scope: diff is biome.json, package.json, lockfile, one README line, formatting of src/test/hooks and the rebuilt dist. Matches the task.
- nit: `pnpm lint` prints 9 infos (e.g. `useTemplate` in packages/sf/test/run.test.ts:80). They do not fail the run; fine, or fix in a later task.
- nit: Result shows the bad-file demo but the diff of existing files was not checked for logic changes beyond the formatter; a spot check found none (tests and dist rebuild identical).
- 2026-12-02 merge with main (scout/planner TS conversion, #12): took main's planner.ts/scout.ts and reformatted them with Biome; dist/*.mjs regenerated with pnpm build instead of hand-merging; format:check, typecheck, tests (67) pass.
