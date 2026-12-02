---
status: done
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0010, NOTE-0019]
touches: [src/lib/stores/notes.ts]
started: 2026-12-02 02:50
updated: 2026-12-02 05:17
pr: https://github.com/assisrafael/notes-app/pull/12
branch: task/NOTE-0020-search-sync
worktree: /root/workspace/.repos/.worktrees/NOTE-0020-search-sync
base_sha: 3d1509b28566fd241d61104ca851f043e9a2cd69
review_verdict: approved
reviewed_sha: 3d865a2e4cd026c200823efb4184552a3268c5b1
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
- 2026-12-02 03:01 dispatcher started reviewer for a57cff8
- 2026-12-02 03:06 reviewer hit the usage limit (You've hit your 5-hour limit · resets 5:10am (UTC)); new agents wait until 05:11 UTC
- 2026-12-02 05:11 dispatcher started reviewer for a57cff8
- 2026-12-02 05:16 review approved (round 1), waiting for your merge
- 2026-12-02 05:16 synced with main cleanly; no file changed on both sides, so the approval carries over
- 2026-12-02 05:17 PR https://github.com/assisrafael/notes-app/pull/12 labeled approved and merged into main on GitHub
- 2026-12-02 05:17 done: PR merged by the dispatcher
- 2026-12-02 05:17 removed worktree /root/workspace/.repos/.worktrees/NOTE-0020-search-sync

## Result
Notes store now builds the search index on load and updates it on create, update and remove. Added `rebuildIndex()`, `search(query)`, `searchQuery` and `searchResults`. Tests cover all of these. PR: https://github.com/assisrafael/notes-app/pull/12

## Review

### Round 1 (2026-12-02 05:11) - approved

Checks: `npm test` 61/61 passed, `npm run typecheck` 0 errors, `npm run lint` clean. Diff touches only `src/lib/stores/notes.ts` and its test (in the declared `touches`). Acceptance criteria met: tests cover load, create, update, remove, rebuild and ranked `searchResults`.

- nit: `src/lib/stores/notes.ts` (`remove`): `index.remove(id)` and the list update run even when `repo.deleteNote` returns false. Harmless (unknown ids are ignored), but guarding on `existed` would be clearer.
- nit: `src/lib/stores/notes.ts` (`rebuildIndex = load`): alias also clears a stale selection and reloads the list; fine, documented in the Log, but a separate name for intent is only cosmetic.
- nit: `search()` reads `get(notesWritable)` each call and `index` is a module-level `let`; concurrent `load()` calls could briefly interleave, unlikely to matter in this app.
