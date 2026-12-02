---
status: todo
repo: /root/workspace
depends_on: [SF-0009]
touches: [packages/sf/src/agents/planner.mjs, packages/sf/src/agents/planner.ts]
---

# Planner declares touches for shared files

## Goal
The planner's prompt makes it declare `touches` for tasks that edit files other tasks also edit, so the dispatcher serializes only those tasks.

## Details
Retro: the NOTE plan left `touches` off tasks that shared `package.json` and a types file, so the dispatcher logged 107 `held, overlaps` lines and some tasks queued for over an hour. The planner prompt already asks for `touches` on shared files; make the rule explicit and checkable: list the files that usually collide (`package.json`, the lockfile, shared type or index files, the app shell) and require `touches` on every task that edits one. Also tell the planner to prefer splitting work so independent tasks own separate files. This is a deliberate change of planner behavior (see milestone 10 of the plan).

## Acceptance criteria
- A test of the prompt builder shows the shared-file rule and the list of usual collision files in the prompt.
- No other part of the prompt changes.
- `pnpm typecheck`, `pnpm test` and `pnpm build` pass; `dist/` is committed.

<!-- Everything below is written by agents -->

## Log
## Result
## Review
