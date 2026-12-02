---
status: done
pr: https://github.com/assisrafael/notes-app/pull/4
repo: /root/workspace/.repos/notes-app
depends_on: [NOTE-0002, NOTE-0003]
touches: [src/App.svelte]
started: 2026-12-02 01:41
updated: 2026-12-02 01:47
branch: task/NOTE-0009-app-shell
worktree: /root/workspace/.worktrees/NOTE-0009-app-shell
base_sha: 6fa6b92372725a77817b6a9f0bad911187e074d8
review_verdict: approved
reviewed_sha: e67f653f39958951ffdf9ed8353fbbf30a273e80
---

# App shell with layout slots

## Goal
App.svelte is a layout with named areas that later tasks fill with components.

## Details
Create the layout in src/App.svelte with named areas: toolbar, sidebar (folder tree and tag filter), note list and editor. Each area is a clearly marked placeholder, so that later milestones add their own component in its own file and mount it here with a one-line change. Plain CSS grid, minimal styling (a later task does the visual work).

## Acceptance criteria
- A component test renders App and finds the four areas.
- `npm test`, `npm run typecheck` and `npm run lint` pass.

## Log

- 2026-12-02 01:41 dispatcher started builder in /root/workspace/.worktrees/NOTE-0009-app-shell
- 2026-12-02 01:43 Assumption: removed the `main` width rule from src/app.css (it would constrain the grid); areas identified by landmark roles + aria-labels.
- 2026-12-02 01:43 PR opened: https://github.com/assisrafael/notes-app/pull/4
- 2026-12-02 01:43 test, typecheck, lint and format:check pass; status set to review
- 2026-12-02 01:46 dispatcher started reviewer for e67f653

### Round 1 (2026-12-02 01:46) - approved

- Checks: `npm test` (3 passed), `npm run typecheck` (0 errors, 0 warnings) and `npm run lint` all pass.
- Acceptance: the component test finds all four areas (toolbar, sidebar, note list, editor). Each area is a marked `<!-- SLOT -->` placeholder in a plain CSS grid. Scope is limited to App.svelte, its test and app.css.
- nit: src/App.svelte:26 - `main` is the editor landmark, which is fine, but the other areas are located by role and aria-label only. The `data-area` attributes are not used by the test or the CSS, so they are dead markup and could be removed or used in the test.
- nit: src/app.css - removing the global `main` rule is reasonable and logged as an assumption. The old 40rem centred layout is gone, which matches the grid layout.
- 2026-12-02 01:47 review approved (round 1), waiting for your merge
- 2026-12-02 01:47 PR https://github.com/assisrafael/notes-app/pull/4 labeled approved and merged into main on GitHub
- 2026-12-02 01:47 done: PR merged by the dispatcher
- 2026-12-02 01:47 removed worktree /root/workspace/.worktrees/NOTE-0009-app-shell
