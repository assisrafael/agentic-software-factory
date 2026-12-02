---
status: doing
repo: /root/workspace
depends_on: [SF-0001]
touches: [packages/core/, packages/sf/package.json, pnpm-lock.yaml]
started: 2026-12-02 09:31
updated: 2026-12-02 09:31
branch: task/SF-0002-core-package-scaffold
worktree: /root/.worktrees/SF-0002-core-package-scaffold
base_sha: 926aebf27d8e2e53110283dd237ce2ff5ca092bd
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
- 2026-12-02 09:38 assumption: root `typecheck` also runs core's tsconfig and root `test` glob also covers `packages/*/test/**/*.test.ts`
- 2026-12-02 09:40 PR opened: https://github.com/assisrafael/agentic-software-factory/pull/3; pnpm typecheck and pnpm test pass
- 2026-12-02 merge of main: resolved the task file conflict by keeping main's `## Log` section and moving this branch's two log lines (misplaced under Acceptance criteria) into it, keeping `## Result`

## Result
`packages/core` scaffolded; `packages/sf` depends on it via `workspace:*`. PR: https://github.com/assisrafael/agentic-software-factory/pull/3
