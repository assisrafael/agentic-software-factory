---
status: todo
repo: .
depends_on: [RVW-0015]
touches: [packages/core/src/tasks/, packages/sf/src/metrics.ts, packages/sf/src/view.ts, packages/core/test/, packages/sf/test/]
---

# Review findings are structured data

## Goal
Ontology gap 2: severities and locations in `## Review` can be queried.

## Details
Add `parseReview(markdown)` to core: for each `### Round N (date) - verdict` entry return the source (`reviewer`, `human`, `ci`), the verdict and the findings (`must-fix` or `nit`, file, line when present, text). After RVW-0015 the reviewer's `finding` journal entries carry severity, file and line as data; the parser still reads the markdown that the dispatcher renders from them. Accept the formats already in the repo's task files (check at least ten real ones, including old ones). Use it in `metrics` to add columns `must-fix` and `nits` per task and a summary (review yield: share of rounds with a must-fix), and expose it through `view` for the sidebar overlay.

## Acceptance criteria
- Parser tests built from real review entries copied into fixtures; metrics shows the new columns on the sample factory.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.
