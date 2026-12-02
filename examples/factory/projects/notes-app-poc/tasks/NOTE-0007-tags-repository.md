---
status: todo
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0005]
---

# Tag helpers over notes

## Goal
Tags (stored on notes) can be normalized, listed and queried.

## Details
src/lib/storage/tags.ts: normalize a tag (trim, lowercase, no empty, de-duplicated), add and remove a tag on a note, list all tags with note counts, and list notes by tag. Built on the notes repository; tags are independent of folders.

## Acceptance criteria
- Unit tests cover normalization, add/remove, duplicate handling, counts, and filtering notes by tag.
- `npm test`, `npm run typecheck` and `npm run lint` pass.
