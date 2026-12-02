---
status: done
pr: https://github.com/assisrafael/todo-app/pull/11
repo: /root/workspace/.repos/todo-app
depends_on: [TODO-0005-list-and-add]
touches: [src/app.tsx, src/db.ts, src/views/TodoList.tsx, src/views/TodoItem.tsx, src/views/Layout.tsx, src/views/, public/styles.css, test/app.test.ts, test/db.test.ts, test/helpers.ts, README.md]
scouted: true
updated: 2026-12-02 01:52
started: 2026-12-02 01:41
branch: task/TODO-0009-filters-and-counter
worktree: /root/workspace/.worktrees/TODO-0009-filters-and-counter
base_sha: afde881e2b556a2ecfa0a50d186000027c9086a1
review_verdict: approved
reviewed_sha: 1959b88fcb4a364906e1ccb4c20c17d6a243519c
---

# Filters and items-left counter

## Goal
Filter links (All / Active / Completed) and an "N items left" counter.

## Details
- Filter links use `hx-get`, `hx-target="#todo-list"` and `hx-push-url` so the URL reflects the filter (`/?filter=active`). Loading the URL directly shows the same filtered page.
- The counter shows the number of active todos with correct pluralization ("1 item left", "2 items left"). It must update after add, toggle and delete, using out-of-band swaps (`hx-swap-oob`) from those existing endpoints.
- The selected filter is visually marked (class `selected`).

## Acceptance criteria
- Filtering and counter updates work without a reload, including deep links.

<!-- Everything below is written by agents -->

## Log
- 2026-12-02 01:08 dispatcher started a scout to guess which files this task touches
- 2026-12-02 01:08 scout guessed touches: src/app.tsx, src/db.ts, src/views/TodoList.tsx, src/views/TodoItem.tsx, src/views/Layout.tsx, src/views/, public/styles.css, test/app.test.ts, test/db.test.ts, test/helpers.ts, README.md
- 2026-12-02 01:41 dispatcher started builder in /root/workspace/.worktrees/TODO-0009-filters-and-counter
- 2026-12-02 02:10 builder: implemented filters + OOB counter; tests, typecheck, lint, format pass; PR opened. Assumptions: filter requests return list fragment + OOB nav/counter; unknown filter = all; items added/toggled in a filtered view aren't re-filtered until next filter click; DELETE now returns OOB counter.
- 2026-12-02 01:47 dispatcher started reviewer for 1959b88
- 2026-12-02 01:52 review approved (round 1), waiting for your merge
- 2026-12-02 01:52 PR https://github.com/assisrafael/todo-app/pull/11 labeled approved and merged into main on GitHub
- 2026-12-02 01:52 done: PR merged by the dispatcher
- 2026-12-02 01:52 removed worktree /root/workspace/.worktrees/TODO-0009-filters-and-counter

## Result
PR https://github.com/assisrafael/todo-app/pull/11
## Review

### Round 1 (2026-12-02 01:47) - approved
Checks (all pass): `npm test` 34 pass / 0 fail; `npm run typecheck`, `npm run lint`, `npm run format:check` clean. `git status` clean.
Acceptance criteria met: filter links use `hx-get`, `hx-target="#todo-list"`, `hx-push-url`; deep links `/?filter=active|completed` render the full filtered page; counter pluralizes and is updated by OOB swaps from add, toggle and delete; `selected` class marks the current filter (also refreshed via OOB on htmx filter requests).
- nit: `src/app.tsx` (toggle/add handlers): in the Active/Completed view, a toggled item stays in the list and an added item appears even if it does not match the filter until the next filter click. The builder logged this as an assumption; acceptable for this task.
- nit: `src/app.tsx` GET `/`: same URL returns a fragment or a full page depending on `HX-Request`, without a `Vary: HX-Request` header, so a shared/browser cache could serve the wrong variant. History restore is handled; adding `Vary` would be safer.
- nit: `test/app.test.ts` has no test for the filter selected state on the `/` default (covered) or for the counter after DELETE in a filtered view; coverage is otherwise good.
