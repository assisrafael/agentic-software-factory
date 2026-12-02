---
status: todo
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0007, NOTE-0013, NOTE-0017]
touches: [src/App.svelte, src/lib/stores/notes.ts]
---

# Filter notes by tag

## Goal
The sidebar lists all tags with counts and clicking one filters the note list.

## Details
src/lib/components/TagFilter.svelte mounted in the sidebar: tag list with counts, toggle to select/deselect a tag, and a tag filter in the notes store combined with the folder filter.

## Acceptance criteria
- Component tests cover listing tags with counts, filtering, clearing, and combining with a folder filter.
- `npm test`, `npm run typecheck` and `npm run lint` pass.
