---
status: review
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0009, NOTE-0010]
touches: [src/App.svelte]
started: 2026-12-02 02:50
updated: 2026-12-02 02:55
pr: https://github.com/assisrafael/notes-app/pull/14
branch: task/NOTE-0011-note-list
worktree: /root/workspace/.repos/.worktrees/NOTE-0011-note-list
base_sha: 3d1509b28566fd241d61104ca851f043e9a2cd69
---

# Note list component

## Goal
The note list area shows the notes and lets the user select one.

## Details
src/lib/components/NoteList.svelte mounted in the shell's list area: shows the title (fallback "Untitled"), a short body snippet and the updated date, newest first, highlights the selected note and selects on click.

## Acceptance criteria
- Component tests cover rendering items, fallback title, ordering and selection click.
- `npm test`, `npm run typecheck` and `npm run lint` pass.

## Log

- 2026-12-02 02:50 dispatcher started builder in /root/workspace/.repos/.worktrees/NOTE-0011-note-list
- 2026-12-02 02:55 assumption: ordering comes from the notes store (already newest first); NoteList calls load() on mount since nothing else loads notes
- 2026-12-02 02:55 assumption: snippet is whitespace-collapsed body truncated to 80 chars; date via toLocaleDateString
- 2026-12-02 02:55 PR opened: https://github.com/assisrafael/notes-app/pull/14; npm test, typecheck, lint pass

## Result
NoteList component added and mounted in the shell, with component tests. PR: https://github.com/assisrafael/notes-app/pull/14
