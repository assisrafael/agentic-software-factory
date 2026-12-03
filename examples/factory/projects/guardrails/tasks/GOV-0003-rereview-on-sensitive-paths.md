---
status: todo
repo: .
depends_on: [GOV-0001]
touches: [packages/sf/src/merge.ts, packages/core/src/config/, packages/sf/config.example.yml, packages/sf/README.md, docs/GUARDRAILS.md, packages/sf/test/]
---

# A synced branch is always re-reviewed when sensitive files changed on the other side

## Goal
Gap 4 of docs/GUARDRAILS.md: the approval carry-over of `merge.rereview: overlap` is not used where a semantic conflict would matter.

## Details
`rereview: overlap` keeps an approval after a clean sync when no file changed on both sides, which hides semantic conflicts.

- New `merge.rereview_paths` (globs, default `packages/*/src/**`): when the base side of a sync changed any file matching them, the new tip needs a new review even without a both-sides overlap.
- The Log line says which path forced it.
- Document the decision (what is accepted and what is not) in README "Merging" and docs/GUARDRAILS.md.

## Acceptance criteria
- Tests: a base change under a matching path forces a review, one outside does not, an empty list restores today's behavior.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.
