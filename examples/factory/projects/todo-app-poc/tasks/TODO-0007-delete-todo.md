---
status: todo
repo: /root/workspace/.repos/todo-app
depends_on: [TODO-0005-list-and-add]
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
## Result
## Review
