---
status: done
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0004]
touches: [src/lib/storage/notes.ts, src/lib/storage/notes.test.ts, src/lib/storage/types.ts, src/lib/storage/db.ts]
scouted: true
updated: 2026-12-02 02:38
pr: https://github.com/assisrafael/notes-app/pull/8
started: 2026-12-02 02:03
branch: task/NOTE-0005-notes-repository
worktree: /root/workspace/.worktrees/NOTE-0005-notes-repository
base_sha: f9d018dc739dacc9661cc5ee3973020d54831823
review_verdict: approved
reviewed_sha: b9e8165d757855310caa2f0d6baf85bd20e6f443
---

# Notes repository (CRUD)

## Goal
A typed repository persists notes in IndexedDB.

## Details
src/lib/storage/notes.ts: create (generates id and timestamps, defaults title/body/folder/tags), get, update (bumps updatedAt, partial patch), delete, list (sorted by updatedAt descending) and list by folder. Pure data layer, no UI or Svelte imports.

## Acceptance criteria
- Unit tests cover create, get, update, delete, list ordering, list by folder, and operations on a missing id.
- `npm test`, `npm run typecheck` and `npm run lint` pass.

## Log

- 2026-12-02 02:03 dispatcher started a scout to guess which files this task touches
- 2026-12-02 02:03 scout guessed touches: src/lib/storage/notes.ts, src/lib/storage/notes.test.ts, src/lib/storage/types.ts, src/lib/storage/db.ts
- 2026-12-02 02:03 dispatcher started builder in /root/workspace/.worktrees/NOTE-0005-notes-repository
- 2026-12-02 02:09 assumption: missing id returns undefined (get/update) or false (delete); updatedAt strictly increases on update; list by folder null = root notes
- 2026-12-02 02:10 PR opened: https://github.com/assisrafael/notes-app/pull/8; npm test, typecheck, lint pass
- 2026-12-02 02:33 dispatcher started reviewer for b9e8165

### Round 1 (2026-12-02 02:33) - approved

Checks (run in the worktree): `npm test` 5 files / 28 tests passed; `npm run typecheck` 0 errors, 0 warnings; `npm run lint` clean; `npm run format:check` clean. `git status` unchanged.

Acceptance criteria: all met. `notes.ts` provides create, get, update (partial patch, bumps `updatedAt`), delete, list (updatedAt descending) and list by folder, with no UI or Svelte imports. Tests cover create, get, update, delete, ordering, folder listing and missing ids. Scope: only `notes.ts` and `notes.test.ts` were added, and both are within `touches`.

- nit: `src/lib/storage/notes.ts` (`updateNote`): the `+1` guard keeps `updatedAt` strictly increasing but is not covered by a test (the tests use fake timers with distinct times). A same-millisecond update test would pin it down.
- nit: `src/lib/storage/notes.ts` (`NewNote` and `NotePatch`): the two types are identical. One shared alias would be simpler, though separate names are readable.
- nit: `src/lib/storage/notes.ts` (`listNotesByFolder`): it queries `NOTES_BY_FOLDER` and sorts in memory, although `NOTES_BY_FOLDER_UPDATED` exists. This is fine at the current scale.
- 2026-12-02 02:38 review approved (round 1), waiting for your merge
- 2026-12-02 02:38 PR https://github.com/assisrafael/notes-app/pull/8 labeled approved and merged into main on GitHub
- 2026-12-02 02:38 done: PR merged by the dispatcher
- 2026-12-02 02:39 removed worktree /root/workspace/.worktrees/NOTE-0005-notes-repository
