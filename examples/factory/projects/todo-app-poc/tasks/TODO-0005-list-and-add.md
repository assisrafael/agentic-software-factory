---
status: todo
repo: /root/workspace/.repos/todo-app
depends_on: [TODO-0002-sqlite-storage, TODO-0003-layout-and-htmx]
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
## Result
## Review
