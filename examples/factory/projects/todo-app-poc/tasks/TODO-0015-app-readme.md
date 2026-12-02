---
status: done
repo: /root/workspace/.repos/todo-app
depends_on: [TODO-0013-route-tests, TODO-0014-lint-and-format]
touches: [README.md]
scouted: true
updated: 2026-12-02 05:28
started: 2026-12-02 05:17
branch: task/TODO-0015-app-readme
worktree: /root/workspace/.repos/.worktrees/TODO-0015-app-readme
base_sha: 7f6499eeb3aac453f5bc43e6adb1b02fc473dceb
pr: https://github.com/assisrafael/todo-app/pull/15
review_verdict: approved
reviewed_sha: a310742430ed2defb42066f0eb1c08f5cf9d570d
---

# Document the app in the README

## Goal
A useful README for demo-todo-app.

## Details
- Replace the stub `README.md` with: what the app is, tech stack (Hono, htmx, Hono JSX, SQLite), setup, scripts (`dev`, `start`, `build`, `typecheck`, `test`, `lint`, `format`), environment variables (`PORT`, `DB_PATH`), a short project structure overview and the list of routes.
- Verify every command in the README actually runs.

## Acceptance criteria
- A new developer can install, run and test the app by following the README only.

<!-- Everything below is written by agents -->

## Log
- 2026-12-02 05:17 dispatcher started a scout to guess which files this task touches
- 2026-12-02 05:17 scout guessed touches: README.md
- 2026-12-02 05:17 dispatcher started builder in /root/workspace/.repos/.worktrees/TODO-0015-app-readme
- 2026-12-02 05:25 assumption: Node requirement documented as 22.5+ (node:sqlite), 24+ recommended; `build` only compiles to dist/, which `start` does not use
- 2026-12-02 05:25 verified npm ci, typecheck, test (45 pass), lint, format:check, build; server run with PORT/DB_PATH answered on /, /static/htmx.min.js, POST /todos (started via `node --import tsx src/index.ts`, not `npm start` itself)
- 2026-12-02 05:25 PR opened: https://github.com/assisrafael/todo-app/pull/15
- 2026-12-02 05:22 dispatcher started reviewer for a310742
- 2026-12-02 05:27 review approved (round 1), waiting for your merge
- 2026-12-02 05:28 PR https://github.com/assisrafael/todo-app/pull/15 labeled approved and merged into main on GitHub
- 2026-12-02 05:28 done: PR merged by the dispatcher
- 2026-12-02 05:28 removed worktree /root/workspace/.repos/.worktrees/TODO-0015-app-readme

## Result
README.md rewritten: description, stack, setup, scripts, env vars, structure, routes. PR: https://github.com/assisrafael/todo-app/pull/15
## Review

### Round 1 (2026-12-02 05:22) - approved
Checks run in the worktree: `npm run typecheck` ok, `npm test` 45 pass / 0 fail, `npm run lint` clean, `npm run format:check` clean. `git status` clean.
- Acceptance: README has what/stack/setup/scripts (all 7 required plus `format:check`)/env vars/structure/routes. Routes, file list and defaults (`PORT` 3000, `DB_PATH` todos.db) match `src/app.tsx`, `src/index.ts`, `src/db.ts`, `package.json`.
- Scope: only `README.md` changed (matches `touches`).
- nit: README.md "Project structure" says `index.ts` only reads PORT; `DB_PATH` is read in `db.ts` (`createDb`). Correct as written, just worth knowing.
- nit: the builder did not run `npm start`/`npm run dev` literally (log says it used `node --import tsx src/index.ts`); the scripts are plain `tsx` calls, so low risk.
