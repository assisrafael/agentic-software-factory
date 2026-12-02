---
status: done
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0004]
touches: [src/lib/storage/folders.ts, src/lib/storage/folders.test.ts, src/lib/storage/types.ts, src/lib/storage/db.ts]
scouted: true
updated: 2026-12-02 02:46
pr: https://github.com/assisrafael/notes-app/pull/9
started: 2026-12-02 02:39
branch: task/NOTE-0006-folders-repository
worktree: /root/workspace/.repos/.worktrees/NOTE-0006-folders-repository
base_sha: 161b72270602efc687c3411bceeb29feb0784ffd
review_verdict: approved
reviewed_sha: 29fb06bbbcf275f44f6d9c5e6768924b13285860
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
- 2026-12-02 02:39 dispatcher started builder in /root/workspace/.repos/.worktrees/NOTE-0006-folders-repository
- 2026-12-02 02:45 assumption: deleting a folder removes its sub-folders; their notes move to the root (folderId null, updatedAt bumped) in one transaction, as the task specifies
- 2026-12-02 02:45 assumption: create/move under a missing parent throws; get/rename/move/delete of a missing id return undefined/false; tree siblings sorted by name
- 2026-12-02 02:45 npm test, typecheck, lint and prettier pass; PR opened: https://github.com/assisrafael/notes-app/pull/9
- 2026-12-02 02:41 dispatcher started reviewer for 29fb06b
- 2026-12-02 02:46 review approved (round 1), waiting for your merge
- 2026-12-02 02:46 PR https://github.com/assisrafael/notes-app/pull/9 labeled approved and merged into main on GitHub
- 2026-12-02 02:46 done: PR merged by the dispatcher
- 2026-12-02 02:46 removed worktree /root/workspace/.repos/.worktrees/NOTE-0006-folders-repository

## Review

### Round 1 (2026-12-02 02:41) - approved

Checks (run in the worktree): `npm test` 7 files / 46 tests passed; `npm run typecheck` 0 errors, 0 warnings; `npm run lint` clean. `git status` clean.

Acceptance criteria: met. Tests cover nested create, rename, move (incl. back to root), cycle rejection (self and descendant), tree building, and delete cascade with notes moved to root (not deleted) and unrelated notes untouched. Delete and note updates share one transaction and use only the notes object store (no UI imports). The planner's assumption is recorded in the Log. Scope: only `folders.ts` and `folders.test.ts` were added.

- nit: src/lib/storage/folders.ts:12-25 - `promisify` and `done` helpers are likely duplicated from notes.ts; consider sharing them from db.ts in a later cleanup.
- nit: src/lib/storage/folders.ts:84-109 - the `problem` variable plus `break` is redundant (the loop condition `problem === null` is never needed after the breaks); throwing after abort directly would be simpler.
