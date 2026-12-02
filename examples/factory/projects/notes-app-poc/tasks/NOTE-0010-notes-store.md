---
status: done
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0005, NOTE-0009]
touches: [src/lib/stores/notes.ts]
started: 2026-12-02 02:41
updated: 2026-12-02 02:50
branch: task/NOTE-0010-notes-store
worktree: /root/workspace/.repos/.worktrees/NOTE-0010-notes-store
base_sha: 161b72270602efc687c3411bceeb29feb0784ffd
pr: https://github.com/assisrafael/notes-app/pull/10
review_verdict: approved
reviewed_sha: 2ad5cc7caff351c1b91bdaff0e7cc273d57e9c32
---

# Reactive notes store

## Goal
UI components read and change notes through one Svelte store.

## Details
src/lib/stores/notes.ts: a store that loads notes from the repository, exposes the list, the selected note id and the selected note, and actions create, update, delete, select that persist and update state. Other tasks later extend this file with folder, tag and search filtering, so keep it small and well-typed.

## Acceptance criteria
- Unit tests (fake-indexeddb) cover load, create, update, delete, select and the selected-note update after deletion.
- `npm test`, `npm run typecheck` and `npm run lint` pass.

## Log

- 2026-12-02 02:41 dispatcher started builder in /root/workspace/.repos/.worktrees/NOTE-0010-notes-store
- 2026-12-02 02:48 assumption: create selects the new note; deleting the selected note clears the selection; delete action is named `remove`
- 2026-12-02 02:50 PR opened: https://github.com/assisrafael/notes-app/pull/10; npm test, typecheck and lint pass; status review
- 2026-12-02 02:46 dispatcher started reviewer for 587272a
- 2026-12-02 02:49 review approved (round 1), waiting for your merge
- 2026-12-02 02:49 synced with main cleanly; no file changed on both sides, so the approval carries over
- 2026-12-02 02:50 PR https://github.com/assisrafael/notes-app/pull/10 labeled approved and merged into main on GitHub
- 2026-12-02 02:50 done: PR merged by the dispatcher
- 2026-12-02 02:50 removed worktree /root/workspace/.repos/.worktrees/NOTE-0010-notes-store

## Result
Added src/lib/stores/notes.ts (notes, selectedId, selectedNote, load, create, update, remove, select, reset) with unit tests in notes.test.ts. PR: https://github.com/assisrafael/notes-app/pull/10

## Review

### Round 1 (2026-12-02 02:46) - approved

Checks (run on 587272a): `npm test` 7 files / 46 tests passed; `npm run typecheck` 0 errors, 0 warnings; `npm run lint` clean; `npm run format:check` clean. The worktree is clean afterwards.

Acceptance criteria: met. The store (`notes`, `selectedId`, `selectedNote`, `load`, `create`, `update`, `remove`, `select`) is small and typed. The tests use fake-indexeddb through the storage layer and cover load, create, update, delete, select and the selected note after deletion. The diff touches only `src/lib/stores/notes.ts` and its test, so there is no scope creep.

- nit: src/lib/stores/notes.ts:48 - `remove` filters the list and clears the selection even when `deleteNote` returns false. That is harmless and arguably right, since it drops stale state, but it is undocumented.
- nit: src/lib/stores/notes.ts:22 - `load` overwrites the list. A `create` or `update` still in flight can be lost if it resolves before `load` and the stale read lands after. This is unlikely for a PoC and can be addressed when filters are added.
- nit: src/lib/stores/notes.ts:60 - `reset` is exported only for tests. Acceptable, and documented in its JSDoc.
