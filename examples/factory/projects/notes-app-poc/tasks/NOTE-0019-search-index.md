---
status: todo
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0003, NOTE-0004]
touches: [package.json, package-lock.json]
---

# Search index module (MiniSearch)

## Goal
A tested module builds and queries a ranked full-text index of notes.

## Details
src/lib/search/index.ts wrapping MiniSearch: build from a list of notes, add, update and remove a note, and `search(query)` returning ranked note ids. Index title, body and tags (title boosted), with fuzzy and prefix matching. Pure module, no UI.

## Acceptance criteria
- Unit tests cover ranking (title match above body match), tag matches, prefix and fuzzy matches, and add/update/remove.
- `npm test`, `npm run typecheck` and `npm run lint` pass.
