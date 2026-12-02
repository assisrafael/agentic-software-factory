---
status: review
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0005]
touches: [src/lib/storage/tags.ts, src/lib/storage/tags.test.ts, src/lib/storage/notes.ts, src/lib/storage/types.ts, src/lib/storage/notes.test.ts, README.md]
scouted: true
updated: 2026-12-02 02:55
started: 2026-12-02 02:50
branch: task/NOTE-0007-tags-repository
worktree: /root/workspace/.repos/.worktrees/NOTE-0007-tags-repository
base_sha: 3d1509b28566fd241d61104ca851f043e9a2cd69
pr: https://github.com/assisrafael/notes-app/pull/13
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
