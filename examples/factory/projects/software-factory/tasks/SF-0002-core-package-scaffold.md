---
status: todo
repo: /root/workspace
depends_on: [SF-0001]
touches: [packages/core/, packages/sf/package.json, pnpm-lock.yaml]
---

# Scaffold packages/core (@software-factory/core)

## Goal
`packages/core/` exists as the workspace package `@software-factory/core` and `packages/sf` depends on it.

## Details
Create `packages/core/` with `package.json` (name `@software-factory/core`, private, ESM, TypeScript entry `src/index.ts`), its `tsconfig.json` and an empty-but-typed `src/index.ts`. Add `"@software-factory/core": "workspace:*"` to `packages/sf/package.json`. The library has no runtime dependencies. Include a one-test `node:test` file under `packages/core/test/`.

## Acceptance criteria
- `pnpm install` links the workspace package; `pnpm typecheck` and `pnpm test` pass.
- `packages/sf/package.json` lists the dependency as `workspace:*`.
