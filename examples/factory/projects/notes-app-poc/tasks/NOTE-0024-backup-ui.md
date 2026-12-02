---
status: todo
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0009, NOTE-0020, NOTE-0023]
touches: [src/App.svelte]
---

# Export and import buttons

## Goal
The user can export a backup file and import one from the UI.

## Details
src/lib/components/BackupControls.svelte mounted in the toolbar: an Export button downloading the JSON file and an Import button using a file input. After a successful import the notes store reloads and the search index is rebuilt; validation errors are shown to the user.

## Acceptance criteria
- Component tests cover export triggering a download with the expected content, import success refreshing the list, and an error message for an invalid file.
- `npm test`, `npm run typecheck` and `npm run lint` pass.
