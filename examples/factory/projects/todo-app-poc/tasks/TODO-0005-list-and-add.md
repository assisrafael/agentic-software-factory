---
status: done
repo: /root/workspace/.repos/todo-app
depends_on: [TODO-0002-sqlite-storage, TODO-0003-layout-and-htmx]
touches: [src/app.tsx, src/app.test.ts, src/views/TodoItem.tsx, src/views/TodoList.tsx, src/views/Layout.tsx, src/db.ts, public/styles.css, README.md]
scouted: true
updated: 2026-12-02 01:08
started: 2026-12-02 00:57
pr: https://github.com/assisrafael/todo-app/pull/5
branch: task/TODO-0005-list-and-add
worktree: /root/workspace/.worktrees/TODO-0005-list-and-add
base_sha: e45928080380b9e827fbcab23cf09fd1585899bc
review_verdict: approved
reviewed_sha: 78a9e4d3da3492f73cf868ab7217c831cdb31e0a
---

# List todos and add new ones

## Goal
The home page lists todos and a form adds new ones without a full page reload.

## Details
- `src/views/TodoItem.tsx` and `src/views/TodoList.tsx` Hono JSX components. Each item has a stable id like `todo-<id>`.
- `GET /` renders the layout, an add form and the list.
- Add form: `hx-post="/todos"`, `hx-target="#todo-list"`, `hx-swap="beforeend"`; the input is cleared after a successful add.
- `POST /todos` creates the todo and returns only the new `TodoItem` fragment (HTML, not JSON). Reject an empty title with 400 for now (richer validation is another task).

## Acceptance criteria
- Adding a todo appends it to the list without a reload and it survives a refresh.
- `npm run typecheck` passes.

<!-- Everything below is written by agents -->

## Log
- 2026-12-02 00:47 dispatcher started a scout to guess which files this task touches
- 2026-12-02 00:47 scout guessed touches: src/app.tsx, src/app.test.ts, src/views/TodoItem.tsx, src/views/TodoList.tsx, src/views/Layout.tsx, src/db.ts, public/styles.css, README.md
- 2026-12-02 00:57 dispatcher started builder in /root/workspace/.worktrees/TODO-0005-list-and-add

- 2026-12-02 01:10 builder: implemented list + add (TodoItem, TodoList, GET /, POST /todos); assumptions: title trimmed, 201 on success, plain-text 400; typecheck and 15 tests pass; PR #5 opened
- 2026-12-02 01:02 dispatcher started reviewer for 78a9e4d
- 2026-12-02 01:07 review approved (round 1), waiting for your merge
- 2026-12-02 01:08 PR https://github.com/assisrafael/todo-app/pull/5 labeled approved and merged into main on GitHub
- 2026-12-02 01:08 done: PR merged by the dispatcher
- 2026-12-02 01:08 removed worktree /root/workspace/.worktrees/TODO-0005-list-and-add

## Result
## Review

### Round 1 (2026-12-02 01:02) - approved
- Checks: `npm run typecheck` passes; `npm test` passes (15 tests, 0 failures). No lint script exists.
- Acceptance criteria met: GET / renders layout, add form (`hx-post="/todos"`, `hx-target="#todo-list"`, `hx-swap="beforeend"`) and list; POST /todos returns only the `<li id="todo-<id>">` fragment, empty title gives 400; items persist via db and show after refresh; the form resets after a successful request.
- nit: `test/app.test.ts` - tests accept status 200 or 201; the builder chose 201, so assert 201 exactly.
- nit: `src/app.tsx` (POST /todos) - the 400 is plain text; fine for now since htmx does not swap 4xx responses, but the user gets no visible error (richer validation is another task).
- Scope: only app.tsx, two new views and tests changed; the `touches` guesses for Layout.tsx, db.ts, styles.css and README.md were not needed. No out-of-scope edits.
