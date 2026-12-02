---
status: todo
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0011, NOTE-0017, NOTE-0020]
touches: [src/App.svelte]
---

# Search box and ranked results

## Goal
The user can search notes from the UI and see ranked results.

## Details
src/lib/components/SearchBox.svelte in the toolbar area: typing filters the note list to ranked results (best first); clearing the query restores the normal list. Search works with the folder and tag filters as decided by the store; tags are searchable.

## Acceptance criteria
- Component tests cover ranked order, a tag match, clearing the query, and no-results.
- `npm test`, `npm run typecheck` and `npm run lint` pass.
