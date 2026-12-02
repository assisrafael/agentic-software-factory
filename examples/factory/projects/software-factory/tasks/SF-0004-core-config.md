---
status: todo
repo: /root/workspace
depends_on: [SF-0002]
touches: [packages/core/src/, packages/sf/src/lib.mjs]
---

# Core: config loading and defaults

## Goal
`@software-factory/core` owns config parsing, the defaults and validation, and the engine uses it.

## Details
Move `stripComment`, `splitList`, `parseScalar`, `DEFAULTS`, `EFFORTS`, `loadConfig` and its YAML-subset parser out of `packages/sf/src/lib.mjs` into typed TypeScript modules in `packages/core/src/config`. The config path is a parameter (the factory folder is supplied by the caller), not a module-level constant. Export a typed `Config` interface. Behavior is unchanged, including the warning for an invalid effort. `lib.mjs` re-exports or imports from core so the rest of the engine keeps working. Unit tests with `node:test`: scalars, lists, comments, nested sections, missing file falls back to defaults, every key of `config.example.yml` parses.

## Acceptance criteria
- `pnpm typecheck`, `pnpm test` and `pnpm build` pass; `dist/` is rebuilt and committed.
- `node packages/sf/dist/dispatch.mjs dry-run` behaves as before.
- No duplicate parser is left in `packages/sf/src/`.
