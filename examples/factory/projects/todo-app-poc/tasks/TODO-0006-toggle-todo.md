---
status: done
repo: /root/workspace/.repos/todo-app
depends_on: [TODO-0005-list-and-add]
touches: [src/app.tsx, src/db.ts, src/views/TodoItem.tsx, src/views/TodoList.tsx, public/styles.css, test/app.test.ts, test/db.test.ts, test/helpers.ts, README.md]
scouted: true
updated: 2026-12-02 01:20
pr: https://github.com/assisrafael/todo-app/pull/8
started: 2026-12-02 01:16
branch: task/TODO-0006-toggle-todo
worktree: /root/workspace/.worktrees/TODO-0006-toggle-todo
base_sha: 310b1fa7dc50ff320734cc5d306b96f6d0524f24
review_verdict: approved
reviewed_sha: 96354f1b5fedcd5e78375911cfc97ab45b1ac728
merge_attempts: 1
---

# Toggle a todo as completed

## Goal
Clicking a checkbox toggles a todo's completed state via htmx.

## Details
- Checkbox in `TodoItem` with `hx-post="/todos/:id/toggle"`, `hx-target="#todo-<id>"`, `hx-swap="outerHTML"`.
- `POST /todos/:id/toggle` flips `completed` and returns the updated `TodoItem`. Unknown id returns 404.
- Completed items get a `completed` CSS class (struck-through text styling is another task, but add the class).

## Acceptance criteria
- Toggling works both ways and persists after refresh.

<!-- Everything below is written by agents -->

## Log
- 2026-12-02 01:08 dispatcher started a scout to guess which files this task touches
- 2026-12-02 01:08 scout guessed touches: src/app.tsx, src/db.ts, src/views/TodoItem.tsx, src/views/TodoList.tsx, public/styles.css, test/app.test.ts, test/db.test.ts, test/helpers.ts, README.md
- 2026-12-02 01:16 dispatcher started builder in /root/workspace/.worktrees/TODO-0006-toggle-todo
- 2026-12-02 01:30 builder implemented toggle (checkbox, POST /todos/:id/toggle, 404, completed class) with tests; test, typecheck, lint, format pass; PR opened
- 2026-12-02 01:30 assumption: checkbox placed before title; no CSS changes
- 2026-12-02 01:18 dispatcher started reviewer for 96354f1
- 2026-12-02 01:20 review approved (round 1), waiting for your merge
- 2026-12-02 01:20 merging the PR failed (Command failed: gh pr merge https://github.com/assisrafael/todo-app/pull/8 --merge; attempt 1 of 3); will sync again
- 2026-12-02 01:20 PR https://github.com/assisrafael/todo-app/pull/8 labeled approved and merged into main on GitHub
- 2026-12-02 01:20 done: PR merged by the dispatcher
- 2026-12-02 01:20 removed worktree /root/workspace/.worktrees/TODO-0006-toggle-todo

## Result
PR https://github.com/assisrafael/todo-app/pull/8 — toggle implemented and tested.

## Review

### Round 1 (2026-12-02 01:18) - approved
Checks (run in the worktree): `npm test` 18 pass / 0 fail; `npm run typecheck`, `npm run lint` and `npm run format:check` all clean.
- Acceptance: met. Toggling works both ways and persists (covered by the new test hitting `/` after each toggle). Checkbox has the required `hx-post`, `hx-target` and `hx-swap`. The route returns the updated `TodoItem`, with 404 for an unknown id. The `completed` class is applied.
- Scope: diff touches only `src/app.tsx`, `src/views/TodoItem.tsx` and `test/app.test.ts`, all within `touches`. No leftover debug code.
- nit: `src/app.tsx:49` - `setCompleted(...)!` uses a non-null assertion. It is safe here, since the row was just fetched, but reusing `todo` with `{ ...todo, completed: !todo.completed }` after the update would avoid it. Not blocking.
- nit: `test/app.test.ts` - the `/completed|checked/` regex on the untoggled output is loose. A match on `class="completed"` and `checked=` would be stricter. Not blocking.
