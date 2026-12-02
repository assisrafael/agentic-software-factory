---
status: done
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0005]
touches: [src/lib/storage/tags.ts, src/lib/storage/tags.test.ts, src/lib/storage/notes.ts, src/lib/storage/types.ts, src/lib/storage/notes.test.ts, README.md]
scouted: true
updated: 2026-12-02 03:00
started: 2026-12-02 02:50
branch: task/NOTE-0007-tags-repository
worktree: /root/workspace/.repos/.worktrees/NOTE-0007-tags-repository
base_sha: 3d1509b28566fd241d61104ca851f043e9a2cd69
pr: https://github.com/assisrafael/notes-app/pull/13
review_verdict: approved
reviewed_sha: 90da2a524c7a3bcd186925c69a9c9830293bd640
---

# Tag helpers over notes

## Goal
Tags (stored on notes) can be normalized, listed and queried.

## Details
src/lib/storage/tags.ts: normalize a tag (trim, lowercase, no empty, de-duplicated), add and remove a tag on a note, list all tags with note counts, and list notes by tag. Built on the notes repository; tags are independent of folders.

## Acceptance criteria
- Unit tests cover normalization, add/remove, duplicate handling, counts, and filtering notes by tag.
- `npm test`, `npm run typecheck` and `npm run lint` pass.

## Log

- 2026-12-02 02:41 dispatcher started a scout to guess which files this task touches
- 2026-12-02 02:41 scout guessed touches: src/lib/storage/tags.ts, src/lib/storage/tags.test.ts, src/lib/storage/notes.ts, src/lib/storage/types.ts, src/lib/storage/notes.test.ts, README.md
- 2026-12-02 02:50 dispatcher started builder in /root/workspace/.repos/.worktrees/NOTE-0007-tags-repository
- 2026-12-02 02:55 assumption: normalizeTag returns null for empty input; add/remove are no-ops (no updatedAt bump) when nothing changes
- 2026-12-02 02:55 assumption: listTags sorts by count desc then alphabetically; tags on notes are normalized on read
- 2026-12-02 02:55 PR opened: https://github.com/assisrafael/notes-app/pull/13; npm test, typecheck, lint pass
- 2026-12-02 02:55 dispatcher started reviewer for 90da2a5

### Round 1 (2026-12-02 02:55) - approved

Checks (run in the worktree): `npm test` 9 files / 72 tests passed; `npm run typecheck` 0 errors, 0 warnings; `npm run lint` clean; `prettier --check src/lib/storage` clean. `git status` clean. The diff only adds `src/lib/storage/tags.ts` and `tags.test.ts`, which is in scope.

Acceptance criteria are met. The tests cover normalization, add/remove, duplicates, counts, filtering by tag, and independence from folders.

- nit: `src/lib/storage/tags.ts:36` and `:46` — `removeTag` does not skip the write when only the stored tags were un-normalized. It also writes when the tag is present, which is correct. `addTag` normalizes the existing tags on a write, which is fine, but `removeTag` and `listNotesByTag` call `normalizeTag` on every stored tag again. A small helper such as `hasTag(note, normalized)` would remove the repetition.
- nit: `src/lib/storage/tags.ts:64` — `listNotesByTag` relies on `listNotes()` already sorting newest first. This is true today, but the doc comment is the only record of it; the test covers it.
- 2026-12-02 03:00 review approved (round 1), waiting for your merge
- 2026-12-02 03:00 PR https://github.com/assisrafael/notes-app/pull/13 labeled approved and merged into main on GitHub
- 2026-12-02 03:00 done: PR merged by the dispatcher
- 2026-12-02 03:00 removed worktree /root/workspace/.repos/.worktrees/NOTE-0007-tags-repository
