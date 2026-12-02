---
status: done
pr: https://github.com/assisrafael/todo-app/pull/13
repo: /root/workspace/.repos/todo-app
depends_on: [TODO-0006-toggle-todo, TODO-0009-filters-and-counter]
touches: [src/app.tsx, src/db.ts, src/views/Filters.tsx, src/views/TodoCount.tsx, src/views/TodoList.tsx, src/views/TodoItem.tsx, src/views/Layout.tsx, src/views/, public/styles.css, test/app.test.ts, test/db.test.ts, test/helpers.ts, README.md]
scouted: true
updated: 2026-12-02 02:41
started: 2026-12-02 02:03
branch: task/TODO-0010-bulk-actions
worktree: /root/workspace/.worktrees/TODO-0010-bulk-actions
base_sha: 70af2f94c776eec073317a295e0c3762f4c2a94e
review_verdict: approved
reviewed_sha: fb608c9256008ab47eece64347a6bd42dedb980b
---

# Toggle all and clear completed

## Goal
Two bulk actions: a "mark all complete" control and a "Clear completed" button.

## Details
- `POST /todos/toggle-all`: if any todo is active, mark all completed, otherwise mark all active. Returns the refreshed list (respecting the current filter) and updates the counter out-of-band.
- `DELETE /todos/completed`: removes completed todos and returns the refreshed list and counter. The button is hidden when there are no completed todos.

## Acceptance criteria
- Both actions work without a reload and keep the list, filter and counter consistent.

<!-- Everything below is written by agents -->

## Log
- 2026-12-02 01:52 dispatcher started a scout to guess which files this task touches
- 2026-12-02 01:52 scout guessed touches: src/app.tsx, src/db.ts, src/views/Filters.tsx, src/views/TodoCount.tsx, src/views/TodoList.tsx, src/views/TodoItem.tsx, src/views/Layout.tsx, src/views/, public/styles.css, test/app.test.ts, test/db.test.ts, test/helpers.ts, README.md
- 2026-12-02 02:03 dispatcher started builder in /root/workspace/.worktrees/TODO-0010-bulk-actions
- 2026-12-02 02:20 builder implemented bulk actions; assumed filter comes from HX-Current-URL; PR opened, checks pass
- 2026-12-02 02:39 dispatcher started reviewer for fb608c9
- 2026-12-02 02:41 review approved (round 1), waiting for your merge
- 2026-12-02 02:41 PR https://github.com/assisrafael/todo-app/pull/13 labeled approved and merged into main on GitHub
- 2026-12-02 02:41 done: PR merged by the dispatcher
- 2026-12-02 02:41 removed worktree /root/workspace/.worktrees/TODO-0010-bulk-actions

## Result
PR: https://github.com/assisrafael/todo-app/pull/13. Both bulk actions implemented with tests (39 passing); typecheck, lint, prettier clean.
## Review

### Round 1 (2026-12-02 02:39) - approved
- Checks: `npm test` 39 pass / 0 fail; `npm run typecheck`, `npm run lint`, `npm run format:check` all clean.
- Acceptance: both endpoints exist, return the list for the current filter plus out-of-band counter and Clear-completed button; the button is `hidden` when there are no completed todos. Add, toggle and delete also refresh the button out-of-band, so list, filter and counter stay consistent.
- Scope: changes stay within the task's `touches` (plus the new `src/views/BulkActions.tsx`); the one edited assertion in `test/app.test.ts` (`/class="completed"|checked/`) is needed because the new button text contains "completed".
- nit: `src/views/BulkActions.tsx` (ToggleAll): the label is always "Mark all complete", even when everything is already complete (the action then reactivates all). Consider a label that reflects the action.
- nit: `src/app.tsx` (`currentFilter`): the filter is read from `HX-Current-URL`, which is a reasonable assumption (logged by the builder), but there is no test for a malformed URL or an unknown filter value falling back to "all".
