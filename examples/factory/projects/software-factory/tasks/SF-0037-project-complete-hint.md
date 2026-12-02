---
status: todo
repo: /root/workspace
depends_on: [SF-0012]
touches: [packages/sf/src/view.mjs, packages/sf/src/view.ts, packages/sf/src/watch.mjs, packages/sf/src/watch.ts, packages/sf/hooks/register.tsx, packages/sf/types/index.d.ts]
---

# Flag a project whose tasks are all done

## Goal
A project that is `active` with every task `done` (and at least one task) shows up in the view's `attention` list as ready to close, in both the sidebar and `watch`.

## Details
Retro: NOTE and TODO sat finished for 1h41m and about 3.5 hours before anyone closed them, because nothing prompts for it. Add to `buildView` an attention line such as `NOTE complete: close it with /sf:project:done NOTE`, shown by the sidebar and by `watch.mjs` like the other attention lines. Do not close projects automatically.

## Acceptance criteria
- A fixture factory with one active project whose tasks are all done produces the attention line; a project with a todo, doing, review or blocked task, a paused or draft project, and a project with no tasks produce none.
- The sidebar and `watch.mjs` show it with no layout change when there is no such project.
- `pnpm typecheck`, `pnpm test` and `pnpm build` pass; `dist/` is committed.

<!-- Everything below is written by agents -->

## Log
## Result
## Review
