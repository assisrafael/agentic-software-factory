---
status: done
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0027]
touches: [src/App.svelte]
started: 2026-12-02 06:51
updated: 2026-12-02 07:01
pr: https://github.com/assisrafael/notes-app/pull/28
branch: task/NOTE-0028-empty-error-states
worktree: /root/workspace/.repos/.worktrees/NOTE-0028-empty-error-states
base_sha: b35d583f0d0444669fcd09a960d9dd020f964152
review_verdict: approved
reviewed_sha: 6a23b6f13a25e4dbf2f700b18db6bdf6afa89ef3
---

# Empty and error states

## Goal
The UI handles empty data and storage failures clearly.

## Details
Add empty states (no notes, no notes in a folder, no tag or search results, nothing selected) and visible error handling when IndexedDB is unavailable or an operation fails (message in the UI instead of an unhandled rejection).

## Acceptance criteria
- Component tests cover each empty state and a storage failure message.
- `npm test`, `npm run typecheck` and `npm run lint` pass.

## Log

- 2026-12-02 06:51 dispatcher started builder in /root/workspace/.repos/.worktrees/NOTE-0028-empty-error-states
- 2026-12-02 06:58 assumption: empty-state precedence is search > tag > folder > no notes; nothing-selected hint already existed and is now tested
- 2026-12-02 06:58 assumption: storage errors show in a shared dismissible banner (stores/errors.ts, ErrorBanner); backup and folder-tree keep their inline errors
- 2026-12-02 07:00 PR opened: https://github.com/assisrafael/notes-app/pull/28; npm test, typecheck, lint pass
- 2026-12-02 06:56 dispatcher started reviewer for 6a23b6f
- 2026-12-02 07:01 review approved (round 1), waiting for your merge
- 2026-12-02 07:01 PR https://github.com/assisrafael/notes-app/pull/28 labeled approved and merged into main on GitHub
- 2026-12-02 07:01 done: PR merged by the dispatcher
- 2026-12-02 07:01 removed worktree /root/workspace/.repos/.worktrees/NOTE-0028-empty-error-states

## Result
Empty states and a storage error banner added; component tests in src/lib/components/EmptyStates.test.ts. PR: https://github.com/assisrafael/notes-app/pull/28

## Review

### Round 1 (2026-12-02 06:56) - approved

Checks: `npm test` 22 files / 143 tests passed; `npm run typecheck` 0 errors, 0 warnings; `npm run lint` clean. `git status` clean after checks.

Acceptance criteria met: component tests in `src/lib/components/EmptyStates.test.ts` cover no notes, empty folder, empty tag, empty search, nothing selected, IndexedDB unavailable (banner + dismiss), a failed create, and `guard`.

- nit: `src/lib/components/FolderTree.svelte:3` and `src/lib/components/NoteList.svelte:13`: the new `guard` import is placed out of order relative to neighbouring imports; cosmetic only.
- nit: `src/lib/components/EmptyStates.test.ts:1-13`: imports are unordered (`svelte/store` import in the middle); cosmetic only.
- nit: the task's `touches` lists only `src/App.svelte`, but the change also edits several components and adds `stores/errors.ts` and `ErrorBanner.svelte`. These are all needed for the error handling, so I treat them as in scope, not out of scope.
