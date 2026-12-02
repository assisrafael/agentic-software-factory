---
status: todo
repo: /root/workspace
depends_on: [SF-0001, SF-0002]
touches: [package.json, packages/sf/dist/, packages/sf/build.mjs, .gitignore]
---

# pnpm build: esbuild bundle of every entry point into dist/

## Goal
`pnpm build` bundles the engine into dependency-free ES modules in `packages/sf/dist/`, and the bundle works while sources are still partly `.mjs`.

## Details
One esbuild bundle per entry point: `dispatch`, `view`, `watch`, `metrics` and each agent (`builder`, `reviewer`, `scout`, `resolver`, `planner`) as `packages/sf/dist/<name>.mjs`, platform node, format esm, no runtime dependencies, `@software-factory/core` inlined. Check how the dispatcher starts its agents (`src/agents/*`) and keep that working from `dist/`. `dist/` is committed (not gitignored). The script must be deterministic (no timestamps), so a rebuild leaves no diff. Add a `pnpm build:check` script that builds and fails when `git diff --exit-code packages/sf/dist` shows changes (CI will call it). Resolving the plugin root and factory folder from inside `dist/` must still work (`ROOT` in `lib.mjs` is relative to the file: adjust as needed). Do not yet change commands or docs (SF-0013).

## Acceptance criteria
- `pnpm build` produces `packages/sf/dist/dispatch.mjs` etc.; running it twice leaves `git status` unchanged.
- `node packages/sf/dist/dispatch.mjs dry-run` and `node packages/sf/dist/view.mjs json` run against the sample factory (`FACTORY_CONTROL=examples/factory`).
- `pnpm build:check` fails if dist is stale and passes when fresh.
