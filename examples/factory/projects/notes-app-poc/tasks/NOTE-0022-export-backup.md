---
status: todo
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0005, NOTE-0006, NOTE-0007]
---

# Export all data as JSON

## Goal
A module serializes all notes and folders (with tags) to a versioned JSON document.

## Details
src/lib/backup/export.ts: `exportData()` reads all notes and folders from the repositories and returns a JSON-serializable object with a format name, a `version` and an export timestamp, plus a helper that produces the file name and a Blob/string for download. No UI in this task.

## Acceptance criteria
- Unit tests cover the shape of the export, tags and folder tree included, and an empty database.
- `npm test`, `npm run typecheck` and `npm run lint` pass.
