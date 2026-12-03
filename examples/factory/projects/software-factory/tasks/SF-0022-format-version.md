---
status: done
repo: .
depends_on: [SF-0020]
touches: [packages/core/src/, packages/sf/src/dispatch.ts]
started: 2026-12-03 02:01
updated: 2026-12-03 02:11
pr: https://github.com/assisrafael/agentic-software-factory/pull/45
branch: task/SF-0022-format-version
base_sha: a3b76b23f8a833e142533119d8eca04328fdd2dc
ci_state: green
review_verdict: approved
reviewed_sha: a7b6ae7fab63c0310860287e03aad0af509d4d7b
---

# Factory format version and refusal on unsupported formats

## Goal
The engine knows which format versions it supports and refuses to run on others.

## Details
Core reads the format version written by init (a factory without one is version `0`, the pre-versioned layout). The dispatcher and `view` refuse to run on a version they do not support, with a message that names the found version, the supported one and says to run `/sf:factory:migrate` (or update the plugin if the factory is newer). `status` stays usable. Tests for older, current and newer versions.

## Acceptance criteria
- A factory with version `99` makes `dispatch.mjs run` exit non-zero with the message.
- `pnpm typecheck`, `pnpm test`, `pnpm build` pass; `dist/` committed.

## Log

- 2026-12-03 02:01 dispatcher started builder in <worktree>
- 2026-12-03 02:15 implemented, PR opened; assumed supported version 1, added examples/factory/.factory-version, /sf:factory:migrate not yet existing
- 2026-12-03 02:04 dispatcher started reviewer for a7b6ae7
- 2026-12-03 02:04 review approved (round 1), waiting for your merge
- 2026-12-03 02:04 PR https://github.com/assisrafael/agentic-software-factory/pull/45 labeled approved
- 2026-12-03 02:11 done: PR merged
- 2026-12-03 02:11 removed worktree <worktree>

## Review

### Round 1 (2026-12-03 02:04) - approved

Checks (all green): `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test` (167 pass, 0 fail, includes the new core and sf format tests), `pnpm build:check` (`dist/` is current and committed). Manual run of `dist/dispatch.mjs` against a factory with version `99`: `run`, `once` and `dry-run` exit 1 with "factory format version 99 is newer than this plugin supports (version 1): update the plugin"; `status` exits 0. No mode changes, no stray files.

Acceptance criteria and Details are met: core reads the version (missing, garbage or unreadable = `0`), `dispatch run|once|dry-run` and `view` refuse unsupported versions with found version, supported version and the migrate / update hint, `status` stays usable, older / current / newer are tested, `dist/` committed.

- nit: `packages/sf/src/dispatch.ts` (check placed after the `project`, `task`, `cancel`, `resolve` and `stop` branches): those mutating commands still run on an unsupported format. The task only asks for the dispatcher run and `view`, so this is acceptable; consider guarding them too when `/sf:factory:migrate` lands.
- nit: `packages/core/src/format/index.ts:10`: a garbage or unreadable `.factory-version` is reported as version `0` and the message says to run migrate, which could mislead for a corrupt file. Fine for now.
- nit: `packages/sf/src/view.ts` (the check runs before every `view.mjs` subcommand, including `task` and `project` used by the overlay): matches "view refuses", just noting the sidebar shows nothing on an unsupported factory.
