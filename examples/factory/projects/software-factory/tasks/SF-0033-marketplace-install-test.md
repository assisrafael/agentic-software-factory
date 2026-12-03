---
status: done
repo: .
depends_on: [SF-0032, SF-0029]
touches: [packages/sf/test/, package.json]
started: 2026-12-03 02:44
updated: 2026-12-03 02:51
pr: https://github.com/assisrafael/agentic-software-factory/pull/55
branch: task/SF-0033-marketplace-install-test
base_sha: 17998b7b5bb03491cd58471818ab1ffa67323794
ci_state: green
review_verdict: approved
reviewed_sha: 2979e95cf8031c37c2cf1573641a278b4c85f75b
---

# Marketplace validation and clean-workspace install test

## Goal
A repeatable check proves the published plugin works from a clean workspace.

## Details
A script `pnpm install-test`: copies only what the marketplace would install (`packages/sf/` per the root marketplace entry) into a temp plugin folder, in an empty temp workspace runs `init`, checks `dist/*` runs with plain Node without `node_modules`, runs `dry-run` and `view.mjs json`, and checks that the sample factory and other packages are not in the copy. Also runs `claude plugin validate` when available. Wire it into CI as an extra step.

## Acceptance criteria
- `pnpm install-test` exits 0 and fails if `dist/` imports anything outside the copied folder.
- The CI workflow runs it.

## Log

- 2026-12-03 02:44 dispatcher started builder in <worktree>
- 2026-12-03 03:00 assumption: bare `pnpm install-test` is pnpm's built-in command, so the script runs as `pnpm run install-test` (CI uses that); PR opened, checks pass
- 2026-12-03 02:47 dispatcher started reviewer for 2979e95
- 2026-12-03 02:48 review approved (round 1), waiting for your merge
- 2026-12-03 02:48 PR https://github.com/assisrafael/agentic-software-factory/pull/55 labeled approved
- 2026-12-03 02:51 done: PR merged
- 2026-12-03 02:51 removed worktree <worktree>

## Review

### Round 1 (2026-12-03 02:47) - approved
- Acceptance criteria met. `pnpm run install-test` exits 0 (17 checks ok, including `claude plugin validate`). The script copies only `packages/sf/` (per `.claude-plugin/marketplace.json`) without `node_modules`, then runs `init`, `dry-run` and `view.mjs json` from an empty workspace with plain Node, and checks that the sample factory and other packages are absent. CI runs it as an extra step (`.github/workflows/ci.yml`).
- Negative check: in a scratch copy of the repo with `import '@software-factory/core'`, `'../../core/x.mjs'` and `import('lodash')` appended to `dist/view.mjs`, the script exits 1 with `FAIL dist imports nothing outside the plugin folder (view.mjs: @software-factory/core, view.mjs: ../../core/x.mjs, view.mjs: lodash)`.
- Checks: `pnpm typecheck`, `lint`, `format:check`, `test` (219 pass, 0 fail), `build:check` and `smoke` all pass. No stray files left in the worktree.
- Scope: only the script, the `package.json` script, the CI step and one line in `packages/sf/CLAUDE.md`; all within the task's `touches`.
- nit: `packages/sf/test/install-test.mjs:3` says "Run with `pnpm install-test`", which is pnpm's built-in command; the `pnpm run install-test` form (used in CI and CLAUDE.md) is the working one. The task text says `pnpm install-test`, and the builder logged the assumption, so this is only a comment fix.
- nit: `packages/sf/test/install-test.mjs:51` the import scan is a regex over bundled text, so a specifier inside a string or comment (e.g. `from "x"`) would be a false positive; none today, and a false positive fails loudly.
