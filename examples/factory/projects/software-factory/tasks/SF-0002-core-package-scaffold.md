---
status: done
pr: https://github.com/assisrafael/agentic-software-factory/pull/3
repo: /root/workspace
depends_on: [SF-0001]
touches: [packages/core/, packages/sf/package.json, pnpm-lock.yaml]
started: 2026-12-02 09:31
updated: 2026-12-02 09:47
branch: task/SF-0002-core-package-scaffold
worktree: /root/.worktrees/SF-0002-core-package-scaffold
base_sha: 926aebf27d8e2e53110283dd237ce2ff5ca092bd
review_verdict: approved
reviewed_sha: c0d69b76ef729e63b395d451d5f2891bbf51941e
conflict_round: 1
---

# Scaffold packages/core (@software-factory/core)

## Goal
`packages/core/` exists as the workspace package `@software-factory/core` and `packages/sf` depends on it.

## Details
Create `packages/core/` with `package.json` (name `@software-factory/core`, private, ESM, TypeScript entry `src/index.ts`), its `tsconfig.json` and an empty-but-typed `src/index.ts`. Add `"@software-factory/core": "workspace:*"` to `packages/sf/package.json`. The library has no runtime dependencies. Include a one-test `node:test` file under `packages/core/test/`.

## Acceptance criteria
- `pnpm install` links the workspace package; `pnpm typecheck` and `pnpm test` pass.
- `packages/sf/package.json` lists the dependency as `workspace:*`.

## Log

- 2026-12-02 09:31 dispatcher started builder in /root/.worktrees/SF-0002-core-package-scaffold
- 2026-12-02 09:32 builder exited without setting a final status (ok: SF-0002 is done and in review: PR https://github.com/assisrafael/agentic-software-factory/pull/3. `pnpm install`, `pnpm typecheck` and `pnpm test` all pass (2 tests).  - **New package:** `packages/cor; log: /root/workspace/examples/factory/.dispatcher/logs/SF-0002-core-package-scaffold.log)
- 2026-12-02 09:37 repaired by hand: the builder edited the worktree's copy of this file, so status review and PR #3 were set here
- 2026-12-02 09:38 dispatcher started reviewer for 0a8cf87
- 2026-12-02 09:39 review approved (round 1), waiting for your merge
- 2026-12-02 09:45 resolve requested by hand: merging origin/main conflicted in examples/factory/projects/software-factory/tasks/SF-0002-core-package-scaffold.md; started a resolver (round 1)
- 2026-12-02 09:45 conflicts resolved at c0d69b7; the new tip gets a new review
- 2026-12-02 09:45 pushed task/SF-0002-core-package-scaffold to PR https://github.com/assisrafael/agentic-software-factory/pull/3
- 2026-12-02 09:45 dispatcher started reviewer for c0d69b7
- 2026-12-02 09:46 review approved (round 1), waiting for your merge
- 2026-12-02 09:46 PR https://github.com/assisrafael/agentic-software-factory/pull/3 labeled approved
- 2026-12-02 09:47 PR merged, but the local base branch could not be updated: Command failed: git -C /root/workspace merge --ff-only origin/main
- 2026-12-02 09:47 done: PR merged
- 2026-12-02 09:47 removed worktree /root/.worktrees/SF-0002-core-package-scaffold

## Review

### Round 1 (2026-12-02 09:38) - approved

- Acceptance: met. `pnpm install --frozen-lockfile` is up to date and links `packages/core` (lockfile has `link:../core`); `packages/sf/package.json` lists `"@software-factory/core": "workspace:*"`; core has private, ESM, `src/index.ts` entry, tsconfig, typed empty index and one `node:test` file; no runtime dependencies.
- Checks: `pnpm typecheck` passes (sf and core); `pnpm test` passes (2 tests, 0 fail). No `lint` script exists in the repo.
- Scope: root `package.json` changes (typecheck covers core, test glob adds `packages/*/test/`) are needed for the acceptance criteria. No unrelated edits.
- nit: `packages/core/package.json:7-11` declares both `main`/`types` and `exports`; `exports` alone would do (harmless).
- nit: `packages/core/test/index.test.ts:6` only asserts `typeof core === "object"`, which is weak, but fine for a scaffold one-test requirement.

### Round 1 (2026-12-02 09:45) - approved

- Acceptance: met at c0d69b7. `pnpm install --frozen-lockfile` is up to date; `packages/sf/package.json` lists `"@software-factory/core": "workspace:*"`; core is private, ESM, entry `src/index.ts`, has tsconfig, typed empty index, one `node:test` test, no runtime dependencies.
- Checks: `pnpm typecheck` passes (sf and core); `pnpm test` passes (2 tests, 0 fail). No lint script exists.
- Scope: `git diff main...HEAD` touches only core, `packages/sf/package.json`, root `package.json` (typecheck/test globs, needed for the criteria), `pnpm-lock.yaml` and this task file. The merge from main introduced no extra changes.
- nit: `packages/core/package.json:7-11` declares both `main`/`types` and `exports`; `exports` alone would do.
- nit: `packages/core/test/index.test.ts:6` only asserts `typeof core === "object"`; weak but fine for a scaffold.
