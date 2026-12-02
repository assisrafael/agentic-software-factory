---
status: done
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0003]
touches: [src/lib/storage/types.ts, src/lib/storage/db.ts, src/lib/storage/db.test.ts, src/lib/storage/, src/test/, package.json, README.md]
scouted: true
updated: 2026-12-02 02:03
started: 2026-12-02 01:52
branch: task/NOTE-0004-storage-schema
pr: https://github.com/assisrafael/notes-app/pull/6
worktree: /root/workspace/.worktrees/NOTE-0004-storage-schema
base_sha: f4b6a9e616524640fe47e715e418b7de5260a503
review_verdict: approved
reviewed_sha: f00f35b5f6a95b4ab661a7f25bff5955956df456
---

# Define data types and the IndexedDB database

## Goal
A typed IndexedDB database module defines the object stores that later repositories use.

## Details
Create src/lib/storage/types.ts and src/lib/storage/db.ts. Types: `Note` (id, title, body markdown, `folderId: string | null` (a note lives in exactly one folder, or the root when null), `tags: string[]`, createdAt, updatedAt), `Folder` (id, name, `parentId: string | null` for the nested tree, createdAt). Open/upgrade logic creates stores `notes` and `folders` with indexes useful for listing by folder and updatedAt, with a versioned schema. Export an `openDb()` that returns a promise for the database and a way to reset the connection in tests. Prefer the native IndexedDB API with a small promise wrapper; add a dependency only if clearly justified. Tags are stored on the note, not in a separate store.

## Acceptance criteria
- Tests (fake-indexeddb) show the database opens, creates the stores and indexes, and reopening an existing database works.
- `npm test`, `npm run typecheck` and `npm run lint` pass.

## Log

- 2026-12-02 01:41 dispatcher started a scout to guess which files this task touches
- 2026-12-02 01:41 scout guessed touches: src/lib/storage/types.ts, src/lib/storage/db.ts, src/lib/storage/db.test.ts, src/lib/storage/, src/test/, package.json, README.md
- 2026-12-02 01:52 dispatcher started builder in /root/workspace/.worktrees/NOTE-0004-storage-schema
- 2026-12-02 01:58 assumption: timestamps are epoch milliseconds; IndexedDB cannot index null, so root notes/top-level folders are absent from folder/parent indexes (list via by-updatedAt and filter)
- 2026-12-02 02:00 PR opened: https://github.com/assisrafael/notes-app/pull/6; npm test, typecheck, lint, format:check pass
- 2026-12-02 01:57 dispatcher started reviewer for f00f35b
- 2026-12-02 02:02 review approved (round 1), waiting for your merge
- 2026-12-02 02:03 PR https://github.com/assisrafael/notes-app/pull/6 labeled approved and merged into main on GitHub
- 2026-12-02 02:03 done: PR merged by the dispatcher
- 2026-12-02 02:03 removed worktree /root/workspace/.worktrees/NOTE-0004-storage-schema

## Result
Typed IndexedDB module (types.ts, db.ts, db.test.ts) with notes and folders stores, indexes, openDb()/resetDb(). PR: https://github.com/assisrafael/notes-app/pull/6

### Round 1 (2026-12-02 01:57) - approved
- Checks: `npm test` (4 files, 14 tests), `npm run typecheck` (0 errors) and `npm run lint` all pass. Diff touches only src/lib/storage/{types,db,db.test}.ts, which is in scope.
- Acceptance criteria met: tests cover opening, stores/indexes, and reopening with data kept. Types, versioned upgrade, `openDb()` and `resetDb()` match the Details.
- nit: src/lib/storage/db.ts (`request.onblocked`): rejecting on `blocked` leaves the open request pending. If the other tab later closes, the open succeeds and that connection is never closed or cached. Consider waiting instead, or closing the late connection.
- nit: src/lib/storage/db.test.ts (the "lists notes by folder" test): the readwrite transaction is not awaited before the next read. It works because IndexedDB orders transactions, but awaiting `tx.oncomplete` would be clearer.
