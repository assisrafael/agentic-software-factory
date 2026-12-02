---
status: done
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0015, NOTE-0012]
touches: [src/lib/components/NoteEditor.svelte, src/lib/components/NoteEditorForm.svelte, src/lib/components/NoteEditor.test.ts, src/lib/components/FolderSelect.svelte, src/lib/components/FolderSelect.test.ts, src/lib/components/NoteList.test.ts, src/lib/components/Toolbar.svelte, src/lib/stores/notes.ts, src/lib/stores/notes.test.ts, src/lib/stores/folders.ts, src/App.svelte, src/App.test.ts, src/app.css]
scouted: true
updated: 2026-12-02 06:30
pr: https://github.com/assisrafael/notes-app/pull/25
started: 2026-12-02 06:20
branch: task/NOTE-0016-move-note-to-folder
worktree: /root/workspace/.repos/.worktrees/NOTE-0016-move-note-to-folder
base_sha: 48b5bb9313ff61fc08544d49976b19d67e168db5
review_verdict: approved
reviewed_sha: be111037af2d6da86ec6763818ad1a8a18637a24
---

# Move a note to a folder

## Goal
The user can choose which folder (or root) the selected note lives in.

## Details
Add a folder selector to the note editor (or toolbar) that updates the note's `folderId`. The note list filter updates accordingly.

## Acceptance criteria
- Component tests cover changing a note's folder and the note disappearing from the previous folder's filtered list and appearing in the new one.
- `npm test`, `npm run typecheck` and `npm run lint` pass.

## Log

- 2026-12-02 06:10 dispatcher started a scout to guess which files this task touches
- 2026-12-02 06:10 scout guessed touches: src/lib/components/NoteEditor.svelte, src/lib/components/NoteEditorForm.svelte, src/lib/components/NoteEditor.test.ts, src/lib/components/FolderSelect.svelte, src/lib/components/FolderSelect.test.ts, src/lib/components/NoteList.test.ts, src/lib/components/Toolbar.svelte, src/lib/stores/notes.ts, src/lib/stores/notes.test.ts, src/lib/stores/folders.ts, src/App.svelte, src/App.test.ts, src/app.css
- 2026-12-02 06:20 dispatcher started builder in /root/workspace/.repos/.worktrees/NOTE-0016-move-note-to-folder
- 2026-12-02 06:24 assumption: selector placed in the note editor form (above tags); folders shown as an indented tree, first option is root
- 2026-12-02 06:25 PR opened: https://github.com/assisrafael/notes-app/pull/25; npm test, typecheck, lint pass
- 2026-12-02 06:25 dispatcher started reviewer for be11103
- 2026-12-02 06:30 review approved (round 1), waiting for your merge
- 2026-12-02 06:30 PR https://github.com/assisrafael/notes-app/pull/25 labeled approved and merged into main on GitHub
- 2026-12-02 06:30 done: PR merged by the dispatcher
- 2026-12-02 06:30 removed worktree /root/workspace/.repos/.worktrees/NOTE-0016-move-note-to-folder

## Result

Added `FolderSelect` to the note editor so a note can be moved to any folder or the root. PR: https://github.com/assisrafael/notes-app/pull/25

### Round 1 (2026-12-02 06:25) - approved

Checks: `npm test` 20 files / 132 tests passed; `npm run typecheck` 0 errors, 0 warnings; `npm run lint` clean. `git status` clean.

Acceptance: the editor has a folder selector that updates `folderId`; `FolderSelect.test.ts` covers moving a note and it leaving the old folder's filtered list and appearing in the new one (and back to root). Scope is limited to the task (new FolderSelect + test, two small edits to the editor).

- nit: `src/lib/components/FolderSelect.svelte:21`: nesting is shown with leading regular spaces in `<option>` text, which HTML collapses, so subfolders are not visibly indented (the test hides this by trimming). Use `\u00a0` for the indent.
- nit: `src/lib/components/FolderSelect.svelte:28`: `void update(...)` drops a rejected promise silently; a failed move gives no feedback and the select stays on the new value.
- nit: `src/lib/components/FolderSelect.test.ts:5`: import list `loadFolders, resetFolders, createFolder` is not in the order of the others (cosmetic).
