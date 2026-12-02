---
status: todo
repo: /root/workspace/.repos/todo-app
depends_on: [TODO-0005-list-and-add, TODO-0008-inline-edit]
---

# Validation and error feedback

## Goal
Consistent title validation with visible error messages delivered through htmx.

## Details
- Rules for create and edit: trim whitespace; title must not be empty; maximum 200 characters.
- Invalid requests return 422 with an error fragment. Configure htmx (`htmx:beforeSwap` handler or `hx-target-error` style approach) so 422 responses are swapped into an `#error` region near the form (or the edit input) instead of being ignored.
- Errors clear on the next successful action or when the user types.
- Replace the temporary 400 responses from the add and edit tasks.

## Acceptance criteria
- Empty and over-long titles show a clear message and nothing is saved.

<!-- Everything below is written by agents -->

## Log
## Result
## Review
