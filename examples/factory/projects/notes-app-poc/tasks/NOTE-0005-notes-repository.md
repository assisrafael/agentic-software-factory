---
status: todo
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0004]
---

# Notes repository (CRUD)

## Goal
A typed repository persists notes in IndexedDB.

## Details
src/lib/storage/notes.ts: create (generates id and timestamps, defaults title/body/folder/tags), get, update (bumps updatedAt, partial patch), delete, list (sorted by updatedAt descending) and list by folder. Pure data layer, no UI or Svelte imports.

## Acceptance criteria
- Unit tests cover create, get, update, delete, list ordering, list by folder, and operations on a missing id.
- `npm test`, `npm run typecheck` and `npm run lint` pass.
