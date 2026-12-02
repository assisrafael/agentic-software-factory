---
status: todo
repo: /root/workspace/.repos/todo-app
depends_on: [TODO-0005-list-and-add]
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
## Result
## Review
