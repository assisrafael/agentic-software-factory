---
status: todo
repo: .
depends_on: []
touches: [package.json, packages/sf/package.json, packages/core/package.json, .github/workflows/ci.yml, README.md, docs/release.md, packages/sf/test/]
---

# Supported Node versions are declared and tested; versions cannot drift

## Goal
Users know which Node they need, CI proves it, and the version fields stay in step.

## Details
Review finding: no `engines` field, CI tests only Node 26, and the release steps check the four `version` fields by hand (`docs/release.md`, step 1).

- Find the real minimum (the engine runs `.ts` files and `.mjs` bundles; `node --test` on TypeScript) and put it in `engines.node` of the root and package `package.json` files and in the README.
- CI: a matrix of the minimum supported version and the current one for `pnpm test` and `pnpm smoke` (the lint/format/build steps stay on one version).
- A test that fails when `version` differs between `package.json`, `packages/*/package.json` and `packages/sf/.claude-plugin/plugin.json`, or when `CHANGELOG.md` has no section for that version.

## Acceptance criteria
- `engines.node` is set and documented; the CI matrix runs on both versions.
- The version test fails when one file is changed (shown by a test of the checker itself).
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.
