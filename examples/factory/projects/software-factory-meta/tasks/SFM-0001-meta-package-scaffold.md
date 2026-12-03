---
status: todo
repo: .
depends_on: []
touches: [package.json, pnpm-lock.yaml, pnpm-workspace.yaml, .githooks/, packages/meta/]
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
