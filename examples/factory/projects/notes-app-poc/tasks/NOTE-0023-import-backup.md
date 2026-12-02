---
status: done
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0022]
touches: [src/lib/backup/import.ts, src/lib/backup/import.test.ts, src/lib/backup/export.ts, src/lib/storage/db.ts, src/lib/storage/notes.ts, src/lib/storage/folders.ts, src/lib/storage/types.ts, src/lib/stores/notes.ts, src/lib/search/index.ts]
scouted: true
updated: 2026-12-02 05:39
pr: https://github.com/assisrafael/notes-app/pull/19
started: 2026-12-02 05:28
branch: task/NOTE-0023-import-backup
worktree: /root/workspace/.repos/.worktrees/NOTE-0023-import-backup
base_sha: a8fcb9520a1dac464c145d0a0da9a33f9228d61b
review_verdict: approved
reviewed_sha: 435fa8a9b84fc329accc25c7e6c1097d9dd3507b
---

# Import and restore with validation

## Goal
A module validates a backup JSON and restores it into IndexedDB.

## Details
src/lib/backup/import.ts: parse and validate (format name, version, field types, folder parent references, no cycles, notes referencing existing folders) with clear error messages and no changes to the database when validation fails. Restore semantic: the plan does not decide merge vs replace; use a non-destructive merge by id (upsert) unless that proves unworkable, and record the choice in the Log.

## Acceptance criteria
- Unit tests cover round trip export then import into an empty database, invalid JSON, wrong version, bad references (database unchanged), and merging into existing data.
- `npm test`, `npm run typecheck` and `npm run lint` pass.

## Log

- 2026-12-02 05:28 dispatcher started a scout to guess which files this task touches
- 2026-12-02 05:28 scout guessed touches: src/lib/backup/import.ts, src/lib/backup/import.test.ts, src/lib/backup/export.ts, src/lib/storage/db.ts, src/lib/storage/notes.ts, src/lib/storage/folders.ts, src/lib/storage/types.ts, src/lib/stores/notes.ts, src/lib/search/index.ts
- 2026-12-02 05:28 dispatcher started builder in /root/workspace/.repos/.worktrees/NOTE-0023-import-backup
- 2026-12-02 05:35 assumption: restore is a non-destructive merge by id (upsert) in one transaction; nothing is deleted. It works fine, so no replace mode.
- 2026-12-02 05:35 assumption: notes must reference folders present in the backup; folderTree in the file is ignored; callers reload the store and search index after import.
- 2026-12-02 05:35 PR opened: https://github.com/assisrafael/notes-app/pull/19; npm test, typecheck and lint pass
- 2026-12-02 05:33 dispatcher started reviewer for 78858f2
- 2026-12-02 05:38 review approved (round 1), waiting for your merge
- 2026-12-02 05:38 synced with main cleanly; no file changed on both sides, so the approval carries over
- 2026-12-02 05:39 PR https://github.com/assisrafael/notes-app/pull/19 labeled approved and merged into main on GitHub
- 2026-12-02 05:39 done: PR merged by the dispatcher
- 2026-12-02 05:39 removed worktree /root/workspace/.repos/.worktrees/NOTE-0023-import-backup

## Result
Added src/lib/backup/import.ts (parseBackup, importData, ImportError) and import.test.ts. PR: https://github.com/assisrafael/notes-app/pull/19

### Round 1 (2026-12-02 05:33) - approved

- Acceptance criteria: met. `parseBackup`/`importData` validate format, version, field types, duplicate ids, folder parents, cycles and note folder references. The restore is a single-transaction upsert by id, and the choice is recorded in the Log. Tests cover round trip, invalid JSON, wrong version, bad references with the database unchanged, and merge into existing data.
- Checks: `npm test` passed (13 files, 99 tests), `npm run typecheck` reported 0 errors, `npm run lint` was clean. `git status` is clean.
- Scope: only `src/lib/backup/import.ts` and `import.test.ts` were added. No other areas were touched.
- nit: `src/lib/backup/import.test.ts:14` hardcodes `'notes-app'` in `deleteDatabase`. Import `DB_NAME` from `../storage/db` instead.
- nit: `src/lib/backup/import.ts:97` uses `return fail(...)` in the catch block while every other call is bare `fail(...)`. It works, but it is inconsistent.
