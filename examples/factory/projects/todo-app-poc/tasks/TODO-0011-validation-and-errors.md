---
status: done
repo: /root/workspace/.repos/todo-app
depends_on: [TODO-0005-list-and-add, TODO-0008-inline-edit]
touches: [src/app.tsx, src/db.ts, src/views/Layout.tsx, src/views/TodoEdit.tsx, src/views/TodoItem.tsx, src/views/TodoList.tsx, src/views/, public/styles.css, test/app.test.ts, test/db.test.ts, test/helpers.ts, README.md]
scouted: true
updated: 2026-12-02 02:03
pr: https://github.com/assisrafael/todo-app/pull/12
started: 2026-12-02 01:52
branch: task/TODO-0011-validation-and-errors
worktree: /root/workspace/.worktrees/TODO-0011-validation-and-errors
base_sha: c39d934062a6c18393806fde48bbe661e043fdcf
review_verdict: approved
reviewed_sha: 07b266c889138eb1b4f026a9c4c537fac124fa3c
---

# Validation and error feedback

## Goal
Consistent title validation with visible error messages delivered through htmx.

## Details
- Rules for create and edit: trim whitespace; title must not be empty; maximum 200 characters.
- Invalid requests return 422 with an error fragment. Configure htmx (`htmx:beforeSwap` handler or `hx-target-error` style approach) so 422 responses are swapped into an `#error` region near the form (or the edit input) instead of being ignored.
- Errors clear on the next successful action or when the user types.
- Replace the temporary 400 responses from the add and edit tasks.

## Acceptance criteria
- Empty and over-long titles show a clear message and nothing is saved.

<!-- Everything below is written by agents -->

## Log
- 2026-12-02 01:46 dispatcher started a scout to guess which files this task touches
- 2026-12-02 01:47 scout guessed touches: src/app.tsx, src/db.ts, src/views/Layout.tsx, src/views/TodoEdit.tsx, src/views/TodoItem.tsx, src/views/TodoList.tsx, src/views/, public/styles.css, test/app.test.ts, test/db.test.ts, test/helpers.ts, README.md
- 2026-12-02 01:52 dispatcher started builder in /root/workspace/.worktrees/TODO-0011-validation-and-errors

- 2026-12-02 02:00 assumption: maxlength attr added to inputs as client hint; error regions are #error (add) and #error-<id> (edit)
- 2026-12-02 02:05 PR opened: https://github.com/assisrafael/todo-app/pull/12; tests, typecheck, lint, prettier pass
- 2026-12-02 01:57 dispatcher started reviewer for 07b266c
- 2026-12-02 02:02 review approved (round 1), waiting for your merge
- 2026-12-02 02:03 PR https://github.com/assisrafael/todo-app/pull/12 labeled approved and merged into main on GitHub
- 2026-12-02 02:03 done: PR merged by the dispatcher
- 2026-12-02 02:03 removed worktree /root/workspace/.worktrees/TODO-0011-validation-and-errors

## Result
Titles are validated (trim, non-empty, max 200); invalid add/edit returns 422 with an error fragment shown via htmx. PR #12.
## Review

### Round 1 (2026-12-02 01:57) - approved
- Checks: `npm test` 34/34 pass, `npm run typecheck`, `npm run lint` and `npm run format:check` all clean.
- Acceptance: empty and over-long (>200) titles return 422 with an error fragment, nothing is saved (tests cover add and edit, plus the 200-char boundary). Titles are trimmed. The old 400s are replaced. `HX-Retarget`/`HX-Reswap` plus the `htmx:beforeSwap` handler in `public/app.js:1` swap the fragment into `#error` / `#error-<id>`. Errors clear on typing and after a successful request (`public/app.js:10-21`).
- Scope: all changes relate to the task.
- nit: `public/app.js:11` `clearErrors` clears every `.error` on the page, not just the one tied to the input. Acceptable here.
- nit: no automated test covers the client-side clearing behaviour in `public/app.js` (only that the file is served).
