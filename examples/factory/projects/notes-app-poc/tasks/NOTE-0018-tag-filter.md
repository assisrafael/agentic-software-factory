---
status: done
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0007, NOTE-0013, NOTE-0017]
touches: [src/App.svelte, src/lib/stores/notes.ts]
started: 2026-12-02 05:49
updated: 2026-12-02 05:59
pr: https://github.com/assisrafael/notes-app/pull/22
branch: task/NOTE-0018-tag-filter
worktree: /root/workspace/.repos/.worktrees/NOTE-0018-tag-filter
base_sha: 066fe926b9580343f4c6ae83d9d6b114b5ee8efe
review_verdict: approved
reviewed_sha: ab63e9ce609a32a9fdbb1e5bbc131db65f1bcd6a
---

# Filter notes by tag

## Goal
The sidebar lists all tags with counts and clicking one filters the note list.

## Details
src/lib/components/TagFilter.svelte mounted in the sidebar: tag list with counts, toggle to select/deselect a tag, and a tag filter in the notes store combined with the folder filter.

## Acceptance criteria
- Component tests cover listing tags with counts, filtering, clearing, and combining with a folder filter.
- `npm test`, `npm run typecheck` and `npm run lint` pass.

## Log

- 2026-12-02 05:49 dispatcher started builder in /root/workspace/.repos/.worktrees/NOTE-0018-tag-filter
- 2026-12-02 05:55 assumption: single-select tag, clicking the active tag clears it; counts cover all notes (not narrowed by folder); tags matched after normalization
- 2026-12-02 05:55 npm test, typecheck, lint and prettier pass; PR opened: https://github.com/assisrafael/notes-app/pull/22
- 2026-12-02 05:54 dispatcher started reviewer for ab63e9c
- 2026-12-02 05:59 review approved (round 1), waiting for your merge
- 2026-12-02 05:59 PR https://github.com/assisrafael/notes-app/pull/22 labeled approved and merged into main on GitHub
- 2026-12-02 05:59 done: PR merged by the dispatcher
- 2026-12-02 05:59 removed worktree /root/workspace/.repos/.worktrees/NOTE-0018-tag-filter

## Result
Added TagFilter.svelte (mounted in the sidebar in App.svelte), `selectedTag`, `tagCounts` and `selectTag` in the notes store, and `visibleNotes` now combines the tag and folder filters. Tests in TagFilter.test.ts.

## Review

### Round 1 (2026-12-02 05:54) - approved

Checks (all pass): `npm test` 18 files / 120 tests passed; `npm run typecheck` 0 errors, 0 warnings; `npm run lint` clean; `npm run format:check` clean. Worktree clean after checks.

Acceptance: TagFilter mounted in the sidebar, counts, toggle, and a tag filter combined (AND) with the folder filter in the store; tests cover listing with counts, filtering, toggling/clearing and the folder combination. Diff is in scope (App.svelte, notes.ts store, new component and test).

- nit: src/lib/components/TagFilter.svelte:24 - the "Clear tag filter" button sits inside the `{:else}` branch of `$tagCounts.length === 0`. If the selected tag's last note loses that tag (or is deleted) and no tags remain, `selectedTag` stays set, the list is empty and there is no UI to clear it. Render the clear button outside the empty check, or reset `selectedTag` when it disappears from `tagCounts`.
- nit: src/lib/stores/notes.ts:97 - `selectTag('  ')` normalizes to `null` and clears the filter silently; harmless, but worth a comment or a no-op.
