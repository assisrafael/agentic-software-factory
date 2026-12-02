---
status: todo
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0026, NOTE-0028]
---

# Component tests across the main flows

## Goal
The main user flows are covered end to end at the component level, in Vitest.

## Details
Add integration-style component tests that render the whole App with fake-indexeddb: create, edit with preview, delete; folder create, move note; tag add and filter; search; export then import. Fill gaps only; do not duplicate existing tests. No Playwright or real-browser tests.

## Acceptance criteria
- `npm test` passes with the new flow tests.
- `npm run typecheck` and `npm run lint` pass.
