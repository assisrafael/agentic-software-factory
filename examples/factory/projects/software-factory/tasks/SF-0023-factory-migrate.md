---
status: done
repo: .
depends_on: [SF-0022]
touches: [packages/sf/commands/factory/, packages/core/src/migrate.ts, packages/sf/src/dispatch.ts]
started: 2026-12-03 02:11
updated: 2026-12-03 02:19
pr: https://github.com/assisrafael/agentic-software-factory/pull/47
branch: task/SF-0023-factory-migrate
base_sha: 237427487cec1a659ddf090d9224cb1f5d136cd9
ci_state: green
review_verdict: approved
reviewed_sha: 433e41ad7e2390f9c1733457ddba6bcc81d4d6da
---

# /sf:factory:migrate command

## Goal
`/sf:factory:migrate` upgrades a factory folder to the current format and shows what changed.

## Details
Add a migration framework in core (ordered steps from version N to N+1, each touching `config.yml`, project files or task files) and the first step, `0 → 1`: add missing config keys with their defaults as comments or values, write the version file. A `--dry-run` shows a diff-style summary without writing; the real run backs up changed files (or requires a clean git tree, builder's choice, documented) and prints each file changed. Add `commands/factory/migrate.md`. Tests with a version-0 fixture.

## Acceptance criteria
- Dry run changes nothing and lists the planned changes; the real run upgrades the fixture and a second run reports up to date.
- `pnpm typecheck`, `pnpm test`, `pnpm build` pass; `dist/` committed.

## Log

- 2026-12-03 02:11 dispatcher started builder in <worktree>
- 2026-12-03 02:30 builder done: PR #47; backups in .dispatcher/migrate-backup/ chosen over requiring a clean git tree; missing config keys added as commented defaults
- 2026-12-03 02:14 dispatcher started reviewer for 433e41a
- 2026-12-03 02:15 review approved (round 1), waiting for your merge
- 2026-12-03 02:15 PR https://github.com/assisrafael/agentic-software-factory/pull/47 labeled approved
- 2026-12-03 02:19 done: PR merged
- 2026-12-03 02:19 removed worktree <worktree>

## Review

### Round 1 (2026-12-03 02:14) - approved

Acceptance criteria met. Checks run on 433e41a: `pnpm typecheck`, `pnpm lint`, `pnpm format:check` clean; `pnpm test` 172 pass, 0 fail; `pnpm build:check` clean (`dist/` is current and committed). `git status` clean afterwards.

- Dry run writes nothing and lists changes; the real run upgrades the version-0 fixture, backs up to `.dispatcher/migrate-backup/<stamp>/` and a second run reports up to date (`packages/core/test/migrate.test.ts`, plus a CLI test in `packages/sf/test/format.test.ts`). Backup choice is documented in the README and `commands/factory/migrate.md`. Scope is clean (core migrate, command, dispatch wiring, README, tests, dist).
- nit: `packages/core/src/migrate.ts:~176` — `const target` inside the `for` loop shadows the `target` format version from the top of `migrateFactory`. Works, but rename it (e.g. `dest`).
- nit: `packages/core/src/migrate.ts` `lineDelta` — it compares sets of lines, so duplicate or reordered lines (e.g. blank lines) are miscounted. Only affects the `+n -m` display; fine for 0 -> 1, which only appends.
- nit: `packages/core/src/migrate.ts` `migrateFactory` — on a folder that has no `config.yml` and no `projects/` (wrong cwd, `FACTORY_CONTROL` unset) it still writes `.factory-version` there. A guard that the folder looks like a factory would be safer.
- nit: `packages/core/test/migrate.test.ts` — `assert.deepEqual(loaded, loadConfig(...))` compares two loads of the same file and asserts nothing; remove it.
- nit: `addMissingConfigKeys` inserts after the last key line of a section. That is safe today because the config parser supports only scalars and flow lists, but multi-line values would be split if block lists are ever added.
