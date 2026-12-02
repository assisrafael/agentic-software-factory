---
status: todo
repo: /root/workspace/.repos/todo-app
depends_on: [TODO-0004-test-setup, TODO-0010-bulk-actions, TODO-0011-validation-and-errors]
---

# Route tests for the whole app

## Goal
Automated tests covering every HTTP route.

## Details
- Use the setup from the test-setup task and call the Hono app directly (`app.request(...)`) with an in-memory db.
- Cover: home page, add, toggle, delete, edit/cancel/save, filters and counter, toggle-all, clear-completed, validation errors (422), and 404s for unknown ids.
- Assert on returned HTML fragments (key elements, out-of-band counter) not on exact whole-page markup.

## Acceptance criteria
- `npm test` passes.

<!-- Everything below is written by agents -->

## Log
## Result
## Review
