---
status: todo
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0005, NOTE-0009]
touches: [src/lib/stores/notes.ts]
---

# Reactive notes store

## Goal
UI components read and change notes through one Svelte store.

## Details
src/lib/stores/notes.ts: a store that loads notes from the repository, exposes the list, the selected note id and the selected note, and actions create, update, delete, select that persist and update state. Other tasks later extend this file with folder, tag and search filtering, so keep it small and well-typed.

## Acceptance criteria
- Unit tests (fake-indexeddb) cover load, create, update, delete, select and the selected-note update after deletion.
- `npm test`, `npm run typecheck` and `npm run lint` pass.
