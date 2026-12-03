---
status: todo
repo: .
depends_on: [KGR-0003]
touches: [packages/sf/src/dispatch.ts, packages/sf/src/lint.ts, packages/sf/src/projects.ts, packages/sf/commands/, packages/sf/test/, packages/sf/test/smoke.mjs, packages/sf/README.md]
---

# `dispatch lint` validates tasks and projects against the registry

## Goal
Taxonomy and graph gaps: a typo or a dangling dependency is found before it stalls a task.

## Details
Add `dispatch lint [--json]` (and `/sf:lint`): errors for an unknown status/priority/verdict value, a malformed project id or task name, a task file in the wrong folder, duplicate ids, a `depends_on` that names no task, a dependency cycle, a `pr:` that is not a GitHub PR URL, a human task with a `repo`; warnings for unknown fields (with a "did you mean" for a near miss such as `depends-on`). Exit non-zero on errors. `project list` reuses the same checks. Run it on the sample factory in `pnpm smoke`.

## Acceptance criteria
- Tests with a fixture factory containing each error and warning; the sample factory lints clean.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.
