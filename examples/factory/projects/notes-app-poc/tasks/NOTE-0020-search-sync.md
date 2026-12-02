---
status: review
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0010, NOTE-0019]
touches: [src/lib/stores/notes.ts]
started: 2026-12-02 02:50
updated: 2026-12-02 03:00
pr: https://github.com/assisrafael/notes-app/pull/12
branch: task/NOTE-0020-search-sync
worktree: /root/workspace/.repos/.worktrees/NOTE-0020-search-sync
base_sha: 3d1509b28566fd241d61104ca851f043e9a2cd69
---

# Keep the search index in sync

## Goal
The index is built from stored notes at startup and updated on every note change.

## Details
Wire the index into the notes store: build after load, update on create, update, delete. Expose a way to rebuild fully (used after an import). Expose the search results/ranking through the store without UI.

## Acceptance criteria
- Unit tests show the index follows create, edit, delete and rebuild.
- `npm test`, `npm run typecheck` and `npm run lint` pass.

## Log

- 2026-12-02 02:50 dispatcher started builder in /root/workspace/.repos/.worktrees/NOTE-0020-search-sync
- 2026-12-02 03:00 assumption: rebuildIndex() is an alias of load() (re-reads storage, rebuilds index, reloads list); blank query returns no results
- 2026-12-02 03:00 PR opened: https://github.com/assisrafael/notes-app/pull/12; npm test, typecheck, lint pass

## Result
Notes store now builds the search index on load and updates it on create, update and remove. Added `rebuildIndex()`, `search(query)`, `searchQuery` and `searchResults`. Tests cover all of these. PR: https://github.com/assisrafael/notes-app/pull/12
