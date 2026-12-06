---
id: MOD
status: active
priority: medium
repos: [/root/workspace]
---

# split-hot-modules

## Goal
`packages/sf/src/lib.ts` (1222 lines), `merge.ts` (1552) and `view.ts` (1232) are each split into cohesive modules of at most about 500 lines with one clear responsibility. Behaviour is identical: the existing tests pass unchanged, `pnpm build:check` and the smoke test are clean, and `dist/` is rebuilt. `lib.ts`, `merge.ts` and `view.ts` remain as thin re-export barrels, so every existing import path still works. Tasks that now touch one concern no longer hold tasks that touch another (overlap is decided per file).

## Non-goals
- No behaviour change, no new features, no renamed or removed exports, no test rewrites (new tests only to cover a new module boundary if needed).
- Not updating the importers to the new module paths (the barrels stay; later tasks may import the new modules directly).
- Not splitting other files (`dispatch.ts`, `pass.ts`, `projects.ts`), no size lint guard, no change to the overlap rules.

## Milestones
1. **Split `lib.ts`.** Config and path constants, git and `gh` helpers (sync and `Async` twins), the command runner, agent liveness, and task listing and `taskMap` helpers each in their own module; `lib.ts` re-exports them. Depends on the async-dispatcher project being finished (its last task, ASY-0024).
2. **Split `merge.ts`.** Conflict resolution, landing and sync paths (`landPrAsync`, `syncPrAsync`), CI verdict handling and send-back, and the merge queue, releases and idle guard each in their own module; `merge.ts` re-exports them. Depends on milestone 1.
3. **Split `view.ts`.** Metrics and formatting, the attention list, the overlay and detail builders, and the field, add-task and project actions each in their own module; `view.ts` re-exports them and `dist/view.mjs` is unchanged in behaviour. Depends on milestone 2.

## Repos and stack
- This repository (`/root/workspace`), package `packages/sf` (TypeScript, esbuild bundle in committed `dist/`, tests under `packages/sf/test/`).
- Each split is one task and one PR, to land quickly because the base moves under other branches. The checks per PR: `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm build:check` and `pnpm smoke`.
- Watch for circular imports inside `lib.ts`; the new modules must form an acyclic graph.

## Decisions
- Keep the old paths as re-export barrels: no importer changes, so in-flight branches keep working.
- Start after the async-dispatcher project finishes: ASY tasks still edit `lib.ts` and `merge.ts`, and splitting them first would hold or conflict with them.
- Order `lib.ts`, then `merge.ts`, then `view.ts`, sequentially: both others import `lib.ts`, and sequential tasks never overlap each other.
- Done means identical behaviour and no resulting file over about 500 lines, each with one clear responsibility; no lint size guard (my choice: not asked for, can be a later project).
- One task per file (my choice): the planner may split a file's task further only if a single PR would be too large to review.

## Open questions
None. Note for the planner: the first task depends on the last async-dispatcher task (currently ASY-0024; ASY still has todo tasks, so check the highest id when planning).

## History
- 2026-12-06 03:09 status: planning
- 2026-12-06 03:10 planner started
- 2026-12-06 03:10 planner wrote 3 task(s) (MOD-0001-split-lib-ts-into-cohesive-modules-behind-a-re-e .. MOD-0003-split-view-ts-into-cohesive-modules-behind-a-re); project paused: inspect the tasks, then `project resume MOD`
- 2026-12-06 03:10 status: active
