---
status: done
repo: /root/workspace/.repos/todo-app
depends_on: [TODO-0001-scaffold]
touches: [src/db.ts, src/app.ts, src/index.ts, package.json, package-lock.json, README.md, tsconfig.json, .gitignore]
scouted: true
updated: 2026-12-02 00:39
pr: https://github.com/assisrafael/todo-app/pull/2
started: 2026-12-02 00:29
branch: task/TODO-0002-sqlite-storage
worktree: /root/workspace/.worktrees/TODO-0002-sqlite-storage
base_sha: e94d57e7162700938eb054f1511cf4ba20b8520b
review_verdict: approved
reviewed_sha: b40002cf41d5d931f54ef41e6cd831ec77a8aaf7
---

# SQLite storage layer for todos

## Goal
A small data-access module that persists todos in a SQLite file.

## Details
- Prefer Node's built-in `node:sqlite` if it works on the installed Node without flags; otherwise use `better-sqlite3`. Record the choice in the Log.
- `src/db.ts`: `createDb(path)` opens the database (supports `:memory:`) and creates the schema if missing. Table `todos`: `id` integer primary key, `title` text not null, `completed` integer (0/1) default 0, `created_at` text default current timestamp.
- Typed repository functions: `listTodos(filter?)` where filter is `all | active | completed`, `getTodo(id)`, `createTodo(title)`, `updateTodoTitle(id, title)`, `setCompleted(id, completed)`, `deleteTodo(id)`, `setAllCompleted(completed)`, `clearCompleted()`, `countActive()`.
- The default database file is `todos.db` (already gitignored), overridable via `DB_PATH`.
- Wire `createApp` to accept a db dependency, defaulting to `createDb(DB_PATH)`.

## Acceptance criteria
- Functions are typed and `npm run typecheck` passes.
- A quick manual script or temporary check shows create/list/toggle/delete working against `:memory:`.

<!-- Everything below is written by agents -->

## Log
- 2026-12-02 00:28 dispatcher started a scout to guess which files this task touches
- 2026-12-02 00:29 scout guessed touches: src/db.ts, src/app.ts, src/index.ts, package.json, package-lock.json, README.md, tsconfig.json, .gitignore
- 2026-12-02 00:29 dispatcher started builder in /root/workspace/.worktrees/TODO-0002-sqlite-storage
- 2026-12-02 00:38 choice: built-in `node:sqlite` (works on Node 26 without flags); no new dependency
- 2026-12-02 00:38 assumption: repository functions take `db` as first argument; `completed` is returned as boolean
- 2026-12-02 00:39 typecheck passes; temp script verified create/list/toggle/delete against :memory:
- 2026-12-02 00:40 PR opened: https://github.com/assisrafael/todo-app/pull/2
- 2026-12-02 00:34 dispatcher started reviewer for b40002c
- 2026-12-02 00:39 review approved (round 1), waiting for your merge
- 2026-12-02 00:39 PR https://github.com/assisrafael/todo-app/pull/2 labeled approved and merged into main on GitHub
- 2026-12-02 00:39 done: PR merged by the dispatcher
- 2026-12-02 00:39 removed worktree /root/workspace/.worktrees/TODO-0002-sqlite-storage

## Result
Added `src/db.ts` (createDb + typed repository functions) and wired `createApp` to accept a `db` dep, defaulting to `createDb()` (`DB_PATH` or `todos.db`). PR: https://github.com/assisrafael/todo-app/pull/2
## Review

### Round 1 (2026-12-02 00:34) - approved
- Checks: `npm run typecheck` passes (no test or lint scripts exist). A temp script against `:memory:` showed create, toggle, list(completed), countActive, delete and list working. Temp script was outside the repo; `git status` is clean.
- Acceptance criteria met: `node:sqlite` used (no new dependency), schema and all nine repository functions are present and typed, `DB_PATH` with `todos.db` default, `createApp` takes a db dependency and defaults to `createDb()`.
- nit: src/app.ts:9 `const _db = deps.db ?? createDb()` is unused for now. Acceptable until routes use it, but note that `createApp()` now opens `todos.db` as a side effect.
- nit: src/db.ts:27 `completed` is declared `NOT NULL` (the task says only "default 0"). Harmless and stricter.
- nit: the Log has a timestamp-order oddity (reviewer start 00:34 listed after the 00:40 PR entry). Not a code issue.
