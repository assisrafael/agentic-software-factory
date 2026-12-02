---
status: todo
repo: /root/workspace
depends_on: [SF-0013]
touches: [packages/core/src/, packages/sf/src/lib.ts]
---

# Core: locate the workspace, plugin root and factory folder

## Goal
One tested function finds the plugin root, the workspace root and the factory folder.

## Details
Factory folder: `$FACTORY_CONTROL`, else the current folder when it has `config.yml` and `projects/`, else the monorepo's `examples/factory/` (keep that order and behavior). Workspace root: the folder holding `.repos/` (from the factory folder's parent chain, or `$FACTORY_WORKSPACE`). Plugin root: `$CLAUDE_PLUGIN_ROOT`, else derived from the bundle's own location. Replace the equivalents in `lib.ts`. Tests with temp folders for each branch.

## Acceptance criteria
- `pnpm typecheck`, `pnpm test`, `pnpm build` pass; `dist/` committed.
- Running the built dispatcher from an empty folder with `FACTORY_CONTROL` set uses that folder.
