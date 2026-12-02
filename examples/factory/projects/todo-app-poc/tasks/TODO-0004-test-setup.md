---
status: todo
repo: /root/workspace/.repos/todo-app
depends_on: [TODO-0001-scaffold, TODO-0002-sqlite-storage]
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
## Result
## Review
