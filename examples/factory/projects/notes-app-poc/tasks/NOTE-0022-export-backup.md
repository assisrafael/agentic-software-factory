---
status: done
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0005, NOTE-0006, NOTE-0007]
touches: [src/lib/backup/export.ts, src/lib/backup/export.test.ts, src/lib/backup/, src/lib/storage/notes.ts, src/lib/storage/folders.ts, src/lib/storage/types.ts]
scouted: true
updated: 2026-12-02 05:27
started: 2026-12-02 05:17
branch: task/NOTE-0022-export-backup
worktree: /root/workspace/.repos/.worktrees/NOTE-0022-export-backup
base_sha: 9da567dbc4c2a1a1ee5a05e763db2889b41a46cc
pr: https://github.com/assisrafael/notes-app/pull/16
review_verdict: approved
reviewed_sha: a3a5275abc3ddbc14c96e0b42d0a333ee1ef7aeb
---

# Export all data as JSON

## Goal
A module serializes all notes and folders (with tags) to a versioned JSON document.

## Details
src/lib/backup/export.ts: `exportData()` reads all notes and folders from the repositories and returns a JSON-serializable object with a format name, a `version` and an export timestamp, plus a helper that produces the file name and a Blob/string for download. No UI in this task.

## Acceptance criteria
- Unit tests cover the shape of the export, tags and folder tree included, and an empty database.
- `npm test`, `npm run typecheck` and `npm run lint` pass.

## Log

- 2026-12-02 05:17 dispatcher started a scout to guess which files this task touches
- 2026-12-02 05:17 scout guessed touches: src/lib/backup/export.ts, src/lib/backup/export.test.ts, src/lib/backup/, src/lib/storage/notes.ts, src/lib/storage/folders.ts, src/lib/storage/types.ts
- 2026-12-02 05:17 dispatcher started builder in /root/workspace/.repos/.worktrees/NOTE-0022-export-backup
- 2026-12-02 05:20 assumption: format `notes-app-backup` v1, ISO exportedAt, includes both flat folders and nested folderTree
- 2026-12-02 05:20 npm test, typecheck and lint pass; PR opened: https://github.com/assisrafael/notes-app/pull/16
- 2026-12-02 05:22 dispatcher started reviewer for 323613d
- 2026-12-02 05:27 review approved (round 1), waiting for your merge
- 2026-12-02 05:27 synced with main cleanly; no file changed on both sides, so the approval carries over
- 2026-12-02 05:27 PR https://github.com/assisrafael/notes-app/pull/16 labeled approved and merged into main on GitHub
- 2026-12-02 05:27 done: PR merged by the dispatcher
- 2026-12-02 05:27 removed worktree /root/workspace/.repos/.worktrees/NOTE-0022-export-backup

## Result
Added `src/lib/backup/export.ts` (`exportData`, `exportFileName`, `createExportFile`) with tests. PR: https://github.com/assisrafael/notes-app/pull/16

## Review

### Round 1 (2026-12-02 05:22) - approved

Checks: `npm test` 11 files / 86 tests passed; `npm run typecheck` 0 errors, 0 warnings; `npm run lint` clean. `git status` clean. The diff touches only `src/lib/backup/export.ts` and `export.test.ts`; no scope creep.

Acceptance criteria: met. Tests cover the export shape, tags, folder tree and the empty database, and the helper returns a file name, string and Blob.

- nit: `src/lib/backup/export.ts:24` - `listFolders()` and `listNotes()` run in separate IndexedDB transactions via `Promise.all`. A write between them could give an inconsistent snapshot, for example a note whose folder is missing from the export. Unlikely for a single-user app, but worth knowing before the import task.
- nit: `src/lib/backup/export.ts:19` - `version: number` could be typed `typeof EXPORT_VERSION` for consistency with `format`. This is cosmetic.
- nit: `src/lib/backup/export.ts:40` - the doc comment example says `...05-17-00Z`; the test uses a non-zero seconds value. This is cosmetic.
