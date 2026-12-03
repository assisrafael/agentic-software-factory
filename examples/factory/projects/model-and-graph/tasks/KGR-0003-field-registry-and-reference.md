---
status: todo
repo: .
depends_on: []
touches: [packages/core/src/tasks/, packages/sf/src/lib.ts, scripts/, docs/FIELDS.md, docs/TAXONOMY.md, packages/core/test/, packages/sf/test/]
---

# A registry of every frontmatter field and event type, and a generated reference

## Goal
Taxonomy gaps 4 and 6: the vocabulary lives in one place the engine, the docs and the linter share.

## Details
- Core gets `FIELDS` (name, type, allowed values, owner: human | dispatcher | agent, written by, description) for task and project frontmatter, and a typed `EVENT_TYPES` list used by `event()`.
- Cover every field found in the code today (`retries`, `retry_after`, `review_retries`, `scouted`, `feedback_threads`, `ci_state`, `ci_round`, `ci_rerun_sha`, `conflict_round`, `rework_reason`, and the rest).
- `scripts/gen-fields-doc` writes `docs/FIELDS.md` from the registry; a test fails when the file is stale.

## Acceptance criteria
- A test fails when a field written by `setFields` in `packages/sf/src` is not in the registry (static scan of the calls).
- `docs/FIELDS.md` is generated and checked.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.
