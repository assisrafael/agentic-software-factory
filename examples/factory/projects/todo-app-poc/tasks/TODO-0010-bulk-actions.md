---
status: todo
repo: /root/workspace/.repos/todo-app
depends_on: [TODO-0006-toggle-todo, TODO-0009-filters-and-counter]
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
## Result
## Review
