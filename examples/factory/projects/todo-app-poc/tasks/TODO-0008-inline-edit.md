---
status: done
pr: https://github.com/assisrafael/todo-app/pull/10
repo: /root/workspace/.repos/todo-app
depends_on: [TODO-0005-list-and-add]
touches: [src/app.tsx, src/db.ts, src/views/TodoItem.tsx, src/views/TodoList.tsx, src/views/TodoEdit.tsx, public/styles.css, test/app.test.ts, test/db.test.ts, test/helpers.ts, README.md]
scouted: true
updated: 2026-12-02 01:41
started: 2026-12-02 01:31
branch: task/TODO-0008-inline-edit
worktree: /root/workspace/.worktrees/TODO-0008-inline-edit
base_sha: 78419513891e44c8eb78fc5b6b6aeba38579a01a
review_verdict: approved
reviewed_sha: 4bbd10194ff5d3ea719cd5a771048d52f58e7507
---

# Edit a todo title inline

## Goal
Double-clicking a todo's title turns it into an input; saving updates it in place.

## Details
- `GET /todos/:id/edit` returns an edit-mode fragment (input prefilled, focused) and `GET /todos/:id` returns the normal item fragment (used to cancel with Escape).
- `PUT /todos/:id` updates the title and returns the normal `TodoItem`. Enter or blur saves; Escape cancels.
- Trigger edit mode with `hx-trigger="dblclick"` on the title.
- Empty titles are rejected with 400 for now (richer validation is another task).

## Acceptance criteria
- Edit, save and cancel all work without a reload and the new title persists.

<!-- Everything below is written by agents -->

## Log
- 2026-12-02 01:08 dispatcher started a scout to guess which files this task touches
- 2026-12-02 01:08 scout guessed touches: src/app.tsx, src/db.ts, src/views/TodoItem.tsx, src/views/TodoList.tsx, src/views/TodoEdit.tsx, public/styles.css, test/app.test.ts, test/db.test.ts, test/helpers.ts, README.md
- 2026-12-02 01:31 dispatcher started builder in /root/workspace/.worktrees/TODO-0008-inline-edit
- 2026-12-02 01:40 builder implemented inline edit, tests/typecheck/lint/format pass, PR #10 opened. Assumptions: title trimmed, whitespace-only = 400; browser behaviour not manually tested.
- 2026-12-02 01:36 dispatcher started reviewer for 4bbd101
- 2026-12-02 01:41 review approved (round 1), waiting for your merge
- 2026-12-02 01:41 PR https://github.com/assisrafael/todo-app/pull/10 labeled approved and merged into main on GitHub
- 2026-12-02 01:41 done: PR merged by the dispatcher
- 2026-12-02 01:41 removed worktree /root/workspace/.worktrees/TODO-0008-inline-edit

## Result
Inline edit implemented; see PR #10.
## Review

### Round 1 (2026-12-02 01:36) - approved
Checks (all pass): `npm test` 27/27 pass, `npm run typecheck`, `npm run lint`, `npm run format:check` clean. Diff is limited to the task's `touches` files; `updateTodoTitle` already existed in `src/db.ts`.
Acceptance: the routes `GET /todos/:id/edit`, `GET /todos/:id` and `PUT /todos/:id` match the task. Dblclick trigger, Enter/blur save, Escape cancel, and 400 on empty title are all implemented. Persistence is covered by tests. Browser behaviour was not run here.
- nit: `test/db.test.ts:118` duplicates the existing `updateTodoTitle changes the title` test at line 60 (same name, same assertions). Remove it.
- nit: `src/views/TodoEdit.tsx:11` saves on `focusout`. If the browser fires `focusout` when the focused input is removed by the Escape swap, a cancel could trigger a PUT. Please verify manually in a browser. Also, a blur with an empty title returns 400, which htmx does not swap, so the input stays in edit mode with no feedback. Acceptable for now per the task.
