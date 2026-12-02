---
status: todo
repo: /root/workspace
depends_on: [SF-0016, SF-0021]
touches: [examples/factory/]
---

# Make examples/factory a neutral sample

## Goal
`examples/factory/` has no personal paths and runs for anyone who clones the repo.

## Details
Review `config.yml`, the improvement project, `todo-app-poc` and `notes-app-deploy` project files and tasks: `repo:` values become names (`.repos/<name>`) or the monorepo's name, `repos:` frontmatter likewise, no absolute `/root/...` or user paths, no secrets. Do not edit tasks of a project that are `doing` or `review` beyond path normalization, and keep each task's status. Add `examples/factory/README.md` saying how to run it (clone the repos into `.repos/`, `/sf:dispatcher:start`). Add the format version file.

## Acceptance criteria
- `grep -rn '/root/' examples/factory --include=*.md --include=*.yml` finds nothing outside the dispatcher's gitignored state.
- `dispatch.mjs dry-run` on the sample runs without errors.
