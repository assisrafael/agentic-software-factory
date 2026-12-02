---
status: done
repo: /root/workspace/.repos/todo-app
depends_on: [TODO-0005-list-and-add]
touches: [src/app.tsx, src/db.ts, src/views/TodoItem.tsx, src/views/TodoList.tsx, public/styles.css, test/app.test.ts, test/db.test.ts, test/helpers.ts, README.md]
scouted: true
updated: 2026-12-02 01:31
pr: https://github.com/assisrafael/todo-app/pull/9
started: 2026-12-02 01:20
branch: task/TODO-0007-delete-todo
worktree: /root/workspace/.worktrees/TODO-0007-delete-todo
base_sha: 8296f7e514315335d5de24e264ff6bb1997880c4
review_verdict: approved
reviewed_sha: ce28672b4b706d591362a58849fd50ed2ffee6db
---

# Delete a todo

## Goal
Each todo has a delete button that removes it without a page reload.

## Details
- Button in `TodoItem` with `hx-delete="/todos/:id"`, `hx-target="#todo-<id>"`, `hx-swap="outerHTML"`.
- `DELETE /todos/:id` deletes and returns an empty 200 body (so the element is removed). Unknown id returns 404.

## Acceptance criteria
- Deleting removes the item immediately and it stays gone after refresh.

<!-- Everything below is written by agents -->

## Log
- 2026-12-02 01:08 dispatcher started a scout to guess which files this task touches
- 2026-12-02 01:08 scout guessed touches: src/app.tsx, src/db.ts, src/views/TodoItem.tsx, src/views/TodoList.tsx, public/styles.css, test/app.test.ts, test/db.test.ts, test/helpers.ts, README.md
- 2026-12-02 01:20 dispatcher started builder in /root/workspace/.worktrees/TODO-0007-delete-todo

- 2026-12-02 01:35 builder implemented delete (button + DELETE route, reused existing deleteTodo), tests/typecheck/lint pass, opened PR #9
- 2026-12-02 01:25 dispatcher started reviewer for ce28672
- 2026-12-02 01:30 review approved (round 1), waiting for your merge
- 2026-12-02 01:31 PR https://github.com/assisrafael/todo-app/pull/9 labeled approved and merged into main on GitHub
- 2026-12-02 01:31 done: PR merged by the dispatcher
- 2026-12-02 01:31 removed worktree /root/workspace/.worktrees/TODO-0007-delete-todo

## Result
## Review

### Round 1 (2026-12-02 01:25) - approved
- Acceptance: met. `TodoItem` has a button with `hx-delete="/todos/:id"`, `hx-target="#todo-<id>"`, `hx-swap="outerHTML"`. `DELETE /todos/:id` returns an empty 200, or 404 for an unknown id. A test confirms the item stays gone after reloading `/`.
- Checks: `npm test` 21/21 pass, `npm run typecheck`, `npm run lint` and `npm run format:check` all clean.
- Scope: only `src/app.tsx`, `src/views/TodoItem.tsx` and `test/app.test.ts` changed. The existing `deleteTodo` is reused.
- nit: `src/app.tsx:60` - `Number(c.req.param('id'))` gives NaN for a non-numeric id. It falls to 404 because nothing is deleted, which is fine. The toggle route behaves the same.
- nit: `src/views/TodoItem.tsx:15` - the Delete button has no styling in `public/styles.css`. That is cosmetic and not required by the task.
