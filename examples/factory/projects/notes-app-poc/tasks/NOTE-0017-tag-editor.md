---
status: todo
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0007, NOTE-0012]
touches: [src/lib/components/NoteEditor.svelte]
---

# Add and remove tags on a note

## Goal
The user can add and remove tags on the selected note.

## Details
src/lib/components/TagEditor.svelte, used inside the editor: shows the note's tags as chips with a remove button and an input that adds a tag on Enter. Use the tag normalization from the tags module.

## Acceptance criteria
- Component tests cover adding, removing, normalization and duplicates; changes persist in the note.
- `npm test`, `npm run typecheck` and `npm run lint` pass.
