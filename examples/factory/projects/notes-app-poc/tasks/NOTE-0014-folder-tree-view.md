---
status: todo
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0006, NOTE-0013]
touches: [src/App.svelte, src/lib/stores/notes.ts]
---

# Folder tree: view, create and filter

## Goal
The sidebar shows the nested folder tree; the user can create folders and filter the note list by folder.

## Details
src/lib/components/FolderTree.svelte mounted in the sidebar: shows "All notes" plus the nested tree (expand/collapse), a way to create a folder at the root or inside a selected one, and selecting a folder filters the note list (extend the notes store with a selected-folder filter; new notes are created in the selected folder). A folder store in its own file may be used.

## Acceptance criteria
- Component tests cover rendering nested folders, creating root and nested folders, and filtering the note list by folder.
- `npm test`, `npm run typecheck` and `npm run lint` pass.
