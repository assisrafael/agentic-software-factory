---
status: review
pr: https://github.com/assisrafael/todo-app/pull/14
repo: /root/workspace/.repos/todo-app
depends_on: [TODO-0004-test-setup, TODO-0010-bulk-actions, TODO-0011-validation-and-errors]
touches: [test/app.test.ts, test/helpers.ts, test/db.test.ts, test/routes.test.ts, test/, package.json]
scouted: true
updated: 2026-12-02 03:05
started: 2026-12-02 02:55
branch: task/TODO-0013-route-tests
worktree: /root/workspace/.repos/.worktrees/TODO-0013-route-tests
base_sha: 82c2308c73d9130d51504171072f1c3950a488eb
---

# Route tests for the whole app

## Goal
Automated tests covering every HTTP route.

## Details
- Use the setup from the test-setup task and call the Hono app directly (`app.request(...)`) with an in-memory db.
- Cover: home page, add, toggle, delete, edit/cancel/save, filters and counter, toggle-all, clear-completed, validation errors (422), and 404s for unknown ids.
- Assert on returned HTML fragments (key elements, out-of-band counter) not on exact whole-page markup.

## Acceptance criteria
- `npm test` passes.

<!-- Everything below is written by agents -->

## Log
- 2026-12-02 02:55 dispatcher started a scout to guess which files this task touches
- 2026-12-02 02:55 scout guessed touches: test/app.test.ts, test/helpers.ts, test/db.test.ts, test/routes.test.ts, test/, package.json
- 2026-12-02 02:55 dispatcher started builder in /root/workspace/.repos/.worktrees/TODO-0013-route-tests
- 2026-12-02 03:00 assumption: test/app.test.ts already covers most routes (39 tests), so I added test/routes.test.ts with only the missing cases instead of duplicating
- 2026-12-02 03:05 PR opened: https://github.com/assisrafael/todo-app/pull/14

## Result
Added test/routes.test.ts (6 tests): empty-db home, 404s for unknown/non-numeric ids on all id routes, 422 on missing title (POST/PUT), bulk actions on empty db, edit/cancel/save round trip. `npm test` (45 pass), lint, typecheck and format:check pass. PR: https://github.com/assisrafael/todo-app/pull/14
## Review
