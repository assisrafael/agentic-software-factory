---
status: todo
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0027]
touches: [src/App.svelte]
---

# Empty and error states

## Goal
The UI handles empty data and storage failures clearly.

## Details
Add empty states (no notes, no notes in a folder, no tag or search results, nothing selected) and visible error handling when IndexedDB is unavailable or an operation fails (message in the UI instead of an unhandled rejection).

## Acceptance criteria
- Component tests cover each empty state and a storage failure message.
- `npm test`, `npm run typecheck` and `npm run lint` pass.
