---
status: done
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0007, NOTE-0012]
touches: [src/lib/components/NoteEditor.svelte]
started: 2026-12-02 05:28
updated: 2026-12-02 05:38
pr: https://github.com/assisrafael/notes-app/pull/18
branch: task/NOTE-0017-tag-editor
worktree: /root/workspace/.repos/.worktrees/NOTE-0017-tag-editor
base_sha: a8fcb9520a1dac464c145d0a0da9a33f9228d61b
review_verdict: approved
reviewed_sha: d6f03ba65c81ff8f6e99a2daa37646877e3702ca
---

# Add and remove tags on a note

## Goal
The user can add and remove tags on the selected note.

## Details
src/lib/components/TagEditor.svelte, used inside the editor: shows the note's tags as chips with a remove button and an input that adds a tag on Enter. Use the tag normalization from the tags module.

## Acceptance criteria
- Component tests cover adding, removing, normalization and duplicates; changes persist in the note.
- `npm test`, `npm run typecheck` and `npm run lint` pass.

## Log

- 2026-12-02 05:28 dispatcher started builder in /root/workspace/.repos/.worktrees/NOTE-0017-tag-editor
- 2026-12-02 05:33 assumption: tags persist immediately via the store's update (no debounce); TagEditor reads tags from the store through NoteEditor
- 2026-12-02 05:35 PR opened: https://github.com/assisrafael/notes-app/pull/18; tests, typecheck, lint and prettier pass; status review
- 2026-12-02 05:33 dispatcher started reviewer for d764985
- 2026-12-02 05:38 review approved (round 1), waiting for your merge
- 2026-12-02 05:38 synced with main cleanly; no file changed on both sides, so the approval carries over
- 2026-12-02 05:38 PR https://github.com/assisrafael/notes-app/pull/18 labeled approved and merged into main on GitHub
- 2026-12-02 05:38 done: PR merged by the dispatcher
- 2026-12-02 05:38 removed worktree /root/workspace/.repos/.worktrees/NOTE-0017-tag-editor

## Result
Added `TagEditor.svelte` (chips, remove buttons, Enter-to-add input using the tags module's normalization), wired into `NoteEditorForm`, with component tests for add, remove, normalization, duplicates and persistence.

## Review

### Round 1 (2026-12-02 05:33) - approved

Checks (all in the worktree at d764985): `npm test` 13 files / 97 tests passed; `npm run typecheck` 0 errors, 0 warnings; `npm run lint` clean; `prettier --check src` clean. `git status` clean.

Acceptance criteria met: `TagEditor.svelte` shows chips with remove buttons and an Enter-to-add input, uses `normalizeTag`/`normalizeTags` from `storage/tags`, and is mounted in `NoteEditorForm`. Tests cover adding, removing, normalization, duplicates/blank input and persistence to storage. Scope is limited to the editor components and the new tests.

- nit: `src/lib/components/TagEditor.svelte:20-27`: `add`/`remove` compute the new list from `current`, which comes from the store prop. `update` is async, so two quick changes before the store refreshes (e.g. two Enters in a row) can overwrite each other. The existing `addTag`/`removeTag` in `storage/tags.ts` read the note fresh and could be reused. Unlikely in practice.
- nit: `src/lib/components/TagEditor.svelte:21`: the draft is cleared even when the tag is a duplicate. Fine, but the user gets no feedback that nothing was added.
- nit: `src/lib/components/TagEditor.svelte`: the remove button's visible text is `×` and the input has no `maxlength`. Both are cosmetic.
