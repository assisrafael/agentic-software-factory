---
status: done
pr: https://github.com/assisrafael/agentic-software-factory/pull/6
repo: /root/workspace
depends_on: [SF-0002]
touches: [packages/core/src/, packages/sf/src/lib.mjs]
started: 2026-12-02 10:12
updated: 2026-12-02 10:37
branch: task/SF-0004-core-config
worktree: /root/.worktrees/SF-0004-core-config
base_sha: a74aea202eb4e712cd1b02e6f98e8410b2e61c2e
review_verdict: approved
reviewed_sha: 927e57c3873e76f5a4ef4dc5d1c1bbd22ee1b47a
rework_round: 1
rework_reason: review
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

## Log

- 2026-12-02 09:47 dispatcher started builder in /root/.worktrees/SF-0004-core-config
- 2026-12-02 09:55 merged origin/main into the branch (SF-0002 core scaffold was merged upstream but missing from the base_sha)
- 2026-12-02 10:03 assumption: `pnpm build` is still a placeholder (SF-0003 not done), so there is no dist/ to rebuild or commit; left for SF-0003
- 2026-12-02 10:03 assumption: lib.mjs stays .mjs and imports core's TS source via the workspace link (Node type stripping); loadConfig is wrapped to bind CONFIG_FILE
- 2026-12-02 10:05 PR opened: https://github.com/assisrafael/agentic-software-factory/pull/6
- 2026-12-02 09:48 dispatcher started reviewer for 0d5d368
- 2026-12-02 09:48 reviewer hit the usage limit (You've hit your 5-hour limit · resets 10:10am (UTC)); new agents wait until 10:11 UTC
- 2026-12-02 10:11 dispatcher started reviewer for 0d5d368
- 2026-12-02 10:12 review requested changes, sent back for rework round 1 of 2
- 2026-12-02 10:12 dispatcher started builder in /root/.worktrees/SF-0004-core-config

- 2026-12-02 10:20 rework round 1: set DEFAULTS poll_interval_minutes back to 1 and added a test against config.example.yml; typecheck and tests (11) pass
- 2026-12-02 10:12 dispatcher started reviewer for 927e57c
- 2026-12-02 10:13 review approved (round 2), waiting for your merge
- 2026-12-02 10:13 PR https://github.com/assisrafael/agentic-software-factory/pull/6 labeled approved
- 2026-12-02 10:37 done: PR merged
- 2026-12-02 10:37 removed worktree /root/.worktrees/SF-0004-core-config

## Result
Config parsing, DEFAULTS, EFFORTS, validation and a typed `Config` now live in `packages/core/src/config`; `lib.mjs` re-exports them. `pnpm typecheck` and `pnpm test` (10 tests) pass; `dispatch.mjs dry-run` behaves as before. The `dist/` criterion is unmet because the bundle step (SF-0003) does not exist yet.

## Review

### Round 1 (2026-12-02 10:11) - changes_requested

Checks: `pnpm typecheck`, `pnpm test` (10/10 pass) and `pnpm build` (placeholder) all pass; `node src/dispatch.mjs dry-run` runs.

- **must-fix** `packages/core/src/config/defaults.ts:8`: `poll_interval_minutes` default is `5`, but main already changed it to `1` (commit 52f3afd, `lib.mjs` on main has `poll_interval_minutes: 1`; `config.example.yml` and the README in this branch say default 1). The move reverted it, so "behavior unchanged" is violated: a factory without a `config.yml` now polls every 5 minutes. Set it to `1`. Consider a test that `DEFAULTS` match the defaults documented in `config.example.yml` (the current example-key test only checks types, so it did not catch this).
- **nit** `packages/core/test/config.test.ts`: the "every key of config.example.yml" test should also assert the parsed values equal the example's values, not just their types.
- **nit** Acceptance criterion "`dist/` is rebuilt and committed" is unmet; the builder's log explains `pnpm build` is a placeholder until SF-0003, so this is acceptable here, but SF-0003 must cover it.

### Round 2 (2026-12-02 10:12) - approved

Checks: `pnpm typecheck` passes; `pnpm test` 11/11 pass; `pnpm build` is the placeholder; `node src/dispatch.mjs dry-run` runs and leaves `git status` clean. The round 1 must-fix is resolved: `DEFAULTS.dispatcher.poll_interval_minutes` is `1` and a new test compares it with `config.example.yml`. No duplicate parser remains in `packages/sf/src/` (only `lib.mjs` re-exports).

- **nit** `packages/core/test/config.test.ts`: the every-key test still checks types only, not the parsed values (carried from round 1).
- **nit** The `dist/` criterion remains unmet because `pnpm build` is a placeholder until SF-0003; SF-0003 must cover it.
