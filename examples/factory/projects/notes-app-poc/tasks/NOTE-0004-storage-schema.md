---
status: todo
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0003]
---

# Define data types and the IndexedDB database

## Goal
A typed IndexedDB database module defines the object stores that later repositories use.

## Details
Create src/lib/storage/types.ts and src/lib/storage/db.ts. Types: `Note` (id, title, body markdown, `folderId: string | null` (a note lives in exactly one folder, or the root when null), `tags: string[]`, createdAt, updatedAt), `Folder` (id, name, `parentId: string | null` for the nested tree, createdAt). Open/upgrade logic creates stores `notes` and `folders` with indexes useful for listing by folder and updatedAt, with a versioned schema. Export an `openDb()` that returns a promise for the database and a way to reset the connection in tests. Prefer the native IndexedDB API with a small promise wrapper; add a dependency only if clearly justified. Tags are stored on the note, not in a separate store.

## Acceptance criteria
- Tests (fake-indexeddb) show the database opens, creates the stores and indexes, and reopening an existing database works.
- `npm test`, `npm run typecheck` and `npm run lint` pass.
