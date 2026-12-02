---
status: todo
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0011, NOTE-0012]
touches: [src/App.svelte]
---

# Create and delete notes from the UI

## Goal
The user can create a new note and delete the selected one.

## Details
A toolbar component src/lib/components/Toolbar.svelte mounted in the toolbar area with a "New note" button (creates and selects a note) and a "Delete" button for the selected note with a confirmation. Other toolbar actions (backup) are added later by their own tasks.

## Acceptance criteria
- Component tests cover creating (appears in the list, selected), deleting with confirm, cancel, and delete being disabled without a selection.
- Notes persist across a store reload in a test.
- `npm test`, `npm run typecheck` and `npm run lint` pass.
