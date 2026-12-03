---
status: todo
repo: .
depends_on: []
touches: [packages/sf/src/merge.ts, packages/sf/src/view.ts, packages/core/src/config/, packages/sf/config.example.yml, packages/sf/README.md, docs/GUARDRAILS.md, packages/sf/test/]
---

# Changes to protected paths are never auto-merged

## Goal
Gap 3 of docs/GUARDRAILS.md: a PR that touches the CI config, the dependency files or the engine itself needs a person to merge it.

## Details
Add `merge.protected_paths` (globs; default `.github/**`, `.githooks/**`, `package.json`, `pnpm-lock.yaml`, `**/CODEOWNERS`, `.oxlintrc.json`) to `config.yml`, `config.example.yml` and the core defaults; a project or task may extend it with `protected_paths:`.

- Use the files the PR changes (from the PR signals pass's data or `git diff --name-only base...branch`, ignoring generated files).
- A PR that touches a protected path is not merged by the dispatcher even in `merge.mode: auto`: it stays `review` and approved, gets the label `needs-human-merge` (config `merge.pr_label_human`), and appears under NEEDS YOU with the matching files. When the person merges it the task closes as today.
- Document it in the README and update docs/GUARDRAILS.md.

## Acceptance criteria
- Tests: a PR touching `package.json` is not landed and is labeled and listed; a PR touching only source is landed; a custom list is honored.
- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm smoke` and `pnpm build:check` pass; `dist/` is committed.
