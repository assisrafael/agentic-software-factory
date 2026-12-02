---
status: todo
repo: /root/workspace/.repos/todo-app
depends_on: [TODO-0001-scaffold]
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
## Result
## Review
