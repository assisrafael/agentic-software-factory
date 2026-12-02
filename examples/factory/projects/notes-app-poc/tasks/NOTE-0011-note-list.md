---
status: todo
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0009, NOTE-0010]
touches: [src/App.svelte]
---

# Note list component

## Goal
The note list area shows the notes and lets the user select one.

## Details
src/lib/components/NoteList.svelte mounted in the shell's list area: shows the title (fallback "Untitled"), a short body snippet and the updated date, newest first, highlights the selected note and selects on click.

## Acceptance criteria
- Component tests cover rendering items, fallback title, ordering and selection click.
- `npm test`, `npm run typecheck` and `npm run lint` pass.
