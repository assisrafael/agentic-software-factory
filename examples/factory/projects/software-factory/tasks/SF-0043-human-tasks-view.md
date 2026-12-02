---
status: todo
repo: /root/workspace
depends_on: [SF-0042, SF-0012]
touches: [packages/sf/src/view.mjs, packages/sf/src/view.ts, packages/sf/src/watch.mjs, packages/sf/src/watch.ts, packages/sf/hooks/register.tsx, packages/sf/types/index.d.ts]
---

# Show human tasks as needing you

## Goal
A human task whose dependencies are met appears in the "needs you" attention list of the sidebar and `watch`, with its title, and the task table marks its stage as yours.

## Details
A human task that is ready (status `todo`, `assignee: human`, dependencies done) adds an attention line such as `NAPD-0006 needs you: Enable GitHub Pages` (its title), with `/sf:task:done NAPD-0006` as the hint, and its `check:` result when it has one (`check failing: <first line>`). A human task still waiting for its dependencies is not in the list. In the task table the stage reads `you` instead of `todo`, with its own icon and color, and the attention list orders human tasks before the other lines. `view.mjs` exposes `assignee` on each row; `watch.mjs` shows the same; update the view's types and the sidebar's state shape. Keep the layout unchanged when there are none.

## Acceptance criteria
- A fixture factory with a ready human task, a waiting human task and an agent task yields the attention line only for the ready one; once the task is done the line disappears.
- The sidebar and `watch.mjs` show the new stage and line.
- `pnpm typecheck`, `pnpm test` and `pnpm build` pass; `dist/` is committed.
