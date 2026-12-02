---
status: todo
repo: /root/workspace
depends_on: []
touches: [package.json, pnpm-workspace.yaml, tsconfig.base.json, packages/sf/package.json, packages/sf/tsconfig.json]
---

# TypeScript, esbuild and node:test toolchain

## Goal
The monorepo has the dev tooling to write, type-check, bundle and test TypeScript, with scripts at the root.

## Details
Add dev dependencies (typescript, esbuild, @types/node) at the root, a shared strict `tsconfig.base.json` and a `packages/sf/tsconfig.json` that covers `src/` (with `allowJs` or an include that tolerates the not-yet-converted `.mjs` files, so modules can be converted one at a time). Root scripts: `typecheck`, `test` (`node --test`, Node runs TypeScript directly), `build` (a placeholder until SF-0003). Add one trivial `node:test` test to prove the runner works. Dev dependencies only: nothing may be added to what the plugin ships. Dependencies stay out of `packages/sf/dist/`. Do not convert any engine file here.

## Acceptance criteria
- `pnpm install && pnpm typecheck && pnpm test` pass from the repo root.
- tsconfig has `strict: true`.
- `packages/sf/package.json` has no runtime `dependencies`.
