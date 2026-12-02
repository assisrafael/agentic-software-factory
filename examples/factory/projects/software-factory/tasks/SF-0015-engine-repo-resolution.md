---
status: todo
repo: /root/workspace
depends_on: [SF-0014]
touches: [packages/sf/src/agents/builder.ts, packages/sf/src/agents/planner.ts, packages/sf/src/pass.ts, packages/sf/src/overlap.ts]
---

# Engine: use repo resolution, block tasks with a missing repo

## Goal
Builders, scouts, reviewers, the planner and the overlap check use resolved repo paths, and a missing repo blocks the task clearly.

## Details
Everywhere the engine reads `t.fm.repo` as a path, resolve it with core's `resolveRepo`. A task whose repo does not exist is set `blocked` with a Log line naming the reference, the path looked at and how to fix it (clone into `.repos/`). The engine never clones at run time (check there is no clone code). The planner's allowed directories use resolved repos from `repos:`. Absolute paths keep working. Tests: a task with a missing repo becomes blocked; a name resolves under `.repos/`.

## Acceptance criteria
- `pnpm typecheck`, `pnpm test`, `pnpm build` pass; `dist/` committed.
- A dry-run against a task with `repo: nonexistent` reports it blocked with the message.
