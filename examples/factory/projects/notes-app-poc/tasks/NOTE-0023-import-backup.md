---
status: todo
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0022]
---

# Import and restore with validation

## Goal
A module validates a backup JSON and restores it into IndexedDB.

## Details
src/lib/backup/import.ts: parse and validate (format name, version, field types, folder parent references, no cycles, notes referencing existing folders) with clear error messages and no changes to the database when validation fails. Restore semantic: the plan does not decide merge vs replace; use a non-destructive merge by id (upsert) unless that proves unworkable, and record the choice in the Log.

## Acceptance criteria
- Unit tests cover round trip export then import into an empty database, invalid JSON, wrong version, bad references (database unchanged), and merging into existing data.
- `npm test`, `npm run typecheck` and `npm run lint` pass.
