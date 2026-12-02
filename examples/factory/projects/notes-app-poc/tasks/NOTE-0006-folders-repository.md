---
status: todo
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0004]
touches: [src/lib/storage/folders.ts, src/lib/storage/folders.test.ts, src/lib/storage/types.ts, src/lib/storage/db.ts]
scouted: true
updated: 2026-12-02 02:03
---

# Folders repository (nested tree)

## Goal
A typed repository persists a nested folder tree in IndexedDB.

## Details
src/lib/storage/folders.ts: create (with optional parent), get, rename, move (change parent), delete, list all, and a pure helper that builds a tree from the flat list. Moving a folder into itself or its own descendant must be rejected. Deleting a folder deletes its sub-folders; the notes inside them move to the root (folderId null) rather than being deleted — this is the planner's assumption, record it in the Log. Notes are changed through the notes store (object store) in the same transaction, without importing UI code.

## Acceptance criteria
- Unit tests cover create nested, rename, move, rejecting cycles, tree building, and delete cascade including that notes are moved to the root and not deleted.
- `npm test`, `npm run typecheck` and `npm run lint` pass.

## Log

- 2026-12-02 02:03 dispatcher started a scout to guess which files this task touches
- 2026-12-02 02:03 scout guessed touches: src/lib/storage/folders.ts, src/lib/storage/folders.test.ts, src/lib/storage/types.ts, src/lib/storage/db.ts
