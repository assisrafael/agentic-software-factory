---
status: todo
repo: /root/workspace
depends_on: [SF-0021, SF-0023]
touches: [packages/sf/test/]
---

# Unit tests across the engine

## Goal
The remaining untested engine logic has `node:test` coverage.

## Details
Add tests for what earlier tasks left uncovered: the scheduling pass (eligibility, dependency blocking, `blocked_dep`, priority order, overlap holding, pause, usage-limit hold, circuit breaker) and `merge` (clean sync, conflict handoff, ff-only, re-review modes) against temp git repos and a fake agent runner. Do not change engine behavior; if a bug shows, record it in the Log and write the test for the correct behavior only when the fix is trivial. Report coverage gaps in the Log.

## Acceptance criteria
- `pnpm test` passes and runs in under two minutes.
- Tests cover each numbered step of the dispatcher pass in the README.
