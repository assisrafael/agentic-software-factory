---
status: todo
repo: /root/workspace
depends_on: [SF-0011, SF-0051]
touches: [packages/sf/src/view.mjs, packages/sf/src/watch.mjs]
---

# Convert view and watch to TypeScript on core

## Goal
`view` and `watch` are TypeScript and read files only through `@software-factory/core`.

## Details
Convert both; use core for task, project and config access. The type check is now strict across `packages/sf/src/`; drop any `allowJs` leniency from SF-0001. Unit-test `buildView` on a fixture factory and the control-character stripping.

## Acceptance criteria
- No `.mjs` file remains under `packages/sf/src/`; `pnpm typecheck` strict passes.
- `pnpm test`, `pnpm build` pass; `node packages/sf/dist/view.mjs json` outputs the same shape as before.
