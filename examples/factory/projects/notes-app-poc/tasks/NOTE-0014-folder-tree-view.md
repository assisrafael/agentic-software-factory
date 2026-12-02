---
status: done
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0006, NOTE-0013]
touches: [src/App.svelte, src/lib/stores/notes.ts]
started: 2026-12-02 05:39
updated: 2026-12-02 05:49
pr: https://github.com/assisrafael/notes-app/pull/21
branch: task/NOTE-0014-folder-tree-view
worktree: /root/workspace/.repos/.worktrees/NOTE-0014-folder-tree-view
base_sha: 37a8705be24b3d420086c45aaf1416fcd70dde2d
review_verdict: approved
reviewed_sha: 5b4591961af45f5cda75dc5f3a29463741b4b1c9
---

# Folder tree: view, create and filter

## Goal
The sidebar shows the nested folder tree; the user can create folders and filter the note list by folder.

## Details
src/lib/components/FolderTree.svelte mounted in the sidebar: shows "All notes" plus the nested tree (expand/collapse), a way to create a folder at the root or inside a selected one, and selecting a folder filters the note list (extend the notes store with a selected-folder filter; new notes are created in the selected folder). A folder store in its own file may be used.

## Acceptance criteria
- Component tests cover rendering nested folders, creating root and nested folders, and filtering the note list by folder.
- `npm test`, `npm run typecheck` and `npm run lint` pass.

## Log

- 2026-12-02 05:39 dispatcher started builder in /root/workspace/.repos/.worktrees/NOTE-0014-folder-tree-view
- 2026-12-02 05:41 assumption: selecting a folder filters to notes directly in it (not sub-folders); creating a folder selects it
- 2026-12-02 05:41 PR opened: https://github.com/assisrafael/notes-app/pull/21
- 2026-12-02 05:44 dispatcher started reviewer for 7dad85a
- 2026-12-02 05:49 review approved (round 1), waiting for your merge
- 2026-12-02 05:49 synced with main cleanly; no file changed on both sides, so the approval carries over
- 2026-12-02 05:49 PR https://github.com/assisrafael/notes-app/pull/21 labeled approved and merged into main on GitHub
- 2026-12-02 05:49 done: PR merged by the dispatcher
- 2026-12-02 05:49 removed worktree /root/workspace/.repos/.worktrees/NOTE-0014-folder-tree-view

## Result
FolderTree sidebar with nested tree, folder creation and folder filter; tests, typecheck, lint pass. PR #21.

## Review

### Round 1 (2026-12-02 05:44) - approved

Checks (run in the worktree): `npm test` 16 files / 112 tests passed; `npm run typecheck` 0 errors, 0 warnings; `npm run lint` clean. `git status` clean afterwards.

Acceptance criteria: nested tree with expand/collapse and "All notes", root and nested folder creation, folder filter (`visibleNotes`), and new notes created in the selected folder are all implemented. Component tests cover rendering nested folders, creating root and nested folders, and filtering. Changes stay within the task (App.svelte, notes store, plus the small NoteList switch to `visibleNotes`, which the filter needs).

- nit: src/lib/stores/notes.ts (`searchResults`): search results are not narrowed by the selected folder. Probably the search task's concern; confirm it is intended.
- nit: src/lib/components/FolderTree.svelte:55-60: pressing Enter in the name field creates inside the selected folder, while root creation needs the separate "Add at root" button. Works and is tested, just slightly implicit.
- nit: src/lib/components/FolderTree.test.ts: the "creates notes in it" assertion calls the store's `create()` directly, not through the Toolbar. Fine for the store contract.
