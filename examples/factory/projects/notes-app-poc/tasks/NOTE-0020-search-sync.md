---
status: todo
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0010, NOTE-0019]
touches: [src/lib/stores/notes.ts]
---

# Keep the search index in sync

## Goal
The index is built from stored notes at startup and updated on every note change.

## Details
Wire the index into the notes store: build after load, update on create, update, delete. Expose a way to rebuild fully (used after an import). Expose the search results/ranking through the store without UI.

## Acceptance criteria
- Unit tests show the index follows create, edit, delete and rebuild.
- `npm test`, `npm run typecheck` and `npm run lint` pass.
