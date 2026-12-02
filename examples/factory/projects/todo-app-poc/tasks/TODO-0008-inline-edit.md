---
status: todo
repo: /root/workspace/.repos/todo-app
depends_on: [TODO-0005-list-and-add]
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
## Result
## Review
