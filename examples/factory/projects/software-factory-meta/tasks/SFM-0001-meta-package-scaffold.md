---
status: done
pr: https://github.com/assisrafael/agentic-software-factory/pull/65
repo: .
depends_on: []
touches: [package.json, pnpm-lock.yaml, pnpm-workspace.yaml, .githooks/, packages/meta/]
started: 2026-12-03 13:27
updated: 2026-12-03 14:01
branch: task/SFM-0001-meta-package-scaffold
base_sha: 5170eafecbb4849cf39c41941b4a61eeb3a6f901
ci_state: green
review_verdict: approved
reviewed_sha: 5931e51112a406292eddade6e16e10c0e6106bfb
---

# Scaffold the meta package with the repo's tooling

## Goal
A new workspace package `packages/meta` exists, is covered by the repo's lint, format, typecheck, test and build checks, and builds committed entry points into `packages/meta/dist/`.

## Details
- `packages/meta/package.json` (`@software-factory/meta`, private, ESM, depends on `@software-factory/core` as `workspace:*`), `tsconfig.json` extending `tsconfig.base.json` (like `packages/core`), `src/`, `test/`, and a short `README.md` stub (the full README is a later task).
- `packages/meta/build.mjs` bundles every file in `src/commands/*.ts` into `dist/<name>.mjs` with esbuild (platform node, ESM, deterministic, like `packages/sf/build.mjs`). Discover the commands by listing the folder so later tasks that add a command do not edit a shared file. Add one trivial placeholder command (`src/commands/hello.ts`, prints a line) so the build and a test have something to run; a later task removes or replaces it.
- Root `package.json`: extend `typecheck`, `lint`, `format`, `format:check` to include the new package (`pnpm test` already globs `packages/*`); make `build` also build the meta package and `build:check` fail when `packages/meta/dist` is stale. Update `pnpm-lock.yaml` through `pnpm install`.
- `.githooks/`: a commit or merge touching `packages/meta/src/**` or `packages/meta/build.mjs` rebuilds and stages `packages/meta/dist`, like `packages/sf/dist` today (pre-commit, pre-merge-commit and post-merge share the logic; keep them working for the sf package).
- Entry points run as `node packages/meta/dist/<command>.mjs`; no slash commands, no pnpm scripts for the commands (plan decision).
- Do not touch `packages/sf` sources or the plugin's `metrics.mjs`.

## Acceptance criteria
- `pnpm install`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test` and `pnpm build:check` pass and include `packages/meta`.
- `node packages/meta/dist/hello.mjs` runs; a test in `packages/meta/test/` covers it.
- Changing a file in `packages/meta/src/` and committing rebuilds and stages `packages/meta/dist`.
- `pnpm build` leaves `packages/sf/dist` unchanged.

## Log

- 2026-12-03 13:27 dispatcher started builder in <worktree>
- 2026-12-03 14:10 builder opened PR #65; all checks pass (typecheck, lint, format, test, build:check)
- 2026-12-03 14:10 assumption: hooks add each dist only if the folder exists; build:check also fails on untracked meta dist files
- 2026-12-03 13:30 dispatcher started reviewer for 5931e51
- 2026-12-03 13:31 review approved (round 1), waiting for your merge
- 2026-12-03 13:31 PR https://github.com/assisrafael/agentic-software-factory/pull/65 labeled approved
- 2026-12-03 14:01 done: PR merged
- 2026-12-03 14:02 removed worktree <worktree>

## Review

### Round 1 (2026-12-03 13:30) - approved

Checks run on tip 5931e51 (all pass): `pnpm install --frozen-lockfile` (lockfile up to date), `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test` (231 pass, 0 fail, includes `built hello command prints a line`), `pnpm build:check` (exit 0, so `packages/sf/dist` and `packages/meta/dist` are unchanged after `pnpm build`). `node packages/meta/dist/hello.mjs` prints `hello from @software-factory/meta`. `git status` was clean afterwards.

Acceptance criteria: all four met. The hook change (the pre-commit regex already matched `packages/meta/src/`; it now also matches `packages/meta/build.mjs` and `packages/meta/dist/`; post-merge folds either dist) was read, not executed, since the review is read-only. No `packages/sf` sources or `metrics.mjs` touched; no scope creep.

- nit: `.githooks/pre-commit:2` - the header comment still says it keeps only `packages/sf/dist/` current; mention `packages/meta/dist/` too. The "Git hooks" section of the root `CLAUDE.md` likewise lists only `packages/sf/dist/**` and `packages/sf/build.mjs` as build inputs.
- nit: `package.json` `build:check` - the untracked-file check covers only `packages/meta/dist`; `packages/sf/dist` has no such check (pre-existing, fine to leave).
