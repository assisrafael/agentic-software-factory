---
status: todo
repo: /root/workspace
depends_on: [SF-0022]
touches: [packages/sf/commands/factory/, packages/core/src/migrate.ts, packages/sf/src/dispatch.ts]
---

# /sf:factory:migrate command

## Goal
`/sf:factory:migrate` upgrades a factory folder to the current format and shows what changed.

## Details
Add a migration framework in core (ordered steps from version N to N+1, each touching `config.yml`, project files or task files) and the first step, `0 → 1`: add missing config keys with their defaults as comments or values, write the version file. A `--dry-run` shows a diff-style summary without writing; the real run backs up changed files (or requires a clean git tree, builder's choice, documented) and prints each file changed. Add `commands/factory/migrate.md`. Tests with a version-0 fixture.

## Acceptance criteria
- Dry run changes nothing and lists the planned changes; the real run upgrades the fixture and a second run reports up to date.
- `pnpm typecheck`, `pnpm test`, `pnpm build` pass; `dist/` committed.
