# Sample software factory

A ready-to-run factory folder for the `sf` plugin (`packages/sf/`). It holds the factory's own improvement project (`software-factory`) and two finished proof-of-concept projects (`todo-app-poc`, `notes-app-poc`) plus one in progress (`notes-app-deploy`). Rules and task format: `packages/sf/README.md`.

The `repos:` values in the `project.md` files are GitHub URLs or names, resolved to `<workspace>/.repos/<name>`. The task files under `projects/*/tasks/` are dispatcher state, and carry no machine paths either: `repo:` is a name (a folder under `.repos/`, or `.` for the workspace root itself, the monorepo), the worktree is not recorded (it is `<workspace>/.worktrees/<task>`) and Log lines write `<worktree>` where a path would be.

## Run it

1. Install the `sf` plugin (see `packages/sf/README.md`) and run `pnpm install` in the repo root.
2. Clone the repos the projects build into `.repos/` (they are gitignored):
   ```
   git clone https://github.com/assisrafael/agentic-software-factory .repos/agentic-software-factory
   git clone https://github.com/assisrafael/notes-app .repos/notes-app
   git clone https://github.com/assisrafael/todo-app .repos/todo-app
   ```
   or `node packages/sf/dist/dispatch.mjs repo clone <url>`.
3. From this folder, check what a pass would do, then start the dispatcher:
   ```
   node ../../packages/sf/dist/dispatch.mjs dry-run
   /sf:dispatcher:start
   ```

`config.yml` holds the settings (re-read every pass). `.factory-version` is the folder's format version. `.dispatcher/` is runtime state and is gitignored.
