---
status: todo
repo: /root/workspace
depends_on: [SF-0015]
touches: [packages/sf/src/agents/builder.ts, packages/core/src/config, packages/sf/config.example.yml, examples/factory/config.yml]
---

# One shared .worktrees/ at the workspace root

## Goal
Every task's worktree, for every repo, lives in `<workspace>/.worktrees/<task>`, including the monorepo's own.

## Details
Change the default of `git.worktree_dir` and the worktree path computation: a single folder at the workspace root (gitignored already), not relative to each repo. Task names are unique across projects, so no collisions. Update the template, the sample config and the README text. Existing worktree records keep working (they store the absolute path). Tests for the path.

## Acceptance criteria
- A new builder's worktree path is `<workspace>/.worktrees/<task name>` for a repo in `.repos/` and for the monorepo.
- `pnpm typecheck`, `pnpm test`, `pnpm build` pass; `dist/` committed.
