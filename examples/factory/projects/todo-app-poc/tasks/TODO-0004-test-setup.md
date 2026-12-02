---
status: done
pr: https://github.com/assisrafael/todo-app/pull/4
repo: /root/workspace/.repos/todo-app
depends_on: [TODO-0001-scaffold, TODO-0002-sqlite-storage]
touches: [package.json, test/, test/helpers.ts, test/db.test.ts, package-lock.json, README.md, tsconfig.json, src/app.ts, src/db.ts]
scouted: true
updated: 2026-12-02 00:57
started: 2026-12-02 00:47
branch: task/TODO-0004-test-setup
worktree: /root/workspace/.worktrees/TODO-0004-test-setup
base_sha: 942de1577fa55f21d9b1bcf690d999f2c5ae3025
review_verdict: approved
reviewed_sha: 189f17643fb9284d3a8cfcca6e5c19413dda773e
---

# Test runner and database tests

## Goal
A working test setup and tests for the storage layer.

## Details
- Use Node's built-in test runner (`node:test`) with `tsx` (`node --import tsx --test`). Add an `npm test` script.
- Put tests under `test/`. Add a helper that builds an app with an in-memory db.
- Cover every repository function in `src/db.ts`, including filters and bulk operations.

## Acceptance criteria
- `npm test` passes and runs without touching `todos.db`.

<!-- Everything below is written by agents -->

## Log
- 2026-12-02 00:39 dispatcher started a scout to guess which files this task touches
- 2026-12-02 00:39 scout guessed touches: package.json, test/, test/helpers.ts, test/db.test.ts, package-lock.json, README.md, tsconfig.json, src/app.ts, src/db.ts
- 2026-12-02 00:47 dispatcher started builder in /root/workspace/.worktrees/TODO-0004-test-setup
- 2026-12-02 01:00 builder: moved src/app.test.ts to test/app.test.ts (assumption: all tests under test/); tsconfig unchanged; PR opened
- 2026-12-02 00:52 dispatcher started reviewer for 189f176
- 2026-12-02 00:57 review approved (round 1), waiting for your merge
- 2026-12-02 00:57 PR https://github.com/assisrafael/todo-app/pull/4 labeled approved and merged into main on GitHub
- 2026-12-02 00:57 done: PR merged by the dispatcher
- 2026-12-02 00:57 removed worktree /root/workspace/.worktrees/TODO-0004-test-setup

## Result
Added `npm test` (node:test + tsx), test/helpers.ts (in-memory app/db) and test/db.test.ts covering all db.ts functions. 12 tests pass, typecheck clean, todos.db untouched. PR: https://github.com/assisrafael/todo-app/pull/4

## Review

### Round 1 (2026-12-02 00:52) - approved
Checks: `npm test` 12 tests pass, 0 fail; `npm run typecheck` clean; no `todos.db` created, `git status` clean. All `src/db.ts` functions (including the filters, `setAllCompleted`, `clearCompleted`) are covered. Acceptance criteria met.
- nit: test/db.test.ts:19 - "createDb is idempotent on the schema" does not test idempotency (it only checks an empty list). Rename it, or call `createDb` twice on a file path.
- nit: tsconfig.json:13 - `include` is only `src`, so `npm run typecheck` does not type-check `test/`. The task lists tsconfig.json in touches, so consider adding `test` (this needs `rootDir` adjusted).
- nit: the move of src/app.test.ts to test/app.test.ts is a small scope extension, but it is consistent with "tests under test/" and is logged.
