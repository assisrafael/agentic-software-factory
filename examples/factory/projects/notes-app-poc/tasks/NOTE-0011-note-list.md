---
status: done
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0009, NOTE-0010]
touches: [src/App.svelte]
started: 2026-12-02 02:50
updated: 2026-12-02 03:01
pr: https://github.com/assisrafael/notes-app/pull/14
branch: task/NOTE-0011-note-list
worktree: /root/workspace/.repos/.worktrees/NOTE-0011-note-list
base_sha: 3d1509b28566fd241d61104ca851f043e9a2cd69
review_verdict: approved
reviewed_sha: 6ae0b95d09d6fc7bb9eb4d1bcbe631adc2bc4792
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
- 2026-12-02 02:55 dispatcher started reviewer for 6b03c51
- 2026-12-02 03:00 review approved (round 1), waiting for your merge
- 2026-12-02 03:00 synced with main cleanly; no file changed on both sides, so the approval carries over
- 2026-12-02 03:01 PR https://github.com/assisrafael/notes-app/pull/14 labeled approved and merged into main on GitHub
- 2026-12-02 03:01 done: PR merged by the dispatcher
- 2026-12-02 03:01 removed worktree /root/workspace/.repos/.worktrees/NOTE-0011-note-list

## Result
NoteList component added and mounted in the shell, with component tests. PR: https://github.com/assisrafael/notes-app/pull/14

## Review

### Round 1 (2026-12-02 02:55) - approved

Checks (run in the worktree): `npm test` 9 files / 62 tests passed; `npm run typecheck` 0 errors, 0 warnings; `npm run lint` clean. `git status` clean.

Acceptance criteria met: NoteList shows title (fallback "Untitled"), snippet and updated date, newest first (store order), highlights and selects on click; tests cover rendering, fallback title, ordering, selection click. Diff touches only `src/App.svelte` (the declared `touches`) and the new component and test.

- nit: `src/lib/components/NoteList.svelte:19` - `aria-current` is set to the string `'true'` and `.selected` is toggled; fine, but the `<time datetime>` creates a second `Date` per note on each render. Could reuse one value. Not blocking.
- nit: `src/lib/components/NoteList.svelte:14` - `load()` errors are swallowed via `void load()` (unhandled rejection if IndexedDB fails). Consider a catch; acceptable for this task.
- nit: `src/lib/components/NoteList.test.ts` - no test for the empty list; not required by the criteria.
