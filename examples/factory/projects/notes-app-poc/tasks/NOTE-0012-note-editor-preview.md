---
status: todo
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0008, NOTE-0009, NOTE-0010]
touches: [src/App.svelte]
---

# Note editor with live preview

## Goal
The selected note can be edited in markdown and the rendered preview updates live.

## Details
src/lib/components/NoteEditor.svelte mounted in the editor area: a title input and a markdown textarea beside a preview pane that shows `renderMarkdown` output (via {@html}, safe because it is sanitized). Changes are saved to the store with a short debounce. Nothing is shown (or a hint) when no note is selected.

## Acceptance criteria
- Component tests cover editing title and body, preview updating on input, saving to the store, and the no-selection state.
- A test shows a `<script>` typed in the body does not appear in the preview DOM.
- `npm test`, `npm run typecheck` and `npm run lint` pass.
